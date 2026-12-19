import { query } from '../db.js';
import { fuelPricer } from './fuelPrices.js';

/** Zestawienie miesięczne aut (miesiące w czasie polskim), od najnowszego. */
export async function monthlyStats(userId: number, vins: string[], months: number) {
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
    [vins, months],
  );
  const fuel = await fuelPricer(userId);
  return r.rows.map((row) => {
    const km = row.odometer_km !== null && Number(row.odometer_km) > Number(row.distance_km) ? row.odometer_km : row.distance_km;
    // Każdy miesiąc po średniej cenie paliwa z tego miesiąca
    const f = fuel.cost(km, row.month);
    return { ...row, fuel_cost_pln: f, saved_pln: f !== null && row.cost_pln !== null ? f - Number(row.cost_pln) : null };
  });
}
