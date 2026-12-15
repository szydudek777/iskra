import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { config } from '../config.js';
import { findActiveUser, type User } from './users.js';

/**
 * Sesja w podpisanym ciasteczku: id użytkownika, „epoka” sesji, data ważności.
 * Zmiana hasła, blokada lub reset przez administratora zwiększa epokę, co unieważnia stare ciasteczka.
 */
const COOKIE = 'iskra_session';
const MAX_AGE_S = 30 * 24 * 3600;

function sign(payload: string, extraKey = '') {
  return createHmac('sha256', config.sessionSecret + extraKey).update(payload).digest('base64url');
}

/** Podpisany token „część.część….podpis” (extraKey wiąże podpis np. z sekretem 2FA). */
export function signToken(parts: (string | number)[], extraKey = '') {
  const payload = parts.join('.');
  return `${payload}.${sign(payload, extraKey)}`;
}

/** Sprawdza podpis tokenu z signToken; zwraca jego części albo null. */
export function readToken(raw: string | undefined, extraKey = ''): string[] | null {
  if (!raw) return null;
  const i = raw.lastIndexOf('.');
  if (i < 0) return null;
  const payload = raw.slice(0, i);
  const sig = raw.slice(i + 1);
  const expected = sign(payload, extraKey);
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  return payload.split('.');
}

export function setSession(reply: FastifyReply, user: Pick<User, 'id' | 'session_epoch'>) {
  const payload = `${user.id}.${user.session_epoch}.${Date.now() + MAX_AGE_S * 1000}.${randomBytes(8).toString('hex')}`;
  reply.setCookie(COOKIE, `${payload}.${sign(payload)}`, {
    path: '/', httpOnly: true, sameSite: 'lax', secure: config.publicUrl.startsWith('https'), maxAge: MAX_AGE_S,
  });
}

export function clearSession(reply: FastifyReply) {
  reply.clearCookie(COOKIE, { path: '/' });
}

/** Odczyt ciasteczka sesji (bez bazy): id użytkownika i epoka, albo null. */
export function parseSession(raw: string | undefined): { userId: number; epoch: number } | null {
  const parts = readToken(raw);
  if (!parts) return null;
  const [id, epoch, exp] = parts.map(Number);
  if (!Number.isInteger(id) || !Number.isInteger(epoch) || !(exp > Date.now())) return null;
  return { userId: id, epoch };
}

/** Zalogowany użytkownik (aktywny, z aktualną epoką sesji) albo null. */
export async function currentUser(req: FastifyRequest): Promise<User | null> {
  const s = parseSession(req.cookies[COOKIE]);
  if (!s) return null;
  const u = await findActiveUser(s.userId);
  return u && u.session_epoch === s.epoch ? u : null;
}
