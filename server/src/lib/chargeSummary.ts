import { query } from '../db.js';
import { chargeEfficiency, kmFromEnergy } from './costs.js';
import { fuelPricer, monthKey } from './fuelPrices.js';
import { avgWhPerKm } from './stats.js';
import type { Range } from './period.js';

/** Podsumowanie ładowań w przedziale: energia, koszt, sprawność AC i porównanie z paliwem. */
export async function chargeSummary(userId: number, vins: string[], range: Range) {
  const rows = (await query(
    `SELECT c.started_at, c.energy_added_kwh, c.cost_pln, c.fast_charger, c.cost_manual, EXTRACT(EPOCH FROM (c.ended_at - c.started_at))/3600 AS hours,
            coalesce(c.start_energy_kwh, (SELECT b.energy_kwh FROM battery_samples b WHERE b.vin=c.vin AND b.energy_kwh IS NOT NULL
               AND b.ts BETWEEN c.started_at - interval '30 minutes' AND c.started_at + interval '2 minutes' ORDER BY b.ts DESC LIMIT 1)) AS e_start,
            coalesce(c.end_energy_kwh, (SELECT b.energy_kwh FROM battery_samples b WHERE b.vin=c.vin AND b.energy_kwh IS NOT NULL
               AND b.ts BETWEEN c.ended_at - interval '2 minutes' AND c.ended_at + interval '30 minutes' ORDER BY b.ts LIMIT 1)) AS e_end
     FROM charges c WHERE vin = ANY($1::text[]) AND ended_at IS NOT NULL AND started_at >= $2 AND started_at < $3`,
    [vins, range.from, range.to])).rows;
  let grid = 0, cost = 0, hours = 0, effGrid = 0, effBattery = 0, dcKwh = 0;
  const gridByMonth = new Map<string, number>();
  for (const r of rows) {
    const g = Number(r.energy_added_kwh ?? 0);
    grid += g; cost += Number(r.cost_pln ?? 0); hours += Number(r.hours ?? 0);
    const m = monthKey(r.started_at);
    gridByMonth.set(m, (gridByMonth.get(m) ?? 0) + g);
    if (r.fast_charger) dcKwh += g;
    const b = r.e_start !== null && r.e_end !== null ? Number(r.e_end) - Number(r.e_start) : null;
    // Sprawność liczymy tylko z sesji AC – przy DC licznik podaje energię już po stronie baterii
    if (!r.fast_charger && chargeEfficiency(g, b) !== null) { effGrid += g; effBattery += b!; }
  }
  const [wh, fuel] = await Promise.all([avgWhPerKm(vins), fuelPricer(userId)]);
  const km = kmFromEnergy(grid, wh);
  // Kilometry z energii każdego miesiąca po cenie paliwa z tego miesiąca
  const fuelPln = km === null ? null : fuel.costByMonth([...gridByMonth].map(([month, kwh]) => ({ month, km: kmFromEnergy(kwh, wh) })));
  return {
    days: range.days, period: range.period, from: range.from, to: range.to,
    charges: rows.length, grid_kwh: grid, cost_pln: cost, hours, dc_kwh: dcKwh,
    avg_price_per_kwh: grid > 0 ? cost / grid : null,
    efficiency_pct: effGrid > 0 ? (effBattery / effGrid) * 100 : null,
    efficiency_sample_kwh: effGrid,
    loss_kwh: effGrid > 0 ? effGrid - effBattery : null,
    wh_per_km: wh, km_equivalent: km, fuel_cost_pln: fuelPln, saved_pln: fuelPln !== null ? fuelPln - cost : null,
  };
}
