/**
 * Historia Superchargerów: odczyt odpowiedzi Tesli, łączenie z ładowaniami, prawdziwe koszty, faktury i dostęp.
 * Udawany serwer Tesli, prawdziwa baza (tylko z TEST_DATABASE_URL, czyści tę bazę).
 */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.TEST_DATABASE_URL;
process.env.DATABASE_URL ??= url ?? 'postgres://nikt@127.0.0.1:1/brak';
process.env.SESSION_SECRET ??= 'test';

const jwt = (scp: string[]) => `x.${Buffer.from(JSON.stringify({ scp })).toString('base64url')}.y`;
const fee = (feeType: string, totalDue: number, extra: object = {}) => ({ feeType, currencyCode: 'PLN', totalDue, netDue: totalDue, uom: 'min', usageBase: 5, ...extra });
const session = (sessionId: number, vin: string, start: Date, extra: object = {}) => ({
  sessionId, vin, siteLocationName: 'Ciechocinek, Poland', countryCode: 'PL',
  chargeStartDateTime: start.toISOString(), chargeStopDateTime: new Date(start.getTime() + 20 * 60_000).toISOString(),
  fees: [fee('CHARGING', 60, { uom: 'kwh', usageBase: 30 })],
  invoices: [{ fileName: `F-${sessionId}.pdf`, contentId: `inv-${sessionId}`, invoiceType: 'IMMEDIATE' }], ...extra,
});

describe('odpowiedź Tesli', () => {
  it('rozdziela energię i opłaty dodatkowe, a brak opłat to nie zero', async () => {
    const { parseSession } = await import('../src/lib/superchargers.js');
    const at = new Date('2026-12-01T10:00:00Z');
    const s = parseSession(session(1, 'V', at, { fees: [fee('CHARGING', 60.005, { uom: 'kwh', usageBase: 20, usageTier1: 10 }), fee('PARKING', 4)] }))!;
    expect(s).toMatchObject({ sessionId: '1', energyKwh: 30, otherCost: 4, currency: 'PLN', invoices: [{ id: 'inv-1', file_name: 'F-1.pdf' }] });
    expect(s.totalCost).toBeCloseTo(64, 1);
    expect(parseSession(session(1, 'V', at, { fees: [] }))!.totalCost).toBeNull();
    expect(parseSession(session(1, 'V', at, { fees: [fee('CHARGING', 0, { uom: 'kwh' })] }))!.totalCost).toBe(0);
    expect(parseSession({ sessionId: 1, vin: 'V' })).toBeNull();
  });
});

