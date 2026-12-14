import type { FastifyInstance } from 'fastify';
import { randomBytes } from 'node:crypto';
import { clearSession, currentUser, setSession } from '../lib/session.js';
import { authenticate, MIN_PASSWORD, normEmail, setPassword, validEmail, verifyPassword } from '../lib/users.js';
import { authorizeUrl, disconnectTesla, exchangeCode, hasTeslaAccount, syncVehicles, virtualKeyUrl } from '../lib/tesla.js';
import { query } from '../db.js';
import { config } from '../config.js';

// Blokada po 5 nieudanych próbach z jednego adresu IP (5 minut)
const failed = new Map<string, { n: number; until: number }>();

/** Logowanie, sesja i połączenie konta Tesli (dostępne bez sesji albo sprawdzające ją samodzielnie). */
export async function authRoutes(app: FastifyInstance) {
  app.post<{ Body: { email?: string; password?: string } }>('/api/login', async (req, reply) => {
    const f = failed.get(req.ip);
    if (f && f.until > Date.now()) return reply.code(429).send({ error: 'Za dużo prób, spróbuj za chwilę' });
    const user = await authenticate(String(req.body?.email ?? ''), String(req.body?.password ?? ''));
    if (!user) {
      const n = (f?.n ?? 0) + 1;
      failed.set(req.ip, { n, until: n >= 5 ? Date.now() + 5 * 60_000 : 0 });
      return reply.code(401).send({ error: 'Zły e-mail lub hasło' });
    }
    failed.delete(req.ip);
    setSession(reply, user);
    return { ok: true };
  });

  app.post('/api/logout', async (_req, reply) => { clearSession(reply); return { ok: true }; });

  app.get('/api/me', async (req) => {
    const u = await currentUser(req);
    if (!u) return { loggedIn: false, teslaConfigured: !!config.tesla.clientId };
    return {
      loggedIn: true,
      user: { id: u.id, email: u.email, name: u.name, isAdmin: u.is_admin, mustChangePassword: u.must_change_password },
      teslaConnected: await hasTeslaAccount(u.id),
      teslaConfigured: !!config.tesla.clientId,
      keyUrl: virtualKeyUrl(),
    };
  });

  // Połączenie konta Tesli (OAuth). Wymaga zalogowania do aplikacji; tokeny trafiają do zalogowanego użytkownika.
  app.get('/auth/tesla', async (req, reply) => {
    if (!(await currentUser(req))) return reply.redirect('/');
    const state = randomBytes(16).toString('hex');
    reply.setCookie('tesla_oauth_state', state, { path: '/auth/tesla', httpOnly: true, sameSite: 'lax', maxAge: 600, secure: config.publicUrl.startsWith('https') });
    return reply.redirect(authorizeUrl(state));
  });

  app.get<{ Querystring: { code?: string; state?: string; error?: string } }>('/auth/tesla/callback', async (req, reply) => {
    const user = await currentUser(req);
    if (!user) return reply.redirect('/');
    const { code, state, error } = req.query;
    if (error) return reply.redirect(`/settings?tesla_error=${encodeURIComponent(error)}`);
    if (!code || !state || state !== req.cookies.tesla_oauth_state) return reply.code(400).send('Nieprawidłowy stan OAuth');
    reply.clearCookie('tesla_oauth_state', { path: '/auth/tesla' });
    await exchangeCode(user.id, code);
    let taken = 0;
    try { taken = (await syncVehicles(user.id)).filter((v) => v.taken).length; } catch (e) { req.log.error(e); }
    return reply.redirect(`/settings?tesla=ok${taken ? `&taken=${taken}` : ''}`);
  });
}

/** Konto zalogowanego użytkownika (w zabezpieczonej części API). */
export async function accountRoutes(app: FastifyInstance) {
  app.post<{ Body: { current?: string; password?: string } }>('/api/account/password', async (req, reply) => {
    const { current, password } = req.body ?? {};
    if (typeof password !== 'string' || password.length < MIN_PASSWORD) return reply.code(400).send({ error: `Nowe hasło musi mieć co najmniej ${MIN_PASSWORD} znaków` });
    const row = (await query<{ password_hash: string }>('SELECT password_hash FROM users WHERE id=$1', [req.user.id])).rows[0];
    if (!row || !(await verifyPassword(String(current ?? ''), row.password_hash))) return reply.code(400).send({ error: 'Obecne hasło jest nieprawidłowe' });
    if (current === password) return reply.code(400).send({ error: 'Nowe hasło musi być inne niż obecne' });
    const u = await setPassword(req.user.id, password, false);
    // Inne urządzenia zostają wylogowane, to zostaje zalogowane
    setSession(reply, u);
    return { ok: true };
  });

  app.patch<{ Body: { name?: string } }>('/api/account', async (req) => {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 80) : undefined;
    if (name !== undefined) await query('UPDATE users SET name=$2 WHERE id=$1', [req.user.id, name || null]);
    return { ok: true };
  });

  // Zmiana e-maila, którym się logujesz (wymaga obecnego hasła)
  app.post<{ Body: { email?: string; current?: string } }>('/api/account/email', async (req, reply) => {
    const email = normEmail(String(req.body?.email ?? ''));
    if (!validEmail(email)) return reply.code(400).send({ error: 'Podaj poprawny adres e-mail' });
    const row = (await query<{ password_hash: string }>('SELECT password_hash FROM users WHERE id=$1', [req.user.id])).rows[0];
    if (!row || !(await verifyPassword(String(req.body?.current ?? ''), row.password_hash))) return reply.code(400).send({ error: 'Hasło jest nieprawidłowe' });
    const taken = await query('SELECT 1 FROM users WHERE lower(email)=$1 AND id<>$2', [email, req.user.id]);
    if (taken.rowCount) return reply.code(409).send({ error: 'Ten adres ma już inne konto' });
    await query('UPDATE users SET email=$2 WHERE id=$1', [req.user.id, email]);
    return { ok: true, email };
  });

  // Odłączenie konta Tesli: usuwa tokeny, historia aut zostaje
  app.delete('/api/tesla', async (req) => { await disconnectTesla(req.user.id); return { ok: true }; });
}
