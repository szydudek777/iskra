import { config } from '../config.js';
import { query } from '../db.js';

/** Średnia cena prądu (zł/kWh) z ładowań z ostatniego roku; bez ładowań – cena domyślna AC. */
export async function avgPricePerKwh(vin: string | null): Promise<number> {
  const r = await query<{ p: number | null }>(
    `SELECT sum(cost_pln)/nullif(sum(energy_added_kwh),0) AS p FROM charges
     WHERE ($1::text IS NULL OR vin=$1) AND cost_pln IS NOT NULL AND energy_added_kwh > 0 AND started_at > now() - interval '365 days'`, [vin]);
  const p = r.rows[0]?.p;
  return p !== null && p !== undefined && Number(p) > 0 ? Number(p) : config.defaultPricePerKwh;
}

/** Średnie zużycie (Wh/km) z jazd w ostatnich 90 dniach. */
export async function avgWhPerKm(vin: string | null): Promise<number | null> {
  const r = await query<{ wh: number | null }>(
    `SELECT sum(energy_kwh)*1000/nullif(sum(distance_km),0) AS wh FROM drives
     WHERE ($1::text IS NULL OR vin=$1) AND ended_at > now() - interval '90 days' AND energy_kwh > 0`, [vin]);
  const wh = r.rows[0]?.wh;
  return wh === null || wh === undefined ? null : Number(wh);
}
