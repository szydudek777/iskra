import type { FastifyInstance } from 'fastify';
import { query } from '../db.js';
import { batteryReport } from '../lib/batteryReport.js';
import { oneVin, scope } from '../lib/access.js';

const periodSql = (p?: string) => {
  const m = /^(\d{1,4})d$/.exec(p ?? '');
  return m ? `${m[1]} days` : '365 days';
};

export async function batteryRoutes(app: FastifyInstance) {
  // Aktualny stan baterii + wskaźniki pochodne
  app.get<{ Querystring: { vin?: string } }>('/api/battery', async (req, reply) => {
    const r = await batteryReport(oneVin(req, req.query.vin));
    return r ?? reply.code(404).send({ error: 'Brak auta' });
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
