import type { FastifyInstance } from 'fastify';
import { query } from '../db.js';
import { live } from '../ingest.js';
import { downsample, findPlace, type Place } from '../lib/geo.js';
import { assertOwns, oneVin, scope } from '../lib/access.js';

const placesList = async (userId: number) => (await query<Place>('SELECT * FROM places WHERE user_id=$1', [userId])).rows;
import { segmentProfile, type PositionPoint } from '../lib/analysis.js';
import { snapshot, type VehicleState } from '../lib/telemetry.js';
import { keyStatus, syncVehicles, virtualKeyUrl } from '../lib/tesla.js';
import { configureTelemetry, telemetryReady, telemetryStatus } from '../lib/telemetryConfig.js';
import { config } from '../config.js';
import { paintName, refreshLook, teslaImageUrls } from '../lib/carImage.js';
import { getVehicleDetails } from '../lib/details.js';
import { analyzeIdle } from '../lib/idle.js';
import { avgPricePerKwh, avgWhPerKm } from '../lib/stats.js';
import { getFuel } from '../lib/settings.js';
import { chargeEfficiency, fuelCost, kmFromEnergy } from '../lib/costs.js';

const periodSql = (p?: string) => {
  const m = /^(\d{1,4})d$/.exec(p ?? '');
  return m ? `${m[1]} days` : '30 days';
};

