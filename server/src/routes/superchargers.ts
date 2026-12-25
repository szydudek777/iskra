import type { FastifyInstance } from 'fastify';
import { HttpError, scope } from '../lib/access.js';
import { resolvePeriod } from '../lib/period.js';
import { RateLimiter } from '../lib/rateLimit.js';
import { listSuperchargers, superchargerAccess, superchargerInvoice, syncSuperchargers } from '../lib/superchargers.js';

/** Historia Superchargerów z konta Tesli (strona Ładowania). */
export async function superchargerRoutes(app: FastifyInstance) {
  const manual = new RateLimiter(6, 3600_000);

  app.get<{ Querystring: { vin?: string; period?: string; days?: string } }>('/api/superchargers', async (req) => {
    const range = await resolvePeriod(req.query.period, Math.min(Math.max(Number(req.query.days ?? 30) || 30, 1), 3650));
    const [access, list] = await Promise.all([superchargerAccess(req.user.id), listSuperchargers(scope(req, req.query.vin), range)]);
    return { access, ...list };
  });

  app.post('/api/superchargers/sync', async (req) => {
    if (!(await superchargerAccess(req.user.id)).granted) throw new HttpError(409, 'Najpierw połącz historię Superchargerów z kontem Tesli');
    if (!manual.hit(String(req.user.id)).ok) throw new HttpError(429, 'Historię odświeżono już kilka razy w tej godzinie. Spróbuj później');
    try {
      await syncSuperchargers(req.user.id);
    } catch (e) {
      req.log.warn(e);
      throw new HttpError(502, 'Nie udało się pobrać historii z Tesli. Spróbuj później');
    }
    return { ok: true };
  });

  app.get<{ Params: { id: string; invoice: string } }>('/api/superchargers/:id/invoices/:invoice', async (req, reply) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id)) throw new HttpError(404, 'Nie ma takiej faktury');
    const { pdf, fileName } = await superchargerInvoice(req.user.id, req.vins, id, req.params.invoice);
    return reply.header('content-type', 'application/pdf').header('content-disposition', `attachment; filename="${fileName}"`)
      .header('cache-control', 'no-store').send(pdf);
  });
}
