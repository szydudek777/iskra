import mqtt from 'mqtt';
import { EventEmitter } from 'node:events';
import { config } from './config.js';
import { pool, query } from './db.js';
import { snapshot, batterySnapshot, num, parseTopic, cleanVersion, windowsOpen, BATTERY_FIELDS, type VehicleState, type Snapshot } from './lib/telemetry.js';
import { checkAlerts } from './lib/notify.js';
import { checkMailAlerts, sendQueuedMails } from './lib/mailAlerts.js';
import { TripDetector, type DetectorEvent } from './lib/detector.js';
import { computeDriveStats, plausibleAvgSpeed, type PositionPoint } from './lib/analysis.js';
import { chargeGridEnergy } from './lib/costs.js';
import { findPlace, routeKey, type Place } from './lib/geo.js';
import { LOCATION_FIELDS, locationAllowed } from './lib/privacy.js';
import { countSignal, flushSignals } from './lib/apiUsage.js';

/** Zdarzenia na żywo dla przeglądarki (SSE): 'state' z pełnym stanem auta, 'released' z VIN-em auta, które odeszło z konta. */
export const live = new EventEmitter();
live.setMaxListeners(100);

/**
 * Podgląd na żywo aut z podanej listy; zwraca funkcję, która go zamyka. Auto, które odeszło z konta (sprzedaż),
 * od razu znika także z otwartego podglądu, żeby poprzedni właściciel nie zobaczył danych nowego.
 */
export function watchLive<E extends { vin: string }>(vinList: string[], onState: (e: E) => void): () => void {
  const mine = new Set(vinList);
  const state = (e: E) => { if (mine.has(e.vin)) onState(e); };
  const released = (vin: string) => { mine.delete(vin); };
  live.on('state', state);
  live.on('released', released);
  return () => { live.off('state', state); live.off('released', released); };
}

interface VinCtx {
  state: VehicleState;
  detector: TripDetector;
  driveId: number | null;
  chargeId: number | null;
  chargeMaxPower: number;
  lastPositionAt: number;
  lastBatteryAt: number;
  lastChargeSampleAt: number;
  batteryDirty: boolean;
  dirty: boolean;
  online: boolean;
}

const vins = new Map<string, VinCtx>();

/** Miejsca właściciela auta (każdy użytkownik ma własne). */
async function placesForVin(vin: string): Promise<Place[]> {
  return (await query<Place>('SELECT p.* FROM places p JOIN vehicles v ON v.user_id = p.user_id WHERE v.vin=$1', [vin])).rows;
}

/** Warunek SQL: auto jest nadal na koncie Tesli połączonym z Milevą (v = vehicles). */
const COLLECTING = 'v.missing_since IS NULL AND EXISTS (SELECT 1 FROM tesla_accounts a WHERE a.user_id = v.user_id)';

/** Auta bez konta w Milevie, sprawdzone niedawno: VIN -> do kiedy nie pytamy bazy ponownie. */
const unowned = new Map<string, number>();
const UNOWNED_RECHECK_MS = 60_000;

/**
 * Dane zapisujemy tylko dla aut przypisanych do konta (dodanych przy połączeniu konta Tesli).
 * Auto bez właściciela (np. po usunięciu konta, gdy nie udało się wyłączyć telemetrii) jest pomijane,
 * tak samo jak auta kont wstrzymanych po okresie próbnym, kont z odłączoną Teslą i auta, które zniknęły z konta Tesli
 * (np. sprzedane): dane nowego właściciela nie mogą trafić do poprzedniego.
 */
async function ownedVehicle(vin: string): Promise<boolean> {
  const until = unowned.get(vin);
  if (until && until > Date.now()) return false;
  const r = await query(`SELECT 1 FROM vehicles v JOIN users u ON u.id = v.user_id WHERE v.vin=$1 AND NOT u.paused AND ${COLLECTING}`, [vin]);
  if (!r.rowCount) { unowned.set(vin, Date.now() + UNOWNED_RECHECK_MS); return false; }
  unowned.delete(vin);
  await query('INSERT INTO vehicle_state (vin) VALUES ($1) ON CONFLICT DO NOTHING', [vin]);
  return true;
}

