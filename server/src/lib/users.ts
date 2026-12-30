import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { pool, query } from '../db.js';
import { UNOWNED_VIN } from './apiUsage.js';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export interface User {
  id: number; email: string; name: string | null; is_admin: boolean; disabled: boolean;
  must_change_password: boolean; totp_enabled: boolean; session_epoch: number; created_at: Date; last_login_at: Date | null;
  /** Zgoda na zapis lokalizacji aut: null = jeszcze nie zapytano */
  location_consent: boolean | null;
  /** Wersja dla firm: panel i raport floty (włącza administrator) */
  fleet: boolean;
  /** Osoba z firmy: konto firmy, której auta ogląda, i jej rola (fleetTeam.ts); null = zwykłe konto */
  fleet_owner_id: number | null; fleet_role: 'manager' | 'viewer' | null;
  /** Auta firmy, które widzi ta osoba; null = cała flota */
  fleet_vins: string[] | null;
}

const COLS = 'id, email, name, is_admin, disabled, must_change_password, totp_enabled, session_epoch, created_at, last_login_at, location_consent, fleet, fleet_owner_id, fleet_role, fleet_vins';

/** Hasło: scrypt z losową solą, zapis „scrypt$sól$skrót”. */
export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(pw, salt, 64);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [alg, salt, hash] = stored.split('$');
  if (alg !== 'scrypt' || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const got = await scrypt(pw, Buffer.from(salt, 'base64'), expected.length);
  return timingSafeEqual(got, expected);
}

