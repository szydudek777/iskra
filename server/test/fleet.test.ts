/** Panel floty: sumy, porównanie okresów, lista „Do sprawdzenia”, dostęp i eksport. Część z bazą czyści bazę z TEST_DATABASE_URL! */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

process.env.DATABASE_URL ??= process.env.TEST_DATABASE_URL ?? 'postgres://nikt@127.0.0.1:1/brak';
process.env.SESSION_SECRET ??= 'test';
const url = process.env.TEST_DATABASE_URL;

describe('CSV floty', () => {
  it('nazwa auta nie zadziała jako formuła, a separator pasuje do języka', async () => {
    const { fleetCsv } = await import('../src/lib/fleet.js');
    const sums = { drives: 1, distance_km: 10.5, energy_kwh: 1.5, wh_per_km: 150, charges: 1, charged_kwh: 20, cost_pln: 22.5, charges_without_cost: 0, cost_per_100km_pln: 214.29 };
    const car = { ...sums, vin: 'V1', name: '=HYPERLINK("x";1)', online: false, updated_at: null, soc_pct: null, odometer_km: null, software: null, full_kwh: null, capacity_pct: null };
    const r = { days: 1, period: null, from: new Date('2026-11-30T23:00:00Z'), to: new Date('2026-12-31T23:00:00Z'), totals: sums, previous: null, vehicles: [car], attention: [] };
    const pl = fleetCsv(r, 'pl').split('\r\n');
    expect(pl[1]).toBe(`"'=HYPERLINK(""x"";1)";V1;2026-12-01;2026-12-31;1;10,5;1,5;150;1;20;22,5;0;214,29;;`);
    expect(pl[2]).toMatch(/^Razem;;/);
    expect(fleetCsv(r, 'en').split('\r\n')[2]).toContain(',10.5,1.5,150,');
  });
});

