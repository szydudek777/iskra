import type { FastifyInstance, FastifyRequest } from 'fastify';
import { HttpError } from '../lib/access.js';
import { fleetCsv, fleetReport, requireFleet } from '../lib/fleet.js';
import { cancelInvite, getTeam, inviteMember, removeMember, setMemberRole } from '../lib/fleetTeam.js';
import { RateLimiter } from '../lib/rateLimit.js';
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

  // Osoby w firmie: zarządza nimi tylko konto firmy (osoba z rolą nie dostanie się tu w ogóle, patrz identify)
  const invites = new RateLimiter(30, 3600_000);
  const found = (ok: boolean) => { if (!ok) throw new HttpError(404, 'Nie znaleziono'); };
  app.get('/api/fleet/team', async (req) => { await requireFleet(req.user); return getTeam(req.user.id); });
  app.post<{ Body: { email?: unknown; role?: unknown; lang?: unknown } }>('/api/fleet/team/invites', async (req) => {
    await requireFleet(req.user);
    if (!invites.hit(String(req.user.id)).ok) throw new HttpError(429, 'Za dużo prób, spróbuj za chwilę');
    await inviteMember(req.user, req.body?.email, req.body?.role, req.body?.lang === 'en' ? 'en' : 'pl');
    return getTeam(req.user.id);
  });
  app.delete<{ Params: { id: string } }>('/api/fleet/team/invites/:id', async (req) => {
    await requireFleet(req.user);
    found(await cancelInvite(req.user.id, req.params.id));
    return getTeam(req.user.id);
  });
  app.patch<{ Params: { id: string }; Body: { role?: unknown } }>('/api/fleet/team/:id', async (req) => {
    await requireFleet(req.user);
    found(await setMemberRole(req.user.id, Number(req.params.id), req.body?.role));
    return getTeam(req.user.id);
  });
  app.delete<{ Params: { id: string } }>('/api/fleet/team/:id', async (req) => {
    await requireFleet(req.user);
    found(await removeMember(req.user.id, Number(req.params.id)));
    return getTeam(req.user.id);
  });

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
