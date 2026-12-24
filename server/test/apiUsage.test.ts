/**
 * Statystyki zapytań do Tesli (panel administratora).
 * Część z bazą uruchamia się tylko z TEST_DATABASE_URL. Czyści tę bazę!
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

const url = process.env.TEST_DATABASE_URL;

describe('rozpoznawanie zapytań', () => {
  let classify: typeof import('../src/lib/apiUsage.js')['classify'];
  let normalizeEndpoint: typeof import('../src/lib/apiUsage.js')['normalizeEndpoint'];
  let parseRange: typeof import('../src/lib/apiUsage.js')['parseRange'];
  beforeAll(async () => {
    // Moduł korzysta z bazy tylko przy zapisie; do funkcji pomocniczych wystarczy dowolny adres
    process.env.DATABASE_URL ||= url || 'postgres://localhost/brak';
    process.env.SESSION_SECRET ||= 'test';
    ({ classify, normalizeEndpoint, parseRange } = await import('../src/lib/apiUsage.js'));
  });
  it('usuwa VIN i parametry z adresu', () => {
    expect(normalizeEndpoint('/api/1/vehicles/LRW3E7FS1PC000001/vehicle_data?endpoints=vehicle_config')).toBe('/api/1/vehicles/{vin}/vehicle_data');
    expect(normalizeEndpoint('/api/1/dx/vehicles/options?vin=LRW3E7FS1PC000001')).toBe('/api/1/dx/vehicles/options');
    expect(normalizeEndpoint('/api/1/vehicles')).toBe('/api/1/vehicles');
  });
  it('dzieli na dane, komendy i wybudzenia', () => {
    expect(classify('GET', '/api/1/vehicles/{vin}/vehicle_data')).toBe('data');
    expect(classify('POST', '/api/1/vehicles/{vin}/command/door_lock')).toBe('command');
    expect(classify('POST', '/api/1/vehicles/{vin}/wake_up')).toBe('wake');
    expect(classify('POST', '/api/1/partner_accounts', { partner: true })).toBe('partner');
  });
  it('okres domyślnie to ostatnie 30 dni, błędne daty są ignorowane', () => {
    const today = new Date('2026-12-17T10:00:00Z');
    expect(parseRange(undefined, undefined, today)).toEqual({ from: '2026-11-18', to: '2026-12-17' });
    expect(parseRange('2026-12-01', '2026-12-10', today)).toEqual({ from: '2026-12-01', to: '2026-12-10' });
    expect(parseRange("1; DROP TABLE x", '2026-12-10', today).from).toBe('2026-11-11');
    expect(parseRange('2026-12-20', '2026-12-10', today)).toEqual({ from: '2026-12-10', to: '2026-12-10' });
  });
});

describe.skipIf(!url)('statystyki w panelu administratora', () => {
  let app: Awaited<ReturnType<typeof import('../src/app.js')['buildApp']>>;
  let q: typeof import('../src/db.js')['query'];
  let pool: typeof import('../src/db.js')['pool'];
  let adminCookie = '';
  let bobCookie = '';
  let adminId = 0;
  let bobId = 0;
  let fake: Server;

  const cookieOf = (res: { headers: Record<string, unknown> }) => {
    const h = res.headers['set-cookie'];
    const raw = Array.isArray(h) ? h.find((c: string) => c.startsWith('iskra_session=')) : String(h);
    return String(raw).split(';')[0];
  };
  const login = async (email: string, password: string) => {
    const r = await app.inject({ method: 'POST', url: '/api/login', payload: { email, password } });
    expect(r.statusCode).toBe(200);
    return cookieOf(r);
  };

  beforeAll(async () => {
    // Własny schemat, żeby nie przeszkadzać testowi wielu użytkowników uruchamianemu równolegle na tej samej bazie
    // Udawane Fleet API Tesli na lokalnym porcie
    fake = createServer((req, res) => {
      res.statusCode = req.url?.includes('wake_up') ? 408 : 200;
      res.end('{"response":[]}');
    });
    await new Promise<void>((r) => fake.listen(0, '127.0.0.1', () => r()));
    Object.assign(process.env, { DATABASE_URL: url, SESSION_SECRET: 'test', APP_PASSWORD: '', USD_PLN_RATE: '4' });
    (await import('../src/config.js')).config.tesla.apiBase = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
    const db = await import('../src/db.js');
    q = db.query; pool = db.pool;
    pool.on('connect', (c) => { c.query('SET search_path TO api_usage_test'); });
    await q('DROP SCHEMA IF EXISTS api_usage_test CASCADE; CREATE SCHEMA api_usage_test');
    await (await import('../src/migrate.js')).migrate();
    const { createUser } = await import('../src/lib/users.js');
    adminId = (await createUser({ email: 'admin@x.pl', password: 'haslo-admina-123', isAdmin: true, mustChange: false })).id;
    bobId = (await createUser({ email: 'bob@x.pl', name: 'Bob', password: 'haslo-boba-1234', isAdmin: false, mustChange: false })).id;
    await q(`INSERT INTO vehicles (vin, name, user_id) VALUES ('VINBOB00000000001', 'Model Y', $1)`, [bobId]);
    app = await (await import('../src/app.js')).buildApp();
    adminCookie = await login('admin@x.pl', 'haslo-admina-123');
    bobCookie = await login('bob@x.pl', 'haslo-boba-1234');
  });
  afterAll(async () => { await app?.close(); await pool?.end(); fake?.close(); });

  it('pełną historię zmian dostaje tylko administrator', async () => {
    const get = (cookie: string) => app.inject({ method: 'GET', url: '/api/admin/changelog', headers: { cookie } });
    expect((await get(adminCookie)).json().markdown).toMatch(/^## \[0\.36\.0\]/m);
    expect((await get(bobCookie)).statusCode).toBe(403);
    expect((await get('')).statusCode).toBe(401);
  });

  it('każde wywołanie Fleet API trafia do statystyk z użytkownikiem, rodzajem i wynikiem', async () => {
    const { fleet } = await import('../src/lib/tesla.js');
    await fleet('/api/1/vehicles/VINBOB00000000001/vehicle_data?endpoints=charge_state', { token: 't', userId: bobId });
    await expect(fleet('/api/1/vehicles/VINBOB00000000001/wake_up', { method: 'POST', token: 't', userId: bobId })).rejects.toThrow(/408/);
    await fleet('/api/1/partner_accounts', { method: 'POST', token: 'partner' });
    const rows = (await q('SELECT user_id, kind, method, endpoint, status FROM api_calls ORDER BY id')).rows;
    expect(rows).toEqual([
      { user_id: bobId, kind: 'data', method: 'GET', endpoint: '/api/1/vehicles/{vin}/vehicle_data', status: 200 },
      { user_id: bobId, kind: 'wake', method: 'POST', endpoint: '/api/1/vehicles/{vin}/wake_up', status: 408 },
      { user_id: null, kind: 'partner', method: 'POST', endpoint: '/api/1/partner_accounts', status: 200 },
    ]);
    await q('DELETE FROM api_calls');
  });

  it('zapisuje wywołania i sygnały, a raport liczy je per użytkownik i dzień', async () => {
    const { recordApiCall, countSignal, flushSignals } = await import('../src/lib/apiUsage.js');
    await recordApiCall({ userId: bobId, kind: 'data', method: 'GET', endpoint: '/api/1/vehicles', status: 200, durationMs: 120 });
    await recordApiCall({ userId: bobId, kind: 'data', method: 'GET', endpoint: '/api/1/vehicles/{vin}/vehicle_data', status: 408, durationMs: 900 });
    await recordApiCall({ userId: bobId, kind: 'wake', method: 'POST', endpoint: '/api/1/vehicles/{vin}/wake_up', status: 200, durationMs: 300 });
    await recordApiCall({ userId: adminId, kind: 'auth', method: 'POST', endpoint: 'token:refresh_token', status: 200, durationMs: 50 });
    await recordApiCall({ userId: null, kind: 'partner', method: 'POST', endpoint: '/api/1/partner_accounts', status: 200, durationMs: 50 });
    // Stary wpis poza okresem
    await q(`INSERT INTO api_calls (ts, user_id, kind, method, endpoint, status) VALUES (now() - interval '90 days', $1, 'data', 'GET', '/api/1/vehicles', 200)`, [bobId]);
    countSignal('VINBOB00000000001', 'Location', 40);
    countSignal('VINBOB00000000001', 'Soc', 2);
    await flushSignals();

    const r = await app.inject({ method: 'GET', url: '/api/admin/api-usage', headers: { cookie: adminCookie } });
    expect(r.statusCode).toBe(200);
    const rep = r.json();
    expect(rep.totals).toMatchObject({ calls: 5, errors: 1, data: 2, wake: 1, auth: 1, partner: 1, signals: 42 });
    expect(rep.days).toHaveLength(30);
    expect(rep.days.at(-1)).toMatchObject({ calls: 5, errors: 1, signals: 42 });
    const bob = rep.users.find((u: { user_id: number }) => u.user_id === bobId);
    expect(bob).toMatchObject({ email: 'bob@x.pl', calls: 3, errors: 1, data: 2, wake: 1, signals: 42 });
    expect(rep.users.find((u: { user_id: number }) => u.user_id === adminId)).toMatchObject({ calls: 1, auth: 1 });
    // Wywołania partnera nie są przypisywane do nikogo
    expect(rep.users.some((u: { user_id: number | null }) => u.user_id === null)).toBe(false);
    expect(rep.endpoints[0]).toMatchObject({ calls: expect.any(Number) });

    // Koszt według cennika Tesli: dane $1/500 (także odpowiedź 408), wybudzenie $1/50, sygnały $1/150 000, token bez opłaty
    const signalsCost = 42 / 150_000;
    expect(rep.totals.cost.data).toBeCloseTo(0.004, 6);
    expect(rep.totals.cost.wake).toBeCloseTo(0.02, 6);
    expect(rep.totals.cost.signals).toBeCloseTo(signalsCost, 6);
    expect(rep.totals.cost.total).toBeCloseTo(0.024 + signalsCost, 6);
    expect(bob.cost).toBeCloseTo(0.024 + signalsCost, 6);
    expect(rep.users.find((u: { user_id: number }) => u.user_id === adminId).cost).toBe(0);
    expect(rep.days.at(-1).cost).toBeCloseTo(0.024 + signalsCost, 6);
    // Rachunek za miesiąc w złotych (kurs 4 zł): koszt mieści się w zniżce Tesli 40 zł
    const monthPln = (0.024 + signalsCost) * 4;
    expect(rep.month).toMatchObject({ discount_pln: 40, due_pln: 0 });
    expect(rep.month.cost_pln).toBeCloseTo(monthPln, 4);
    expect(rep.month.discount_left_pln).toBeCloseTo(40 - monthPln, 4);

    // Rodzaje danych Iskry: pola telemetrii i zapytania przypisane do funkcji
    const group = (k: string) => rep.groups.find((g: { key: string }) => g.key === k);
    expect(group('drives')).toMatchObject({ signals: 40, requests: 0 });
    expect(group('drives').fields[0]).toMatchObject({ field: 'Location', signals: 40 });
    expect(group('battery')).toMatchObject({ signals: 2 });
    expect(group('vehicles')).toMatchObject({ requests: 1 });
    expect(group('look')).toMatchObject({ requests: 1 });
    expect(group('commands').cost).toBeCloseTo(0.02, 6);
    expect(rep.groups[0].key).toBe('commands');

    // Lista kont: suma zapytań od początku (z wpisem sprzed 90 dni) i z ostatnich 30 dni
    const users = (await app.inject({ method: 'GET', url: '/api/admin/users', headers: { cookie: adminCookie } })).json();
    expect(users.find((u: { id: number }) => u.id === bobId)).toMatchObject({ api_calls: 4, api_calls_month: 3 });
    // Koszt bieżącego miesiąca w złotych (kurs ustawiony na 4 zł): wpis sprzed 90 dni się nie liczy
    expect(users.find((u: { id: number }) => u.id === bobId).api_cost_month_pln).toBeCloseTo(Math.round((0.024 + signalsCost) * 4 * 100) / 100, 2);
    expect(rep.fx).toMatchObject({ rate: 4, source: 'stały' });
  });

  it('rachunek za miesiąc: ponad 40 zł zniżki zostaje do zapłaty, tylko dla administratora', async () => {
    const get = (cookie: string) => app.inject({ method: 'GET', url: '/api/admin/month-bill', headers: { cookie } });
    const before = (await get(adminCookie)).json();
    // 1,8 mln sygnałów = 12 USD = 48 zł przy kursie 4 zł
    await q(`INSERT INTO telemetry_daily (vin, user_id, day, signals) VALUES ('VINRACHUNEK000001', $1, (now() AT TIME ZONE 'Europe/Warsaw')::date, 1800000)`, [bobId]);
    const bill = (await get(adminCookie)).json();
    expect(bill.cost_pln).toBeCloseTo(before.cost_pln + 48, 3);
    expect(bill.due_pln).toBeCloseTo(before.cost_pln + 8, 3);
    expect(bill).toMatchObject({ discount_pln: 40, discount_left_pln: 0 });
    await q(`DELETE FROM telemetry_daily WHERE vin='VINRACHUNEK000001'`);
    expect((await get(bobCookie)).statusCode).toBe(403);
  });

  it('licznik dni z danymi w miesiącu: czas polski, bez powtórzeń i bez wpisów spoza kont', async () => {
    const { monthDataDays } = await import('../src/lib/apiUsage.js');
    const call = (ts: string, userId: number | null) =>
      q(`INSERT INTO api_calls (ts, user_id, kind, method, endpoint, status) VALUES ($1, $2, 'data', 'GET', '/test/dni', 200)`, [ts, userId]);
    const signals = (day: string, userId: number | null, n: number) =>
      q(`INSERT INTO telemetry_daily (day, vin, user_id, signals) VALUES ($1, 'VINDNI', $2, $3)`, [day, userId, n]);
    const at = new Date('2020-03-10T12:00:00Z');
    expect(await monthDataDays(at)).toEqual({ days: 0, elapsed: 10 });
    await call('2020-02-29T22:30:00Z', bobId); // jeszcze 29 lutego w Polsce
    await call('2020-02-29T23:30:00Z', bobId); // już 1 marca w Polsce
    await call('2020-03-05T10:00:00Z', bobId);
    await call('2020-03-05T11:00:00Z', adminId);
    await call('2020-03-06T10:00:00Z', null);
    await call('2020-03-11T10:00:00Z', bobId); // po „dzisiaj”
    await signals('2020-03-05', bobId, 3);
    await signals('2020-03-07', bobId, 3);
    await signals('2020-03-08', bobId, 0);
    await signals('2020-03-09', null, 3);
    expect(await monthDataDays(at)).toEqual({ days: 3, elapsed: 10 });
    await q(`DELETE FROM api_calls WHERE endpoint = '/test/dni'`);
    await q(`DELETE FROM telemetry_daily WHERE vin = 'VINDNI'`);

    const get = (cookie: string) => app.inject({ method: 'GET', url: '/api/admin/month-days', headers: { cookie } });
    expect((await get(adminCookie)).json()).toMatchObject({ days: 1 });
    expect((await get(bobCookie)).statusCode).toBe(403);
  });

  it('okres z parametrów i limit długości', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/admin/api-usage?from=2020-01-01&to=2020-01-02', headers: { cookie: adminCookie } });
    expect(r.json().totals.calls).toBe(0);
    expect(r.json().days).toHaveLength(2);
    const long = await app.inject({ method: 'GET', url: '/api/admin/api-usage?from=2020-01-01&to=2026-01-01', headers: { cookie: adminCookie } });
    expect(long.statusCode).toBe(400);
  });

  it('zwykły użytkownik nie widzi statystyk', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/admin/api-usage', headers: { cookie: bobCookie } });
    expect(r.statusCode).toBe(403);
  });

  it('po usunięciu konta zapytania zostają w sumach', async () => {
    await app.inject({ method: 'DELETE', url: `/api/admin/users/${bobId}`, headers: { cookie: adminCookie } });
    const rep = (await app.inject({ method: 'GET', url: '/api/admin/api-usage', headers: { cookie: adminCookie } })).json();
    expect(rep.totals.calls).toBe(5);
    expect(rep.users.find((u: { user_id: number | null }) => u.user_id === null)).toMatchObject({ calls: 3, signals: 42 });
  });
});
