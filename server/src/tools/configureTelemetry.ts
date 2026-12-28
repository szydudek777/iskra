/**
 * Wysyła do aut konfigurację Fleet Telemetry (to samo co przycisk „Włącz telemetrię” w Ustawieniach).
 * Każde auto konfigurujemy tokenem jego właściciela.
 *
 * Użycie: npm run configure-telemetry [VIN ...]   (bez VIN = wszystkie auta z właścicielem)
 */
import { pool, query } from '../db.js';
import { fleet } from '../lib/tesla.js';
import { configureTelemetry } from '../lib/telemetryConfig.js';

export { FIELDS } from '../lib/telemetryConfig.js';

const args = process.argv.slice(2);
const rows = (await query<{ vin: string; user_id: number }>(
  `SELECT vin, user_id FROM vehicles WHERE user_id IS NOT NULL AND sold_at IS NULL AND missing_since IS NULL AND (cardinality($1::text[]) = 0 OR vin = ANY($1::text[]))`, [args])).rows;
if (!rows.length) throw new Error('Brak aut z właścicielem. Najpierw połącz konto Tesli w aplikacji.');
const byUser = new Map<number, string[]>();
for (const r of rows) byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r.vin]);
for (const [userId, vins] of byUser) {
  const res = await configureTelemetry(userId, vins);
  console.log(`użytkownik ${userId}:`, JSON.stringify(res, null, 2));
  for (const vin of vins) {
    const err = await fleet(`/api/1/vehicles/${vin}/fleet_telemetry_errors`, { userId }).catch((e) => String(e));
    console.log(vin, 'błędy telemetrii:', JSON.stringify(err));
  }
}
await pool.end();
