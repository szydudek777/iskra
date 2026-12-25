import { pool, query } from '../db.js';

/** Pola telemetrii, które zdradzają położenie auta. Bez zgody właściciela nie trafiają nigdzie do bazy. */
export const LOCATION_FIELDS = new Set(['Location', 'GpsHeading']);

const TTL_MS = 60_000;
const cache = new Map<string, { ok: boolean; at: number }>();

/** Czy właściciel auta zgodził się na zapis lokalizacji. Auto bez właściciela: nie. */
export async function locationAllowed(vin: string): Promise<boolean> {
  const hit = cache.get(vin);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.ok;
  const r = await query<{ ok: boolean | null }>(
    'SELECT u.location_consent AS ok FROM vehicles v JOIN users u ON u.id = v.user_id WHERE v.vin=$1', [vin]);
  const ok = r.rows[0]?.ok === true;
  cache.set(vin, { ok, at: Date.now() });
  return ok;
}

export function forgetConsentCache(vins?: string[]) {
  if (!vins) cache.clear();
  else for (const v of vins) cache.delete(v);
}

export async function setLocationConsent(userId: number, consent: boolean) {
  await query('UPDATE users SET location_consent=$2, location_consent_at=now() WHERE id=$1', [userId, consent]);
  const vins = (await query<{ vin: string }>('SELECT vin FROM vehicles WHERE user_id=$1', [userId])).rows.map((r) => r.vin);
  forgetConsentCache(vins);
  return vins;
}

/**
 * Usuwa całą historię położenia aut użytkownika: punkty tras, współrzędne jazd i ładowań, zapisane miejsca
 * i ostatnią znaną pozycję. Statystyki jazd (km, kWh, koszty) zostają.
 */
export async function deleteLocationHistory(userId: number) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const vins = (await client.query<{ vin: string }>('SELECT vin FROM vehicles WHERE user_id=$1', [userId])).rows.map((r) => r.vin);
    await client.query('DELETE FROM positions WHERE vin = ANY($1::text[])', [vins]);
    await client.query(
      `UPDATE drives SET start_lat=NULL, start_lon=NULL, end_lat=NULL, end_lon=NULL, route_key=NULL, start_address=NULL, end_address=NULL WHERE vin = ANY($1::text[])`, [vins]);
    await client.query('UPDATE charges SET lat=NULL, lon=NULL, address=NULL WHERE vin = ANY($1::text[])', [vins]);
    await client.query('UPDATE supercharger_sessions SET site=NULL WHERE vin = ANY($1::text[])', [vins]);
    await client.query(`UPDATE vehicle_state SET state = state - 'Location' - 'GpsHeading' WHERE vin = ANY($1::text[])`, [vins]);
    await client.query('DELETE FROM places WHERE user_id=$1', [userId]);
    await client.query('COMMIT');
    return vins;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}
