import { query } from '../db.js';
import { bucketFor } from './chargeSeries.js';
import { fuelPricer } from './fuelPrices.js';
import { avgPricePerKwh } from './stats.js';
import type { Range } from './period.js';

/**
 * Jazdy w wybranym okresie zsumowane dzień po dniu albo miesiąc po miesiącu (czas polski), jak wykres ładowań.
 * Koszt prądu to energia z jazd × średnia cena kWh z ładowań, a koszt paliwa liczymy ceną z miesiąca jazdy.
 */
export async function driveSeries(userId: number, vins: string[], range: Range) {
  const bucket = bucketFor(range);
  const fmt = bucket === 'day' ? 'YYYY-MM-DD' : 'YYYY-MM';
  const rows = (await query<{ start: string; drives: number; distance_km: string | null; energy_kwh: string | null }>(
    `WITH b AS (
       SELECT generate_series(date_trunc($4, $2::timestamptz AT TIME ZONE 'Europe/Warsaw'),
                              ($3::timestamptz AT TIME ZONE 'Europe/Warsaw') - interval '1 second',
                              ('1 ' || $4)::interval) AS t),
     d AS (
       SELECT date_trunc($4, started_at AT TIME ZONE 'Europe/Warsaw') AS t, count(*)::int AS drives,
              sum(distance_km) AS distance_km, sum(energy_kwh) AS energy_kwh
       FROM drives WHERE vin = ANY($1::text[]) AND ended_at IS NOT NULL AND started_at >= $2 AND started_at < $3
       GROUP BY 1)
     SELECT to_char(b.t, '${fmt}') AS start, coalesce(d.drives, 0) AS drives, d.distance_km, d.energy_kwh
     FROM b LEFT JOIN d USING (t) ORDER BY b.t`,
    [vins, range.from, range.to, bucket])).rows;
  const [price, fuel] = await Promise.all([avgPricePerKwh(vins), fuelPricer(userId)]);
  const num = (v: string | null) => (v === null ? 0 : Number(v));
  return {
    period: range.period, from: range.from, to: range.to, bucket, price_per_kwh_pln: price,
    data: rows.map((r) => {
      const km = num(r.distance_km), kwh = num(r.energy_kwh);
      return {
        start: r.start, drives: r.drives, distance_km: km, energy_kwh: kwh,
        wh_per_km: km > 0 ? (kwh * 1000) / km : null,
        cost_pln: kwh * price,
        fuel_cost_pln: km > 0 ? fuel.cost(km, r.start.slice(0, 7)) : 0,
      };
    }),
  };
}
