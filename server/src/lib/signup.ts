import { config } from '../config.js';
import { revokeAllKeys } from './apiKeys.js';
import { pool, query } from '../db.js';
import { mailConfigured, mailContent, trySendMail, welcomeMail, type MailLang } from './mail.js';
import { hashToken, newToken } from './linkToken.js';
import { getSetting, setSetting } from './settings.js';
import { findActiveUser, hashPassword, normEmail, setPassword, type User } from './users.js';

/**
 * Samodzielna rejestracja i „Nie pamiętam hasła”. Oba działają tak samo: mail z jednorazowym linkiem,
 * po kliknięciu użytkownik sam ustawia hasło. Hasło nigdy nie idzie mailem.
 * Konto z rejestracji powstaje dopiero po ustawieniu hasła, więc niepotwierdzony adres nie zajmuje miejsca.
 */

/** Rejestracja: włącza ją administrator (Użytkownicy → Konta). dailyLimit = najwięcej nowych kont w ciągu 24 godzin. */
export interface SignupSettings { open: boolean; dailyLimit: number }
export const SIGNUP_DEFAULTS: SignupSettings = { open: false, dailyLimit: 10 };
export const getSignup = () => getSetting('signup', SIGNUP_DEFAULTS);
export const setSignup = (s: SignupSettings) => setSetting('signup', s);

/** Rejestracja działa, gdy jest włączona i serwer umie wysłać mail z linkiem. */
export const signupOpen = async () => mailConfigured() && (await getSignup()).open;

/** Konta założone samodzielnie w ostatnich 24 godzinach. */
export async function recentSignups(): Promise<number> {
  return (await query<{ n: number }>(`SELECT count(*)::int AS n FROM users WHERE self_signup AND created_at > now() - interval '24 hours'`)).rows[0].n;
}

export type LinkKind = 'signup' | 'reset' | 'invite' | 'welcome';
type MailedKind = Exclude<LinkKind, 'invite'>; // zaproszenia do firmy wysyła fleetTeam.ts
const TTL_HOURS: Record<MailedKind, number> = { signup: 24, reset: 1, welcome: 7 * 24 };

/** Nowy link. Token jest po #, więc przeglądarka nie wysyła go w adresie i nie trafia do logów. */
async function createLink(kind: MailedKind, email: string, userId: number | null, fleet = false): Promise<string> {
  const { token, hash } = newToken();
  await query(
    `INSERT INTO account_links (token_hash, kind, email, user_id, terms_accepted_at, expires_at, fleet)
     VALUES ($1, $2, $3, $4, CASE WHEN $2 = 'signup' THEN now() END, now() + $5 * interval '1 hour', $6)`,
    [hash, kind, email, userId, TTL_HOURS[kind], fleet]);
  return `${config.publicUrl}/set-password#${token}`;
}

/** Niewykorzystane linki kasujemy po wygaśnięciu: adresy osób, które nie dokończyły rejestracji, u nas nie zostają. */
export async function pruneLinks() {
  await query('DELETE FROM account_links WHERE expires_at < now()');
}

/** Mail po wypełnieniu formularza rejestracji. Gdy adres ma już konto, idzie na niego inna wiadomość, a ekran tego nie zdradza. */
export async function requestSignup(email: string, lang: MailLang, fleet = false): Promise<boolean> {
  const exists = (await query('SELECT 1 FROM users WHERE lower(email)=$1', [email])).rowCount;
  if (exists) return trySendMail(email, mailContent('exists', lang, config.publicUrl));
  return trySendMail(email, mailContent('signup', lang, await createLink('signup', email, null, fleet)));
}

/** Mail z linkiem do nowego hasła. Dla nieznanego lub zablokowanego adresu nic nie robi. */
export async function requestReset(email: string, lang: MailLang): Promise<void> {
  const u = (await query<{ id: number; email: string }>('SELECT id, email FROM users WHERE lower(email)=$1 AND NOT disabled', [email])).rows[0];
  if (!u) return;
  await trySendMail(u.email, mailContent('reset', lang, await createLink('reset', email, u.id)));
}

/** Mail do użytkownika, któremu konto założył administrator: login i link do ustawienia pierwszego hasła. */
export async function sendWelcome(user: { id: number; email: string }, lang: MailLang): Promise<boolean> {
  return trySendMail(user.email, welcomeMail(lang, user.email, TTL_HOURS.welcome / 24, await createLink('welcome', normEmail(user.email), user.id)));
}