/** Hasło startowe dla nowego konta lub po resecie: 12 znaków bez mylących liter. */
export function generatePassword(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(12);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

export const MIN_PASSWORD = 8;
export const normEmail = (e: string) => e.trim().toLowerCase();
/** Długość najpierw: wyrażenie na bardzo długim tekście zajęłoby serwer na wiele sekund. */
export const validEmail = (e: string) => e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

export async function findActiveUser(id: number): Promise<User | null> {
  return (await query<User>(`SELECT ${COLS} FROM users WHERE id=$1 AND NOT disabled`, [id])).rows[0] ?? null;
}

/** Sprawdza e-mail i hasło. Zwraca użytkownika albo null (także dla zablokowanych). */
export async function authenticate(email: string, password: string): Promise<User | null> {
  const r = (await query<User & { password_hash: string }>(
    `SELECT ${COLS}, password_hash FROM users WHERE lower(email)=$1`, [normEmail(email)])).rows[0];
  // Przy nieznanym e-mailu też liczymy skrót, żeby czas odpowiedzi nie zdradzał, czy konto istnieje
  const ok = await verifyPassword(password, r?.password_hash ?? `scrypt$${Buffer.alloc(16).toString('base64')}$${Buffer.alloc(64).toString('base64')}`);
  if (!r || !ok || r.disabled) return null;
  const { password_hash: _, ...user } = r;
  return user;
}

/** Zapis udanego logowania (po haśle i ewentualnym drugim kroku). */
export async function markLogin(id: number) {
  await query('UPDATE users SET last_login_at=now() WHERE id=$1', [id]);
}

export async function createUser(u: { email: string; name?: string | null; password: string; isAdmin?: boolean; mustChange?: boolean; fleet?: boolean }): Promise<User> {
  return (await query<User>(
    `INSERT INTO users (email, name, password_hash, is_admin, must_change_password, fleet) VALUES ($1,$2,$3,$4,$5,$6) RETURNING ${COLS}`,
    [normEmail(u.email), u.name?.trim() || null, await hashPassword(u.password), !!u.isAdmin, !!u.mustChange, !!u.fleet])).rows[0];
}

/** Nowe hasło; epoka sesji rośnie, więc inne zalogowane urządzenia zostają wylogowane. */
export async function setPassword(id: number, password: string, mustChange: boolean): Promise<User> {
  // Wysłane wcześniej linki „Nie pamiętam hasła” przestają działać
  await query('DELETE FROM account_links WHERE user_id=$1', [id]);
  return (await query<User>(
    `UPDATE users SET password_hash=$2, must_change_password=$3, session_epoch=session_epoch+1 WHERE id=$1 RETURNING ${COLS}`,
    [id, await hashPassword(password), mustChange])).rows[0];
}

/** Tabele historii auta bez klucza obcego do vehicles: kasujemy je ręcznie razem z autem. */
const HISTORY_TABLES = ['positions', 'battery_samples', 'connectivity_events', 'software_versions', 'notifications_log'];
/** Tabele historii, które znikają kaskadowo z autem albo z jego ładowaniem. */
const CASCADE_TABLES = ['vehicle_state', 'drives', 'charges', 'charge_samples', 'imports', 'supercharger_sessions', 'vehicle_details_cache'];

/** Tabele statystyk kosztów (panel administratora): wiersze zostają, ale bez VIN-u. */
const STATS_TABLES = ['telemetry_daily', 'telemetry_fields_daily'];

/** Zastępuje VIN w statystykach kosztów losowym identyfikatorem: sumy się zgadzają, ale auta nie da się już wskazać. */
async function anonymizeStatsTx(client: import('pg').PoolClient, vins: string[]) {
  for (const vin of vins) {
    const anon = `usuniete-${randomBytes(6).toString('hex')}`;
    for (const t of STATS_TABLES) await client.query(`UPDATE ${t} SET vin=$2 WHERE vin=$1`, [vin, anon]);
  }
}

/** Kasuje auta o podanych VIN-ach razem z całą historią i usuwa ich VIN-y ze statystyk. */
export async function purgeVinsTx(client: import('pg').PoolClient, vins: string[]) {
  if (!vins.length) return;
  for (const t of HISTORY_TABLES) await client.query(`DELETE FROM ${t} WHERE vin = ANY($1::text[])`, [vins]);
  // drives, charges (z próbkami krzywej ładowania), vehicle_state i szczegóły auta znikają kaskadowo z autem
  await client.query('DELETE FROM vehicles WHERE vin = ANY($1::text[])', [vins]);
  await anonymizeStatsTx(client, vins);
}

/** Tabele z VIN-em, które przechodzą razem z autem pod nowy identyfikator (sprzedaż auta, zob. carSale.ts). */
export const MOVED_TABLES = [...CASCADE_TABLES, ...HISTORY_TABLES, ...STATS_TABLES];

/** Przenosi auto z całą historią pod inny identyfikator. Numer `to` musi być wolny. */
export async function moveVinTx(client: import('pg').PoolClient, from: string, to: string) {
  await client.query(`INSERT INTO vehicles SELECT (jsonb_populate_record(v, jsonb_build_object('vin', $2::text))).* FROM vehicles v WHERE vin=$1`, [from, to]);
  for (const t of MOVED_TABLES) await client.query(`UPDATE ${t} SET vin=$2 WHERE vin=$1`, [from, to]);
  await client.query('DELETE FROM vehicles WHERE vin=$1', [from]);
}

/** Usuwa jedno auto z całą historią. Pozostałe auta i konto zostają. */
export const deleteVehicle = (vin: string) => inTx((c) => purgeVinsTx(c, [vin]));

/** Usuwa auta użytkownika razem z całą ich historią (jazdy, ładowania, pozycje, bateria…) w ramach transakcji. */
async function deleteVehiclesTx(client: import('pg').PoolClient, userId: number) {
  const vins = (await client.query<{ vin: string }>('SELECT vin FROM vehicles WHERE user_id=$1', [userId])).rows.map((r) => r.vin);
  await purgeVinsTx(client, vins);
  return vins;
}

export async function inTx<T>(fn: (client: import('pg').PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const r = await fn(client);
    await client.query('COMMIT');
    return r;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

/** Usuwa auta użytkownika i ich historię (np. przy odłączeniu konta Tesli z usunięciem danych). Konto zostaje. */
export async function deleteVehicles(userId: number): Promise<string[]> {
  return inTx((c) => deleteVehiclesTx(c, userId));
}

/**
 * Usuwa użytkownika razem z jego autami i całą historią (jazdy, ładowania, pozycje, bateria…).
 * Miejsca, ustawienia, powiadomienia i tokeny Tesli znikają kaskadowo z kontem.
 * Telemetria auta, które nadal wysyła dane, utworzy auto bez właściciela, niewidoczne dla nikogo
 * (dlatego przed usunięciem warto wyłączyć telemetrię w aucie: removeTelemetry).
 */
export async function deleteUser(id: number): Promise<string[]> {
  return inTx(async (c) => {
    const vins = await deleteVehiclesTx(c, id);
    // Opłacone zamówienia zostają bez przypisania do konta (dokumenty sprzedaży), reszta znika
    await c.query(`DELETE FROM orders WHERE user_id=$1 AND status IN ('new','failed','cancelled')`, [id]);
    await c.query('DELETE FROM users WHERE id=$1', [id]);
    return vins;
  });
}

/**
 * Codzienne sprzątanie danych bez właściciela (RODO: nic nie zostaje po usuniętym koncie):
 * - auta bez konta (np. telemetria, której nie udało się wyłączyć w Tesli) razem z historią,
 * - historia i bieżący stan aut, których już nie ma w bazie,
 * - VIN-y usuniętych aut w statystykach kosztów (zastępowane losowym identyfikatorem).
 * Nic nie robi, dopóki nie ma żadnego konta (dane sprzed 0.9.0 przejmuje wtedy administrator).
 */
export async function purgeOrphanData(): Promise<{ vehicles: number; stats: number }> {
  return inTx(async (c) => {
    const users = (await c.query<{ n: number }>('SELECT count(*)::int AS n FROM users')).rows[0].n;
    if (!users) return { vehicles: 0, stats: 0 };
    const orphans = (await c.query<{ vin: string }>('SELECT vin FROM vehicles WHERE user_id IS NULL')).rows.map((r) => r.vin);
    await purgeVinsTx(c, orphans);
    for (const t of HISTORY_TABLES) await c.query(`DELETE FROM ${t} x WHERE NOT EXISTS (SELECT 1 FROM vehicles v WHERE v.vin = x.vin)`);
    await c.query('DELETE FROM vehicle_state x WHERE NOT EXISTS (SELECT 1 FROM vehicles v WHERE v.vin = x.vin)');
    const gone = (await c.query<{ vin: string }>(
      `SELECT DISTINCT vin FROM telemetry_daily t
       WHERE vin NOT LIKE 'usuniete-%' AND vin <> $1 AND NOT EXISTS (SELECT 1 FROM vehicles v WHERE v.vin = t.vin)
       UNION SELECT DISTINCT vin FROM telemetry_fields_daily t
       WHERE vin NOT LIKE 'usuniete-%' AND vin <> $1 AND NOT EXISTS (SELECT 1 FROM vehicles v WHERE v.vin = t.vin)`,
      [UNOWNED_VIN])).rows.map((r) => r.vin);
    await anonymizeStatsTx(c, gone);
    return { vehicles: orphans.length, stats: gone.length };
  });
}

/**
 * Pierwsze uruchomienie 0.9.0: gdy nie ma żadnego konta, zakładamy administratora
 * (login z ADMIN_EMAIL, hasło dotychczasowe APP_PASSWORD) i przypisujemy mu wszystkie dotychczasowe dane.
 */
export async function bootstrapAdmin(email: string, password: string) {
  const n = (await query<{ n: number }>('SELECT count(*)::int AS n FROM users')).rows[0].n;
  if (n > 0) return null;
  if (!password) throw new Error('Brak kont w bazie: ustaw APP_PASSWORD (hasło pierwszego administratora) w .env');
  const admin = await createUser({ email, name: 'Administrator', password, isAdmin: true });
  await query('UPDATE vehicles SET user_id=$1 WHERE user_id IS NULL', [admin.id]);
  await query('UPDATE places SET user_id=$1 WHERE user_id IS NULL', [admin.id]);
  await query('UPDATE push_subscriptions SET user_id=$1 WHERE user_id IS NULL', [admin.id]);
  await query(
    `INSERT INTO tesla_accounts (user_id, access_token, refresh_token, expires_at, updated_at)
     SELECT $1, access_token, refresh_token, expires_at, updated_at FROM tesla_tokens WHERE id=1 ON CONFLICT DO NOTHING`, [admin.id]);
  await query(
    `INSERT INTO user_settings (user_id, key, value)
     SELECT $1, key, value FROM settings WHERE key IN ('fuel', 'notifications') ON CONFLICT DO NOTHING`, [admin.id]);
  console.log(`Utworzono konto administratora: ${admin.email}`);
  return admin;
}