describe.skipIf(!url)('panel floty', () => {
  let app: Awaited<ReturnType<typeof import('../src/app.js')['buildApp']>>;
  let q: typeof import('../src/db.js')['query'];
  let pool: typeof import('../src/db.js')['pool'];
  let fleet: typeof import('../src/lib/fleet.js');
  let period: typeof import('../src/lib/period.js');
  let boss = '', other = '', admin = '';
  let bossId = 0;
  const call = (cookie: string, path: string, method: 'GET' | 'PATCH' | 'POST' | 'PUT' = 'GET', payload?: object) => app.inject({ method, url: path, headers: { cookie }, payload });
  const login = async (email: string) => {
    const r = await app.inject({ method: 'POST', url: '/api/login', payload: { email, password: 'haslo-123-abc' } });
    const h = r.headers['set-cookie'];
    return String(Array.isArray(h) ? h.find((c) => c.startsWith('iskra_session=')) : h).split(';')[0];
  };
  const drive = (vin: string, at: string, km: number, kwh: number | null) =>
    q(`INSERT INTO drives (vin, started_at, ended_at, distance_km, energy_kwh) VALUES ($1, $2, $2::timestamptz + interval '1 hour', $3, $4)`, [vin, at, km, kwh]);
  const charge = (vin: string, at: string, kwh: number, cost: number | null) =>
    q(`INSERT INTO charges (vin, started_at, ended_at, energy_added_kwh, cost_pln) VALUES ($1, $2, $2::timestamptz + interval '1 hour', $3, $4)`, [vin, at, kwh, cost]);
  const NOW = new Date('2026-12-16T12:00:00Z');

  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: url, SESSION_SECRET: 'test', APP_PASSWORD: '' });
    ({ query: q, pool } = await import('../src/db.js'));
    await q('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    await (await import('../src/migrate.js')).migrate();
    fleet = await import('../src/lib/fleet.js');
    period = await import('../src/lib/period.js');
    const { createUser } = await import('../src/lib/users.js');
    const pw = { password: 'haslo-123-abc' };
    bossId = (await createUser({ email: 'szef@example.com', ...pw })).id;
    const o = await createUser({ email: 'inny@example.com', ...pw });
    await createUser({ email: 'admin@example.com', isAdmin: true, ...pw });
    for (const [vin, id] of [['A', bossId], ['B', bossId], ['C', bossId], ['X', o.id]]) await q('INSERT INTO vehicles (vin, name, user_id) VALUES ($1, $1, $2)', [vin, id]);
    await q(`INSERT INTO vehicle_state (vin, state, online, updated_at) VALUES
      ('A', '{"BatteryLevel":80,"NominalFullPackEnergyKwh":72}', true, '2026-12-16T10:00:00Z'), ('B', '{"BatteryLevel":50,"TpmsHardWarnings":"FrontLeft"}', false, '2026-12-01T10:00:00Z')`);
    await q(`UPDATE vehicles SET battery_kwh=75 WHERE vin='A'`);
    await drive('A', '2026-12-02T10:00:00Z', 200, 30);
    await drive('A', '2026-12-03T10:00:00Z', 50, null);       // jazda bez energii nie zaniża zużycia
    await drive('B', '2026-12-04T10:00:00Z', 200, 40);
    await drive('A', '2026-11-05T10:00:00Z', 100, 15);
    await drive('A', '2026-11-25T10:00:00Z', 900, 150);       // druga połowa listopada: poza porównaniem w połowie grudnia
    await drive('X', '2026-12-05T10:00:00Z', 5000, 900);      // cudze auto
    await charge('A', '2026-12-02T20:00:00Z', 40, 45);
    await charge('B', '2026-12-04T20:00:00Z', 30, null);
    app = await (await import('../src/app.js')).buildApp({ logger: false });
    boss = await login('szef@example.com'); other = await login('inny@example.com'); admin = await login('admin@example.com');
  });
  afterAll(async () => { await app?.close(); await pool?.end(); });

  it('sumuje tylko auta konta i porównuje z taką samą częścią poprzedniego miesiąca', async () => {
    const r = await fleet.fleetReport(['A', 'B', 'C'], await period.resolvePeriod('2026-12', 30), NOW);
    expect(r.totals).toMatchObject({ drives: 3, distance_km: 450, charges: 2, charged_kwh: 70, cost_pln: 45, charges_without_cost: 1, cost_per_100km_pln: 10 });
    expect(r.totals.wh_per_km).toBeCloseTo(175);
    expect(r.vehicles.map((v) => v.vin)).toEqual(['A', 'B', 'C']);
    expect(r.vehicles[0]).toMatchObject({ distance_km: 250, wh_per_km: 150, soc_pct: 80, capacity_pct: 96 });
    expect(r.vehicles[1]!.cost_per_100km_pln).toBeNull();
    expect(r.previous!.distance_km).toBe(100);
    expect(r.previous!.from.toISOString()).toBe('2026-10-31T23:00:00.000Z');
  });

  it('zakończony kwartał porównuje z całym poprzednim, a przyszły okres nie ma porównania', async () => {
    const p = await fleet.previousRange(await period.resolvePeriod('2026-Q3', 30), NOW);
    expect([p!.from.toISOString(), p!.to.toISOString()]).toEqual(['2026-03-31T22:00:00.000Z', '2026-06-30T22:00:00.000Z']);
    const d = await fleet.previousRange(await period.resolvePeriod('2026-12-08..2026-12-10', 30), NOW);
    expect([d!.from.toISOString(), d!.to.toISOString()]).toEqual(['2026-12-04T23:00:00.000Z', '2026-12-07T23:00:00.000Z']);
    expect(await fleet.previousRange(await period.resolvePeriod('2027-01', 30), NOW)).toBeNull();
  });

  it('wskazuje auta do sprawdzenia', async () => {
    const r = await fleet.fleetReport(['A', 'B', 'C'], await period.resolvePeriod('2026-12', 30), NOW);
    const of = (vin: string) => r.attention.filter((a) => a.vin === vin).map((a) => a.code);
    expect(of('A')).toEqual([]);
    expect(of('B')).toEqual(expect.arrayContaining(['no_data', 'high_consumption']));
    expect(r.attention.find((a) => a.vin === 'B' && a.code === 'no_data')!.value).toBe(15);
    expect(r.attention.find((a) => a.code === 'high_consumption')!.value).toBeCloseTo(33.3, 1);
    expect(r.attention.find((a) => a.vin === 'C')).toMatchObject({ code: 'no_data', value: null });
  });

  it('koniec gwarancji: osobno podstawowa i na baterię z napędem, także po przekroczeniu przebiegu', async () => {
    const put = (vin: string, list: object[]) => q(`INSERT INTO vehicle_details_cache (vin, source, data, ok, fetched_at) VALUES ($1, 'warranty', $2::jsonb, true, now())`, [vin, JSON.stringify({ response: { activeWarranty: list } })]);
    const w = (name: string, expirationDate: string, expirationOdometer: number) => ({ warrantyDisplayName: name, expirationDate, expirationOdometer, odometerUnit: 'KM' });
    await put('A', [w('Battery & Drive Unit Limited Warranty', '2099-01-01', 192000), w('Basic Vehicle Limited Warranty', '2095-03-01', 80000)]);
    await put('B', [w('Basic Vehicle Limited Warranty', '2095-03-01', 80000)]);
    await put('C', [w('Battery & Drive Unit Limited Warranty', '2099-01-01', 192000)]);
    const r = await fleet.fleetWarranties(bossId, [{ vin: 'A', odometer_km: 100 }, { vin: 'B', odometer_km: 90000 }, { vin: 'C', odometer_km: null }]);
    expect(r.get('A')).toEqual({
      warranty: { expires_on: '2095-03-01T00:00:00.000Z', expires_km: 80000, expired: false }, battery_warranty: { expires_on: '2099-01-01T00:00:00.000Z', expires_km: 192000, expired: false },
    });
    expect(r.get('B')).toMatchObject({ warranty: { expired: true }, battery_warranty: null });
    expect(r.get('C')).toMatchObject({ warranty: null, battery_warranty: { expires_km: 192000 } });
  });

  it('jest ukryta, dopóki administrator jej nie włączy', async () => {
    for (const p of ['/api/fleet', '/api/fleet/report.csv', '/api/fleet/report.pdf']) expect((await call(boss, p)).statusCode).toBe(404);
    expect((await call(boss, `/api/admin/users/${bossId}`, 'PATCH', { fleet: true })).statusCode).toBe(403);
    expect((await call(admin, `/api/admin/users/${bossId}`, 'PATCH', { fleet: true })).statusCode).toBe(200);
    // Sam znacznik konta nie wystarczy: przełącznik całej wersji jest wyłączony, także dla administratora
    for (const who of [boss, admin]) expect((await call(who, '/api/fleet')).statusCode).toBe(404);
    expect((await call(boss, '/api/admin/fleet', 'PUT', { enabled: true })).statusCode).toBe(403);
    expect((await call(admin, '/api/admin/fleet', 'PUT', { enabled: 'tak' })).statusCode).toBe(400);
    expect((await call(admin, '/api/admin/fleet', 'PUT', { enabled: true })).json()).toEqual({ enabled: true, self_service: false });
    expect((await call(boss, '/api/me')).json().user.fleet).toBe(true);
    expect((await call(admin, '/api/me')).json().user.fleet).toBe(true);
    expect((await call(other, '/api/me')).json().user.fleet).toBe(false);
    expect((await call(admin, '/api/fleet')).statusCode).toBe(200);
    // Dokumentacja API też nie zdradza floty zwykłym kontom
    for (const doc of ['/api/docs', '/api/v1/openapi.json']) {
      expect((await call(other, doc)).body).not.toContain('/fleet');
      expect((await call(boss, doc)).body).toContain('/fleet');
    }
    const r = await call(boss, '/api/fleet?period=2026-12');
    expect(r.statusCode).toBe(200);
    expect(r.json().vehicles.map((v: { vin: string }) => v.vin)).toEqual(['A', 'B', 'C']);
    expect(r.json().vehicles[0]).toMatchObject({ warranty: { expires_km: 80000 }, battery_warranty: { expires_km: 192000 }, images: [] });
    expect((await call(other, '/api/fleet')).statusCode).toBe(404);
    expect((await call(boss, '/api/fleet?period=zly')).statusCode).toBe(400);
  });

  it('użytkownik sam włącza flotę, gdy administrator na to pozwoli, i widzi w niej dotychczasowe auta', async () => {
    const self = (enabled: unknown, who = other) => call(who, '/api/account/fleet', 'PUT', { enabled });
    expect((await call(other, '/api/me')).json().user.fleetSelf).toBeNull();
    expect((await self(true)).statusCode).toBe(404);
    expect((await call(admin, '/api/admin/fleet', 'PUT', { self_service: true })).json()).toEqual({ enabled: true, self_service: true });
    expect((await call(other, '/api/me')).json().user).toMatchObject({ fleet: false, fleetSelf: { tiers: [{ from: 1, grosz: 2990 }, { from: 4, grosz: 2690 }, { from: 11, grosz: 2490 }] } });
    expect((await self('tak')).statusCode).toBe(400);
    expect((await self(true)).statusCode).toBe(200);
    expect((await call(other, '/api/fleet')).json().vehicles.map((v: { vin: string }) => v.vin)).toEqual(['X']);
    expect((await self(false)).statusCode).toBe(200);
    expect((await call(other, '/api/fleet')).statusCode).toBe(404);
    expect((await call(admin, '/api/admin/fleet', 'PUT', { self_service: false })).json()).toEqual({ enabled: true, self_service: false });
  });

  it('wybór aut: odznaczone auto znika z panelu i raportu, ale zostaje na koncie; cudzego nie da się zmienić', async () => {
    const pick = (vin: string, in_fleet: unknown, who = boss) => call(who, `/api/fleet/vehicles/${vin}`, 'PUT', { in_fleet });
    expect((await pick('X', false)).statusCode).toBe(404);
    expect((await pick('A', false, other)).statusCode).toBe(404);
    expect((await pick('B', 'nie')).statusCode).toBe(400);
    expect((await pick('B', false)).statusCode).toBe(200);
    const r = (await call(boss, '/api/fleet?period=2026-12')).json();
    expect(r.vehicles.map((v: { vin: string }) => v.vin)).toEqual(['A', 'C']);
    expect(r.totals.distance_km).toBe(250);
    expect((await call(boss, '/api/vehicles')).json().map((v: { vin: string; in_fleet: boolean }) => [v.vin, v.in_fleet])).toEqual([['A', true], ['B', false], ['C', true]]);
    await pick('B', true);
  });

  it('pozycja: zaparkowane auto ma położenie i nazwę miejsca, auto w trasie i bez zgody nie', async () => {
    const loc = (lat: number) => JSON.stringify({ Location: { latitude: lat, longitude: 21 } });
    await q(`UPDATE vehicle_state SET state = state || $1::jsonb WHERE vin='A'`, [loc(52)]);
    await q(`UPDATE vehicle_state SET state = state || $1::jsonb WHERE vin='B'`, [loc(50)]);
    await q(`INSERT INTO places (name, lat, lon, radius_m, user_id) VALUES ('Biuro', 52, 21, 150, $1)`, [bossId]);
    await q(`INSERT INTO drives (vin, started_at) VALUES ('B', now())`);
    const pos = async () => (await call(boss, '/api/fleet?period=2026-12')).json().positions;
    expect(await pos()).toEqual([
      { vin: 'A', moving: false, location: { lat: 52, lon: 21, place: 'Biuro' } }, { vin: 'B', moving: true, location: null }, { vin: 'C', moving: false, location: null }]);
    await q(`DELETE FROM drives WHERE ended_at IS NULL`);
    expect((await pos())[1]).toEqual({ vin: 'B', moving: false, location: { lat: 50, lon: 21, place: null } });
    // Auto online na biegu D jeszcze przed zapisaniem jazdy; po utracie łączności stary bieg już nie świadczy o jeździe
    await q(`UPDATE vehicle_state SET online=true, state = state || '{"Gear":"D"}' WHERE vin='B'`);
    expect((await pos())[1].moving).toBe(true);
    await q(`UPDATE vehicle_state SET online=false WHERE vin='B'`);
    expect((await pos())[1].moving).toBe(false);
    const csv = await call(boss, '/api/fleet/report.csv?period=2026-12');
    expect(csv.body).not.toContain('Biuro');
  });

  it('daje raport PDF i CSV pod nazwą z datami', async () => {
    const pdf = await call(boss, '/api/fleet/report.pdf?period=2026-12&lang=pl');
    expect(pdf.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.headers['content-disposition']).toContain('raport-floty-2026-12-01-2026-12-31.pdf');
    const csv = await call(boss, '/api/fleet/report.csv?period=2026-12&lang=en');
    expect(csv.body.split('\r\n')).toHaveLength(6);
  });

  it('API v1: bieżący stan aut tylko z zakresem vehicles:read', async () => {
    const key = async (scopes: string[]) => (await call(boss, '/api/account/api-keys', 'POST', { name: 'k', scopes, expires_days: 90, current: 'haslo-123-abc' })).json().key as string;
    const get = async (scopes: string[]) => app.inject({ url: '/api/v1/fleet?period=2026-12', headers: { authorization: `Bearer ${await key(scopes)}` } });
    const basic = (await get(['history:read'])).json();
    expect(basic.totals.distance_km).toBe(450);
    expect(basic.vehicles[0].soc_pct).toBeNull();
    expect(basic.attention.some((a: { code: string }) => a.code === 'no_data')).toBe(false);
    expect((await get(['history:read', 'vehicles:read'])).json().vehicles[0]).toMatchObject({ soc_pct: 80, capacity_kwh: 72, warranty_expires_km: 80000, warranty_expired: false, battery_warranty_expires_km: 192000, battery_warranty_expired: false });
    expect(basic.vehicles[0]).toMatchObject({ warranty_expires_on: null, warranty_expired: null, battery_warranty_expires_on: null });
    expect(basic.vehicles[0]).toMatchObject({ moving: null, parked_location: null });
    expect((await get(['history:read', 'location:read'])).json().vehicles[0]).toMatchObject({ moving: null, parked_location: null });
    expect((await get(['history:read', 'vehicles:read'])).json().vehicles[0]).toMatchObject({ moving: false, parked_location: null });
    expect((await get(['history:read', 'vehicles:read', 'location:read'])).json().vehicles[0]).toMatchObject({ moving: false, parked_location: { lat: 52, lon: 21, place: 'Biuro' } });
    expect((await get(['vehicles:read'])).statusCode).toBe(403);
  });
});
