import { pool } from '../db.js';

/**
 * Eksport wszystkich danych użytkownika (RODO art. 15 i 20) jako jeden plik JSON.
 * Duże tabele (punkty tras, próbki baterii) czytamy kursorem i wysyłamy kawałkami, żeby nie trzymać ich w pamięci.
 * Bez haseł, sekretów 2FA, tokenów Tesli i kluczy powiadomień.
 */
const BY_VIN: [string, string][] = [
  ['vehicles', 'SELECT vin, name, battery_kwh, look, tesla_image, in_fleet, created_at, sold_at, missing_since FROM vehicles WHERE vin = ANY($1::text[]) ORDER BY created_at'],
  ['vehicle_state', 'SELECT vin, state, online, updated_at FROM vehicle_state WHERE vin = ANY($1::text[])'],
  ['drives', 'SELECT * FROM drives WHERE vin = ANY($1::text[]) ORDER BY started_at'],
  ['charges', 'SELECT * FROM charges WHERE vin = ANY($1::text[]) ORDER BY started_at'],
  ['supercharger_sessions', 'SELECT * FROM supercharger_sessions WHERE vin = ANY($1::text[]) ORDER BY started_at'],
  ['imports', 'SELECT id, vin, source, kind, file_name, rows, first_at, last_at, created_at FROM imports WHERE vin = ANY($1::text[]) ORDER BY created_at'],
  ['charge_samples', 'SELECT * FROM charge_samples WHERE vin = ANY($1::text[]) ORDER BY ts'],
  ['positions', 'SELECT * FROM positions WHERE vin = ANY($1::text[]) ORDER BY ts'],
  ['battery_samples', 'SELECT * FROM battery_samples WHERE vin = ANY($1::text[]) ORDER BY ts'],
  ['connectivity_events', 'SELECT * FROM connectivity_events WHERE vin = ANY($1::text[]) ORDER BY ts'],
  ['software_versions', 'SELECT * FROM software_versions WHERE vin = ANY($1::text[]) ORDER BY first_seen'],
  ['notifications', 'SELECT vin, kind, channel, status, title, body, sent_at FROM notifications_log WHERE vin = ANY($1::text[]) ORDER BY sent_at'],
];
const BY_USER: [string, string][] = [
  ['places', 'SELECT name, lat, lon, price_per_kwh FROM places WHERE user_id=$1 ORDER BY id'],
  ['settings', 'SELECT key, value FROM user_settings WHERE user_id=$1 ORDER BY key'],
  ['orders', `SELECT id, status, method, test, email, cars, list_grosz, amount_grosz, period_from::text AS period_from, period_to::text AS period_to, p24_order_id,
      invoice_nip, invoice_name, invoice_address, consent_at, created_at, paid_at, refunded_at FROM orders WHERE user_id=$1 ORDER BY id`],
  ['coupon', 'SELECT c.code, c.kind, c.percent, c.months, u.months_left, u.used_at FROM coupon_uses u JOIN coupons c ON c.id = u.coupon_id WHERE u.user_id=$1'],
  ['fleet_team', 'SELECT email, name, fleet_role AS role, fleet_vins AS vins, created_at FROM users WHERE fleet_owner_id=$1 ORDER BY created_at'],
  ['push_devices', 'SELECT user_agent, created_at FROM push_subscriptions WHERE user_id=$1 ORDER BY created_at'],
];

export async function* exportUserData(userId: number, vins: string[]): AsyncGenerator<string> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const user = (await client.query(
      `SELECT id, email, name, is_admin, created_at, last_login_at, totp_enabled AS two_factor, location_consent, location_consent_at, terms_accepted_at,
              lang, trial_last_day::text AS trial_last_day, trial_exempt, paid_until::text AS paid_until, paused AS data_paused, fleet, fleet_role
       FROM users WHERE id=$1`, [userId])).rows[0];
    yield `{"format":"iskra-export-1","exported_at":${JSON.stringify(new Date().toISOString())},"user":${JSON.stringify(user)}`;
    const tables: [string, string, unknown][] = [
      ...BY_USER.map(([n, sql]) => [n, sql, userId] as [string, string, unknown]),
      ...BY_VIN.map(([n, sql]) => [n, sql, vins] as [string, string, unknown]),
    ];
    for (const [name, sql, param] of tables) {
      yield `,${JSON.stringify(name)}:[`;
      await client.query(`DECLARE export_cur NO SCROLL CURSOR FOR ${sql}`, [param]);
      let first = true;
      for (;;) {
        const rows = (await client.query('FETCH 2000 FROM export_cur')).rows;
        if (!rows.length) break;
        yield (first ? '' : ',') + rows.map((r) => JSON.stringify(r)).join(',');
        first = false;
      }
      await client.query('CLOSE export_cur');
      yield ']';
    }
    yield '}\n';
    await client.query('COMMIT');
  } finally {
    // Przerwane pobieranie: transakcja tylko do odczytu, wystarczy ją porzucić
    await client.query('ROLLBACK').catch(() => undefined);
    client.release();
  }
}
