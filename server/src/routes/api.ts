import type { FastifyInstance } from 'fastify';
import { query } from '../db.js';
import { live } from '../ingest.js';
import { downsample, findPlace, type Place } from '../lib/geo.js';
import { assertOwns, HttpError, oneVin, scope } from '../lib/access.js';
import { RateLimiter } from '../lib/rateLimit.js';
import { currentUser } from '../lib/session.js';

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
import { fuelPricer } from '../lib/fuelPrices.js';
import { chargeEfficiency, kmFromEnergy } from '../lib/costs.js';
import { applyTeslaCosts, COST_SOURCE_SQL } from '../lib/superchargers.js';
import { monthlyStats } from '../lib/monthly.js';
import { isPeriod, periodBounds, resolvePeriod, warsawToday } from '../lib/period.js';
import { bucketFor } from '../lib/chargeSeries.js';
import { groupIdleByMonth } from '../lib/idle.js';
import { driveSeries } from '../lib/driveSeries.js';
import { driveHeatmap } from '../lib/heatmap.js';
import { efficiencyReport } from '../lib/efficiency.js';

const periodSql = (p?: string) => {
  const m = /^(\d{1,4})d$/.exec(p ?? '');
  return m ? `${m[1]} days` : '30 days';
};

export async function apiRoutes(app: FastifyInstance) {
  // Te trasy przy każdym wywołaniu pytają Teslę (płatne, a limit kosztów jest wspólny dla wszystkich kont)
  const teslaCalls = new RateLimiter(60, 3600_000);
  const teslaLimit = (userId: number) => {
    if (!teslaCalls.hit(String(userId)).ok) throw new HttpError(429, 'Za dużo zapytań do Tesli w ciągu godziny. Spróbuj później');
  };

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
    teslaLimit(req.user.id);
    const vehicles = await syncVehicles(req.user.id);
    // Wygląd nowych aut pobieramy w tle, żeby nie wydłużać odświeżania listy
    for (const v of vehicles) if (!v.taken) refreshLook(req.user.id, v.vin).catch((e) => console.warn('wygląd auta', v.vin, e.message));
    return { vehicles };
  });

  // Ponowne pobranie koloru, felg i wersji auta z Tesli (przycisk w Ustawieniach)
  app.post<{ Params: { vin: string } }>('/api/vehicles/:vin/look', async (req) => {
    assertOwns(req, req.params.vin);
    teslaLimit(req.user.id);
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
    teslaLimit(req.user.id);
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
    teslaLimit(req.user.id);
    const r = await configureTelemetry(req.user.id, [req.params.vin]);
    const skipped = r.response?.skipped_vehicles ?? {};
    const reasons = Object.entries(skipped).filter(([, v]) => v?.includes(req.params.vin)).map(([k]) => k);
    return { ok: (r.response?.updated_vehicles ?? 0) > 0, skipped: reasons };
  });

  app.patch<{ Params: { vin: string }; Body: { name?: string; battery_kwh?: number; look?: string; tesla_image?: boolean } }>('/api/vehicles/:vin', async (req) => {
    assertOwns(req, req.params.vin);
    const { name, battery_kwh, look, tesla_image } = req.body ?? {};
    if (name != null && (typeof name !== 'string' || name.length > 80)) throw new HttpError(400, 'Nazwa auta może mieć najwyżej 80 znaków');
    if (battery_kwh != null && !(typeof battery_kwh === 'number' && battery_kwh > 0 && battery_kwh <= 300)) throw new HttpError(400, 'Pojemność baterii: od 0 do 300 kWh');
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
    // Przy każdym pingu sprawdzamy sesję jeszcze raz: wylogowanie, zmiana hasła i blokada konta zamykają też otwarty podgląd
    const ping = setInterval(() => {
      currentUser(req).then((u) => { if (u) reply.raw.write(': ping\n\n'); else reply.raw.end(); }).catch((e) => req.log.warn(e));
    }, 25_000);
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
       WHERE ($9::text IS NULL OR x.start_place ILIKE '%' || $9 || '%' OR x.end_place ILIKE '%' || $9 || '%'
         OR x.start_address ILIKE '%' || $9 || '%' OR x.end_address ILIKE '%' || $9 || '%')
       ORDER BY ${order} LIMIT $3`,
      [vins, req.query.before ?? null, limit, route_key ?? null,
        numOrNull(req.query.min_km), numOrNull(req.query.max_km), dateOrNull(req.query.from), dateOrNull(req.query.to),
        req.query.place?.trim() ? req.query.place.trim() : null, req.user.id],
    );
    // Koszt prądu (średnia cena z ładowań) i ile kosztowałoby paliwo
    const [price, fuel] = await Promise.all([avgPricePerKwh(vins), fuelPricer(req.user.id)]);
    return r.rows.map((d) => ({
      ...d,
      cost_pln: d.energy_kwh !== null ? Number(d.energy_kwh) * price : null,
      // Cena paliwa z miesiąca jazdy
      fuel_cost_pln: fuel.cost(d.distance_km, d.started_at),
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
    const [price, pricer] = await Promise.all([avgPricePerKwh([d.vin]), fuelPricer(req.user.id)]);
    const electricity = d.energy_kwh !== null ? Number(d.energy_kwh) * price : null;
    const fuelPln = pricer.cost(d.distance_km, d.started_at);
    const fuel = pricer.at(d.started_at);
    const costs = { price_per_kwh: price, electricity_pln: electricity, fuel_pln: fuelPln, saved_pln: electricity !== null && fuelPln !== null ? fuelPln - electricity : null, fuel };
    return { drive: d, points: downsample(pts, 1500), segments: segmentProfile(pts, 1), sameRoute: same, costs };
  });

  app.get<{ Querystring: { vin?: string; limit?: string; days?: string; period?: string } }>('/api/charges', async (req) => {
    const limit = Math.min(Number(req.query.limit ?? 50) || 50, 500);
    const vins = scope(req, req.query.vin);
    // Opcjonalny filtr okresu (jak w podsumowaniu): ostatnie N dni albo okres kalendarzowy
    const range = req.query.period || req.query.days
      ? await resolvePeriod(req.query.period, Math.min(Math.max(Number(req.query.days ?? 30) || 30, 1), 3650)) : null;
    const r = await query(
      `SELECT c.*, EXTRACT(EPOCH FROM (c.ended_at - c.started_at))/60 AS duration_min, ${COST_SOURCE_SQL} AS cost_source,
              (SELECT name FROM places p WHERE p.user_id=$3 AND c.lat IS NOT NULL AND
                6371000*2*asin(sqrt(power(sin(radians(p.lat-c.lat)/2),2)+cos(radians(c.lat))*cos(radians(p.lat))*power(sin(radians(p.lon-c.lon)/2),2))) <= p.radius_m LIMIT 1) AS place,
              -- Starsze ładowania nie mają energii baterii na starcie/końcu: bierzemy najbliższe próbki baterii
              coalesce(c.start_energy_kwh, (SELECT b.energy_kwh FROM battery_samples b WHERE b.vin=c.vin AND b.energy_kwh IS NOT NULL
                 AND b.ts BETWEEN c.started_at - interval '30 minutes' AND c.started_at + interval '2 minutes' ORDER BY b.ts DESC LIMIT 1)) AS e_start,
              coalesce(c.end_energy_kwh, (SELECT b.energy_kwh FROM battery_samples b WHERE b.vin=c.vin AND b.energy_kwh IS NOT NULL
                 AND b.ts BETWEEN c.ended_at - interval '2 minutes' AND c.ended_at + interval '30 minutes' ORDER BY b.ts LIMIT 1)) AS e_end
       FROM charges c WHERE vin = ANY($1::text[])
         AND ($4::timestamptz IS NULL OR c.started_at >= $4) AND ($5::timestamptz IS NULL OR c.started_at < $5)
       ORDER BY started_at DESC LIMIT $2`,
      [vins, limit, req.user.id, range?.from ?? null, range?.to ?? null],
    );
    const [wh, fuel] = await Promise.all([avgWhPerKm(vins), fuelPricer(req.user.id)]);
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
        fuel_cost_pln: fuel.cost(km, c.started_at),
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
      // Przywróć koszt automatyczny: z rachunku Tesli, a bez niego z ceny miejsca / domyślnej
      const place = ch.lat !== null ? findPlace(await placesList(req.user.id), ch.lat, ch.lon) : undefined;
      const price = place?.price_per_kwh ?? (ch.fast_charger ? config.defaultFastPricePerKwh : config.defaultPricePerKwh);
      await query('UPDATE charges SET cost_pln=$2, cost_manual=false WHERE id=$1', [ch.id, ch.energy_added_kwh !== null ? Number(ch.energy_added_kwh) * price : null]);
      await applyTeslaCosts({ chargeId: ch.id });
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
    // Paliwo liczone po cenach z miesięcy, w których były jazdy
    const [fuel, byMonth] = await Promise.all([fuelPricer(req.user.id), query<{ month: string; km: number }>(
      `SELECT to_char(started_at AT TIME ZONE 'Europe/Warsaw', 'YYYY-MM') AS month, sum(distance_km) AS km
       FROM drives WHERE ended_at IS NOT NULL AND started_at > now() - $1::interval AND vin = ANY($2::text[]) GROUP BY 1`, [p, vin])]);
    const fuelPln = fuel.costByMonth(byMonth.rows);
    return {
      period: p, ...drives, ...charges, cost_per_100km_pln: costPerKm === null ? null : costPerKm * 100, perDay,
      cost_per_km_pln: costPerKm, fuel_cost_pln: fuelPln, fuel_per_100km_pln: fuel.cost(100, new Date()),
      saved_pln: fuelPln !== null ? fuelPln - Number(charges.cost_pln) : null,
    };
  });

  // Analiza → Trasy: przejechane km i koszt jazdy dzień po dniu albo miesiąc po miesiącu
  app.get<{ Querystring: { vin?: string; days?: string; period?: string } }>('/api/drives/series', async (req) => {
    const days = Math.min(Math.max(Number(req.query.days ?? 30) || 30, 1), 3650);
    return driveSeries(req.user.id, scope(req, req.query.vin), await resolvePeriod(req.query.period, days));
  });

  // Analiza → Jazdy: mapa „Gdzie jeździsz” (ślady wszystkich jazd z okresu)
  app.get<{ Querystring: { vin?: string; days?: string; period?: string } }>('/api/drives/heatmap', async (req) => {
    const days = Math.min(Math.max(Number(req.query.days ?? 30) || 30, 1), 3650);
    return driveHeatmap(scope(req, req.query.vin), await resolvePeriod(req.query.period, days));
  });

  // Analiza → Zużycie: liczniki, przebieg zużycia w okresie, zużycie według prędkości i temperatury
  app.get<{ Querystring: { vin?: string; days?: string; period?: string } }>('/api/stats/consumption', async (req) => {
    const days = Math.min(Math.max(Number(req.query.days ?? 30) || 30, 1), 3650);
    return efficiencyReport(scope(req, req.query.vin), await resolvePeriod(req.query.period, days));
  });

  // Analiza: jak prędkość i temperatura wpływają na zużycie
  app.get<{ Querystring: { vin?: string; period?: string } }>('/api/stats/efficiency', async (req) => {
    const vin = scope(req, req.query.vin);
    // Okres z filtra raportów (np. this_month) albo dawny zapis „365d”
    const days = Number(/^(\d{1,4})d$/.exec(req.query.period ?? '')?.[1] ?? 365);
    const r = await resolvePeriod(req.query.period, days);
    const bySpeed = (await query(
      `SELECT (floor(avg_speed_kmh/10)*10)::int AS bucket, count(*)::int AS drives, sum(distance_km) AS distance_km,
              sum(energy_kwh)*1000/nullif(sum(distance_km),0) AS wh_per_km
       FROM drives WHERE wh_per_km IS NOT NULL AND distance_km > 1 AND started_at >= $1 AND started_at < $3 AND vin = ANY($2::text[])
       GROUP BY 1 ORDER BY 1`, [r.from, vin, r.to])).rows;
    const byTemp = (await query(
      `SELECT (floor(avg_outside_temp/5)*5)::int AS bucket, count(*)::int AS drives, sum(distance_km) AS distance_km,
              sum(energy_kwh)*1000/nullif(sum(distance_km),0) AS wh_per_km
       FROM drives WHERE wh_per_km IS NOT NULL AND avg_outside_temp IS NOT NULL AND distance_km > 1 AND started_at >= $1 AND started_at < $3 AND vin = ANY($2::text[])
       GROUP BY 1 ORDER BY 1`, [r.from, vin, r.to])).rows;
    return { bySpeed, byTemp };
  });

  // Zestawienie miesięczne (miesiące liczone w czasie polskim)
  app.get<{ Querystring: { vin?: string; months?: string; period?: string } }>('/api/stats/monthly', async (req) => {
    const b = req.query.period ? periodBounds(req.query.period, warsawToday()) : null;
    if (!b) {
      const months = Math.min(Math.max(Number(req.query.months ?? 24) || 24, 1), 120);
      return monthlyStats(req.user.id, scope(req, req.query.vin), months);
    }
    // Tylko miesiące, które należą do wybranego okresu (choćby częściowo)
    const first = b.start.slice(0, 7);
    const last = new Date(Date.parse(b.end) - 86_400_000).toISOString().slice(0, 7);
    const [y, m] = warsawToday().slice(0, 7).split('-').map(Number);
    const back = (y - Number(first.slice(0, 4))) * 12 + (m - Number(first.slice(5, 7))) + 1;
    if (back < 1) return [];
    const rows = await monthlyStats(req.user.id, scope(req, req.query.vin), Math.min(back, 120));
    return rows.filter((r: { month: string }) => r.month >= first && r.month <= last);
  });

  // Najczęstsze trasy (ten sam start i cel) z porównaniem przejazdów
  // Postoje: sen auta i ubytek baterii na postoju (drenaż), dla jednego auta
  app.get<{ Querystring: { vin?: string; days?: string; period?: string } }>('/api/stats/idle', async (req, reply) => {
    const range = await resolvePeriod(req.query.period, Math.min(Math.max(Number(req.query.days ?? 30) || 30, 1), 400));
    // Postoje liczymy do teraz; okres dłuższy niż ok. rok przycinamy, żeby analiza była szybka
    const to = new Date(Math.min(range.to.getTime(), Date.now()));
    const from = new Date(Math.max(range.from.getTime(), to.getTime() - 400 * 86_400_000));
    const days = Math.max(1, Math.round((to.getTime() - from.getTime()) / 86_400_000));
    const v = (await query<{ vin: string; battery_kwh: number | null; state: Record<string, unknown> | null }>(
      `SELECT v.vin, v.battery_kwh, s.state FROM vehicles v LEFT JOIN vehicle_state s USING (vin)
       WHERE v.vin = $1 LIMIT 1`, [oneVin(req, req.query.vin)])).rows[0];
    if (!v) return reply.code(404).send({ error: 'Nie znaleziono auta' });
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
    // Dłuższy okres na wykresie miesiąc po miesiącu, jak w pozostałych raportach
    const bucket = bucketFor(range);
    const grouped = bucket === 'day' ? r.days : groupIdleByMonth(r.days);
    return { vin: v.vin, windowDays: days, from, to: range.to, bucket, whPerKm: eff, summary: r.summary, days: grouped, periods: r.periods.slice(0, 30) };
  });

  app.get<{ Querystring: { vin?: string; period?: string } }>('/api/routes', async (req) => {
    // Bez okresu: cała historia (jak dotąd); z okresem: tylko przejazdy z tego okresu
    const range = req.query.period && isPeriod(req.query.period) ? await resolvePeriod(req.query.period, 30) : null;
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
         AND ($2::timestamptz IS NULL OR started_at >= $2) AND ($3::timestamptz IS NULL OR started_at < $3)
       GROUP BY route_key HAVING count(*) >= 2 ORDER BY count(*) DESC LIMIT 30`,
      [scope(req, req.query.vin), range?.from ?? null, range?.to ?? null],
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
