import type { FastifyReply, FastifyRequest } from 'fastify';
import { randomBytes } from 'node:crypto';
import QRCode from 'qrcode';
import { config } from '../config.js';
import { query } from '../db.js';
import { readToken, signToken } from './session.js';
import { seal, unsealOpt } from './secrets.js';
import { findActiveUser, type User } from './users.js';
import { hashBackupCode, newBackupCodes, newSecret, normBackupCode, otpauthUrl, verifyTotp } from './totp.js';

/**
 * Weryfikacja dwuetapowa: po poprawnym haśle użytkownik z włączonym 2FA dostaje tylko krótkie ciasteczko
 * „czeka na kod” (5 minut). Pełna sesja powstaje dopiero po kodzie z aplikacji albo kodzie zapasowym.
 * Opcja „Zapamiętaj to urządzenie” zapisuje ciasteczko zaufanego urządzenia na 30 dni.
 */
const PENDING = 'iskra_2fa';
const PENDING_S = 5 * 60;
/** Osobny podpis: bez niego ciasteczko „czeka na kod” miałoby tę samą budowę co sesja i dałoby się nim wejść na konto bez kodu. */
const PENDING_KEY = ':2fa-pending';
const TRUST = 'iskra_trusted';
const TRUST_S = 30 * 24 * 3600;
const secure = () => config.publicUrl.startsWith('https');

interface Secrets { totp_secret: string | null; totp_pending_secret: string | null; totp_last_step: string | null; totp_backup_codes: string[] }

async function secrets(userId: number): Promise<Secrets | null> {
  const r = (await query<Secrets>('SELECT totp_secret, totp_pending_secret, totp_last_step, totp_backup_codes FROM users WHERE id=$1', [userId])).rows[0];
  // Sekrety są w bazie zaszyfrowane (0.15.0)
  return r ? { ...r, totp_secret: unsealOpt(r.totp_secret), totp_pending_secret: unsealOpt(r.totp_pending_secret) } : null;
}

// --- Logowanie ---

export function setPending(reply: FastifyReply, user: Pick<User, 'id' | 'session_epoch'>) {
  reply.setCookie(PENDING, signToken([user.id, user.session_epoch, Date.now() + PENDING_S * 1000, randomBytes(8).toString('hex')], PENDING_KEY), {
    path: '/api/login', httpOnly: true, sameSite: 'strict', secure: secure(), maxAge: PENDING_S,
  });
}

export function clearPending(reply: FastifyReply) {
  reply.clearCookie(PENDING, { path: '/api/login' });
}

/** Użytkownik, który podał już poprawne hasło i czeka na drugi krok (albo null, gdy minęło 5 minut). */
export async function pendingUser(req: FastifyRequest): Promise<User | null> {
  const p = readToken(req.cookies[PENDING], PENDING_KEY);
  if (!p) return null;
  const [id, epoch, exp] = p.map(Number);
  if (!(exp > Date.now())) return null;
  const u = await findActiveUser(id);
  return u && u.session_epoch === epoch && u.totp_enabled ? u : null;
}

/** Zaufane urządzenie: podpis jest związany z sekretem 2FA i epoką sesji, więc zmiana hasła albo nowe 2FA je unieważnia. */
export async function setTrusted(reply: FastifyReply, user: Pick<User, 'id' | 'session_epoch'>) {
  const s = await secrets(user.id);
  if (!s?.totp_secret) return;
  reply.setCookie(TRUST, signToken([user.id, user.session_epoch, Date.now() + TRUST_S * 1000], s.totp_secret), {
    path: '/api/login', httpOnly: true, sameSite: 'strict', secure: secure(), maxAge: TRUST_S,
  });
}

export async function isTrusted(req: FastifyRequest, user: Pick<User, 'id' | 'session_epoch'>): Promise<boolean> {
  const s = await secrets(user.id);
  if (!s?.totp_secret) return false;
  const p = readToken(req.cookies[TRUST], s.totp_secret);
  if (!p) return false;
  const [id, epoch, exp] = p.map(Number);
  return id === user.id && epoch === user.session_epoch && exp > Date.now();
}

/**
 * Sprawdza kod drugiego kroku: 6 cyfr z aplikacji albo kod zapasowy (który od razu przepada).
 * Zwraca rodzaj użytego kodu albo null.
 */
