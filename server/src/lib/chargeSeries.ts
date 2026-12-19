import { query } from '../db.js';
import type { Range } from './period.js';

/** Okres do tylu dni pokazujemy dzień po dniu, dłuższy miesiąc po miesiącu. */
export const DAILY_MAX_DAYS = 62;

export type Bucket = 'day' | 'month';

/** Ile ma przedział w dniach kalendarzowych (pełny okres, także jego przyszła część). */
export const spanDays = (r: Pick<Range, 'from' | 'to'>) => Math.round((r.to.getTime() - r.from.getTime()) / 86_400_000);
export const bucketFor = (r: Pick<Range, 'from' | 'to'>): Bucket => (spanDays(r) <= DAILY_MAX_DAYS ? 'day' : 'month');

/**
 * Ładowania w wybranym okresie zsumowane dzień po dniu albo miesiąc po miesiącu (czas polski).
 * Zwraca każdy dzień/miesiąc okresu, także bez ładowań (z zerami), żeby wykres miał ciągłą oś.
 */
export async function chargeSeries(vins: string[], range: Range) {
  const bucket = bucketFor(range);
  const fmt = bucket === 'day' ? 'YYYY-MM-DD' : 'YYYY-MM';
  const rows = (await query<{ start: string; charges: number; energy_added_kwh: string | null; dc_kwh: string | null; cost_pln: string | null }>(
    `WITH b AS (
       SELECT generate_series(date_trunc($4, $2::timestamptz AT TIME ZONE 'Europe/Warsaw'),
                              ($3::timestamptz AT TIME ZONE 'Europe/Warsaw') - interval '1 second',
                              ('1 ' || $4)::interval) AS t),
     c AS (
       SELECT date_trunc($4, started_at AT TIME ZONE 'Europe/Warsaw') AS t, count(*)::int AS charges,
              sum(energy_added_kwh) AS energy_added_kwh, sum(energy_added_kwh) FILTER (WHERE fast_charger) AS dc_kwh, sum(cost_pln) AS cost_pln
       FROM charges WHERE vin = ANY($1::text[]) AND ended_at IS NOT NULL AND started_at >= $2 AND started_at < $3
       GROUP BY 1)
     SELECT to_char(b.t, '${fmt}') AS start, coalesce(c.charges, 0) AS charges, c.energy_added_kwh, c.dc_kwh, c.cost_pln
     FROM b LEFT JOIN c USING (t) ORDER BY b.t`,
    [vins, range.from, range.to, bucket])).rows;
  const num = (v: string | null) => (v === null ? 0 : Number(v));
  return {
    period: range.period, from: range.from, to: range.to, bucket,
    data: rows.map((r) => ({ start: r.start, charges: r.charges, energy_added_kwh: num(r.energy_added_kwh), dc_kwh: num(r.dc_kwh), cost_pln: num(r.cost_pln) })),
  };
}