/** Ważny link albo null (nieznany, wykorzystany lub po terminie). */
export async function readLink(token: string): Promise<{ kind: LinkKind; email: string } | null> {
  return (await query<{ kind: LinkKind; email: string }>(
    `SELECT l.kind, l.email FROM account_links l LEFT JOIN users u ON u.id = l.user_id
     WHERE l.token_hash=$1 AND l.expires_at > now() AND (l.kind IN ('signup', 'invite') OR (NOT u.disabled AND lower(u.email) = l.email))`,
    [hashToken(token)])).rows[0] ?? null;
}

export type CompleteResult =
  | { ok: true; kind: LinkKind; user: User }
  | { ok: false; reason: 'invalid' | 'closed' | 'limit' | 'exists' };

/** Ustawia hasło z linku: zakłada konto (rejestracja) albo ustawia hasło na istniejącym (reset, pierwsze hasło). Link i pozostałe linki na ten adres przestają działać. */
export async function completeLink(token: string, password: string, lang: MailLang): Promise<CompleteResult> {
  const link = await readLink(token);
  if (!link) return { ok: false, reason: 'invalid' };
  if (link.kind === 'reset' || link.kind === 'welcome') {
    // Zajęcie linku jednym poleceniem: z dwóch równoczesnych prób uda się tylko jedna
    const taken = (await query<{ user_id: number }>('DELETE FROM account_links WHERE token_hash=$1 AND expires_at > now() RETURNING user_id', [hashToken(token)])).rows[0];
    if (!taken) return { ok: false, reason: 'invalid' };
    const user = await setPassword(taken.user_id, password, false);
    // Reset to typowa reakcja na włamanie: klucz API utworzony przez kogoś obcego nie może go przeżyć (zwykła zmiana hasła w Ustawieniach kluczy nie rusza)
    await revokeAllKeys(user.id);
    await query('UPDATE users SET email_verified_at=coalesce(email_verified_at, now()) WHERE id=$1', [user.id]);
    // Pierwsze hasło to nie zmiana hasła, więc bez maila z ostrzeżeniem
    if (link.kind === 'reset') void trySendMail(user.email, mailContent('changed', lang, config.publicUrl));
    return { ok: true, kind: link.kind, user };
  }
  // Zaproszenie do firmy działa także przy zamkniętej rejestracji i nie zużywa jej limitu
  const invite = link.kind === 'invite';
  const { open, dailyLimit } = await getSignup();
  if (!invite && !open) return { ok: false, reason: 'closed' };
  // Skrót hasła liczymy przed transakcją, żeby nie trzymać w niej blokad
  const hash = await hashPassword(password);
  const client = await pool.connect();
  let id: number;
  try {
    await client.query('BEGIN');
    // Rejestracje po kolei, żeby równoczesne nie przekroczyły dziennego limitu
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('mileva.signup'))`);
    const n = (await client.query<{ n: number }>(`SELECT count(*)::int AS n FROM users WHERE self_signup AND created_at > now() - interval '24 hours'`)).rows[0].n;
    if (!invite && n >= dailyLimit) { await client.query('ROLLBACK'); return { ok: false, reason: 'limit' }; }
    const used = (await client.query<{ email: string; terms_accepted_at: Date | null; fleet_owner_id: number | null; fleet_role: string | null; fleet_vins: string[] | null; fleet: boolean }>(
      'DELETE FROM account_links WHERE token_hash=$1 AND expires_at > now() RETURNING email, terms_accepted_at, fleet_owner_id, fleet_role, fleet_vins, fleet', [hashToken(token)])).rows[0];
    if (!used) { await client.query('ROLLBACK'); return { ok: false, reason: 'invalid' }; }
    const created = await client.query<{ id: number }>(
      `INSERT INTO users (email, password_hash, self_signup, terms_accepted_at, email_verified_at, fleet_owner_id, fleet_role, trial_exempt, fleet, fleet_vins)
       VALUES ($1, $2, $3, coalesce($4, now()), now(), $5, $6, $7, $8, $9) ON CONFLICT DO NOTHING RETURNING id`,
      // Regulamin przy zaproszeniu akceptuje się na ekranie hasła (sprawdza to trasa). Osoba z firmy nie ma aut, więc i okresu próbnego.
      [used.email, hash, !invite, used.terms_accepted_at, used.fleet_owner_id, used.fleet_role, invite, used.fleet, used.fleet_vins]);
    await client.query('DELETE FROM account_links WHERE email=$1', [used.email]);
    await client.query('COMMIT');
    if (!created.rowCount) return { ok: false, reason: 'exists' };
    id = created.rows[0].id;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
  return { ok: true, kind: link.kind, user: (await findActiveUser(id))! };
}