describe.skipIf(!url)('historia Superchargerów', () => {
  const VIN = 'VINSC00000000001', OTHER = 'VINSC00000000002';
  const day = (n: number) => new Date(Date.now() - n * 86_400_000);
  let tesla: Server;
  let pool: typeof import('../src/db.js')['pool'];
  let q: typeof import('../src/db.js')['query'];
  let app: Awaited<ReturnType<typeof import('../src/app.js')['buildApp']>>;
  let sc: typeof import('../src/lib/superchargers.js');
  let lib: typeof import('../src/lib/tesla.js');
  let userId = 0, autoCharge = 0, manualCharge = 0, acCharge = 0;
  let cookie = '', bobCookie = '';
  let history: object[] = [];
  let status = 200, errorBody = '{"error":"x"}', pdf = '%PDF-1.7 test';
  let calls: string[] = [];
  const call = (c: string, path: string, method = 'GET', payload?: object) => app.inject({ method: method as 'GET', url: path, headers: { cookie: c }, payload });
  const cost = async (id: number) => (await q('SELECT cost_pln FROM charges WHERE id=$1', [id])).rows[0].cost_pln;

  beforeAll(async () => {
    tesla = createServer((req, res) => {
      const u = new URL(req.url!, 'http://x');
      if (!u.pathname.includes('/dx/charging/')) { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify({ response: [] })); }
      calls.push(u.pathname + u.search);
      if (status !== 200) { res.statusCode = status; return res.end(errorBody); }
      if (u.searchParams.has('sortBy')) { res.statusCode = 400; return res.end('Invalid sort by parameter'); } // tak odpowiada prawdziwa Tesla
      if (u.pathname.includes('/invoice/')) { res.setHeader('content-type', 'application/pdf'); return res.end(pdf); }
      const size = Number(u.searchParams.get('pageSize')), from = (Number(u.searchParams.get('pageNo')) - 1) * size;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ data: history.slice(from, from + size), totalResults: history.length }));
    });
    await new Promise<void>((r) => tesla.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(tesla.address() as AddressInfo).port}`;
    Object.assign(process.env, { DATABASE_URL: url, SESSION_SECRET: 'test', APP_PASSWORD: '', TESLA_CLIENT_ID: 'app', TESLA_API_BASE: base, PUBLIC_URL: 'http://localhost:3000' });
    ({ query: q, pool } = await import('../src/db.js'));
    await q('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    await (await import('../src/migrate.js')).migrate();
    const { config } = await import('../src/config.js');
    Object.assign(config.tesla, { apiBase: base, clientId: 'app' });
    sc = await import('../src/lib/superchargers.js');
    lib = await import('../src/lib/tesla.js');
    app = await (await import('../src/app.js')).buildApp({ logger: false });
    const { createUser } = await import('../src/lib/users.js');
    userId = (await createUser({ email: 'sc@example.com', password: 'dlugie-haslo-123' })).id;
    const bob = (await createUser({ email: 'bob@example.com', password: 'dlugie-haslo-123' })).id;
    await q('UPDATE users SET location_consent=true WHERE id=$1', [userId]);
    await q('INSERT INTO vehicles (vin, user_id) VALUES ($1,$2), ($3,$4)', [VIN, userId, OTHER, bob]);
    const add = async (start: Date, fast: boolean, c: number, manual = false) => Number((await q(
      `INSERT INTO charges (vin, started_at, ended_at, energy_added_kwh, cost_pln, fast_charger, cost_manual) VALUES ($1,$2,$3,30,$4,$5,$6) RETURNING id`,
      [VIN, new Date(start.getTime() + 60_000), new Date(start.getTime() + 21 * 60_000), c, fast, manual])).rows[0].id);
    autoCharge = await add(day(2), true, 72);
    manualCharge = await add(day(3), true, 50, true);
    acCharge = await add(day(4), false, 33);
    const login = async (email: string) => {
      const h = (await app.inject({ method: 'POST', url: '/api/login', payload: { email, password: 'dlugie-haslo-123' } })).headers['set-cookie'];
      return String(Array.isArray(h) ? h.find((x) => x.startsWith('iskra_session=')) : h).split(';')[0];
    };
    cookie = await login('sc@example.com'); bobCookie = await login('bob@example.com');
  });
  afterAll(async () => { await app?.close(); await pool?.end(); tesla?.close(); });

  it('o dodatkowy zakres prosimy tylko na wyraźne życzenie, a ponowne połączenie go zachowuje', async () => {
    const scopeOf = async (path: string) => new URL((await call(cookie, path)).headers.location as string).searchParams.get('scope')!;
    await lib.saveNewTokens(userId, { access_token: jwt(['vehicle_device_data']), refresh_token: 'r', expires_in: 28800 });
    expect(await scopeOf('/auth/tesla')).not.toContain('vehicle_charging_cmds');
    expect(await scopeOf('/auth/tesla?superchargers=1')).toContain('vehicle_charging_cmds');
    expect((await call(cookie, '/api/superchargers')).json().access.granted).toBe(false);
    expect((await call(cookie, '/api/superchargers/sync', 'POST')).statusCode).toBe(409);
    expect(await sc.dueUsers()).toEqual([]);
    expect(calls).toEqual([]);
    await lib.saveNewTokens(userId, { access_token: jwt(['vehicle_device_data', 'vehicle_charging_cmds']), refresh_token: 'r', expires_in: 28800 });
    // Sam zakres (np. ze starszego połączenia) to nie zgoda: bez kliknięcia nic nie pobieramy
    expect(await scopeOf('/auth/tesla')).not.toContain('vehicle_charging_cmds');
    expect((await call(cookie, '/api/superchargers')).json().access.granted).toBe(false);
    expect(await sc.dueUsers()).toEqual([]);
    await sc.syncSuperchargers(userId);
    expect(calls).toEqual([]);
    await lib.giveChargingConsent(userId);
    expect(await scopeOf('/auth/tesla')).toContain('vehicle_charging_cmds');
    expect(await sc.dueUsers()).toEqual([userId]);
  });

  it('pierwszy raz pobiera wszystkie strony, wpisuje prawdziwe koszty i nie rusza ręcznych', async () => {
    history = [
      session(1, VIN, day(2), { fees: [fee('CHARGING', 61.5, { uom: 'kwh', usageBase: 30 }), fee('PARKING', 3.5)] }),
      session(2, VIN, day(3)), session(3, VIN, day(4)), session(4, OTHER, day(5)),
      ...Array.from({ length: 60 }, (_, i) => session(100 + i, VIN, day(40 + i))),
    ];
    expect((await call(cookie, '/api/superchargers/sync', 'POST')).statusCode).toBe(200);
    expect(calls).toHaveLength(2);
    expect(await cost(autoCharge)).toBeCloseTo(65);
    expect(await cost(manualCharge)).toBe(50);
    expect(await cost(acCharge)).toBe(33); // ładowanie AC w domu to nie Supercharger
    expect((await q('SELECT count(*)::int AS n FROM supercharger_sessions WHERE vin=$1', [VIN])).rows[0].n).toBe(63);
    expect((await q('SELECT 1 FROM supercharger_sessions WHERE vin=$1', [OTHER])).rowCount).toBe(0); // cudze auto
    const list = (await call(cookie, '/api/charges?days=30')).json();
    expect(Object.fromEntries(list.map((c: any) => [c.id, c.cost_source]))).toEqual({ [autoCharge]: 'tesla', [manualCharge]: 'manual', [acCharge]: 'estimate' });
    const s = (await call(cookie, '/api/superchargers?days=30')).json();
    expect(s).toMatchObject({ sessions: 3, energy_kwh: 90, cost_pln: 185, other_cost_pln: 3.5, access: { granted: true, error: null } });
    expect(s.data[0]).toMatchObject({ site: 'Ciechocinek, Poland', charge_id: autoCharge, total_cost: 65, price_per_kwh: 2.05 });
    expect(await sc.dueUsers()).toEqual([]);
  });

  it('kolejne pobranie to jedno zapytanie, a „Auto” przywraca kwotę z rachunku', async () => {
    calls = [];
    history.unshift(session(5, VIN, day(1)));
    await sc.syncSuperchargers(userId);
    expect(calls).toHaveLength(1);
    await call(cookie, `/api/charges/${manualCharge}`, 'PATCH', { cost_pln: null, price_per_kwh: null });
    expect(await cost(manualCharge)).toBe(60);
  });

  it('gdy Tesla podaje sesje od najstarszej, czyta wszystkie strony i nie gubi nowych', async () => {
    const old = history;
    history = [...old].reverse();
    history.push(session(7, VIN, day(0.5)));
    calls = [];
    await sc.syncSuperchargers(userId);
    expect(calls).toHaveLength(2);
    expect((await q('SELECT 1 FROM supercharger_sessions WHERE session_id=$1', ['7'])).rowCount).toBe(1);
    await q('DELETE FROM supercharger_sessions WHERE session_id=$1', ['7']);
    history = old;
  });

  it('konto firmowe: osobny powód błędu i koniec automatycznych zapytań', async () => {
    status = 404; errorBody = '{"error":"Could not get account by federation id"}';
    await expect(sc.syncSuperchargers(userId)).rejects.toThrow('404');
    status = 200; errorBody = '{"error":"x"}';
    expect(await sc.superchargerAccess(userId)).toMatchObject({ granted: true, error: 'business' });
    await q(`UPDATE tesla_accounts SET charging_checked_at = now() - interval '30 days'`);
    expect(await sc.dueUsers()).toEqual([]);
    await sc.syncSuperchargers(userId);
    expect((await sc.superchargerAccess(userId)).error).toBeNull();
  });

  it('rachunek w euro: szacunek zostaje, gdy NBP nie odpowiada, a kurs uzupełnia następne pobranie', async () => {
    const id = Number((await q(`INSERT INTO charges (vin, started_at, ended_at, fast_charger, cost_pln, energy_added_kwh) VALUES ($1,$2,$3,true,48,20) RETURNING id`,
      [VIN, day(6), new Date(day(6).getTime() + 20 * 60_000)])).rows[0].id);
    history.push(session(6, VIN, day(6), { fees: [fee('CHARGING', 10, { currencyCode: 'EUR', uom: 'kwh', usageBase: 20 })] }));
    const { MockAgent, getGlobalDispatcher, setGlobalDispatcher } = await import('undici');
    const old = getGlobalDispatcher();
    const mock = new MockAgent();
    mock.enableNetConnect(/127\.0\.0\.1/);
    setGlobalDispatcher(mock);
    const nbp = (code: number) => mock.get('https://api.nbp.pl').intercept({ path: (p) => p.includes('/a/EUR/') }).reply(code, { rates: [{ mid: 4.1 }, { mid: 4.25 }] });
    try {
      await q('UPDATE tesla_accounts SET charging_synced_at=NULL'); // pełne pobranie
      nbp(500);
      await sc.syncSuperchargers(userId);
      expect(await cost(id)).toBe(48);
      nbp(200);
      await sc.syncSuperchargers(userId);
      expect(await cost(id)).toBeCloseTo(42.5);
    } finally { setGlobalDispatcher(old); await mock.close(); }
    await q('DELETE FROM supercharger_sessions WHERE session_id=$1', ['6']);
    history = history.filter((x: any) => x.sessionId !== 6);
  });

  it('nowe szybkie ładowanie bez rachunku: jedno zapytanie po godzinie, potem raz na dobę', async () => {
    const id = (await q(`INSERT INTO charges (vin, started_at, ended_at, fast_charger) VALUES ($1, now() - interval '100 minutes', now() - interval '70 minutes', true) RETURNING id`, [VIN])).rows[0].id;
    const checked = (i: string) => q(`UPDATE tesla_accounts SET charging_checked_at = now() - $1::interval`, [i]);
    await checked('90 minutes');
    expect(await sc.dueUsers()).toEqual([userId]);
    await checked('1 minute');
    expect(await sc.dueUsers()).toEqual([]);
    await checked('21 hours');
    expect(await sc.dueUsers()).toEqual([userId]);
    await q('DELETE FROM charges WHERE id=$1', [id]);
  });

  it('faktura: tylko własna, prosto z Tesli, a odmowa Tesli to czytelny błąd', async () => {
    const s = (await call(cookie, '/api/superchargers?days=30')).json().data.find((x: any) => x.charge_id === autoCharge);
    const path = `/api/superchargers/${s.id}/invoices/${s.invoices[0].id}`;
    const ok = await call(cookie, path);
    expect(ok.headers['content-type']).toBe('application/pdf');
    expect(ok.headers['content-disposition']).toContain('F-1.pdf');
    expect(ok.body).toBe(pdf);
    expect((await call(bobCookie, path)).statusCode).toBe(404);
    expect((await call(cookie, `/api/superchargers/${s.id}/invoices/inna`)).statusCode).toBe(404);
    status = 403;
    expect((await call(cookie, path)).statusCode).toBe(502);
    status = 200; pdf = '<html>';
    expect((await call(cookie, path)).statusCode).toBe(502);
    expect((await q(`SELECT DISTINCT endpoint FROM api_calls WHERE endpoint LIKE '%invoice%'`)).rows).toEqual([{ endpoint: '/api/1/dx/charging/invoice/{id}' }]);
    pdf = '%PDF-1.7 test';
  });

  it('API v1: miejsce i faktura tylko z location:read', async () => {
    const { createKey } = await import('../src/lib/apiKeys.js');
    const key = async (scopes: any[]) => (await createKey(userId, { name: 'k', scopes, expiresDays: null }) as any).key as string;
    const get = (k: string, path: string) => app.inject({ url: path, headers: { authorization: `Bearer ${k}` } });
    const basic = await key(['history:read']), full = await key(['history:read', 'location:read']);
    const a = (await get(basic, '/api/v1/superchargers?days=30')).json();
    expect(a).toMatchObject({ access_granted: true, sessions: 4 });
    expect(a.data[0]).toMatchObject({ site: null, country: null });
    const b = (await get(full, '/api/v1/superchargers?days=30')).json().data[0];
    expect(b.site).toBe('Ciechocinek, Poland');
    const inv = `/api/v1/superchargers/${b.id}/invoices/${b.invoices[0].id}`;
    expect((await get(basic, inv)).statusCode).toBe(403);
    expect((await get(full, inv)).body).toBe(pdf);
    expect((await get(basic, `/api/v1/charges/${autoCharge}`)).json().charge.cost_source).toBe('tesla');
  });

  it('bez zgody na lokalizację miejsce znika i nie wraca', async () => {
    const { deleteLocationHistory, setLocationConsent } = await import('../src/lib/privacy.js');
    await setLocationConsent(userId, false);
    await deleteLocationHistory(userId);
    await sc.syncSuperchargers(userId);
    expect((await q('SELECT 1 FROM supercharger_sessions WHERE site IS NOT NULL')).rowCount).toBe(0);
  });

  it('odmowa Tesli zatrzymuje automatyczne zapytania do czasu nowej zgody', async () => {
    status = 403;
    await expect(sc.syncSuperchargers(userId)).rejects.toThrow('403');
    status = 200;
    expect((await sc.superchargerAccess(userId)).granted).toBe(false);
    await q(`UPDATE tesla_accounts SET charging_checked_at = now() - interval '30 days'`);
    expect(await sc.dueUsers()).toEqual([]);
    await lib.saveNewTokens(userId, { access_token: jwt(['vehicle_charging_cmds']), refresh_token: 'r', expires_in: 28800 });
    expect((await sc.superchargerAccess(userId)).granted).toBe(true);
  });
});
