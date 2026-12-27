import type { FastifyRequest } from 'fastify';
import { config } from '../config.js';
import { pool, query } from '../db.js';
import { HttpError, userVins } from './access.js';
import { fleetVins, fleetVisible } from './fleet.js';
import { inviteMail, mailConfigured, trySendMail, type MailLang } from './mail.js';
import { newToken } from './linkToken.js';
import { deleteUser, findActiveUser, normEmail, validEmail, type User } from './users.js';

/**
 * Konto firmy z rolami. Właściciel to konto z podłączoną Teslą; zaprasza osoby, które mają własne logowanie.
 * manager: panel floty i ekrany aut (z trasami), tylko do odczytu; viewer: wyłącznie panel i raporty, bez lokalizacji.
 */
export type FleetRole = 'manager' | 'viewer';
export const isFleetRole = (v: unknown): v is FleetRole => v === 'manager' || v === 'viewer';
export const MAX_MEMBERS = 20;
const INVITE_DAYS = 7;

/** Trasy panelu floty: dla obu ról. */
const PANEL = new Set(['/api/fleet', '/api/fleet/report.csv', '/api/fleet/report.pdf']);
/** Odczyt danych aut: tylko manager. Czego nie ma na liście, tego osoba z firmy nie otworzy, więc nowa trasa jest domyślnie zamknięta. */
const CARS = new Set([
  '/api/vehicles', '/api/vehicles/:vin/details', '/api/drives', '/api/drives/:id', '/api/drives/series', '/api/drives/heatmap', '/api/drives/records',
  '/api/charges', '/api/charges/:id/curve', '/api/charges/curves', '/api/charges/summary', '/api/charges/series',
  '/api/stats/summary', '/api/stats/consumption', '/api/stats/efficiency', '/api/stats/monthly', '/api/stats/idle', '/api/routes', '/api/config',
  '/api/battery', '/api/battery/report.pdf', '/api/battery/history', '/api/fuel-prices', '/api/settings/fuel', '/api/software', '/api/activity',
  '/api/superchargers', '/api/superchargers/:id/invoices/:invoice',
]);
/** Własne konto osoby z firmy: hasło, e-mail i weryfikacja dwuetapowa. Bez kluczy API i usuwania konta (usuwa je firma). */
const OWN = (path: string) => /^\/api\/account(\/password|\/email|\/2fa(\/.*)?)?$/.test(path);

const NO_ACCESS = 'Twoja rola w firmie nie obejmuje tej funkcji';

/** Firma osoby z rolą; null, gdy to zwykłe konto albo firma straciła dostęp do wersji dla firm. */
export async function fleetOwner(user: User): Promise<User | null> {
  if (!user.fleet_owner_id) return null;
  const owner = await findActiveUser(user.fleet_owner_id);
  return owner && await fleetVisible(owner) ? owner : null;
}

/**
 * Kto pyta i o czyje auta. Zwykłe konto widzi swoje auta. Osoba z firmy na dozwolonych trasach dostaje do odczytu auta firmy należące do floty:
 * req.user to wtedy konto firmy bez uprawnień administratora, z rolą tej osoby w fleet_role, a na trasach własnego konta ona sama, bez aut.
 */
export async function identify(req: FastifyRequest, user: User): Promise<{ user: User; vins: string[] }> {
  if (!user.fleet_owner_id) return { user, vins: await userVins(user.id) };
  const path = req.routeOptions.url ?? '';
  if (OWN(path)) return { user, vins: [] };
  const read = req.method === 'GET' || req.method === 'HEAD';
  if (!read || !(PANEL.has(path) || (user.fleet_role === 'manager' && CARS.has(path)))) throw new HttpError(403, NO_ACCESS);
  const owner = await fleetOwner(user);
  if (!owner) throw new HttpError(404, 'Panel floty jest dostępny w wersji dla firm');
  return { user: { ...owner, is_admin: false, fleet: true, fleet_role: user.fleet_role }, vins: await fleetVins(owner.id) };
}

export interface TeamMember { id: number; email: string; name: string | null; role: FleetRole; disabled: boolean; created_at: Date; last_login_at: Date | null }
export interface TeamInvite { id: string; email: string; role: FleetRole; expires_at: Date }
export interface Team { members: TeamMember[]; invites: TeamInvite[]; max: number; mailConfigured: boolean }

