import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { config } from '../config.js';
import { query } from '../db.js';

/**
 * Szyfrowanie wrażliwych wartości w bazie (tokeny Tesli, sekrety weryfikacji dwuetapowej): AES-256-GCM.
 * Klucz: DATA_KEY z .env (32 bajty w base64) albo, gdy go nie ma, klucz wyprowadzony z SESSION_SECRET.
 * Sama kopia bazy (np. wyciek kopii zapasowej) nie wystarcza więc do przejęcia dostępu do aut.
 * Uwaga: zmiana DATA_KEY lub SESSION_SECRET (bez DATA_KEY) unieważnia zapisane tokeny – trzeba ponownie połączyć konto Tesli.
 */
const PREFIX = 'enc1:';
let cached: Buffer | null = null;

function key(): Buffer {
  if (cached) return cached;
  if (config.dataKey) {
    const k = Buffer.from(config.dataKey, 'base64');
    if (k.length !== 32) throw new Error('DATA_KEY musi mieć 32 bajty zapisane w base64 (np. openssl rand -base64 32)');
    cached = k;
  } else {
    cached = Buffer.from(hkdfSync('sha256', config.sessionSecret, 'iskra', 'iskra-data-key-v1', 32));
  }
  return cached;
}

export const isSealed = (v: string) => v.startsWith(PREFIX);

export function seal(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return PREFIX + Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
}

/** Odszyfrowanie; wartość zapisana przed 0.15.0 (bez prefiksu) wraca bez zmian. */
export function unseal(v: string): string {
  if (!isSealed(v)) return v;
  const b = Buffer.from(v.slice(PREFIX.length), 'base64');
  const d = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}

export const sealOpt = (v: string | null) => (v === null ? null : seal(v));
export const unsealOpt = (v: string | null) => (v === null ? null : unseal(v));

/**
 * Przy starcie: szyfruje wartości zapisane jeszcze jawnym tekstem i czyści starą tabelę tesla_tokens
 * (sprzed 0.9.0, potrzebną tylko do jednorazowego przeniesienia tokenów do konta administratora).
 */
export async function sealStoredSecrets() {
  const t = await query<{ user_id: number; access_token: string; refresh_token: string }>(
    `SELECT user_id, access_token, refresh_token FROM tesla_accounts WHERE access_token NOT LIKE '${PREFIX}%' OR refresh_token NOT LIKE '${PREFIX}%'`);
  for (const r of t.rows) {
    await query('UPDATE tesla_accounts SET access_token=$2, refresh_token=$3 WHERE user_id=$1',
      [r.user_id, isSealed(r.access_token) ? r.access_token : seal(r.access_token), isSealed(r.refresh_token) ? r.refresh_token : seal(r.refresh_token)]);
  }
  const u = await query<{ id: number; totp_secret: string | null; totp_pending_secret: string | null }>(
    `SELECT id, totp_secret, totp_pending_secret FROM users
     WHERE (totp_secret IS NOT NULL AND totp_secret NOT LIKE '${PREFIX}%') OR (totp_pending_secret IS NOT NULL AND totp_pending_secret NOT LIKE '${PREFIX}%')`);
  for (const r of u.rows) {
    const s = (v: string | null) => (v === null || isSealed(v) ? v : seal(v));
    await query('UPDATE users SET totp_secret=$2, totp_pending_secret=$3 WHERE id=$1', [r.id, s(r.totp_secret), s(r.totp_pending_secret)]);
  }
  await query('DELETE FROM tesla_tokens');
  return { teslaAccounts: t.rowCount ?? 0, users: u.rowCount ?? 0 };
}
