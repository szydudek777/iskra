import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { config } from '../config.js';

/** Prosta sesja w podpisanym ciasteczku – aplikacja ma jednego użytkownika (właściciela auta). */
const COOKIE = 'iskra_session';
const MAX_AGE_S = 30 * 24 * 3600;

function sign(payload: string) {
  return createHmac('sha256', config.sessionSecret).update(payload).digest('base64url');
}

export function checkPassword(given: string): boolean {
  const a = Buffer.from(createHmac('sha256', 'pw').update(given).digest());
  const b = Buffer.from(createHmac('sha256', 'pw').update(config.appPassword).digest());
  return timingSafeEqual(a, b);
}

export function setSession(reply: FastifyReply) {
  const payload = `${Date.now() + MAX_AGE_S * 1000}.${randomBytes(8).toString('hex')}`;
  reply.setCookie(COOKIE, `${payload}.${sign(payload)}`, {
    path: '/', httpOnly: true, sameSite: 'lax', secure: config.publicUrl.startsWith('https'), maxAge: MAX_AGE_S,
  });
}

export function clearSession(reply: FastifyReply) {
  reply.clearCookie(COOKIE, { path: '/' });
}

export function isLoggedIn(req: FastifyRequest): boolean {
  const raw = req.cookies[COOKIE];
  if (!raw) return false;
  const i = raw.lastIndexOf('.');
  const payload = raw.slice(0, i);
  const sig = raw.slice(i + 1);
  const expected = sign(payload);
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return false;
  return Number(payload.split('.')[0]) > Date.now();
}