/** Po usunięciu aut (konto, odłączenie Tesli z historią): zapominamy ich stan w pamięci, nic więcej się nie zapisze. */
export function forgetVehicles(vinList: string[], recheckMs = UNOWNED_RECHECK_MS) {
  for (const vin of vinList) {
    vins.delete(vin);
    unowned.set(vin, Date.now() + recheckMs);
  }
}

async function ctxFor(vin: string): Promise<VinCtx | null> {
  let c = vins.get(vin);
  if (c) return c;
  if (!(await ownedVehicle(vin))) return null;
  const st = await query<{ state: VehicleState }>('SELECT state FROM vehicle_state WHERE vin=$1', [vin]);
  // Wznowienie po restarcie: otwarte jazdy/ładowania kontynuujemy
  const d = await query<{ id: number }>('SELECT id FROM drives WHERE vin=$1 AND ended_at IS NULL ORDER BY started_at DESC LIMIT 1', [vin]);
  const ch = await query<{ id: number }>('SELECT id FROM charges WHERE vin=$1 AND ended_at IS NULL ORDER BY started_at DESC LIMIT 1', [vin]);
  const conn = await query<{ online: boolean }>('SELECT online FROM connectivity_events WHERE vin=$1 ORDER BY ts DESC LIMIT 1', [vin]);
  c = {
    state: st.rows[0]?.state ?? {},
    detector: new TripDetector({}, { driving: !!d.rows[0], charging: !!ch.rows[0] }),
    driveId: d.rows[0]?.id ?? null,
    chargeId: ch.rows[0]?.id ?? null,
    chargeMaxPower: 0,
    lastPositionAt: 0,
    lastBatteryAt: 0,
    lastChargeSampleAt: 0,
    batteryDirty: false,
    dirty: false,
    online: conn.rows[0]?.online ?? false,
  };
  vins.set(vin, c);
  return c;
}

const POSITION_INTERVAL_PARKED_MS = 15 * 60_000;

const WINDOW_FIELDS = new Set(['FdWindow', 'FpWindow', 'RdWindow', 'RpWindow']);

/** Po wycofaniu zgody: usuwa lokalizację także z bieżącego stanu aut w pamięci (i z widoku na żywo). */
export function dropLocation(vinList: string[]) {
  for (const vin of vinList) {
    const c = vins.get(vin);
    if (!c) continue;
    for (const f of LOCATION_FIELDS) delete c.state[f];
    c.dirty = true;
  }
}

