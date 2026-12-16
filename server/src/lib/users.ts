import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { pool, query } from '../db.js';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export interface User {
  id: number; email: string; name: string | null; is_admin: boolean; disabled: boolean;
  must_change_password: boolean; totp_enabled: boolean; session_epoch: number; created_at: Date; last_login_at: Date | null;
  /** Zgoda na zapis lokalizacji aut: null = jeszcze nie zapytano */
  location_consent: boolean | null;
}

const COLS = 'id, email, name, is_admin, disabled, must_change_password, totp_enabled, session_epoch, created_at, last_login_at, location_consent';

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
export const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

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

export async function createUser(u: { email: string; name?: string | null; password: string; isAdmin?: boolean; mustChange?: boolean }): Promise<User> {
  return (await query<User>(
    `INSERT INTO users (email, name, password_hash, is_admin, must_change_password) VALUES ($1,$2,$3,$4,$5) RETURNING ${COLS}`,
    [normEmail(u.email), u.name?.trim() || null, await hashPassword(u.password), !!u.isAdmin, !!u.mustChange])).rows[0];
}

/** Nowe hasło; epoka sesji rośnie, więc inne zalogowane urządzenia zostają wylogowane. */
export async function setPassword(id: number, password: string, mustChange: boolean): Promise<User> {
  return (await query<User>(
    `UPDATE users SET password_hash=$2, must_change_password=$3, session_epoch=session_epoch+1 WHERE id=$1 RETURNING ${COLS}`,
    [id, await hashPassword(password), mustChange])).rows[0];
}

/** Usuwa auta użytkownika razem z całą ich historią (jazdy, ładowania, pozycje, bateria…) w ramach transakcji. */
async function deleteVehiclesTx(client: import('pg').PoolClient, userId: number) {
  const vins = (await client.query<{ vin: string }>('SELECT vin FROM vehicles WHERE user_id=$1', [userId])).rows.map((r) => r.vin);
  for (const t of ['positions', 'battery_samples', 'connectivity_events', 'software_versions', 'notifications_log']) {
    await client.query(`DELETE FROM ${t} WHERE vin = ANY($1::text[])`, [vins]);
  }
  // drives, charges (z próbkami krzywej ładowania) i vehicle_state znikają kaskadowo z autem
  await client.query('DELETE FROM vehicles WHERE vin = ANY($1::text[])', [vins]);
  return vins;
}

async function inTx<T>(fn: (client: import('pg').PoolClient) => Promise<T>): Promise<T> {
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
    await c.query('DELETE FROM users WHERE id=$1', [id]);
    return vins;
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
