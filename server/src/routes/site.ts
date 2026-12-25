import type { FastifyInstance } from 'fastify';
import { parseAccessRequest, sendAccessRequest } from '../lib/accessRequest.js';
import { mailConfigured } from '../lib/mail.js';
import { ipKey, RateLimiter } from '../lib/rateLimit.js';

// Osobny limit łączny: zasypanie formularza nie może zablokować „Nie pamiętam hasła”
const perIp = new RateLimiter(5, 3600_000);
const total = new RateLimiter(30, 3600_000);

/**
 * Trasy dla strony produktu, bez logowania. Strona jest statyczna, więc Caddy przekazuje tu
 * POST https://mileva-app.com/api/access-request (deploy/caddy/Caddyfile). Teksty błędów pokazuje sama strona, w swoim języku.
 */
export async function siteRoutes(app: FastifyInstance) {
  app.post<{ Body: { topic?: unknown } }>('/api/access-request', { bodyLimit: 16_384 }, async (req, reply) => {
    if (!mailConfigured()) return reply.code(503).send({ error: 'Wysyłka maili jest wyłączona' });
    const r = parseAccessRequest(req.body);
    if (!r) return reply.code(400).send({ error: 'Podaj poprawny adres e-mail' });
    if (!perIp.hit(ipKey(req.ip)).ok) return reply.code(429).send({ error: 'Za dużo prób, spróbuj za chwilę' });
    // Pole niewidoczne na stronie: wypełniają je tylko automaty. Odpowiadamy jak zwykle, ale nic nie wysyłamy.
    if (req.body.topic) {
      req.log.info('prośba o dostęp odrzucona jako spam');
      return { ok: true };
    }
    if (!total.hit('all').ok) return reply.code(429).send({ error: 'Za dużo prób, spróbuj za chwilę' });
    if (!(await sendAccessRequest(r))) return reply.code(502).send({ error: 'Nie udało się wysłać maila. Spróbuj ponownie za chwilę.' });
    return { ok: true };
  });
}