/** Zapis jednej wartości z auta (wywoływane po kolei dla wiadomości MQTT). */
export async function onField(vin: string, field: string, value: unknown, ts: Date) {
  const c = await ctxFor(vin);
  if (!c) return;
  // Bez zgody właściciela lokalizacja nie trafia ani do stanu auta, ani do historii
  if (LOCATION_FIELDS.has(field) && !(await locationAllowed(vin))) {
    if (field in c.state) { delete c.state[field]; c.dirty = true; }
    await setOnline(vin, c, true, ts);
    return;
  }
  const prevLocked = snapshot(c.state).locked;
  const prevWindows = windowsOpen(c.state);
  c.state[field] = value;
  // Od kiedy auto jest otwarte / szyby otwarte – podstawa powiadomień (zapisywane razem ze stanem)
  if (field === 'Locked' && snapshot(c.state).locked !== prevLocked) c.state._LockedChangedAt = ts.toISOString();
  if (WINDOW_FIELDS.has(field) && windowsOpen(c.state) !== prevWindows) c.state._WindowsChangedAt = ts.toISOString();
  // Historia wersji oprogramowania: pierwsze pojawienie się wersji = data aktualizacji
  if (field === 'Version') {
    const v = cleanVersion(value);
    if (v) await query('INSERT INTO software_versions (vin, version, first_seen) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [vin, v, ts]);
  }
  c.state._updatedAt = ts.toISOString();
  c.dirty = true;
  // Dane z auta = auto nie śpi (na wypadek, gdyby komunikat o połączeniu nie dotarł)
  await setOnline(vin, c, true, ts);

  const snap = snapshot(c.state);
  if (snap.chargePowerKw > c.chargeMaxPower) c.chargeMaxPower = snap.chargePowerKw;

  // Punkt GPS: przy każdej zmianie lokalizacji w trakcie jazdy, rzadziej na postoju
  if (field === 'Location' && snap.location) {
    const now = ts.getTime();
    if (c.detector.driving || now - c.lastPositionAt > POSITION_INTERVAL_PARKED_MS) {
      c.lastPositionAt = now;
      await query(
        `INSERT INTO positions (vin, ts, lat, lon, speed_kmh, heading, odometer_km, soc, energy_kwh, outside_temp)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [vin, ts, snap.location.lat, snap.location.lon, snap.speedKmh, snap.heading, snap.odometerKm, snap.soc, snap.energyKwh, snap.outsideTemp],
      );
    }
  }

  if (BATTERY_FIELDS.has(field)) c.batteryDirty = true;

  for (const ev of c.detector.update(ts, snap)) await handleEvent(vin, c, ev);
}

/** Zapis zmiany połączenia (tylko przy zmianie stanu) – podstawa wykresu snu na postojach. */
async function setOnline(vin: string, c: VinCtx, online: boolean, ts: Date) {
  if (c.online === online) return;
  c.online = online;
  c.dirty = true;
  await query('INSERT INTO connectivity_events (vin, ts, online) VALUES ($1,$2,$3)', [vin, ts, online]);
}

const BATTERY_SAMPLE_INTERVAL_MS = 10 * 60_000;
/** Próbki do krzywej ładowania: najwyżej co tyle ms (moc DC przychodzi co 10 s, AC co 30 s) */
const CHARGE_SAMPLE_INTERVAL_MS = 20_000;

async function saveChargeSample(vin: string, chargeId: number, ts: Date, state: VehicleState) {
  const b = batterySnapshot(state);
  const s = snapshot(state);
  await query(
    `INSERT INTO charge_samples (charge_id, vin, ts, soc, power_kw, charger_voltage, charger_amps, pack_voltage, pack_current,
       energy_kwh, module_temp_min, module_temp_max, outside_temp)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [chargeId, vin, ts, s.soc, s.chargePowerKw, num(state.ChargerVoltage), num(state.ChargeAmps), b.packVoltage, b.packCurrent,
      s.energyKwh, b.moduleTempMin, b.moduleTempMax, s.outsideTemp],
  );
}

async function saveBatterySample(vin: string, ts: Date, state: VehicleState) {
  const b = batterySnapshot(state);
  await query(
    `INSERT INTO battery_samples (vin, ts, soc, energy_kwh, nominal_full_kwh, ideal_range_km, module_temp_min, module_temp_max,
       brick_v_min, brick_v_max, brick_soc_min, pack_voltage, pack_current, heater_on, bms_state,
       lifetime_charged_kwh, lifetime_dc_kwh, lifetime_regen_kwh, lifetime_used_kwh, odometer_km, outside_temp)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)`,
    [vin, ts, b.soc, b.energyKwh, b.nominalFullKwh, b.idealRangeKm, b.moduleTempMin, b.moduleTempMax,
      b.brickVMin, b.brickVMax, b.brickSocMin, b.packVoltage, b.packCurrent, b.heaterOn, b.bmsState,
      b.lifetimeChargedKwh, b.lifetimeDcKwh, b.lifetimeRegenKwh, b.lifetimeUsedKwh, b.odometerKm, b.outsideTemp],
  );
}

async function handleEvent(vin: string, c: VinCtx, ev: DetectorEvent) {
  const s = ev.snap;
  switch (ev.type) {
    case 'drive_start': {
      const r = await query<{ id: number }>(
        `INSERT INTO drives (vin, started_at, start_lat, start_lon, start_odometer, start_soc, start_energy_kwh)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
        [vin, ev.ts, s.location?.lat ?? null, s.location?.lon ?? null, s.odometerKm, s.soc, s.energyKwh],
      );
      c.driveId = r.rows[0].id;
      // Pierwszy punkt trasy od razu
      if (s.location) {
        c.lastPositionAt = ev.ts.getTime();
        await query(
          `INSERT INTO positions (vin, ts, lat, lon, speed_kmh, heading, odometer_km, soc, energy_kwh, outside_temp)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [vin, ev.ts, s.location.lat, s.location.lon, s.speedKmh, s.heading, s.odometerKm, s.soc, s.energyKwh, s.outsideTemp],
        );
      }
      break;
    }
    case 'drive_end': {
      if (c.driveId !== null) await finalizeDrive(c.driveId, ev.ts, s);
      c.driveId = null;
      break;
    }
    case 'charge_start': {
      c.chargeMaxPower = s.chargePowerKw;
      const r = await query<{ id: number }>(
        `INSERT INTO charges (vin, started_at, lat, lon, start_soc, fast_charger, start_energy_kwh, start_range_km, start_counter_kwh)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [vin, ev.ts, s.location?.lat ?? null, s.location?.lon ?? null, s.soc, s.fastCharger, s.energyKwh, s.rangeKm, s.chargeEnergyKwh],
      );
      c.chargeId = r.rows[0].id;
      break;
    }
    case 'charge_end': {
      if (c.chargeId !== null) {
        // Ostatni punkt krzywej (końcowy poziom baterii); przy zamknięciu po braku danych już go mamy
        if (ev.reason === 'finished') await saveChargeSample(vin, c.chargeId, ev.ts, c.state);
        await finalizeCharge(c.chargeId, ev.ts, s, c.chargeMaxPower);
      }
      c.chargeId = null;
      break;
    }
  }
}

export async function finalizeDrive(id: number, endedAt: Date, s: Snapshot) {
  const d = (await query('SELECT d.*, v.battery_kwh FROM drives d JOIN vehicles v USING (vin) WHERE d.id=$1', [id])).rows[0];
  if (!d) return;
  const pts = (await query<PositionPoint>(
    'SELECT ts, lat, lon, speed_kmh, odometer_km, soc, energy_kwh, outside_temp FROM positions WHERE vin=$1 AND ts BETWEEN $2 AND $3 ORDER BY ts',
    [d.vin, d.started_at, endedAt],
  )).rows;
  // Krótkie "jazdy" (np. przestawienie auta na podjeździe) bez punktów usuwamy
  if (pts.length < 2) {
    // Bez zgody na lokalizację punktów nie ma: jazdę liczymy z licznika i energii na początku i końcu
    if (!(await locationAllowed(d.vin))) {
      const st = statsWithoutRoute(d, endedAt, s);
      if (!st) { await query('DELETE FROM drives WHERE id=$1', [id]); return; }
      await query(
        `UPDATE drives SET ended_at=$2, end_odometer=$3, end_soc=$4, end_energy_kwh=$5,
           distance_km=$6, energy_kwh=$7, wh_per_km=$8, avg_speed_kmh=$9, avg_outside_temp=$10 WHERE id=$1`,
        [id, endedAt, s.odometerKm, s.soc, s.energyKwh, st.distance_km, st.energy_kwh, st.wh_per_km, st.avg_speed_kmh, s.outsideTemp]);
      return;
    }
    await query('DELETE FROM drives WHERE id=$1', [id]);
    return;
  }
  const st = computeDriveStats(pts, d.battery_kwh);
  const places = await placesForVin(d.vin);
  const startPt = pts[0];
  const endPt = s.location ?? pts[pts.length - 1];
  const endLat = 'lat' in endPt ? endPt.lat : null;
  const endLon = 'lon' in endPt ? endPt.lon : null;
  await query(
    `UPDATE drives SET ended_at=$2, end_lat=$3, end_lon=$4, end_odometer=$5, end_soc=$6, end_energy_kwh=$7,
       distance_km=$8, energy_kwh=$9, wh_per_km=$10, avg_speed_kmh=$11, max_speed_kmh=$12, avg_outside_temp=$13, route_key=$14,
       start_lat=COALESCE(start_lat,$15), start_lon=COALESCE(start_lon,$16)
     WHERE id=$1`,
    [id, endedAt, endLat, endLon, s.odometerKm, s.soc, s.energyKwh,
      st.distance_km, st.energy_kwh, st.wh_per_km, st.avg_speed_kmh, st.max_speed_kmh, st.avg_outside_temp,
      endLat !== null && endLon !== null ? routeKey(places, { lat: d.start_lat ?? startPt.lat, lon: d.start_lon ?? startPt.lon }, { lat: endLat, lon: endLon }) : null,
      startPt.lat, startPt.lon],
  );
}

/** Statystyki jazdy bez punktów trasy (z licznika i energii). null = to nie była jazda (mniej niż 0,2 km). */
export function statsWithoutRoute(
  d: { started_at: Date; start_odometer: number | null; start_energy_kwh: number | null },
  endedAt: Date, s: Pick<Snapshot, 'odometerKm' | 'energyKwh'>,
) {
  if (d.start_odometer == null || s.odometerKm === null) return null;
  const distance = s.odometerKm - Number(d.start_odometer);
  if (!(distance >= 0.2)) return null;
  const energy = d.start_energy_kwh != null && s.energyKwh !== null ? Number(d.start_energy_kwh) - s.energyKwh : null;
  const hours = (endedAt.getTime() - new Date(d.started_at).getTime()) / 3_600_000;
  return {
    distance_km: distance,
    energy_kwh: energy !== null && energy >= 0 ? energy : null,
    wh_per_km: energy !== null && energy >= 0 ? (energy * 1000) / distance : null,
    avg_speed_kmh: plausibleAvgSpeed(distance, hours),
  };
}

export async function finalizeCharge(id: number, endedAt: Date, s: Snapshot, maxPower: number) {
  const ch = (await query('SELECT * FROM charges WHERE id=$1', [id])).rows[0];
  if (!ch) return;
  const batteryAdded = ch.start_energy_kwh != null && s.energyKwh !== null ? s.energyKwh - Number(ch.start_energy_kwh) : null;
  const energy = chargeGridEnergy(ch.start_counter_kwh, s.chargeEnergyKwh, batteryAdded);
  const lat = ch.lat ?? s.location?.lat, lon = ch.lon ?? s.location?.lon;
  const place = lat != null && lon != null ? findPlace(await placesForVin(ch.vin), lat, lon) : undefined;
  const fast = ch.fast_charger ?? s.fastCharger ?? false;
  const price = place?.price_per_kwh ?? (fast ? config.defaultFastPricePerKwh : config.defaultPricePerKwh);
  // Koszt wpisany ręcznie zostaje bez zmian
  await query(
    `UPDATE charges SET ended_at=$2, end_soc=$3, energy_added_kwh=$4, max_power_kw=$5,
       cost_pln=CASE WHEN cost_manual THEN cost_pln ELSE $6 END, lat=$7, lon=$8, end_energy_kwh=$9, end_range_km=$10 WHERE id=$1`,
    [id, endedAt, s.soc, energy, maxPower || null, energy !== null ? energy * price : null, lat ?? null, lon ?? null, s.energyKwh, s.rangeKm],
  );
}

/** Zapis stanu do bazy i powiadomienie przeglądarek – co 2 s, tylko gdy coś się zmieniło. */
async function flush() {
  const now = Date.now();
  for (const [vin, c] of vins) {
    // Próbka baterii z połączonego stanu (ostatnie znane wartości wszystkich pól), co najwyżej raz na 10 minut.
    // Pierwszą próbkę odkładamy o minutę, żeby zdążyły dotrzeć pola o dłuższych interwałach.
    if (c.batteryDirty) {
      if (c.lastBatteryAt === 0) c.lastBatteryAt = now - BATTERY_SAMPLE_INTERVAL_MS + 60_000;
      else if (now - c.lastBatteryAt >= BATTERY_SAMPLE_INTERVAL_MS) {
        c.lastBatteryAt = now;
        c.batteryDirty = false;
        await saveBatterySample(vin, new Date(now), c.state);
      }
    }
    if (!c.dirty) continue;
    // Krzywa ładowania: próbka połączonego stanu w trakcie sesji, gdy przyszły nowe dane
    if (c.chargeId !== null && now - c.lastChargeSampleAt >= CHARGE_SAMPLE_INTERVAL_MS) {
      c.lastChargeSampleAt = now;
      await saveChargeSample(vin, c.chargeId, new Date(now), c.state);
    }
    c.dirty = false;
    await query('UPDATE vehicle_state SET state=$2, online=$3, updated_at=now() WHERE vin=$1', [vin, c.state, c.online]);
    live.emit('state', { vin, state: c.state, online: c.online, driving: c.detector.driving, charging: c.detector.charging });
  }
}

/** Konto wstrzymane albo auto, którego już nie śledzimy: zamyka trwającą jazdę i ładowanie, zapisuje ostatni stan i przestaje śledzić auto. */
async function pauseVehicle(vin: string, c: VinCtx, now: Date) {
  const s = snapshot(c.state);
  if (c.driveId !== null) await finalizeDrive(c.driveId, now, s);
  if (c.chargeId !== null) await finalizeCharge(c.chargeId, now, s, c.chargeMaxPower);
  await setOnline(vin, c, false, now);
  await query('UPDATE vehicle_state SET state=$2, online=false, updated_at=now() WHERE vin=$1', [vin, c.state]);
  live.emit('state', { vin, state: c.state, online: false, driving: false, charging: false });
  forgetVehicles([vin]);
}

/** Od razu przestaje zapisywać dane auta (sprzedaż, zniknięcie z konta Tesli, odłączenie Tesli). */
export async function stopTracking(vin: string) {
  const c = vins.get(vin);
  if (c) await pauseVehicle(vin, c, new Date());
  else forgetVehicles([vin]);
}

export async function tick() {
  const now = new Date();
  for (const [vin, c] of vins) for (const ev of c.detector.tick(now)) await handleEvent(vin, c, ev);
  // Powiadomienia (błąd jednego auta nie zatrzymuje reszty)
  for (const [vin, c] of vins) {
    try {
      const v = (await query<{ name: string | null; user_id: number | null; paused: boolean | null }>(
        `SELECT v.name, v.user_id, u.paused OR NOT (${COLLECTING}) AS paused FROM vehicles v LEFT JOIN users u ON u.id = v.user_id WHERE v.vin=$1`, [vin])).rows[0];
      // Auto usunięte albo bez właściciela: przestajemy je śledzić
      if (!v?.user_id) { forgetVehicles([vin]); continue; }
      if (v.paused) { await pauseVehicle(vin, c, now); continue; }
      const name = v.name ?? (typeof c.state.VehicleName === 'string' ? c.state.VehicleName : 'Tesla');
      await checkAlerts(v.user_id, vin, c.state, c.detector.driving, name, now);
      await checkMailAlerts(v.user_id, vin, c.state, c.detector.driving, name, now);
    } catch (e) { console.error('powiadomienia', e); }
  }
  // Bez czekania: serwer pocztowy nie może wstrzymywać danych z aut
  sendQueuedMails().catch((e) => console.error('maile', e));
}

export function startIngest() {
  const client = mqtt.connect(config.mqttUrl, { clientId: `iskra-${process.pid}`, reconnectPeriod: 5000 });
  const base = config.mqttTopicBase;
  client.on('connect', () => {
    console.log('MQTT połączone');
    client.subscribe([`${base}/+/v/+`, `${base}/+/connectivity`], { qos: 1 });
  });
  client.on('error', (e) => console.error('MQTT', e.message));

  // Kolejka szeregowa, żeby zdarzenia jednego auta przetwarzać po kolei
  let chain: Promise<unknown> = Promise.resolve();
  client.on('message', (topic, payload) => {
    const t = parseTopic(topic, base);
    if (!t) return;
    // Statystyki: każdy sygnał telemetrii z auta (Tesla rozlicza je osobno)
    if (t.kind === 'v') countSignal(t.vin, t.field);
    const ts = new Date();
    chain = chain.then(async () => {
      let value: unknown;
      try { value = JSON.parse(payload.toString()); } catch { value = payload.toString(); }
      if (t.kind === 'v') await onField(t.vin, t.field!, value, ts);
      else {
        const c = await ctxFor(t.vin);
        const status = (value as { Status?: string })?.Status;
        if (c && status) await setOnline(t.vin, c, status.toUpperCase() === 'CONNECTED', ts);
      }
    }).catch((e) => console.error('ingest', e));
  });

  const flushTimer = setInterval(() => { chain = chain.then(flush).catch((e) => console.error('flush', e)); }, 2000);
  const tickTimer = setInterval(() => {
    chain = chain.then(tick).catch((e) => console.error('tick', e));
    flushSignals().catch((e) => console.error('statystyki telemetrii', e));
  }, 60_000);
  return async () => { clearInterval(flushTimer); clearInterval(tickTimer); await chain; await flushSignals().catch(() => {}); client.end(); };
}

export { pool };