export async function checkCode(userId: number, code: string): Promise<{ kind: 'totp' | 'backup'; backupLeft: number } | null> {
  const s = await secrets(userId);
  if (!s?.totp_secret) return null;
  const clean = String(code ?? '').trim();
  if (/^\d[\d\s]*$/.test(clean)) {
    const last = s.totp_last_step === null ? null : Number(s.totp_last_step);
    const step = verifyTotp(s.totp_secret, clean, last);
    if (step === null) return null;
    // Warunek w UPDATE chroni przed dwoma równoczesnymi logowaniami tym samym kodem
    const r = await query('UPDATE users SET totp_last_step=$2 WHERE id=$1 AND (totp_last_step IS NULL OR totp_last_step < $2)', [userId, step]);
    return r.rowCount ? { kind: 'totp', backupLeft: s.totp_backup_codes.length } : null;
  }
  if (normBackupCode(clean).length !== 8) return null;
  const h = hashBackupCode(clean);
  const r = await query<{ n: number }>(
    `UPDATE users SET totp_backup_codes = array_remove(totp_backup_codes, $2) WHERE id=$1 AND $2 = ANY(totp_backup_codes)
     RETURNING cardinality(totp_backup_codes) AS n`, [userId, h]);
  return r.rowCount ? { kind: 'backup', backupLeft: r.rows[0].n } : null;
}

// Blokada po 5 błędnych kodach dla konta – osobno od blokady haseł po adresie IP.
// Każda kolejna blokada trwa dwa razy dłużej (5 min, 10 min, 20 min… do 24 h), więc zgadywanie kodów
// przez całe dni przestaje mieć sens. Poprawny kod zeruje licznik.
const LOCK_BASE_MS = 5 * 60_000;
const LOCK_MAX_MS = 24 * 3600_000;
const failures = new Map<number, { n: number; locks: number; until: number }>();
export function codeLocked(userId: number) {
  const f = failures.get(userId);
  return !!f && f.until > Date.now();
}
export function codeFailed(userId: number) {
  const f = failures.get(userId) ?? { n: 0, locks: 0, until: 0 };
  const n = f.n + 1;
  if (n < 5) { failures.set(userId, { ...f, n }); return; }
  const locks = f.locks + 1;
  failures.set(userId, { n: 0, locks, until: Date.now() + Math.min(LOCK_BASE_MS * 2 ** (locks - 1), LOCK_MAX_MS) });
}
export function codeOk(userId: number) { failures.delete(userId); }

/**
 * Sprawdza kod z blokadą po błędnych próbach (logowanie i ustawienia konta mają wspólny licznik).
 * Próbę liczymy przed sprawdzeniem, więc wysłanie wielu kodów naraz nie omija blokady.
 */
export async function tryCode(userId: number, code: string): Promise<'locked' | 'wrong' | { kind: 'totp' | 'backup'; backupLeft: number }> {
  if (codeLocked(userId)) return 'locked';
  codeFailed(userId);
  const r = await checkCode(userId, code);
  if (!r) return 'wrong';
  codeOk(userId);
  return r;
}

// --- Ustawienia konta ---

export async function status(userId: number) {
  const r = (await query<{ totp_enabled: boolean; n: number }>('SELECT totp_enabled, cardinality(totp_backup_codes) AS n FROM users WHERE id=$1', [userId])).rows[0];
  return { enabled: !!r?.totp_enabled, backupCodesLeft: r?.totp_enabled ? r.n : 0 };
}

/** Pierwszy krok włączania: nowy sekret (jeszcze nieaktywny) i kod QR do zeskanowania. */
export async function startSetup(user: Pick<User, 'id' | 'email'>) {
  const secret = newSecret();
  await query('UPDATE users SET totp_pending_secret=$2 WHERE id=$1', [user.id, seal(secret)]);
  const url = otpauthUrl(secret, user.email);
  const qrSvg = await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
  return { secret, otpauthUrl: url, qrSvg };
}

/** Drugi krok włączania: kod z aplikacji potwierdza, że sekret jest dobrze zapisany. Zwraca kody zapasowe (pokazywane raz). */
export async function confirmSetup(userId: number, code: string): Promise<string[] | null> {
  const s = await secrets(userId);
  if (!s?.totp_pending_secret) return null;
  const step = verifyTotp(s.totp_pending_secret, String(code ?? ''));
  if (step === null) return null;
  const codes = newBackupCodes();
  await query(
    `UPDATE users SET totp_enabled=true, totp_secret=totp_pending_secret, totp_pending_secret=NULL, totp_last_step=$2, totp_backup_codes=$3
     WHERE id=$1`, [userId, step, codes.map(hashBackupCode)]);
  return codes;
}

export async function newCodes(userId: number): Promise<string[]> {
  const codes = newBackupCodes();
  await query('UPDATE users SET totp_backup_codes=$2 WHERE id=$1', [userId, codes.map(hashBackupCode)]);
  return codes;
}

/** Wyłączenie 2FA (przez użytkownika albo administratora, gdy ktoś zgubił telefon i kody). */
export async function disable(userId: number) {
  return query(
    `UPDATE users SET totp_enabled=false, totp_secret=NULL, totp_pending_secret=NULL, totp_last_step=NULL, totp_backup_codes='{}' WHERE id=$1`, [userId]);
}
