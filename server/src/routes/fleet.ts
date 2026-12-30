import type { FastifyInstance, FastifyRequest } from 'fastify';
import { assertOwns, HttpError } from '../lib/access.js';
import { fleetCsv, fleetImages, fleetPositions, fleetReport, fleetVins, fleetWarranties, requireFleet, setInFleet, setOwnFleet } from '../lib/fleet.js';
import { cancelInvite, getTeam, inviteMember, removeMember, updateMember } from '../lib/fleetTeam.js';
import { RateLimiter } from '../lib/rateLimit.js';
import { renderFleetPdf } from '../lib/fleetPdf.js';
import { normEmail, validEmail } from '../lib/users.js';
import { isPeriod, resolvePeriod, warsawToday } from '../lib/period.js';

type Q = { Querystring: { period?: string; lang?: string } };

/** Wersja dla firm: panel floty i raport do pobrania. Tylko dla kont z włączoną flotą. */
export async function fleetRoutes(app: FastifyInstance) {
  const report = async (req: FastifyRequest<Q>) => {
    await requireFleet(req.user);
    const period = req.query.period ?? 'this_month';
    if (!isPeriod(period)) throw new HttpError(400, 'Nieprawidłowy okres');
    // Osoba z firmy ma w req.vins tylko auta, które jej pokazano (identify)
    return fleetReport(req.user.fleet_role ? req.vins : await fleetVins(req.user.id), await resolvePeriod(period, 30));
  };
  const lang = (req: FastifyRequest<Q>) => (req.query.lang === 'en' ? 'en' : 'pl');
  const file = (req: FastifyRequest<Q>, r: { from: Date; to: Date }, ext: string) =>
    `attachment; filename="${lang(req) === 'en' ? 'fleet-report' : 'raport-floty'}-${warsawToday(r.from)}-${warsawToday(new Date(r.to.getTime() - 1))}.${ext}"`;

  // Włączenie floty na własnym koncie (gdy administrator na to pozwala) i wybór aut, które do niej należą
  app.put<{ Body: { enabled?: unknown } }>('/api/account/fleet', async (req) => {
    if (typeof req.body?.enabled !== 'boolean') throw new HttpError(400, 'Nieprawidłowe dane w zapytaniu');
    await setOwnFleet(req.user, req.body.enabled);
    return { ok: true };
  });
  app.put<{ Params: { vin: string }; Body: { in_fleet?: unknown } }>('/api/fleet/vehicles/:vin', async (req) => {
    await requireFleet(req.user);
    assertOwns(req, req.params.vin);
    if (typeof req.body?.in_fleet !== 'boolean') throw new HttpError(400, 'Nieprawidłowe dane w zapytaniu');
    await setInFleet(req.params.vin, req.body.in_fleet);
    return { ok: true };
  });

  // Osoby w firmie: zarządza nimi tylko konto firmy (osoba z rolą nie dostanie się tu w ogóle, patrz identify)
  const invites = new RateLimiter(30, 3600_000);
  // Na odbiorcę, ze wszystkich firm razem: zaproszeniami nie da się zasypać cudzej skrzynki
  const invitesTo = new RateLimiter(3, 3600_000);
  const found = (ok: boolean) => { if (!ok) throw new HttpError(404, 'Nie znaleziono'); };
  app.get('/api/fleet/team', async (req) => { await requireFleet(req.user); return getTeam(req.user.id); });
  app.post<{ Body: { email?: unknown; role?: unknown; vins?: unknown; lang?: unknown } }>('/api/fleet/team/invites', async (req) => {
    await requireFleet(req.user);
    if (!invites.hit(String(req.user.id)).ok) throw new HttpError(429, 'Za dużo prób, spróbuj za chwilę');
    const to = normEmail(String(req.body?.email ?? ''));
    if (validEmail(to) && !invitesTo.hit(to).ok) throw new HttpError(429, 'Na ten adres wysłano już kilka zaproszeń. Spróbuj za godzinę.');
    await inviteMember(req.user, req.body?.email, req.body?.role, req.body?.vins, req.body?.lang === 'en' ? 'en' : 'pl');
    return getTeam(req.user.id);
  });
  app.delete<{ Params: { id: string } }>('/api/fleet/team/invites/:id', async (req) => {
    await requireFleet(req.user);
    found(await cancelInvite(req.user.id, req.params.id));
    return getTeam(req.user.id);
  });
  app.patch<{ Params: { id: string }; Body: { role?: unknown; vins?: unknown } }>('/api/fleet/team/:id', async (req) => {
    await requireFleet(req.user);
    found(await updateMember(req.user.id, Number(req.params.id), req.body ?? {}));
    return getTeam(req.user.id);
  });
  app.delete<{ Params: { id: string } }>('/api/fleet/team/:id', async (req) => {
    await requireFleet(req.user);
    found(await removeMember(req.user.id, Number(req.params.id)));
    return getTeam(req.user.id);
  });

  app.get<Q>('/api/fleet', async (req) => {
    const r = await report(req);
    const vins = r.vehicles.map((v) => v.vin);
    const [positions, warranties, images] = await Promise.all([
      // Rola „Podgląd” nie obejmuje lokalizacji
      req.user.fleet_role === 'viewer' ? null : fleetPositions(req.user.id, vins), fleetWarranties(req.user.id, r.vehicles), fleetImages(vins),
    ]);
    return { ...r, positions, vehicles: r.vehicles.map((v) => ({ ...v, ...warranties.get(v.vin)!, images: images.get(v.vin) ?? [] })) };
  });
  app.get<Q>('/api/fleet/report.csv', async (req, reply) => {
    const r = await report(req);
    return reply.type('text/csv; charset=utf-8').header('content-disposition', file(req, r, 'csv')).send(fleetCsv(r, lang(req)));
  });
  app.get<Q>('/api/fleet/report.pdf', async (req, reply) => {
    const r = await report(req);
    return reply.type('application/pdf').header('content-disposition', file(req, r, 'pdf')).send(await renderFleetPdf(r, lang(req)));
  });
}
