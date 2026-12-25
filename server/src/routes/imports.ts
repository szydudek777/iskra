import type { FastifyInstance, FastifyRequest } from 'fastify';
import { assertOwns, HttpError } from '../lib/access.js';
import { RateLimiter } from '../lib/rateLimit.js';
import { listImports, MAX_BYTES, previewImport, runImport, undoImport, validTimeZone } from '../lib/tessieImport.js';

interface Body { vin?: string; csv?: string; tz?: string; file_name?: string; costs?: string }

/** Import historii z Tessie: podgląd, zapis, lista i cofnięcie (Ustawienia → Import historii z Tessie). */
export async function importRoutes(app: FastifyInstance) {
  const limiter = new RateLimiter(40, 10 * 60_000);
  const opts = { bodyLimit: MAX_BYTES };
  const input = (req: FastifyRequest<{ Body: Body }>) => {
    const b = req.body ?? {};
    assertOwns(req, b.vin);
    if (typeof b.csv !== 'string' || !b.csv.trim()) throw new HttpError(400, 'Plik jest pusty');
    if (!validTimeZone(b.tz)) throw new HttpError(400, 'Nieznana strefa czasowa');
    if (!limiter.hit(String(req.user.id)).ok) throw new HttpError(429, 'Za dużo prób, spróbuj za chwilę');
    return { vin: b.vin!, csv: b.csv, tz: b.tz };
  };

  app.get('/api/imports', async (req) => listImports(req.vins));
  app.post<{ Body: Body }>('/api/imports/preview', opts, async (req) => previewImport(input(req)));
  app.post<{ Body: Body }>('/api/imports', opts, async (req) => runImport(req.user.id, {
    ...input(req),
    fileName: typeof req.body.file_name === 'string' ? req.body.file_name.slice(0, 200) : null,
    costs: req.body.costs === 'mileva' ? 'mileva' : 'file',
  }));
  app.delete<{ Params: { id: string } }>('/api/imports/:id', async (req) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || !(await undoImport(req.vins, id))) throw new HttpError(404, 'Nie ma takiego importu');
    return { ok: true };
  });
}