export async function getTeam(ownerId: number): Promise<Team> {
  const [members, invites] = await Promise.all([
    query<TeamMember>('SELECT id, email, name, fleet_role AS role, disabled, created_at, last_login_at FROM users WHERE fleet_owner_id=$1 ORDER BY created_at', [ownerId]),
    // Skrót tokenu nie wystarczy do użycia linku, więc może być identyfikatorem
    query<TeamInvite>('SELECT token_hash AS id, email, fleet_role AS role, expires_at FROM account_links WHERE fleet_owner_id=$1 AND expires_at > now() ORDER BY created_at', [ownerId]),
  ]);
  return { members: members.rows, invites: invites.rows, max: MAX_MEMBERS, mailConfigured: mailConfigured() };
}

/** Zaproszenie mailem. Ponowne na ten sam adres zastępuje poprzednie (nowa rola, nowy link). */
export async function inviteMember(owner: User, rawEmail: unknown, role: unknown, lang: MailLang): Promise<void> {
  const email = normEmail(String(rawEmail ?? ''));
  if (!validEmail(email)) throw new HttpError(400, 'Podaj poprawny adres e-mail');
  if (!isFleetRole(role)) throw new HttpError(400, 'Nieprawidłowe dane w zapytaniu');
  if (!mailConfigured()) throw new HttpError(409, 'Wysyłka maili jest wyłączona. Napisz do administratora.');
  const { token, hash } = newToken();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Zaproszenia jednej firmy po kolei, żeby równoczesne nie przekroczyły limitu osób
    await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [owner.id]);
    if ((await client.query('SELECT 1 FROM users WHERE lower(email)=$1', [email])).rowCount) throw new HttpError(409, 'Ten adres ma już konto w Milevie. Podaj inny.');
    await client.query('DELETE FROM account_links WHERE fleet_owner_id=$1 AND email=$2', [owner.id, email]);
    const n = (await client.query<{ n: number }>(
      `SELECT (SELECT count(*) FROM users WHERE fleet_owner_id=$1)::int + (SELECT count(*) FROM account_links WHERE fleet_owner_id=$1 AND expires_at > now())::int AS n`, [owner.id])).rows[0].n;
    if (n >= MAX_MEMBERS) throw new HttpError(409, `Do firmy możesz dodać najwyżej ${MAX_MEMBERS} osób`);
    await client.query(
      `INSERT INTO account_links (token_hash, kind, email, fleet_owner_id, fleet_role, expires_at) VALUES ($1, 'invite', $2, $3, $4, now() + $5 * interval '1 day')`,
      [hash, email, owner.id, role, INVITE_DAYS]);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
  const url = `${config.publicUrl}/set-password#${token}`;
  if (!await trySendMail(email, inviteMail(lang, owner.name ?? owner.email, role, INVITE_DAYS, url))) {
    await query('DELETE FROM account_links WHERE token_hash=$1', [hash]);
    throw new HttpError(502, 'Nie udało się wysłać maila. Spróbuj ponownie za chwilę.');
  }
}

export async function cancelInvite(ownerId: number, id: string): Promise<boolean> {
  return !!(await query('DELETE FROM account_links WHERE token_hash=$1 AND fleet_owner_id=$2', [id, ownerId])).rowCount;
}

export async function setMemberRole(ownerId: number, id: number, role: unknown): Promise<boolean> {
  if (!isFleetRole(role)) throw new HttpError(400, 'Nieprawidłowe dane w zapytaniu');
  return !!(await query('UPDATE users SET fleet_role=$3 WHERE id=$1 AND fleet_owner_id=$2', [id, ownerId, role])).rowCount;
}

/** Usuwa osobę razem z jej kontem: poza dostępem do firmy to konto niczego nie zawiera. */
export async function removeMember(ownerId: number, id: number): Promise<boolean> {
  if (!(await query('SELECT 1 FROM users WHERE id=$1 AND fleet_owner_id=$2', [id, ownerId])).rowCount) return false;
  await deleteUser(id);
  return true;
}
