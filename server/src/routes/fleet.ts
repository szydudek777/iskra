import type { FastifyInstance, FastifyRequest } from 'fastify';
import { HttpError } from '../lib/access.js';
import { fleetCsv, fleetReport, requireFleet } from '../lib/fleet.js';
import { renderFleetPdf } from '../lib/fleetPdf.js';
import { isPeriod, resolvePeriod, warsawToday } from '../lib/period.js';

type Q = { Querystring: { period?: string; lang?: string } };

/** Wersja dla firm: panel floty i raport do pobrania. Tylko dla kont z włączoną flotą. */
export async function fleetRoutes(app: FastifyInstance) {
  const report = async (req: FastifyRequest<Q>) => {
    await requireFleet(req.user);
    const period = req.query.period ?? 'this_month';
    if (!isPeriod(period)) throw new HttpError(400, 'Nieprawidłowy okres');
    return fleetReport(req.vins, await resolvePeriod(period, 30));
  };
  const lang = (req: FastifyRequest<Q>) => (req.query.lang === 'en' ? 'en' : 'pl');
  const file = (req: FastifyRequest<Q>, r: { from: Date; to: Date }, ext: string) =>
    `attachment; filename="${lang(req) === 'en' ? 'fleet-report' : 'raport-floty'}-${warsawToday(r.from)}-${warsawToday(new Date(r.to.getTime() - 1))}.${ext}"`;

  app.get<Q>('/api/fleet', report);
  app.get<Q>('/api/fleet/report.csv', async (req, reply) => {
    const r = await report(req);
    return reply.type('text/csv; charset=utf-8').header('content-disposition', file(req, r, 'csv')).send(fleetCsv(r, lang(req)));
  });
  app.get<Q>('/api/fleet/report.pdf', async (req, reply) => {
    const r = await report(req);
    return reply.type('application/pdf').header('content-disposition', file(req, r, 'pdf')).send(await renderFleetPdf(r, lang(req)));
  });
}
