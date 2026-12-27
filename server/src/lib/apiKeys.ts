import { createHash, randomBytes } from 'node:crypto';
import { query } from '../db.js';
import { findActiveUser, type User } from './users.js';

/**
 * Klucze publicznego API (/api/v1). Klucz to „mlv_” + 40 losowych znaków (240 bitów).
 * W bazie leży tylko jego skrót SHA-256: przy tak długim losowym kluczu wolny skrót (scrypt) nie jest potrzebny,
 * a SHA-256 pozwala znaleźć klucz jednym zapytaniem.
 */
export const SCOPES = {
  'vehicles:read': 'Auta i ich bieżący stan (bateria, zasięg, ładowanie, temperatury, opony, zamki, oprogramowanie)',
  'history:read': 'Historia: jazdy, ładowania (z krzywą ładowania) i statystyki',
  'location:read': 'Położenie: współrzędne auta, jazd i ładowań, punkty tras i zapisane miejsca',
} as const;
export type Scope = keyof typeof SCOPES;
export const ALL_SCOPES = Object.keys(SCOPES) as Scope[];
export const isScope = (s: unknown): s is Scope => typeof s === 'string' && s in SCOPES;

export const KEY_PREFIX = 'mlv_';
/** Klucze utworzone przed zmianą nazwy (0.19.0–0.24.x, „evk_”) działają dalej. */
export const LEGACY_PREFIXES = ['evk_'];
export const MAX_KEYS = 20;
export const EXPIRY_DAYS = [30, 90, 365] as const;

export interface ApiKey {
  id: number; name: string; prefix: string; scopes: Scope[];
  created_at: Date; expires_at: Date | null; last_used_at: Date | null;
}

const hashKey = (key: string) => createHash('sha256').update(key).digest('hex');

export async function listKeys(userId: number): Promise<ApiKey[]> {
  return (await query<ApiKey>(
    `SELECT id, name, prefix, scopes, created_at, expires_at, last_used_at FROM api_keys
     WHERE user_id=$1 AND revoked_at IS NULL ORDER BY created_at DESC`, [userId])).rows;
}

/** Nowy klucz: zwraca pełny klucz (do pokazania raz) i jego dane. */
export async function createKey(userId: number, opts: { name: string; scopes: Scope[]; expiresDays: number | null }) {
  const key = KEY_PREFIX + randomBytes(30).toString('base64url');
  const r = await query<ApiKey>(
    `INSERT INTO api_keys (user_id, name, prefix, key_hash, scopes, expires_at)
     VALUES ($1, $2, $3, $4, $5, CASE WHEN $6::int IS NULL THEN NULL ELSE now() + make_interval(days => $6::int) END)
     RETURNING id, name, prefix, scopes, created_at, expires_at, last_used_at`,
    [userId, opts.name, key.slice(0, 12), hashKey(key), opts.scopes, opts.expiresDays]);
  return { key, ...r.rows[0] };
}

export async function activeKeyCount(userId: number): Promise<number> {
  return (await query<{ n: number }>(
    `SELECT count(*)::int AS n FROM api_keys WHERE user_id=$1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > now())`,
    [userId])).rows[0].n;
}

export async function revokeKey(userId: number, id: number): Promise<boolean> {
  const r = await query('UPDATE api_keys SET revoked_at=now() WHERE id=$1 AND user_id=$2 AND revoked_at IS NULL', [id, userId]);
  return (r.rowCount ?? 0) > 0;
}

/** Unieważnia wszystkie klucze konta. */
export const revokeAllKeys = (userId: number) => query('UPDATE api_keys SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL', [userId]);

export type KeyAuth = { user: User; key: { id: number; name: string; scopes: Scope[]; expires_at: Date | null } };

/**
 * Sprawdza klucz z nagłówka Authorization. Zwraca użytkownika i klucz albo null
 * (nieznany, unieważniony, przeterminowany klucz, zablokowane konto albo konto z hasłem startowym).
 */
export async function authenticateKey(raw: string): Promise<KeyAuth | null> {
  if (![KEY_PREFIX, ...LEGACY_PREFIXES].some((p) => raw.startsWith(p)) || raw.length < 20 || raw.length > 100) return null;
  const k = (await query<{ id: number; user_id: number; name: string; scopes: Scope[]; expires_at: Date | null; last_used_at: Date | null }>(
    `SELECT id, user_id, name, scopes, expires_at, last_used_at FROM api_keys
     WHERE key_hash=$1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > now())`, [hashKey(raw)])).rows[0];
  if (!k) return null;
  const user = await findActiveUser(k.user_id);
  if (!user || user.must_change_password) return null;
  // Ostatnie użycie zapisujemy najwyżej raz na minutę, żeby nie pisać do bazy przy każdym zapytaniu
  if (!k.last_used_at || Date.now() - new Date(k.last_used_at).getTime() > 60_000) {
    await query('UPDATE api_keys SET last_used_at=now() WHERE id=$1', [k.id]);
  }
  return { user, key: { id: k.id, name: k.name, scopes: k.scopes.filter(isScope), expires_at: k.expires_at } };
}

/** Klucz z nagłówka „Authorization: Bearer mlv_…”; undefined, gdy nagłówka brak. */
export function bearer(header: string | undefined): string | undefined {
  if (!header) return undefined;
  const m = /^Bearer\s+(\S+)\s*$/i.exec(header);
  return m ? m[1] : '';
}
