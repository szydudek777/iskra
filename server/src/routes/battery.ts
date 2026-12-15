import type { FastifyInstance } from 'fastify';
import { query } from '../db.js';
import { batterySnapshot } from '../lib/telemetry.js';
import { batteryForecast } from '../lib/forecast.js';
import { oneVin, scope } from '../lib/access.js';

const periodSql = (p?: string) => {
  const m = /^(\d{1,4})d$/.exec(p ?? '');
  return m ? `${m[1]} days` : '365 days';
};

export async function batteryRoutes(app: FastifyInstance) {
  // Aktualny stan baterii + wskaźniki pochodne
  app.get<{ Querystring: { vin?: string } }>('/api/battery', async (req, reply) => {
    const v = (await query(
      `SELECT v.vin, v.name, v.battery_kwh, s.state, s.updated_at FROM vehicles v LEFT JOIN vehicle_state s USING (vin)
       WHERE v.vin = $1 LIMIT 1`, [oneVin(req, req.query.vin)])).rows[0];
    if (!v) return reply.code(404).send({ error: 'Brak auta' });
    const b = batterySnapshot(v.state ?? {});

    // Pojemność "jak nowa": wpisana w ustawieniach, a gdy jej brak – najwyższa zaobserwowana
    const peak = (await query<{ max: number | null; first_ts: Date | null }>(
      'SELECT max(nominal_full_kwh) AS max, min(ts) AS first_ts FROM battery_samples WHERE vin=$1', [v.vin])).rows[0];
    const referenceKwh: number | null = v.battery_kwh ?? peak.max ?? null;
    // Gdy auto nie podaje NominalFullPackEnergy, szacujemy z energii i SoC (tylko przy SoC > 50%, żeby błąd był mały)
    const estFullKwh = b.nominalFullKwh ?? (b.energyKwh !== null && b.soc !== null && b.soc > 50 ? b.energyKwh / (b.soc / 100) : null);
    const degradationPct = referenceKwh && estFullKwh ? Math.max(0, (1 - estFullKwh / referenceKwh) * 100) : null;

    // Tempo zużywania cykli i kilometrów: z liczników baterii (min. 14 dni historii), a gdy ich brak – z ładowań z 90 dni
    const span = (await query<{ days: number | null; charged: number | null; km: number | null }>(
      `SELECT EXTRACT(EPOCH FROM (max(ts) - min(ts)))/86400 AS days,
              max(lifetime_charged_kwh) - min(lifetime_charged_kwh) AS charged,
              max(odometer_km) - min(odometer_km) AS km
       FROM battery_samples WHERE vin=$1 AND ts > now() - interval '365 days'`, [v.vin])).rows[0];
    // Okno do 90 dni, ale liczone od pierwszych danych auta: przy świeżo podłączonym aucie
    // dzielenie kilku dni danych przez 90 dni zaniżało tempo i dawało prognozę na tysiące lat.
    const recent = (await query<{ kwh: number | null; km: number | null; days: number | null }>(
      `SELECT (SELECT sum(energy_added_kwh) FROM charges WHERE vin=$1 AND started_at > now() - interval '90 days') AS kwh,
              (SELECT sum(distance_km) FROM drives WHERE vin=$1 AND started_at > now() - interval '90 days') AS km,
              EXTRACT(EPOCH FROM (now() - GREATEST(now() - interval '90 days', LEAST(
                (SELECT min(started_at) FROM charges WHERE vin=$1),
                (SELECT min(started_at) FROM drives WHERE vin=$1),
                (SELECT min(ts) FROM battery_samples WHERE vin=$1)))))/86400 AS days`, [v.vin])).rows[0];
    const MONTH = 30.44, MIN_DAYS = 14;
    let cyclesPerMonth: number | null = null, kmPerMonth: number | null = null, rateSource: 'battery' | 'charges' | null = null;
    const recentDays = recent.days !== null ? Number(recent.days) : 0;
    if (referenceKwh && span.days && span.days >= MIN_DAYS && span.charged !== null && span.charged > 0) {
      cyclesPerMonth = (Number(span.charged) / referenceKwh) * (MONTH / Number(span.days));
      kmPerMonth = span.km !== null ? Number(span.km) * (MONTH / Number(span.days)) : null;
      rateSource = 'battery';
    } else if (referenceKwh && recent.kwh && recentDays >= MIN_DAYS) {
      cyclesPerMonth = (Number(recent.kwh) / referenceKwh) * (MONTH / recentDays);
      kmPerMonth = recent.km !== null ? Number(recent.km) * (MONTH / recentDays) : null;
      rateSource = 'charges';
    }
    const historyDays = Math.max(recentDays, span.days ? Number(span.days) : 0);
    const cycles = referenceKwh && b.lifetimeChargedKwh ? b.lifetimeChargedKwh / referenceKwh : null;
    const forecast = { ...batteryForecast({ cycles, cyclesPerMonth, kmPerMonth, odometerKm: b.odometerKm }), cyclesPerMonth, kmPerMonth, rateSource,
      historyDays, minHistoryDays: MIN_DAYS };

    return {
      vin: v.vin,
      updated_at: v.updated_at,
      forecast,
      current: b,
      derived: {
        referenceKwh,
        referenceSource: v.battery_kwh ? 'settings' : peak.max ? 'observed_max' : null,
        fullKwh: estFullKwh,
        fullKwhEstimated: b.nominalFullKwh === null && estFullKwh !== null,
        degradationPct,
        rangeAt100Km: b.idealRangeKm !== null && b.soc ? b.idealRangeKm / (b.soc / 100) : null,
        dcSharePct: b.lifetimeChargedKwh && b.lifetimeDcKwh !== null ? (b.lifetimeDcKwh / b.lifetimeChargedKwh) * 100 : null,
        regenSharePct: b.lifetimeUsedKwh && b.lifetimeRegenKwh !== null ? (b.lifetimeRegenKwh / b.lifetimeUsedKwh) * 100 : null,
        cycles,
        trackingSince: peak.first_ts,
      },
    };
  });

  // Historia dzienna: pojemność, temperatury, balans ogniw, przyrosty liczników (AC/DC/rekuperacja)
  app.get<{ Querystring: { vin?: string; period?: string } }>('/api/battery/history', async (req) => {
    const r = await query(
      `WITH daily AS (
         SELECT date_trunc('day', ts) AS day,
                max(nominal_full_kwh) AS nominal_full_kwh,
                max(CASE WHEN soc > 50 AND energy_kwh IS NOT NULL THEN energy_kwh / (soc/100) END) AS est_full_kwh,
                min(module_temp_min) AS module_temp_min, max(module_temp_max) AS module_temp_max,
                avg(outside_temp) AS outside_temp,
                avg((brick_v_max - brick_v_min) * 1000) AS imbalance_mv,
                max((brick_v_max - brick_v_min) * 1000) AS imbalance_max_mv,
                max(lifetime_charged_kwh) AS charged, max(lifetime_dc_kwh) AS dc,
                max(lifetime_regen_kwh) AS regen, max(lifetime_used_kwh) AS used,
                bool_or(heater_on) AS heater_used
         FROM battery_samples
         WHERE ts > now() - $1::interval AND vin = ANY($2::text[])
         GROUP BY 1
       )
       SELECT day, nominal_full_kwh, est_full_kwh, module_temp_min, module_temp_max, outside_temp,
              imbalance_mv, imbalance_max_mv, heater_used,
              charged - lag(charged) OVER w AS charged_kwh,
              dc - lag(dc) OVER w AS dc_kwh,
              regen - lag(regen) OVER w AS regen_kwh,
              used - lag(used) OVER w AS used_kwh
       FROM daily WINDOW w AS (ORDER BY day) ORDER BY day`,
      [periodSql(req.query.period), scope(req, req.query.vin)],
    );
    // Ujemne przyrosty (reset licznika, brak danych) traktujemy jako brak
    const pos = (x: number | null) => (x === null || x < 0 ? null : x);
    return r.rows.map((row) => ({
      ...row,
      charged_kwh: pos(row.charged_kwh), dc_kwh: pos(row.dc_kwh), regen_kwh: pos(row.regen_kwh), used_kwh: pos(row.used_kwh),
      ac_kwh: row.charged_kwh !== null && row.dc_kwh !== null ? pos(row.charged_kwh - row.dc_kwh) : null,
    }));
  });
}
