/** Sprzedaż auta: oznaczenie, zniknięcie z konta Tesli i przejęcie przez nowego właściciela. Udawana Tesla, prawdziwa baza (TEST_DATABASE_URL, czyści ją!). */
import { createServer, type Server } from 'node:http';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const url = process.env.TEST_DATABASE_URL;
process.env.DATABASE_URL ??= url ?? 'postgres://nikt@127.0.0.1:1/brak';
process.env.SESSION_SECRET ??= 'test';
const smtp = vi.hoisted(() => ({ sendMail: vi.fn() }));
vi.mock('nodemailer', () => ({ default: { createTransport: () => smtp } }));

describe.skipIf(!url)('sprzedaż auta', () => {
  const A = '5YJ3E7EA0KF000001', B = '5YJ3E7EA0KF000002';
  type Car = { vin: string; access_type?: string };
  let tesla: Server;
  let app: Awaited<ReturnType<typeof import('../src/app.js')['buildApp']>>;
  let db: typeof import('../src/db.js');
  let sale: typeof import('../src/lib/carSale.js');
  let ingest: typeof import('../src/ingest.js');
  let users: typeof import('../src/lib/users.js');
  let seller: { id: number; cookie: string }, buyer: { id: number; cookie: string };
  /** Token -> auta na koncie Tesli; brak wpisu = Tesla odrzuca token */
  let cars: Record<string, Car[] | undefined> = {};
  let userDeleteFails = false;
  const calls: { method: string; url: string; token: string }[] = [];

  const call = (c: string, p: string, method = 'GET', payload?: object) => app.inject({ method: method as 'GET', url: p, headers: { cookie: c }, payload });
  const rows = async (sql: string, args: unknown[] = []) => (await db.query(sql, args)).rows as Record<string, any>[];
  const vins = async (id: number) => (await rows('SELECT vin FROM vehicles WHERE user_id=$1 ORDER BY vin', [id])).map((r) => r.vin as string);
  const connect = (id: number, token: string) => db.query(
    `INSERT INTO tesla_accounts (user_id, access_token, refresh_token, expires_at, client_id) VALUES ($1,$2,'r', now() + interval '30 days', 'mileva')
     ON CONFLICT (user_id) DO UPDATE SET access_token=$2`, [id, token]);
  const drive = async (vin: string) => {
    const at = (s: number) => new Date(Date.now() + s * 1000);
    await ingest.onField(vin, 'Location', { latitude: 50.1, longitude: 19.1 }, at(0));
    await ingest.onField(vin, 'Odometer', 1000, at(1));
    await ingest.onField(vin, 'Gear', 'ShiftStateD', at(2));
    await ingest.onField(vin, 'Location', { latitude: 50.2, longitude: 19.2 }, at(3));
  };
  const positions = async (vin: string) => (await rows('SELECT count(*)::int AS n FROM positions WHERE vin=$1', [vin]))[0].n as number;

  beforeAll(async () => {
    tesla = createServer((req, res) => {
      const token = String(req.headers.authorization ?? '').replace('Bearer ', '');
      calls.push({ method: req.method!, url: req.url!, token });
      req.resume();
      res.setHeader('content-type', 'application/json');
      if (req.url === '/token') return res.end(JSON.stringify({ access_token: 'partner', expires_in: 3600 }));
      if (req.method === 'DELETE') { if (userDeleteFails && token !== 'partner') res.statusCode = 403; return res.end('{"response":{}}'); }
      if (req.url === '/api/1/vehicles') {
        const list = cars[token];
        if (!list) { res.statusCode = 401; return res.end('{}'); }
        return res.end(JSON.stringify({ response: list }));
      }
      res.end(JSON.stringify({ response: { updated_vehicles: 1 } }));
    });
    await new Promise<void>((r) => tesla.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(tesla.address() as AddressInfo).port}`;
    const ca = path.join(mkdtempSync(path.join(tmpdir(), 'mileva-')), 'ca.pem');
    writeFileSync(ca, 'CA');
    const { config } = await import('../src/config.js');
    Object.assign(config, { publicUrl: 'https://app.example.com' });
    Object.assign(config.smtp, { host: 'smtp.example.com', user: 'login', password: 'x', from: 'kontakt@example.com' });
    Object.assign(config.tesla, { apiBase: base, proxyUrl: base, tokenUrl: `${base}/token`, clientId: 'mileva' });
    Object.assign(config.telemetry, { hostname: 'app.example.com', caFile: ca });
    db = await import('../src/db.js');
    users = await import('../src/lib/users.js');
    sale = await import('../src/lib/carSale.js');
    ingest = await import('../src/ingest.js');
    app = await (await import('../src/app.js')).buildApp({ logger: false });
  });
  beforeEach(async () => {
    await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    await (await import('../src/migrate.js')).migrate();
    smtp.sendMail.mockReset(); smtp.sendMail.mockResolvedValue({});
    const mk = async (email: string) => {
      const { id } = await users.createUser({ email, password: 'dlugie-haslo-123' });
      await db.query('UPDATE users SET location_consent=true WHERE id=$1', [id]);
      const r = await app.inject({ method: 'POST', url: '/api/login', payload: { email, password: 'dlugie-haslo-123' } });
      return { id, cookie: `iskra_session=${r.cookies.find((x) => x.name === 'iskra_session')!.value}` };
    };
    seller = await mk('sprzedaje@example.com'); buyer = await mk('kupuje@example.com');
    cars = { s: [{ vin: A, access_type: 'OWNER' }, { vin: B, access_type: 'OWNER' }], b: [] };
    await connect(seller.id, 's'); await connect(buyer.id, 'b');
    await sale.syncVehicles(seller.id);
    ingest.forgetVehicles([A, B], 0);
    (await import('../src/lib/privacy.js')).forgetConsentCache();
    calls.length = 0; userDeleteFails = false;
  });
  afterAll(async () => { await app?.close(); await db?.pool.end(); tesla?.close(); });

  it('każda tabela z VIN-em przechodzi razem z autem', async () => {
    const tables = (await rows(`SELECT table_name AS t FROM information_schema.columns WHERE table_schema='public' AND column_name='vin'`)).map((r) => r.t).sort();
    // coupon_free_cars: darmowe miesiące przysługują raz na auto, także u nowego właściciela
    expect(tables).toEqual([...users.MOVED_TABLES, 'vehicles', 'coupon_free_cars'].sort());
  });

  it('sprzedający zachowuje historię, a kupujący zaczyna od zera i tylko on dostaje nowe dane', async () => {
    await drive(A);
    const before = await positions(A);
    expect(before).toBeGreaterThan(0);
    const seen: string[] = [];
    const stop = ingest.watchLive([A, B], (e) => seen.push(e.vin));

    const r = (await call(seller.cookie, `/api/vehicles/${A}/sold`, 'POST', {})).json();
    expect(r).toMatchObject({ telemetryOff: true, vin: expect.stringMatching(new RegExp(`^${A}~[0-9a-f]{6}$`)) });
    expect(calls.some((c) => c.method === 'DELETE' && c.url.includes(A))).toBe(true);
    expect(await positions(A)).toBe(0);
    expect(await positions(r.vin)).toBe(before);
    expect(await vins(seller.id)).toEqual([r.vin, B]);
    // Sprzedane auto jest na końcu listy i można otworzyć jego dane, ale nie włączyć telemetrii
    const list = (await call(seller.cookie, '/api/vehicles')).json();
    expect(list.map((v: { vin: string }) => v.vin)).toEqual([B, r.vin]);
    expect((await call(seller.cookie, `/api/drives?vin=${encodeURIComponent(r.vin)}`)).statusCode).toBe(200);
    calls.length = 0;
    expect((await call(seller.cookie, `/api/vehicles/${encodeURIComponent(r.vin)}/details`)).json().identity.serial).toBe(A.slice(11));
    expect((await call(seller.cookie, `/api/vehicles/${encodeURIComponent(r.vin)}/telemetry`, 'POST')).statusCode).toBe(409);
    expect(calls).toEqual([]);

    // Auto jeszcze chwilę jest na koncie Tesli sprzedającego: odświeżenie listy nie dodaje go drugi raz
    expect((await sale.syncVehicles(seller.id)).find((v) => v.vin === A)).toMatchObject({ sold: true, taken: false });
    expect(await vins(seller.id)).toEqual([r.vin, B]);

    cars = { s: [{ vin: B }], b: [{ vin: A, access_type: 'OWNER' }] };
    expect(await sale.syncVehicles(buyer.id)).toEqual([{ vin: A, name: null, taken: false, sold: false }]);
    expect(await vins(buyer.id)).toEqual([A]);
    ingest.forgetVehicles([A], 0);
    seen.length = 0;
    await drive(A);
    expect(await positions(A)).toBeGreaterThan(0);
    expect(await positions(r.vin)).toBe(before);
    ingest.live.emit('state', { vin: A }); ingest.live.emit('state', { vin: B });
    expect(seen).toEqual([B]); // otwarty podgląd sprzedającego nie widzi już tego auta
    stop();
    expect((await call(seller.cookie, `/api/drives?vin=${A}`)).statusCode).toBe(404);
    // Odkupienie bez zgody Tesli nie przejdzie
    expect((await call(seller.cookie, `/api/vehicles/${encodeURIComponent(r.vin)}/sold`, 'DELETE')).statusCode).toBe(409);
  });

  it('pomyłkę można cofnąć, a historię jednego auta usunąć', async () => {
    await drive(A);
    const n = await positions(A);
    const { vin } = (await call(seller.cookie, `/api/vehicles/${A}/sold`, 'POST', {})).json();
    expect((await call(seller.cookie, `/api/vehicles/${encodeURIComponent(vin)}/sold`, 'DELETE')).json()).toEqual({ vin: A, telemetry: true });
    expect(await positions(A)).toBe(n);
    expect((await rows('SELECT sold_at, in_fleet FROM vehicles WHERE vin=$1', [A]))[0]).toEqual({ sold_at: null, in_fleet: true });

    expect((await call(seller.cookie, `/api/vehicles/${A}/sold`, 'POST', { deleteHistory: true })).json()).toEqual({ vin: null, telemetryOff: true });
    expect(await vins(seller.id)).toEqual([B]);
    expect(await positions(A)).toBe(0);
    expect((await call(buyer.cookie, `/api/vehicles/${B}/sold`, 'POST', {})).statusCode).toBe(404); // cudze auto
  });

  it('auto, które zniknęło z konta Tesli, przestaje być zapisywane po potwierdzeniu, a po powrocie działa dalej', async () => {
    const { getQuote } = await import('../src/lib/subscription.js');
    const t0 = new Date('2027-01-10T10:00:00Z'), at = (min: number) => new Date(t0.getTime() + min * 60_000);
    await drive(A);
    cars.s = [{ vin: B }];
    expect(await sale.checkOwnership(t0)).toBe(2 - 1); // kupujący nie ma aut
    expect((await rows('SELECT missing_seen_at IS NOT NULL AS seen, missing_since FROM vehicles WHERE vin=$1', [A]))[0]).toEqual({ seen: true, missing_since: null });
    expect(await sale.checkOwnership(at(20))).toBe(0);
    userDeleteFails = true; // token sprzedającego nie działa już dla tego auta
    expect(await sale.checkOwnership(at(61))).toBe(1);
    expect((await rows('SELECT missing_since FROM vehicles WHERE vin=$1', [A]))[0].missing_since).toEqual(at(61));
    expect(calls.filter((c) => c.method === 'DELETE').map((c) => c.token)).toEqual(['s', 'partner']);
    const n = await positions(A);
    ingest.forgetVehicles([A], 0);
    await drive(A);
    expect(await positions(A)).toBe(n);
    expect((await getQuote(seller.id)).cars).toBe(1);

    expect(await sale.sendSaleMails(at(61))).toBe(1);
    expect(await sale.sendSaleMails(at(62))).toBe(0);
    expect(smtp.sendMail.mock.calls[0][0].text).toContain('Sprzedałem auto');

    // Awaria Tesli niczego nie zmienia
    cars.s = undefined;
    await sale.checkOwnership(at(61 + 24 * 60));
    expect((await rows('SELECT missing_since IS NOT NULL AS m FROM vehicles WHERE vin=$1', [B]))[0].m).toBe(false);

    cars.s = [{ vin: A }, { vin: B }]; calls.length = 0;
    await sale.checkOwnership(at(61 + 48 * 60));
    expect((await rows('SELECT missing_since, missing_seen_at FROM vehicles WHERE vin=$1', [A]))[0]).toEqual({ missing_since: null, missing_seen_at: null });
    expect(calls.some((c) => c.method === 'POST' && c.url.endsWith('/fleet_telemetry_config'))).toBe(true);
    await drive(A);
    expect(await positions(A)).toBeGreaterThan(n);
  });

  it('kupujący przejmuje auto tylko, gdy poprzedni użytkownik go już nie ma', async () => {
    const trial = async () => (await rows('SELECT trial_last_day FROM users WHERE id=$1', [buyer.id]))[0].trial_last_day;
    cars.b = [{ vin: A, access_type: 'DRIVER' }];
    expect((await sale.syncVehicles(buyer.id))[0].taken).toBe(true);
    expect(await trial()).toBeNull(); // bez auta okres próbny nie rusza

    // Połączenia sprzedającego nie da się sprawdzić: auto dostaje tylko właściciel, nie osoba z udostępnionym dostępem
    cars.s = undefined;
    expect((await sale.syncVehicles(buyer.id))[0].taken).toBe(true);
    cars.b = [{ vin: A, access_type: 'OWNER' }];
    expect((await sale.syncVehicles(buyer.id))[0].taken).toBe(false);
    expect(await trial()).not.toBeNull();
    const sold = (await rows('SELECT vin, sold_auto FROM vehicles WHERE user_id=$1 AND sold_at IS NOT NULL', [seller.id]))[0];
    expect(sold).toMatchObject({ sold_auto: true });
    expect(sold.vin.startsWith(`${A}~`)).toBe(true);
    expect(await sale.sendSaleMails(new Date('2027-01-10T10:00:00Z'))).toBe(1);
    expect(smtp.sendMail.mock.calls[0][0]).toMatchObject({ to: { address: 'sprzedaje@example.com' }, text: expect.stringContaining('Oznaczyliśmy auto jako sprzedane') });
  });

  it('po „Odłącz” z zostawieniem historii nic się już nie zapisuje, nawet gdy Tesla nie wyłączy wysyłania', async () => {
    await drive(A);
    const n = await positions(A);
    expect((await call(seller.cookie, '/api/tesla', 'DELETE')).statusCode).toBe(200);
    ingest.forgetVehicles([A], 0);
    await drive(A);
    expect(await positions(A)).toBe(n);
  });

  it('nowe pola w publicznym API', async () => {
    const { createKey } = await import('../src/lib/apiKeys.js');
    const { key } = await createKey(seller.id, { name: 't', scopes: ['vehicles:read'], expiresDays: null }) as { key: string };
    await call(seller.cookie, `/api/vehicles/${A}/sold`, 'POST', {});
    const data = (await app.inject({ url: '/api/v1/vehicles', headers: { authorization: `Bearer ${key}` } })).json().data;
    expect(data.map((v: { sold_at: string | null }) => !!v.sold_at)).toEqual([false, true]);
    expect((await app.inject({ url: `/api/v1/vehicles/${encodeURIComponent(data[1].vin)}`, headers: { authorization: `Bearer ${key}` } })).statusCode).toBe(200);
  });
});
