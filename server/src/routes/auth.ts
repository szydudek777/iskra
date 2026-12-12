import type { FastifyInstance } from 'fastify';
import { randomBytes } from 'node:crypto';
import { checkPassword, clearSession, isLoggedIn, setSession } from '../lib/session.js';
import { authorizeUrl, exchangeCode, hasTeslaAccount, syncVehicles } from '../lib/tesla.js';
import { config } from '../config.js';

const failed = new Map<string, { n: number; until: number }>();

export async function authRoutes(app: FastifyInstance) {
  app.post<{ Body: { password?: string } }>('/api/login', async (req, reply) => {
    const f = failed.get(req.ip);
    if (f && f.until > Date.now()) return reply.code(429).send({ error: 'Za dużo prób, spróbuj za chwilę' });
    if (!checkPassword(req.body?.password ?? '')) {
      const n = (f?.n ?? 0) + 1;
      failed.set(req.ip, { n, until: n >= 5 ? Date.now() + 5 * 60_000 : 0 });
      return reply.code(401).send({ error: 'Złe hasło' });
    }
    failed.delete(req.ip);
    setSession(reply);
    return { ok: true };
  });

  app.post('/api/logout', async (_req, reply) => { clearSession(reply); return { ok: true }; });

  app.get('/api/me', async (req) => ({
    loggedIn: isLoggedIn(req),
    teslaConnected: isLoggedIn(req) ? await hasTeslaAccount() : undefined,
    teslaConfigured: !!config.tesla.clientId,
  }));

  // Połączenie konta Tesli (OAuth). Wymaga zalogowania do aplikacji.
  app.get('/auth/tesla', async (req, reply) => {
    if (!isLoggedIn(req)) return reply.redirect('/');
    const state = randomBytes(16).toString('hex');
    reply.setCookie('tesla_oauth_state', state, { path: '/auth/tesla', httpOnly: true, sameSite: 'lax', maxAge: 600, secure: config.publicUrl.startsWith('https') });
    return reply.redirect(authorizeUrl(state));
  });

  app.get<{ Querystring: { code?: string; state?: string; error?: string } }>('/auth/tesla/callback', async (req, reply) => {
    if (!isLoggedIn(req)) return reply.redirect('/');
    const { code, state, error } = req.query;
    if (error) return reply.redirect(`/settings?tesla_error=${encodeURIComponent(error)}`);
    if (!code || !state || state !== req.cookies.tesla_oauth_state) return reply.code(400).send('Nieprawidłowy stan OAuth');
    reply.clearCookie('tesla_oauth_state', { path: '/auth/tesla' });
    await exchangeCode(code);
    try { await syncVehicles(); } catch (e) { req.log.error(e); }
    return reply.redirect('/settings?tesla=ok');
  });
}