export async function apiRoutes(app: FastifyInstance) {
  app.get('/api/vehicles', async (req) => {
    const r = await query(
      `SELECT v.*, s.state, s.online, s.updated_at FROM vehicles v LEFT JOIN vehicle_state s USING (vin)
       WHERE v.user_id=$1 ORDER BY v.created_at`, [req.user.id],
    );
    return r.rows.map(({ option_codes, vehicle_config, ...row }) => ({
      ...row,
      summary: snapshot(row.state ?? {}),
      // Wizualizacja z konfiguratora Tesli: adresy do wypróbowania po kolei (pusta lista = zdjęcie)
      tesla_images: teslaImageUrls({ vin: row.vin, option_codes, vehicle_config }),
      paint_name: paintName({ option_codes, vehicle_config }),
    }));
  });

  app.post('/api/vehicles/sync', async (req) => {
    const vehicles = await syncVehicles(req.user.id);
    // Wygląd nowych aut pobieramy w tle, żeby nie wydłużać odświeżania listy
    for (const v of vehicles) if (!v.taken) refreshLook(req.user.id, v.vin).catch((e) => console.warn('wygląd auta', v.vin, e.message));
    return { vehicles };
  });

  // Ponowne pobranie koloru, felg i wersji auta z Tesli (przycisk w Ustawieniach)
  app.post<{ Params: { vin: string } }>('/api/vehicles/:vin/look', async (req) => {
    assertOwns(req, req.params.vin);
    const online = (await query<{ online: boolean | null }>('SELECT online FROM vehicle_state WHERE vin=$1', [req.params.vin])).rows[0]?.online;
    return refreshLook(req.user.id, req.params.vin, !!online);
  });

  // Szczegóły auta: VIN, konfiguracja, gwarancja, serwis, bateria według Tesli, wyposażenie, statystyki z całego życia.
  // Dane z Tesli są w pamięci podręcznej; refresh=1 (przycisk „Odśwież”) pobiera je ponownie, z limitem częstotliwości.
  app.get<{ Params: { vin: string }; Querystring: { refresh?: string } }>('/api/vehicles/:vin/details', async (req) => {
    assertOwns(req, req.params.vin);
    return getVehicleDetails(req.user.id, req.params.vin, { force: req.query.refresh === '1' });
  });

  // Konfiguracja aut w Teslą: wirtualny klucz i telemetria (wywołania Fleet API tokenem użytkownika)
  app.get<{ Params: { vin: string } }>('/api/vehicles/:vin/setup', async (req) => {
    const vin = req.params.vin;
    assertOwns(req, vin);
    const [keys, telemetry] = await Promise.all([
      keyStatus(req.user.id, [vin]).catch(() => ({} as Record<string, boolean | null>)),
      telemetryStatus(req.user.id, vin).catch((e) => ({ error: String((e as Error).message ?? e) })),
    ]);
    const tel = 'error' in telemetry ? null : telemetry;
    return {
      vin,
      keyUrl: virtualKeyUrl(vin),
      keyPaired: keys[vin] ?? tel?.keyPaired ?? null,
      telemetryReady: telemetryReady(),
      telemetry: tel,
      error: 'error' in telemetry ? telemetry.error : null,
    };
  });
  app.post<{ Params: { vin: string } }>('/api/vehicles/:vin/telemetry', async (req) => {
    assertOwns(req, req.params.vin);
    const r = await configureTelemetry(req.user.id, [req.params.vin]);
    const skipped = r.response?.skipped_vehicles ?? {};
    const reasons = Object.entries(skipped).filter(([, v]) => v?.includes(req.params.vin)).map(([k]) => k);
    return { ok: (r.response?.updated_vehicles ?? 0) > 0, skipped: reasons };
  });

  app.patch<{ Params: { vin: string }; Body: { name?: string; battery_kwh?: number; look?: string; tesla_image?: boolean } }>('/api/vehicles/:vin', async (req) => {
    assertOwns(req, req.params.vin);
    const { name, battery_kwh, look, tesla_image } = req.body ?? {};
    await query('UPDATE vehicles SET name=COALESCE($2,name), battery_kwh=COALESCE($3,battery_kwh) WHERE vin=$1', [req.params.vin, name?.trim() || null, battery_kwh ?? null]);
    // Puste = zdjęcie dobierane automatycznie po modelu i roczniku
    if (look !== undefined) await query('UPDATE vehicles SET look=$2 WHERE vin=$1', [req.params.vin, ['m3', 'my', 'myj'].includes(look) ? look : null]);
    // Wizualizacja z konfiguratora Tesli albo zdjęcie
    if (typeof tesla_image === 'boolean') await query('UPDATE vehicles SET tesla_image=$2 WHERE vin=$1', [req.params.vin, tesla_image]);
    return { ok: true };
  });

  // Stan na żywo (Server-Sent Events)
  app.get('/api/live', (req, reply) => {
    reply.raw.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive', 'x-accel-buffering': 'no' });
    const send = (data: unknown) => reply.raw.write(`data: ${JSON.stringify(data)}\n\n`);
    // Tylko auta zalogowanego użytkownika
    const mine = new Set(req.vins);
    const onState = (e: { vin: string; state: Record<string, unknown> }) => { if (mine.has(e.vin)) send({ ...e, summary: snapshot(e.state) }); };
    live.on('state', onState);
    const ping = setInterval(() => reply.raw.write(': ping\n\n'), 25_000);
    req.raw.on('close', () => { live.off('state', onState); clearInterval(ping); });
  });

  app.get<{ Querystring: { vin?: string; limit?: string; before?: string; route_key?: string; min_km?: string; max_km?: string; from?: string; to?: string; place?: string; sort?: string } }>('/api/drives', async (req) => {
    const { vin, route_key } = req.query;
    const vins = scope(req, vin);
    const limit = Math.min(Number(req.query.limit ?? 50) || 50, 500);
    const numOrNull = (v?: string) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
    const dateOrNull = (v?: string) => (v && !Number.isNaN(Date.parse(v)) ? v : null);
    // Sortowanie z białej listy (wstawiane do SQL)
    const order = ({ distance: 'distance_km DESC NULLS LAST', wh: 'wh_per_km ASC NULLS LAST', speed: 'max_speed_kmh DESC NULLS LAST' } as Record<string, string>)[req.query.sort ?? ''] ?? 'started_at DESC';
    const r = await query(
      `SELECT * FROM (
         SELECT d.*, EXTRACT(EPOCH FROM (d.ended_at - d.started_at))/60 AS duration_min,
                ps.name AS start_place, pe.name AS end_place
         FROM drives d
         LEFT JOIN LATERAL (SELECT name FROM places p WHERE p.user_id=$10 AND d.start_lat IS NOT NULL
           AND 6371000*2*asin(sqrt(power(sin(radians(p.lat-d.start_lat)/2),2)+cos(radians(d.start_lat))*cos(radians(p.lat))*power(sin(radians(p.lon-d.start_lon)/2),2))) <= p.radius_m LIMIT 1) ps ON true
         LEFT JOIN LATERAL (SELECT name FROM places p WHERE p.user_id=$10 AND d.end_lat IS NOT NULL
           AND 6371000*2*asin(sqrt(power(sin(radians(p.lat-d.end_lat)/2),2)+cos(radians(d.end_lat))*cos(radians(p.lat))*power(sin(radians(p.lon-d.end_lon)/2),2))) <= p.radius_m LIMIT 1) pe ON true
         WHERE d.vin = ANY($1::text[]) AND ($2::timestamptz IS NULL OR d.started_at < $2)
           AND ($4::text IS NULL OR d.route_key=$4)
           AND ($5::real IS NULL OR d.distance_km >= $5) AND ($6::real IS NULL OR d.distance_km <= $6)
           AND ($7::timestamptz IS NULL OR d.started_at >= $7) AND ($8::timestamptz IS NULL OR d.started_at < $8)
       ) x
       WHERE ($9::text IS NULL OR x.start_place ILIKE '%' || $9 || '%' OR x.end_place ILIKE '%' || $9 || '%')
       ORDER BY ${order} LIMIT $3`,
      [vins, req.query.before ?? null, limit, route_key ?? null,
        numOrNull(req.query.min_km), numOrNull(req.query.max_km), dateOrNull(req.query.from), dateOrNull(req.query.to),
        req.query.place?.trim() ? req.query.place.trim() : null, req.user.id],
    );
    // Koszt prądu (średnia cena z ładowań) i ile kosztowałoby paliwo
    const [price, fuel] = await Promise.all([avgPricePerKwh(vins), getFuel(req.user.id)]);
    return r.rows.map((d) => ({
      ...d,
      cost_pln: d.energy_kwh !== null ? Number(d.energy_kwh) * price : null,
      fuel_cost_pln: fuelCost(d.distance_km, fuel),
    }));
  });

  app.get<{ Params: { id: string } }>('/api/drives/:id', async (req, reply) => {
    const d = (await query('SELECT *, EXTRACT(EPOCH FROM (ended_at - started_at))/60 AS duration_min FROM drives WHERE id=$1', [req.params.id])).rows[0];
    if (!d || !req.vins.includes(d.vin)) return reply.code(404).send({ error: 'Nie ma takiej jazdy' });
    const pts = (await query<PositionPoint>(
      `SELECT ts, lat, lon, speed_kmh, odometer_km, soc, energy_kwh, outside_temp FROM positions
       WHERE vin=$1 AND ts BETWEEN $2 AND COALESCE($3, now()) ORDER BY ts`,
      [d.vin, d.started_at, d.ended_at],
    )).rows;
    // Porównanie z innymi przejazdami tą samą trasą
    const same = d.route_key ? (await query(
      `SELECT count(*)::int AS n, avg(wh_per_km) AS avg_wh_per_km, avg(EXTRACT(EPOCH FROM (ended_at-started_at))/60) AS avg_duration_min,
              min(wh_per_km) AS best_wh_per_km
       FROM drives WHERE route_key=$1 AND id<>$2 AND ended_at IS NOT NULL AND vin = ANY($3::text[])`, [d.route_key, d.id, req.vins])).rows[0] : null;
    const [price, fuel] = await Promise.all([avgPricePerKwh([d.vin]), getFuel(req.user.id)]);
    const electricity = d.energy_kwh !== null ? Number(d.energy_kwh) * price : null;
    const fuelPln = fuelCost(d.distance_km, fuel);
    const costs = { price_per_kwh: price, electricity_pln: electricity, fuel_pln: fuelPln, saved_pln: electricity !== null && fuelPln !== null ? fuelPln - electricity : null, fuel };
    return { drive: d, points: downsample(pts, 1500), segments: segmentProfile(pts, 1), sameRoute: same, costs };
  });

  app.get<{ Querystring: { vin?: string; limit?: string } }>('/api/charges', async (req) => {
    const limit = Math.min(Number(req.query.limit ?? 50) || 50, 500);
    const vins = scope(req, req.query.vin);
    const r = await query(
      `SELECT c.*, EXTRACT(EPOCH FROM (c.ended_at - c.started_at))/60 AS duration_min,
              (SELECT name FROM places p WHERE p.user_id=$3 AND c.lat IS NOT NULL AND
                6371000*2*asin(sqrt(power(sin(radians(p.lat-c.lat)/2),2)+cos(radians(c.lat))*cos(radians(p.lat))*power(sin(radians(p.lon-c.lon)/2),2))) <= p.radius_m LIMIT 1) AS place,
              -- Starsze ładowania nie mają energii baterii na starcie/końcu: bierzemy najbliższe próbki baterii
              coalesce(c.start_energy_kwh, (SELECT b.energy_kwh FROM battery_samples b WHERE b.vin=c.vin AND b.energy_kwh IS NOT NULL
                 AND b.ts BETWEEN c.started_at - interval '30 minutes' AND c.started_at + interval '2 minutes' ORDER BY b.ts DESC LIMIT 1)) AS e_start,
              coalesce(c.end_energy_kwh, (SELECT b.energy_kwh FROM battery_samples b WHERE b.vin=c.vin AND b.energy_kwh IS NOT NULL
                 AND b.ts BETWEEN c.ended_at - interval '2 minutes' AND c.ended_at + interval '30 minutes' ORDER BY b.ts LIMIT 1)) AS e_end
       FROM charges c WHERE vin = ANY($1::text[]) ORDER BY started_at DESC LIMIT $2`,
      [vins, limit, req.user.id],
    );
    const [wh, fuel] = await Promise.all([avgWhPerKm(vins), getFuel(req.user.id)]);
    return r.rows.map(({ e_start, e_end, ...c }) => {
      const battery = e_start !== null && e_end !== null && c.ended_at ? Number(e_end) - Number(e_start) : null;
      const eff = chargeEfficiency(c.energy_added_kwh, battery);
      const rangeAdded = c.start_range_km !== null && c.end_range_km !== null ? Number(c.end_range_km) - Number(c.start_range_km) : null;
      // Ile kilometrów da ta energia przy średnim zużyciu i ile kosztowałoby tyle km na paliwie
      const km = kmFromEnergy(eff !== null ? battery : c.energy_added_kwh, wh);
      return {
        ...c,
        battery_added_kwh: eff !== null ? battery : null,
        efficiency_pct: eff,
        range_added_km: rangeAdded !== null && rangeAdded > 0 ? rangeAdded : null,
        km_equivalent: km,
        fuel_cost_pln: fuelCost(km, fuel),
      };
    });
  });

  // Ręczna zmiana kosztu ładowania: kwota albo cena za kWh; oba puste = powrót do automatycznego
  app.patch<{ Params: { id: string }; Body: { cost_pln?: number | null; price_per_kwh?: number | null } }>('/api/charges/:id', async (req, reply) => {
    const ch = (await query('SELECT * FROM charges WHERE id=$1', [req.params.id])).rows[0];
    if (!ch || !req.vins.includes(ch.vin)) return reply.code(404).send({ error: 'Nie ma takiego ładowania' });
    const { cost_pln, price_per_kwh } = req.body ?? {};
    const valid = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 100_000;
    if (valid(cost_pln)) {
      await query('UPDATE charges SET cost_pln=$2, cost_manual=true WHERE id=$1', [ch.id, cost_pln]);
    } else if (valid(price_per_kwh)) {
      if (ch.energy_added_kwh === null) return reply.code(400).send({ error: 'To ładowanie nie ma zapisanej energii, podaj kwotę' });
      await query('UPDATE charges SET cost_pln=$2, cost_manual=true WHERE id=$1', [ch.id, Number(ch.energy_added_kwh) * Number(price_per_kwh)]);
    } else if (cost_pln === null && (price_per_kwh === null || price_per_kwh === undefined)) {
      // Przywróć koszt liczony z ceny miejsca / domyślnej
      const place = ch.lat !== null ? findPlace(await placesList(req.user.id), ch.lat, ch.lon) : undefined;
      const price = place?.price_per_kwh ?? (ch.fast_charger ? config.defaultFastPricePerKwh : config.defaultPricePerKwh);
      await query('UPDATE charges SET cost_pln=$2, cost_manual=false WHERE id=$1', [ch.id, ch.energy_added_kwh !== null ? Number(ch.energy_added_kwh) * price : null]);
    } else return reply.code(400).send({ error: 'Podaj kwotę w zł albo cenę za kWh' });
    return (await query('SELECT * FROM charges WHERE id=$1', [ch.id])).rows[0];
  });

  app.get<{ Querystring: { vin?: string; period?: string } }>('/api/stats/summary', async (req) => {
    const p = periodSql(req.query.period);
    const vin = scope(req, req.query.vin);
    const drives = (await query(
      `SELECT count(*)::int AS drives, coalesce(sum(distance_km),0) AS distance_km, coalesce(sum(energy_kwh),0) AS energy_kwh,
              sum(energy_kwh)*1000/nullif(sum(distance_km),0) AS wh_per_km,
              coalesce(sum(EXTRACT(EPOCH FROM (ended_at-started_at))/3600),0) AS hours
       FROM drives WHERE ended_at IS NOT NULL AND started_at > now() - $1::interval AND vin = ANY($2::text[])`, [p, vin])).rows[0];
    const charges = (await query(
      `SELECT count(*)::int AS charges, coalesce(sum(energy_added_kwh),0) AS energy_added_kwh, coalesce(sum(cost_pln),0) AS cost_pln
       FROM charges WHERE ended_at IS NOT NULL AND started_at > now() - $1::interval AND vin = ANY($2::text[])`, [p, vin])).rows[0];
    const perDay = (await query(
      `SELECT date_trunc('day', started_at) AS day, sum(distance_km) AS distance_km, sum(energy_kwh)*1000/nullif(sum(distance_km),0) AS wh_per_km
       FROM drives WHERE ended_at IS NOT NULL AND started_at > now() - $1::interval AND vin = ANY($2::text[])
       GROUP BY 1 ORDER BY 1`, [p, vin])).rows;
    const costPerKm = Number(drives.distance_km) > 0 ? Number(charges.cost_pln) / Number(drives.distance_km) : null;
    const fuel = await getFuel(req.user.id);
    const fuelPln = fuelCost(drives.distance_km, fuel);
    return {
      period: p, ...drives, ...charges, cost_per_100km_pln: costPerKm === null ? null : costPerKm * 100, perDay,
      cost_per_km_pln: costPerKm, fuel_cost_pln: fuelPln, fuel_per_100km_pln: fuelCost(100, fuel),
      saved_pln: fuelPln !== null ? fuelPln - Number(charges.cost_pln) : null,
    };
  });

  // Analiza: jak prędkość i temperatura wpływają na zużycie
  app.get<{ Querystring: { vin?: string; period?: string } }>('/api/stats/efficiency', async (req) => {
    const p = periodSql(req.query.period ?? '365d');
    const vin = scope(req, req.query.vin);
    const bySpeed = (await query(
      `SELECT (floor(avg_speed_kmh/10)*10)::int AS bucket, count(*)::int AS drives, sum(distance_km) AS distance_km,
              sum(energy_kwh)*1000/nullif(sum(distance_km),0) AS wh_per_km
       FROM drives WHERE wh_per_km IS NOT NULL AND distance_km > 1 AND started_at > now() - $1::interval AND vin = ANY($2::text[])
       GROUP BY 1 ORDER BY 1`, [p, vin])).rows;
    const byTemp = (await query(
      `SELECT (floor(avg_outside_temp/5)*5)::int AS bucket, count(*)::int AS drives, sum(distance_km) AS distance_km,
              sum(energy_kwh)*1000/nullif(sum(distance_km),0) AS wh_per_km
       FROM drives WHERE wh_per_km IS NOT NULL AND avg_outside_temp IS NOT NULL AND distance_km > 1 AND started_at > now() - $1::interval AND vin = ANY($2::text[])
       GROUP BY 1 ORDER BY 1`, [p, vin])).rows;
    return { bySpeed, byTemp };
  });

  // Zestawienie miesięczne (miesiące liczone w czasie polskim)
  app.get<{ Querystring: { vin?: string; months?: string } }>('/api/stats/monthly', async (req) => {
    const months = Math.min(Math.max(Number(req.query.months ?? 24) || 24, 1), 120);
    const vin = scope(req, req.query.vin);
    const r = await query(
      `WITH d AS (
         SELECT date_trunc('month', started_at AT TIME ZONE 'Europe/Warsaw') AS month,
                count(*)::int AS drives,
                sum(distance_km) AS distance_km,
                sum(EXTRACT(EPOCH FROM (ended_at - started_at)))/3600 AS hours,
                sum(energy_kwh) AS energy_kwh,
                sum(energy_kwh)*1000/nullif(sum(distance_km),0) AS wh_per_km,
                max(distance_km) AS longest_km,
                max(max_speed_kmh) AS max_speed_kmh,
                avg(avg_outside_temp) AS avg_outside_temp,
                count(DISTINCT (started_at AT TIME ZONE 'Europe/Warsaw')::date)::int AS driving_days
         FROM drives
         WHERE ended_at IS NOT NULL AND vin = ANY($1::text[])
           AND started_at > date_trunc('month', now() AT TIME ZONE 'Europe/Warsaw') - make_interval(months => $2 - 1)
         GROUP BY 1),
       c AS (
         SELECT date_trunc('month', started_at AT TIME ZONE 'Europe/Warsaw') AS month,
                count(*)::int AS charges, sum(energy_added_kwh) AS energy_added_kwh, sum(cost_pln) AS cost_pln,
                sum(energy_added_kwh) FILTER (WHERE fast_charger) AS dc_kwh
         FROM charges
         WHERE ended_at IS NOT NULL AND vin = ANY($1::text[])
           AND started_at > date_trunc('month', now() AT TIME ZONE 'Europe/Warsaw') - make_interval(months => $2 - 1)
         GROUP BY 1),
       o AS (
         -- Kilometry wg licznika (obejmują też jazdy, których nie zarejestrowano)
         SELECT date_trunc('month', ts AT TIME ZONE 'Europe/Warsaw') AS month, max(odometer_km) - min(odometer_km) AS odometer_km
         FROM positions
         WHERE odometer_km IS NOT NULL AND vin = ANY($1::text[])
           AND ts > date_trunc('month', now() AT TIME ZONE 'Europe/Warsaw') - make_interval(months => $2 - 1)
         GROUP BY 1)
       SELECT to_char(m.month, 'YYYY-MM') AS month,
              coalesce(d.drives,0) AS drives, coalesce(d.distance_km,0) AS distance_km, o.odometer_km,
              d.hours, d.energy_kwh, d.wh_per_km, d.distance_km/nullif(d.hours,0) AS avg_speed_kmh,
              d.longest_km, d.max_speed_kmh, d.avg_outside_temp, coalesce(d.driving_days,0) AS driving_days,
              coalesce(c.charges,0) AS charges, c.energy_added_kwh, c.dc_kwh, c.cost_pln,
              c.cost_pln*100/nullif(d.distance_km,0) AS cost_per_100km_pln
       FROM (SELECT month FROM d UNION SELECT month FROM c UNION SELECT month FROM o) m
       LEFT JOIN d USING (month) LEFT JOIN c USING (month) LEFT JOIN o USING (month)
       ORDER BY m.month DESC`,
      [vin, months],
    );
    const fuel = await getFuel(req.user.id);
    return r.rows.map((row) => {
      const km = row.odometer_km !== null && Number(row.odometer_km) > Number(row.distance_km) ? row.odometer_km : row.distance_km;
      const f = fuelCost(km, fuel);
      return { ...row, fuel_cost_pln: f, saved_pln: f !== null && row.cost_pln !== null ? f - Number(row.cost_pln) : null };
    });
  });

  // Najczęstsze trasy (ten sam start i cel) z porównaniem przejazdów
  // Postoje: sen auta i ubytek baterii na postoju (drenaż), dla jednego auta
  app.get<{ Querystring: { vin?: string; days?: string } }>('/api/stats/idle', async (req, reply) => {
    const days = Math.min(Math.max(Number(req.query.days ?? 30) || 30, 1), 365);
    const v = (await query<{ vin: string; battery_kwh: number | null; state: Record<string, unknown> | null }>(
      `SELECT v.vin, v.battery_kwh, s.state FROM vehicles v LEFT JOIN vehicle_state s USING (vin)
       WHERE v.vin = $1 LIMIT 1`, [oneVin(req, req.query.vin)])).rows[0];
    if (!v) return reply.code(404).send({ error: 'Nie znaleziono auta' });
    const to = new Date();
    const from = new Date(to.getTime() - days * 86_400_000);
    // Aktywności z marginesem, żeby znać koniec jazdy sprzed początku okna
    const acts = (await query<{ start: Date; end: Date; soc_start: number | null; soc_end: number | null }>(
      `SELECT started_at AS start, coalesce(ended_at, now()) AS end, start_soc AS soc_start, end_soc AS soc_end
         FROM drives WHERE vin=$1 AND coalesce(ended_at, now()) > $2::timestamptz - interval '14 days'
       UNION ALL
       SELECT started_at, coalesce(ended_at, now()), start_soc, end_soc
         FROM charges WHERE vin=$1 AND coalesce(ended_at, now()) > $2::timestamptz - interval '14 days'`,
      [v.vin, from])).rows;
    const events = (await query<{ ts: Date; online: boolean }>(
      `(SELECT ts, online FROM connectivity_events WHERE vin=$1 AND ts < $2 ORDER BY ts DESC LIMIT 1)
       UNION ALL SELECT ts, online FROM connectivity_events WHERE vin=$1 AND ts >= $2`, [v.vin, from])).rows;
    const eff = (await query<{ wh: number | null }>(
      `SELECT sum(energy_kwh)*1000/nullif(sum(distance_km),0) AS wh FROM drives
       WHERE vin=$1 AND ended_at > now() - interval '90 days' AND energy_kwh > 0`, [v.vin])).rows[0]?.wh ?? null;
    const current = v.state ? snapshot(v.state as VehicleState) : null;
    const r = analyzeIdle({
      activities: acts.map((a) => ({ start: a.start, end: a.end, socStart: a.soc_start, socEnd: a.soc_end })),
      events, from, to, currentSoc: current?.soc ?? null, batteryKwh: v.battery_kwh, whPerKm: eff,
    });
    return { vin: v.vin, windowDays: days, whPerKm: eff, summary: r.summary, days: r.days, periods: r.periods.slice(0, 30) };
  });

  app.get<{ Querystring: { vin?: string } }>('/api/routes', async (req) => {
    const r = await query(
      `SELECT route_key, count(*)::int AS drives,
              avg(distance_km) AS avg_distance_km,
              avg(EXTRACT(EPOCH FROM (ended_at-started_at))/60) AS avg_duration_min,
              min(EXTRACT(EPOCH FROM (ended_at-started_at))/60) AS best_duration_min,
              sum(energy_kwh)*1000/nullif(sum(distance_km),0) AS avg_wh_per_km,
              min(wh_per_km) AS best_wh_per_km, max(wh_per_km) AS worst_wh_per_km,
              max(started_at) AS last_drive,
              (array_agg(start_lat ORDER BY started_at DESC))[1] AS start_lat, (array_agg(start_lon ORDER BY started_at DESC))[1] AS start_lon,
              (array_agg(end_lat ORDER BY started_at DESC))[1] AS end_lat, (array_agg(end_lon ORDER BY started_at DESC))[1] AS end_lon
       FROM drives WHERE route_key IS NOT NULL AND ended_at IS NOT NULL AND vin = ANY($1::text[])
       GROUP BY route_key HAVING count(*) >= 2 ORDER BY count(*) DESC LIMIT 30`,
      [scope(req, req.query.vin)],
    );
    const places = (await query('SELECT id, name FROM places WHERE user_id=$1', [req.user.id])).rows as { id: number; name: string }[];
    const label = (k: string) => {
      const m = /^place:(\d+)$/.exec(k);
      return m ? places.find((p) => p.id === Number(m[1]))?.name ?? null : null;
    };
    return r.rows.map((row) => {
      const [a, b] = String(row.route_key).split('>');
      return { ...row, start_place: label(a), end_place: label(b) };
    });
  });

  // Miejsca (dom, praca) z ceną prądu
  app.get('/api/places', async (req) => (await query('SELECT * FROM places WHERE user_id=$1 ORDER BY name', [req.user.id])).rows);
  app.post<{ Body: { name: string; lat: number; lon: number; radius_m?: number; price_per_kwh?: number | null } }>('/api/places', async (req, reply) => {
    const b = req.body;
    const name = typeof b?.name === 'string' ? b.name.trim() : '';
    const num = (v: unknown, min: number, max: number) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
    if (!name || name.length > 80 || !num(b.lat, -90, 90) || !num(b.lon, -180, 180)) return reply.code(400).send({ error: 'Podaj nazwę (do 80 znaków) i poprawne współrzędne' });
    if (b.radius_m != null && !num(b.radius_m, 10, 10_000)) return reply.code(400).send({ error: 'Promień miejsca: od 10 do 10 000 m' });
    if (b.price_per_kwh != null && !num(b.price_per_kwh, 0, 100)) return reply.code(400).send({ error: 'Cena prądu: od 0 do 100 zł/kWh' });
    const r = await query('INSERT INTO places (name, lat, lon, radius_m, price_per_kwh, user_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
      [name, b.lat, b.lon, b.radius_m ?? 150, b.price_per_kwh ?? null, req.user.id]);
    return r.rows[0];
  });
  app.delete<{ Params: { id: string } }>('/api/places/:id', async (req) => {
    await query('DELETE FROM places WHERE id=$1 AND user_id=$2', [req.params.id, req.user.id]);
    return { ok: true };
  });

  app.get('/api/config', async () => ({
    defaultPricePerKwh: config.defaultPricePerKwh,
    defaultFastPricePerKwh: config.defaultFastPricePerKwh,
    telemetryHostname: config.telemetry.hostname,
  }));
}
