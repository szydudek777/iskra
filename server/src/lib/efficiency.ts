import { query } from '../db.js';
import { bucketFor } from './chargeSeries.js';
import type { Range } from './period.js';

/** Jazdy krótsze niż tyle km pomijamy przy najoszczędniejszej i najmniej oszczędnej jeździe (krótkie odcinki mają skrajne wyniki). */
export const MIN_RANK_KM = 5;

const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/**
 * Zużycie energii w wybranym okresie: liczniki, najlepsza i najgorsza jazda, przebieg dzień po dniu
 * albo miesiąc po miesiącu (czas polski) oraz zużycie według prędkości i temperatury.
 */
export async function efficiencyReport(vins: string[], range: Range) {
  const bucket = bucketFor(range);
  const fmt = bucket === 'day' ? 'YYYY-MM-DD' : 'YYYY-MM';
  const base = `FROM drives WHERE vin = ANY($1::text[]) AND ended_at IS NOT NULL AND started_at >= $2 AND started_at < $3`;
  const args = [vins, range.from, range.to];
  const [sum, year, best, worst, series, bySpeed, byTemp] = await Promise.all([
    query(`SELECT count(*)::int AS drives, coalesce(sum(distance_km),0) AS distance_km, coalesce(sum(energy_kwh),0) AS energy_kwh,
                  sum(energy_kwh)*1000/nullif(sum(distance_km) FILTER (WHERE energy_kwh IS NOT NULL),0) AS wh_per_km,
                  avg(avg_outside_temp) AS avg_outside_temp_c
           ${base} AND distance_km > 0`, args),
    // Punkt odniesienia: średnie zużycie z ostatnich 12 miesięcy przed końcem okresu
    query(`SELECT sum(energy_kwh)*1000/nullif(sum(distance_km),0) AS wh FROM drives
           WHERE vin = ANY($1::text[]) AND ended_at IS NOT NULL AND energy_kwh > 0
             AND started_at >= least($2::timestamptz, now()) - interval '12 months' AND started_at < least($2::timestamptz, now())`, [vins, range.to]),
    query(`SELECT id, started_at, distance_km, wh_per_km ${base} AND distance_km >= ${MIN_RANK_KM} AND wh_per_km > 0 ORDER BY wh_per_km LIMIT 1`, args),
    query(`SELECT id, started_at, distance_km, wh_per_km ${base} AND distance_km >= ${MIN_RANK_KM} AND wh_per_km > 0 ORDER BY wh_per_km DESC LIMIT 1`, args),
    query(`WITH b AS (
             SELECT generate_series(date_trunc($4, $2::timestamptz AT TIME ZONE 'Europe/Warsaw'),
                                    ($3::timestamptz AT TIME ZONE 'Europe/Warsaw') - interval '1 second', ('1 ' || $4)::interval) AS t),
           d AS (
             SELECT date_trunc($4, started_at AT TIME ZONE 'Europe/Warsaw') AS t, count(*)::int AS drives, sum(distance_km) AS distance_km,
                    sum(energy_kwh) AS energy_kwh, sum(energy_kwh)*1000/nullif(sum(distance_km) FILTER (WHERE energy_kwh IS NOT NULL),0) AS wh_per_km,
                    avg(avg_outside_temp) AS t_c
             ${base} AND distance_km > 0 GROUP BY 1)
           SELECT to_char(b.t, '${fmt}') AS start, coalesce(d.drives,0) AS drives, d.distance_km, d.energy_kwh, d.wh_per_km, d.t_c
           FROM b LEFT JOIN d USING (t) ORDER BY b.t`, [...args, bucket]),
    query(`SELECT (floor(avg_speed_kmh/10)*10)::int AS bucket, count(*)::int AS drives, sum(distance_km) AS distance_km,
                  sum(energy_kwh)*1000/nullif(sum(distance_km),0) AS wh_per_km
           ${base} AND wh_per_km IS NOT NULL AND avg_speed_kmh IS NOT NULL AND distance_km > 1 GROUP BY 1 ORDER BY 1`, args),
    query(`SELECT (floor(avg_outside_temp/5)*5)::int AS bucket, count(*)::int AS drives, sum(distance_km) AS distance_km,
                  sum(energy_kwh)*1000/nullif(sum(distance_km),0) AS wh_per_km
           ${base} AND wh_per_km IS NOT NULL AND avg_outside_temp IS NOT NULL AND distance_km > 1 GROUP BY 1 ORDER BY 1`, args),
  ]);
  const s = sum.rows[0];
  const wh = n(s.wh_per_km), ref = n(year.rows[0]?.wh);
  const km = Number(s.distance_km), kwh = Number(s.energy_kwh);
  const drive = (r: Record<string, unknown> | undefined) => (r ? { id: Number(r.id), started_at: r.started_at as Date, distance_km: Number(r.distance_km), wh_per_km: Number(r.wh_per_km) } : null);
  const buckets = (rows: Record<string, unknown>[]) => rows.map((r) => ({ bucket: Number(r.bucket), drives: Number(r.drives), distance_km: Number(r.distance_km), wh_per_km: n(r.wh_per_km) }));
  return {
    period: range.period, from: range.from, to: range.to, bucket,
    summary: {
      drives: s.drives as number, distance_km: km, energy_kwh: kwh, wh_per_km: wh,
      kwh_per_100km: wh !== null ? wh / 10 : null,
      avg_outside_temp_c: n(s.avg_outside_temp_c),
      reference_wh_per_km: ref,
      vs_reference_pct: wh !== null && ref ? ((wh - ref) / ref) * 100 : null,
    },
    best_drive: drive(best.rows[0]), worst_drive: drive(worst.rows[0]),
    data: series.rows.map((r) => ({
      start: r.start as string, drives: Number(r.drives), distance_km: n(r.distance_km) ?? 0, energy_kwh: n(r.energy_kwh) ?? 0,
      wh_per_km: n(r.wh_per_km), avg_outside_temp_c: n(r.t_c),
    })),
    by_speed: buckets(bySpeed.rows), by_temp: buckets(byTemp.rows),
  };
}
