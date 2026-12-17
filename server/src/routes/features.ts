import type { FastifyInstance } from 'fastify';
import { query } from '../db.js';
import { FUEL_DEFAULTS, NOTIFY_DEFAULTS, getFuel, getNotify, setUserSetting } from '../lib/settings.js';
import { oneVin, scope } from '../lib/access.js';
import { sendPush, vapidKeys } from '../lib/notify.js';
import { stretchesBetweenCharges, type RecCharge, type RecDrive } from '../lib/records.js';
import { chargeEfficiency, fuelCost, kmFromEnergy } from '../lib/costs.js';
import { avgWhPerKm } from '../lib/stats.js';
import { snapshot, type VehicleState } from '../lib/telemetry.js';
import { validPushEndpoint } from '../lib/security.js';


export async function featureRoutes(app: FastifyInstance) {
  // --- Porównanie z autem spalinowym ---
  app.get('/api/settings/fuel', async (req) => getFuel(req.user.id));
  app.put<{ Body: { pricePerL?: number; lPer100km?: number } }>('/api/settings/fuel', async (req, reply) => {
    const b = req.body ?? {};
    const ok = (v: unknown, max: number) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v < max;
    if (!ok(b.pricePerL, 100) || !ok(b.lPer100km, 50)) return reply.code(400).send({ error: 'Podaj cenę paliwa (zł/l) i spalanie (l/100 km)' });
    const v = { ...FUEL_DEFAULTS, pricePerL: b.pricePerL!, lPer100km: b.lPer100km! };
    await setUserSetting(req.user.id, 'fuel', v);
    return v;
  });

  // --- Powiadomienia ---
  app.get('/api/settings/notifications', async (req) => getNotify(req.user.id));
  app.put<{ Body: Partial<typeof NOTIFY_DEFAULTS> }>('/api/settings/notifications', async (req) => {
    const cur = await getNotify(req.user.id);
    const b = req.body ?? {};
    const v = {
      unlocked: typeof b.unlocked === 'boolean' ? b.unlocked : cur.unlocked,
      rain: typeof b.rain === 'boolean' ? b.rain : cur.rain,
      update: typeof b.update === 'boolean' ? b.update : cur.update,
      unlockedMinutes: typeof b.unlockedMinutes === 'number' && b.unlockedMinutes >= 1 && b.unlockedMinutes <= 240 ? Math.round(b.unlockedMinutes) : cur.unlockedMinutes,
    };
    await setUserSetting(req.user.id, 'notifications', v);
    return v;
  });
  app.get('/api/push/key', async () => ({ publicKey: (await vapidKeys()).publicKey }));
  app.post<{ Body: { endpoint?: string; keys?: { p256dh?: string; auth?: string } } }>('/api/push/subscribe', async (req, reply) => {
    const b = req.body ?? {};
    const key = (v: unknown) => typeof v === 'string' && v.length > 0 && v.length <= 200;
    if (!validPushEndpoint(b.endpoint) || !key(b.keys?.p256dh) || !key(b.keys?.auth)) return reply.code(400).send({ error: 'Nieprawidłowa subskrypcja' });
    await query(
      // Urządzenie należy do tego, kto ostatnio na nim włączył powiadomienia
      `INSERT INTO push_subscriptions (endpoint, keys, user_agent, user_id) VALUES ($1,$2,$3,$4)
       ON CONFLICT (endpoint) DO UPDATE SET keys=EXCLUDED.keys, user_agent=EXCLUDED.user_agent, user_id=EXCLUDED.user_id`,
      [b.endpoint, { p256dh: b.keys!.p256dh, auth: b.keys!.auth }, String(req.headers['user-agent'] ?? '').slice(0, 300), req.user.id]);
    return { ok: true };
  });
  app.delete<{ Body: { endpoint?: string } }>('/api/push/subscribe', async (req) => {
    if (req.body?.endpoint) await query('DELETE FROM push_subscriptions WHERE endpoint=$1 AND user_id=$2', [req.body.endpoint, req.user.id]);
    return { ok: true };
  });
  app.get('/api/push/devices', async (req) =>
    (await query('SELECT endpoint, user_agent, created_at FROM push_subscriptions WHERE user_id=$1 ORDER BY created_at', [req.user.id])).rows);
  app.post('/api/push/test', async (req) => sendPush(req.user.id, 'Mileva', 'Powiadomienia działają na tym urządzeniu.'));
  app.get('/api/notifications', async (req) =>
    (await query('SELECT id, vin, kind, title, body, sent_at FROM notifications_log WHERE vin = ANY($1::text[]) ORDER BY sent_at DESC LIMIT 50', [req.vins])).rows);

  // --- Rekordy jazd ---
  app.get<{ Querystring: { vin?: string } }>('/api/drives/records', async (req) => {
    const vin = scope(req, req.query.vin);
    const drives = (await query<RecDrive>(
      `SELECT id, started_at, ended_at, distance_km, start_soc, end_soc FROM drives
       WHERE vin = ANY($1::text[]) AND ended_at IS NOT NULL ORDER BY started_at`, [vin])).rows;
    const charges = (await query<RecCharge>(
      // Ładowania z minimum energii – krótkie podłączenia bez prądu nie przerywają odcinka
      `SELECT started_at FROM charges WHERE vin = ANY($1::text[]) AND coalesce(energy_added_kwh, 1) >= 0.5`, [vin])).rows;
    const stretches = stretchesBetweenCharges(drives, charges);
    const one = async (sql: string) => (await query(sql, [vin])).rows[0] ?? null;
    const base = `FROM drives WHERE vin = ANY($1::text[]) AND ended_at IS NOT NULL`;
    return {
      longestStretch: stretches[0] ?? null,
      topStretches: stretches.slice(0, 5),
      longestDrive: await one(`SELECT id, started_at, distance_km, start_soc, end_soc ${base} ORDER BY distance_km DESC NULLS LAST LIMIT 1`),
      fastest: await one(`SELECT id, started_at, max_speed_kmh, distance_km ${base} ORDER BY max_speed_kmh DESC NULLS LAST LIMIT 1`),
      mostEfficient: await one(`SELECT id, started_at, wh_per_km, distance_km ${base} AND distance_km >= 10 AND wh_per_km > 0 ORDER BY wh_per_km LIMIT 1`),
      biggestDay: await one(
        `SELECT (started_at AT TIME ZONE 'Europe/Warsaw')::date AS day, sum(distance_km) AS distance_km, count(*)::int AS drives
         ${base} GROUP BY 1 ORDER BY 2 DESC NULLS LAST LIMIT 1`),
    };
  });

  // --- Podsumowanie ładowań: sprawność, energia z sieci vs w baterii, porównanie z paliwem ---
  app.get<{ Querystring: { vin?: string; days?: string } }>('/api/charges/summary', async (req) => {
    const days = Math.min(Math.max(Number(req.query.days ?? 365) || 365, 1), 3650);
    const vin = scope(req, req.query.vin);
    const rows = (await query(
      `SELECT c.energy_added_kwh, c.cost_pln, c.fast_charger, c.cost_manual, EXTRACT(EPOCH FROM (c.ended_at - c.started_at))/3600 AS hours,
              coalesce(c.start_energy_kwh, (SELECT b.energy_kwh FROM battery_samples b WHERE b.vin=c.vin AND b.energy_kwh IS NOT NULL
                 AND b.ts BETWEEN c.started_at - interval '30 minutes' AND c.started_at + interval '2 minutes' ORDER BY b.ts DESC LIMIT 1)) AS e_start,
              coalesce(c.end_energy_kwh, (SELECT b.energy_kwh FROM battery_samples b WHERE b.vin=c.vin AND b.energy_kwh IS NOT NULL
                 AND b.ts BETWEEN c.ended_at - interval '2 minutes' AND c.ended_at + interval '30 minutes' ORDER BY b.ts LIMIT 1)) AS e_end
       FROM charges c WHERE vin = ANY($1::text[]) AND ended_at IS NOT NULL AND started_at > now() - make_interval(days => $2)`,
      [vin, days])).rows;
    let grid = 0, cost = 0, hours = 0, effGrid = 0, effBattery = 0, dcKwh = 0;
    for (const r of rows) {
      const g = Number(r.energy_added_kwh ?? 0);
      grid += g; cost += Number(r.cost_pln ?? 0); hours += Number(r.hours ?? 0);
      if (r.fast_charger) dcKwh += g;
      const b = r.e_start !== null && r.e_end !== null ? Number(r.e_end) - Number(r.e_start) : null;
      // Sprawność liczymy tylko z sesji AC – przy DC licznik podaje energię już po stronie baterii
      if (!r.fast_charger && chargeEfficiency(g, b) !== null) { effGrid += g; effBattery += b!; }
    }
    const [wh, fuel] = await Promise.all([avgWhPerKm(vin), getFuel(req.user.id)]);
    const km = kmFromEnergy(grid, wh);
    const fuelPln = fuelCost(km, fuel);
    return {
      days, charges: rows.length, grid_kwh: grid, cost_pln: cost, hours, dc_kwh: dcKwh,
      avg_price_per_kwh: grid > 0 ? cost / grid : null,
      efficiency_pct: effGrid > 0 ? (effBattery / effGrid) * 100 : null,
      efficiency_sample_kwh: effGrid,
      loss_kwh: effGrid > 0 ? effGrid - effBattery : null,
      wh_per_km: wh, km_equivalent: km, fuel_cost_pln: fuelPln, saved_pln: fuelPln !== null ? fuelPln - cost : null,
    };
  });

  // --- Oprogramowanie: wersja, oczekująca aktualizacja, historia ---
  app.get<{ Querystring: { vin?: string } }>('/api/software', async (req, reply) => {
    const vin = oneVin(req, req.query.vin);
    if (!vin) return reply.code(404).send({ error: 'Brak auta' });
    const st = (await query<{ state: VehicleState }>('SELECT state FROM vehicle_state WHERE vin=$1', [vin])).rows[0]?.state ?? {};
    const history = (await query<{ version: string; first_seen: Date }>(
      'SELECT version, first_seen FROM software_versions WHERE vin=$1 ORDER BY first_seen DESC', [vin])).rows;
    // Odstępy między aktualizacjami (pierwszy wpis to tylko pierwszy odczyt, nie data instalacji)
    const gaps: number[] = [];
    for (let i = 0; i < history.length - 1; i++) gaps.push((+history[i].first_seen - +history[i + 1].first_seen) / 86_400_000);
    return {
      vin,
      ...snapshot(st).software,
      history: history.map((h, i) => ({ ...h, days_since_previous: i < gaps.length ? gaps[i] : null, first_reading: i === history.length - 1 })),
      updates: Math.max(0, history.length - 1),
      avg_days_between: gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : null,
      last_update: history.length > 1 ? history[0].first_seen : null,
    };
  });

  // --- Aktywność w dowolnym okresie: jazdy, ładowania, sen/online i wykresy baterii ---
  app.get<{ Querystring: { vin?: string; from?: string; to?: string } }>('/api/activity', async (req, reply) => {
    const vin = oneVin(req, req.query.vin);
    if (!vin) return reply.code(404).send({ error: 'Brak auta' });
    const to = req.query.to && !Number.isNaN(Date.parse(req.query.to)) ? new Date(req.query.to) : new Date();
    const from = req.query.from && !Number.isNaN(Date.parse(req.query.from)) ? new Date(req.query.from) : new Date(to.getTime() - 72 * 3_600_000);
    if (+to - +from > 366 * 86_400_000 || +to <= +from) return reply.code(400).send({ error: 'Zakres dat: od 1 minuty do roku' });

    const drives = (await query(
      `SELECT id, started_at, coalesce(ended_at, now()) AS ended_at, distance_km, wh_per_km, start_soc, end_soc FROM drives
       WHERE vin=$1 AND started_at < $3 AND coalesce(ended_at, now()) > $2 ORDER BY started_at`, [vin, from, to])).rows;
    const charges = (await query(
      `SELECT id, started_at, coalesce(ended_at, now()) AS ended_at, energy_added_kwh, start_soc, end_soc, fast_charger FROM charges
       WHERE vin=$1 AND started_at < $3 AND coalesce(ended_at, now()) > $2 ORDER BY started_at`, [vin, from, to])).rows;
    // Okresy online/offline z historii połączeń
    const events = (await query<{ ts: Date; online: boolean }>(
      `(SELECT ts, online FROM connectivity_events WHERE vin=$1 AND ts < $2 ORDER BY ts DESC LIMIT 1)
       UNION ALL SELECT ts, online FROM connectivity_events WHERE vin=$1 AND ts >= $2 AND ts < $3 ORDER BY ts`, [vin, from, to])).rows;
    const online: { start: Date; end: Date; online: boolean }[] = [];
    for (let i = 0; i < events.length; i++) {
      const start = new Date(Math.max(+events[i].ts, +from));
      const end = i + 1 < events.length ? events[i + 1].ts : to;
      if (+end > +start) {
        const last = online.at(-1);
        if (last && last.online === events[i].online) last.end = end; else online.push({ start, end, online: events[i].online });
      }
    }
    const onlineHours = online.filter((o) => o.online).reduce((a, o) => a + (+o.end - +o.start), 0) / 3_600_000;
    const knownHours = online.reduce((a, o) => a + (+o.end - +o.start), 0) / 3_600_000;

    // Próbki baterii, uśrednione do ~400 punktów
    const bucketSec = Math.max(60, Math.round((+to - +from) / 1000 / 400));
    const samples = (await query(
      `SELECT to_timestamp(floor(EXTRACT(EPOCH FROM ts)/$4)*$4) AS ts,
              avg(soc) AS soc, avg(pack_current) AS current, avg(pack_voltage) AS voltage,
              avg((module_temp_min + module_temp_max)/2) AS temp, avg(outside_temp) AS outside
       FROM battery_samples WHERE vin=$1 AND ts >= $2 AND ts < $3 GROUP BY 1 ORDER BY 1`, [vin, from, to, bucketSec])).rows;
    // Poziom baterii z punktów GPS (gęściej w czasie jazdy)
    const socPoints = (await query(
      `SELECT to_timestamp(floor(EXTRACT(EPOCH FROM ts)/$4)*$4) AS ts, avg(soc) AS soc
       FROM positions WHERE vin=$1 AND ts >= $2 AND ts < $3 AND soc IS NOT NULL GROUP BY 1 ORDER BY 1`, [vin, from, to, bucketSec])).rows;

    return {
      vin, from, to, drives, charges, online, samples, socPoints,
      summary: {
        drives: drives.length,
        distance_km: drives.reduce((a, d) => a + Number(d.distance_km ?? 0), 0),
        charges: charges.length,
        charged_kwh: charges.reduce((a, c) => a + Number(c.energy_added_kwh ?? 0), 0),
        online_hours: onlineHours,
        asleep_hours: knownHours - onlineHours,
        driving_hours: drives.reduce((a, d) => a + (Math.min(+new Date(d.ended_at), +to) - Math.max(+new Date(d.started_at), +from)), 0) / 3_600_000,
      },
    };
  });
}
