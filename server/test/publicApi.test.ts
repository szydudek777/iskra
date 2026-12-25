/**
 * Publiczne API v1: klucze, zakresy, limity, prywatność lokalizacji i dokumentacja.
 * Część z bazą uruchamia się tylko z TEST_DATABASE_URL (czyści tę bazę!). Test dokumentacji działa zawsze.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe('dokumentacja API v1', () => {
  it('każda trasa /api/v1 ma opis, zakres i schemat odpowiedzi, a OpenAPI ją zawiera', async () => {
    // Bez bazy: budowa aplikacji i dokumentacja nie łączą się z bazą
    process.env.DATABASE_URL ??= process.env.TEST_DATABASE_URL ?? 'postgres://nikt@127.0.0.1:1/brak';
    process.env.SESSION_SECRET ??= 'test';
    const { buildApp } = await import('../src/app.js');
    const app = await buildApp({ logger: false });
    await app.ready();
    const registeredRoutes = app.v1Routes;
    const { documented } = await import('../src/routes/publicApi.js');
    const { buildOpenApi } = await import('../src/lib/openapi.js');
    const { renderDocs } = await import('../src/lib/apiDocs.js');
    const doc = buildOpenApi(documented(registeredRoutes), 'https://mileva.test') as { paths: Record<string, Record<string, unknown>> };
    const undocumented: string[] = [];
    for (const r of registeredRoutes) {
      if (r.url === '/api/v1/openapi.json' || r.url === '/api/docs' || r.url === '/api/v1/*') continue;
      const s = r.schema;
      const problems = [
        !s?.summary && 'summary', !s?.description && 'description', !s?.tags?.length && 'tags', !r.scope && r.url !== '/api/v1/me' && 'config.scope',
        !s?.response?.[200] && !s?.produces && 'response[200]',
        !doc.paths[r.url.replace(/:(\w+)/g, '{$1}')]?.[r.method.toLowerCase()] && 'openapi',
      ].filter(Boolean);
      if (problems.length) undocumented.push(`${r.method} ${r.url}: brak ${problems.join(', ')}`);
    }
    expect(undocumented).toEqual([]);
    expect(registeredRoutes.length).toBeGreaterThan(8);
    const html = renderDocs(doc as never, 'https://mileva.test', { perMinute: 60, streams: 3, failedPerMinute: 20 });
    for (const r of registeredRoutes.filter((x) => x.schema?.summary)) expect(html).toContain(r.schema!.summary);
    await app.close();
  });

  it('bez logowania: strona odsyła do logowania, a openapi.json daje 401', async () => {
    const { buildApp } = await import('../src/app.js');
    const app = await buildApp({ logger: false });
    const page = await app.inject({ url: '/api/docs' });
    expect(page.statusCode).toBe(302);
    expect(page.headers.location).toBe('/?next=/api/docs');
    const spec = await app.inject({ url: '/api/v1/openapi.json' });
    expect(spec.statusCode).toBe(401);
    expect(spec.body).not.toContain('paths');
    await app.close();
  });
});

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('publiczne API v1', () => {
  let app: Awaited<ReturnType<typeof import('../src/app.js')['buildApp']>>;
  let q: typeof import('../src/db.js')['query'];
  let pool: typeof import('../src/db.js')['pool'];
  let cookie = '';
  let fullKey = '';
  let basicKey = '';
  let otherKey = '';
  let charge = 0;
  const drives: number[] = [];
  const VIN = 'VINAPI0000000001';

  const login = async (email: string, password: string) => {
    const r = await app.inject({ method: 'POST', url: '/api/login', payload: { email, password } });
    expect(r.statusCode).toBe(200);
    const h = r.headers['set-cookie'];
    return String(Array.isArray(h) ? h.find((c) => c.startsWith('iskra_session=')) : h).split(';')[0];
  };
  const get = (key: string, path: string, headers: Record<string, string> = {}) =>
    app.inject({ method: 'GET', url: path, headers: { authorization: `Bearer ${key}`, ...headers } });
  const newKey = async (c: string, payload: Record<string, unknown>) =>
    app.inject({ method: 'POST', url: '/api/account/api-keys', headers: { cookie: c }, payload });

  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: url, SESSION_SECRET: 'test', APP_PASSWORD: '' });
    const db = await import('../src/db.js');
    q = db.query; pool = db.pool;
    await q('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    await (await import('../src/migrate.js')).migrate();
    const users = await import('../src/lib/users.js');
    const alice = await users.createUser({ email: 'ala@example.com', name: 'Ala', password: 'haslo-ali-123' });
    await users.createUser({ email: 'ola@example.com', name: 'Ola', password: 'haslo-oli-123' });
    await q(`INSERT INTO vehicles (vin, name, user_id) VALUES ($1, 'Model 3', $2)`, [VIN, alice.id]);
    await q(`INSERT INTO vehicle_state (vin, state, online) VALUES ($1, $2, true)`,
      [VIN, { BatteryLevel: 80, EstBatteryRange: 200, Location: { latitude: 52.2, longitude: 21.0 }, Locked: true }]);
    for (let i = 0; i < 5; i++) {
      drives.push((await q(`INSERT INTO drives (vin, started_at, ended_at, distance_km, energy_kwh, start_lat, start_lon, end_lat, end_lon)
        VALUES ($1, now() - make_interval(hours => $2 + 1), now() - make_interval(hours => $2), 10, 1.5, 52.2, 21.0, 52.3, 21.1) RETURNING id`, [VIN, i])).rows[0].id);
    }
    charge = (await q(`INSERT INTO charges (vin, started_at, ended_at, energy_added_kwh, cost_pln, lat, lon) VALUES ($1, now() - interval '9 hours', now() - interval '8 hours', 20, 22, 52.2, 21.0) RETURNING id`, [VIN])).rows[0].id;
    await q(`INSERT INTO charge_samples (charge_id, vin, ts, soc, power_kw) VALUES ($1, $2, now() - interval '9 hours', 40, 11), ($1, $2, now() - interval '8 hours 30 minutes', 60, 11)`, [charge, VIN]);
    await q(`INSERT INTO places (name, lat, lon, user_id) VALUES ('Dom', 52.2, 21.0, $1)`, [alice.id]);
    app = await (await import('../src/app.js')).buildApp({ logger: false });
    cookie = await login('ala@example.com', 'haslo-ali-123');
  });

  afterAll(async () => { await app?.close(); await pool?.end(); });

  it('bez klucza i ze złym kluczem: 401 w stałym formacie', async () => {
    const r = await app.inject({ url: '/api/v1/vehicles' });
    expect(r.statusCode).toBe(401);
    expect(r.json().error.code).toBe('unauthorized');
    expect(r.headers['access-control-allow-origin']).toBe('*');
    const bad = await get('mlv_zly-klucz-zly-klucz-zly', '/api/v1/vehicles');
    expect(bad.statusCode).toBe(401);
    expect(bad.json().error.code).toBe('invalid_key');
    // Ciasteczko sesji nie wystarcza do API v1
    expect((await app.inject({ url: '/api/v1/vehicles', headers: { cookie } })).statusCode).toBe(401);
  });

  it('utworzenie klucza wymaga hasła, nazwy i zakresu', async () => {
    expect((await newKey(cookie, { name: 'HA', scopes: ['vehicles:read'], current: 'zle' })).statusCode).toBe(400);
    expect((await newKey(cookie, { name: 'HA', scopes: [], current: 'haslo-ali-123' })).statusCode).toBe(400);
    expect((await newKey(cookie, { name: 'HA', scopes: ['admin'], current: 'haslo-ali-123' })).statusCode).toBe(400);
    expect((await newKey(cookie, { name: '', scopes: ['vehicles:read'], current: 'haslo-ali-123' })).statusCode).toBe(400);
    expect((await newKey(cookie, { name: 'HA', scopes: ['vehicles:read'], expires_days: 7, current: 'haslo-ali-123' })).statusCode).toBe(400);
    const full = await newKey(cookie, { name: 'Wszystko', scopes: ['vehicles:read', 'history:read', 'location:read'], expires_days: 90, current: 'haslo-ali-123' });
    expect(full.statusCode).toBe(200);
    fullKey = full.json().key;
    expect(fullKey).toMatch(/^mlv_[A-Za-z0-9_-]{40}$/);
    basicKey = (await newKey(cookie, { name: 'Bez lokalizacji', scopes: ['vehicles:read', 'history:read'], current: 'haslo-ali-123' })).json().key;
    const list = (await app.inject({ url: '/api/account/api-keys', headers: { cookie } })).json();
    expect(list.keys).toHaveLength(2);
    expect(JSON.stringify(list)).not.toContain(fullKey);
    // W bazie nie ma pełnego klucza
    expect((await q('SELECT count(*)::int AS n FROM api_keys WHERE key_hash=$1 OR prefix=$1', [fullKey])).rows[0].n).toBe(0);
    // Klucz sprzed zmiany nazwy (prefiks evk_) działa dalej
    const legacy = 'evk_' + 'x'.repeat(40);
    const { createHash } = await import('node:crypto');
    await q(`INSERT INTO api_keys (user_id, name, prefix, key_hash, scopes) SELECT id, 'Stary', 'evk_xxxxxxxx', $1, ARRAY['vehicles:read'] FROM users WHERE email='ala@example.com'`,
      [createHash('sha256').update(legacy).digest('hex')]);
    expect((await get(legacy, '/api/v1/vehicles')).statusCode).toBe(200);
    await q(`DELETE FROM api_keys WHERE prefix='evk_xxxxxxxx'`);
    const ola = await login('ola@example.com', 'haslo-oli-123');
    otherKey = (await newKey(ola, { name: 'Ola', scopes: ['vehicles:read', 'history:read', 'location:read'], current: 'haslo-oli-123' })).json().key;
  });

  it('dokumentację widzi zalogowany, a openapi.json także klucz API', async () => {
    const page = await app.inject({ url: '/api/docs', headers: { cookie } });
    expect(page.statusCode).toBe(200);
    expect(page.headers['content-type']).toContain('text/html');
    expect(page.headers['cache-control']).toContain('no-store');
    expect((await app.inject({ url: '/api/v1/openapi.json', headers: { cookie } })).json().paths).toHaveProperty('/api/v1/vehicles');
    expect((await get(basicKey, '/api/v1/openapi.json')).statusCode).toBe(200);
    expect((await get('mlv_zly-klucz-zly-klucz-zly', '/api/v1/openapi.json', { cookie })).statusCode).toBe(401);
    // Hasło startowe trzeba najpierw zmienić
    await q(`UPDATE users SET must_change_password=true WHERE email='ala@example.com'`);
    expect((await app.inject({ url: '/api/docs', headers: { cookie } })).statusCode).toBe(302);
    expect((await app.inject({ url: '/api/v1/openapi.json', headers: { cookie } })).statusCode).toBe(401);
    await q(`UPDATE users SET must_change_password=false WHERE email='ala@example.com'`);
  });

  it('klucz czyta auta, a lokalizacja wymaga location:read', async () => {
    const me = (await get(fullKey, '/api/v1/me')).json();
    expect(me.user.name).toBe('Ala');
    expect(me.vehicles).toBe(1);
    const v = await get(fullKey, '/api/v1/vehicles');
    expect(v.statusCode).toBe(200);
    expect(v.headers['ratelimit-limit']).toBe('60');
    const car = v.json().data[0];
    expect(car.vin).toBe(VIN);
    expect(car.state.soc).toBe(80);
    expect(car.state.range_km).toBeCloseTo(321.87, 1);
    expect(car.state.location).toEqual({ lat: 52.2, lon: 21.0 });
    expect(car).not.toHaveProperty('option_codes');
    const basic = (await get(basicKey, `/api/v1/vehicles/${VIN}`)).json();
    expect(basic.state.location).toBeNull();
    expect(basic.state.soc).toBe(80);
    expect((await get(basicKey, '/api/v1/places')).json().error.code).toBe('insufficient_scope');
    expect((await get(fullKey, '/api/v1/places')).json().data[0].name).toBe('Dom');
  });

  it('jazdy: stronicowanie kursorem, położenie zależne od zakresu', async () => {
    const p1 = (await get(fullKey, '/api/v1/drives?limit=2')).json();
    expect(p1.data.map((d: { id: number }) => d.id)).toEqual([drives[0], drives[1]]);
    expect(p1.data[0].start).toEqual({ lat: 52.2, lon: 21.0, place: 'Dom', address: null });
    const p2 = (await get(fullKey, `/api/v1/drives?limit=2&cursor=${p1.next_cursor}`)).json();
    expect(p2.data.map((d: { id: number }) => d.id)).toEqual([drives[2], drives[3]]);
    const p3 = (await get(fullKey, `/api/v1/drives?limit=2&cursor=${p2.next_cursor}`)).json();
    expect(p3.data).toHaveLength(1);
    expect(p3.next_cursor).toBeNull();
    expect((await get(basicKey, '/api/v1/drives?limit=1')).json().data[0].start).toBeNull();
    expect((await get(fullKey, '/api/v1/drives?limit=500')).json().error.code).toBe('bad_request');
    expect((await get(fullKey, '/api/v1/drives?cursor=xyz')).json().error.code).toBe('bad_request');
    const one = (await get(fullKey, `/api/v1/drives/${drives[0]}`)).json();
    expect(one.drive.distance_km).toBe(10);
    expect(one.drive.cost_pln).toBeGreaterThan(0);
  });

  it('ładowania, statystyki i bateria', async () => {
    const list = (await get(fullKey, '/api/v1/charges')).json();
    expect(list.data[0]).toMatchObject({ id: Number(charge), energy_added_kwh: 20, cost_pln: 22 });
    expect(list.data[0].location.place).toBe('Dom');
    const one = (await get(fullKey, `/api/v1/charges/${charge}`)).json();
    expect(one.charge.id).toBe(Number(charge));
    expect(one.samples.map((x: { soc: number }) => x.soc)).toEqual([40, 60]);
    const sum = (await get(fullKey, '/api/v1/stats/summary?days=7')).json();
    expect(sum).toMatchObject({ days: 7, drives: 5, distance_km: 50, charges: 1, cost_pln: 22 });
    expect(sum).toMatchObject({ period: null });
    const monthly = (await get(fullKey, '/api/v1/stats/monthly')).json();
    expect(monthly.data.length).toBeGreaterThan(0);
    // Okresy kalendarzowe: ładowanie sprzed 9 godzin jest w tym albo (tuż po północy 1.) w poprzednim miesiącu
    const thisM = (await get(fullKey, '/api/v1/charges/summary?period=this_month')).json();
    const lastM = (await get(fullKey, '/api/v1/charges/summary?period=last_month')).json();
    expect(thisM.charges + lastM.charges).toBe(1);
    expect(thisM.period).toBe('this_month');
    expect(new Date(lastM.to).getTime()).toBe(new Date(thisM.from).getTime());
    const cs = (await get(fullKey, '/api/v1/charges/summary?days=7')).json();
    expect(cs).toMatchObject({ days: 7, period: null, charges: 1, energy_added_kwh: 20, cost_pln: 22, avg_price_per_kwh_pln: 1.1 });
    const q = (await get(fullKey, '/api/v1/charges/summary?period=last_quarter')).json();
    expect(new Date(q.to).getTime() - new Date(q.from).getTime()).toBeGreaterThan(88 * 86_400_000);
    const month = (await get(fullKey, '/api/v1/stats/summary?period=2025-02')).json();
    expect(month).toMatchObject({ period: '2025-02', days: 28, charges: 0 });
    expect((await get(fullKey, '/api/v1/charges/summary?period=wczoraj')).statusCode).toBe(400);
    const range = (await get(fullKey, '/api/v1/charges/summary?period=2025-02-01..2025-02-28')).json();
    expect(range).toMatchObject({ period: '2025-02-01..2025-02-28', days: 28, charges: 0 });
    const half = (await get(fullKey, '/api/v1/stats/summary?period=this_half')).json();
    expect(half.charges).toBeGreaterThanOrEqual(thisM.charges);
    expect((await get(fullKey, '/api/v1/charges/summary?period=2025-Q2')).json()).toMatchObject({ days: 91 });
    expect((await get(fullKey, '/api/v1/charges/summary?period=2025-03-01..2025-02-01')).statusCode).toBe(400);
    // Wykres: krótki okres dzień po dniu, długi miesiąc po miesiącu, każdy dzień/miesiąc okresu (także pusty)
    const feb = (await get(fullKey, '/api/v1/charges/series?period=2025-02')).json();
    expect(feb).toMatchObject({ bucket: 'day', period: '2025-02' });
    expect(feb.data).toHaveLength(28);
    expect(feb.data[0]).toEqual({ start: '2025-02-01', charges: 0, energy_added_kwh: 0, dc_kwh: 0, cost_pln: 0 });
    const year = (await get(fullKey, '/api/v1/charges/series?period=2025')).json();
    expect(year.bucket).toBe('month');
    expect(year.data.map((d: { start: string }) => d.start)).toEqual(Array.from({ length: 12 }, (_, i) => `2025-${String(i + 1).padStart(2, '0')}`));
    // Jazdy w okresie: 5 jazd po 10 km z ostatnich dni, każdy dzień okresu na osi
    const ds = (await get(fullKey, '/api/v1/drives/series?days=7')).json();
    expect(ds.bucket).toBe('day');
    expect(ds.data.reduce((a: number, d: { distance_km: number }) => a + d.distance_km, 0)).toBe(50);
    expect(ds.data.reduce((a: number, d: { drives: number }) => a + d.drives, 0)).toBe(5);
    expect(ds.price_per_kwh_pln).toBeGreaterThan(0);
    expect((await get(fullKey, '/api/v1/drives/series?period=2025')).json().data).toHaveLength(12);
    // Zużycie: 5 jazd po 10 km w ostatnich dniach
    const cons = (await get(fullKey, '/api/v1/stats/consumption?days=7')).json();
    expect(cons.bucket).toBe('day');
    expect(cons.summary.drives).toBe(5);
    expect(cons.summary.distance_km).toBe(50);
    expect(cons.data.reduce((a: number, d: { drives: number }) => a + d.drives, 0)).toBe(5);
    expect(Array.isArray(cons.by_speed)).toBe(true);
    const recent = (await get(fullKey, '/api/v1/charges/series?days=7')).json();
    expect(recent.data.reduce((a: number, d: { charges: number }) => a + d.charges, 0)).toBe(1);
    expect(recent.data.reduce((a: number, d: { cost_pln: number }) => a + d.cost_pln, 0)).toBe(22);
    const bat = await get(fullKey, `/api/v1/vehicles/${VIN}/battery`);
    expect(bat.statusCode).toBe(200);
    expect(bat.json().soc).toBe(80);
  });

  it('mapa przejazdów: ślady jazd z okresu, tylko z location:read i tylko własne', async () => {
    // Dwie jazdy tą samą drogą, trzecia bez śladu; punkt sprzed jazdy nie należy do żadnej
    const from = '2024-03-01T00:00:00Z';
    const at = (min: number) => new Date(Date.parse(from) + min * 60_000);
    const ids: number[] = [];
    for (const start of [600, 1200, 1800]) {
      ids.push(Number((await q(`INSERT INTO drives (vin, started_at, ended_at, distance_km) VALUES ($1,$2,$3,5) RETURNING id`, [VIN, at(start), at(start + 10)])).rows[0].id));
      if (start === 1800) continue;
      for (let i = 0; i <= 10; i++) await q('INSERT INTO positions (vin, ts, lat, lon) VALUES ($1,$2,$3,$4)', [VIN, at(start + i), 52.2 + i * 0.004, 21]);
    }
    await q('INSERT INTO positions (vin, ts, lat, lon) VALUES ($1,$2,50,19)', [VIN, at(300)]);
    const r = await get(fullKey, '/api/v1/drives/heatmap?period=2024-03');
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ period: '2024-03', drives: 3, max_passes: 2, accuracy_m: 6 });
    expect(r.json().tracks.map((x: { drive_id: number }) => x.drive_id)).toEqual(ids.slice(0, 2));
    expect(r.json().tracks[0].lines).toEqual([[[52.2, 21], [52.24, 21]]]);
    // Ta sama odpowiedź w aplikacji
    const inner = await app.inject({ url: '/api/drives/heatmap?period=2024-03', headers: { cookie } });
    expect(inner.json()).toEqual(r.json());
    expect((await get(fullKey, '/api/v1/drives/heatmap?period=2024-04')).json()).toMatchObject({ drives: 0, max_passes: 0, tracks: [] });
    expect((await get(basicKey, '/api/v1/drives/heatmap')).json().error.code).toBe('insufficient_scope');
    expect((await get(otherKey, '/api/v1/drives/heatmap?period=2024-03')).json().tracks).toEqual([]);
    expect((await get(otherKey, `/api/v1/drives/heatmap?vin=${VIN}`)).statusCode).toBe(404);
  });

  it('ceny paliwa: koszt jazdy po średniej z miesiąca, zapisane miesiące się nie zmieniają', async () => {
    const fp = await import('../src/lib/fuelPrices.js');
    const m = (back: number) => { const d = new Date(); d.setUTCDate(15); d.setUTCMonth(d.getUTCMonth() - back); return fp.monthKey(d); };
    const row = (month: string, plnPerL: number) => ({ country: 'PL', month, fuel: 'petrol' as const, eurPerL: plnPerL / 4.3, plnPerL, eurPln: 4.3, weeks: 4 });
    expect(await fp.storeMonthly([row(m(2), 5), row(m(1), 6)])).toBe(2);
    // Ponowne pobranie biuletynu nie nadpisuje historii
    expect(await fp.storeMonthly([row(m(1), 9)])).toBe(0);
    const drv = (await get(fullKey, '/api/v1/drives?limit=1')).json().data[0];
    expect(drv.fuel_price_pln_per_l).toBe(6);
    expect(drv.fuel_cost_pln).toBeCloseTo(10 * 8 * 6 / 100); // domyślne spalanie 8 l/100 km
    const r = (await get(fullKey, '/api/v1/fuel-prices?months=12')).json();
    expect(r).toMatchObject({ source: 'auto', country: 'PL', fuel_type: 'petrol', consumption_l_per_100km: 8, current_price_pln_per_l: 6, current_price_month: m(1) });
    expect(r.data.map((x: { month: string }) => x.month)).toEqual([m(1), m(2)]);
    expect(r.data[0]).toMatchObject({ price_pln_per_l: 6, weeks: 4, eur_pln: 4.3 });
    expect((await get(fullKey, '/api/v1/fuel-prices?country=XX')).statusCode).toBe(400);
    // Ustawienia w aplikacji: spalanie i ręczna cena
    const put = await app.inject({ method: 'PUT', url: '/api/settings/fuel', headers: { cookie }, payload: { source: 'manual', pricePerL: 7, lPer100km: 5 } });
    expect(put.statusCode).toBe(200);
    expect(put.json()).toMatchObject({ source: 'manual', country: 'PL', current: { pricePerL: 7, priceKind: 'manual' } });
    expect((await get(fullKey, '/api/v1/drives?limit=1')).json().data[0].fuel_cost_pln).toBeCloseTo(10 * 5 * 7 / 100);
    expect((await app.inject({ method: 'PUT', url: '/api/settings/fuel', headers: { cookie }, payload: { country: 'XX' } })).statusCode).toBe(400);
    await app.inject({ method: 'PUT', url: '/api/settings/fuel', headers: { cookie }, payload: { source: 'auto', lPer100km: 8 } });
  });

  it('cudze dane: 404, jak dla nieistniejących', async () => {
    expect((await get(otherKey, `/api/v1/vehicles/${VIN}`)).statusCode).toBe(404);
    expect((await get(otherKey, `/api/v1/drives/${drives[0]}`)).statusCode).toBe(404);
    expect((await get(otherKey, `/api/v1/charges/${charge}`)).statusCode).toBe(404);
    expect((await get(otherKey, '/api/v1/drives')).json().data).toEqual([]);
    expect((await get(otherKey, '/api/v1/nie-ma')).json().error.code).toBe('not_found');
  });

  it('klucz nie daje dostępu do konta ani panelu admina', async () => {
    expect((await get(fullKey, '/api/me')).json().loggedIn).toBe(false);
    for (const path of ['/api/vehicles', '/api/admin/users', '/api/account/api-keys']) {
      expect((await get(fullKey, path)).statusCode).toBe(401);
    }
  });

  it('CORS: odpowiedź na zapytanie wstępne', async () => {
    const r = await app.inject({ method: 'OPTIONS', url: '/api/v1/vehicles', headers: { origin: 'https://example.com', 'access-control-request-method': 'GET' } });
    expect(r.statusCode).toBe(204);
    expect(r.headers['access-control-allow-headers']).toContain('Authorization');
  });

  it('limit zapytań na klucz', async () => {
    let last;
    for (let i = 0; i < 61; i++) last = await get(otherKey, '/api/v1/me');
    expect(last!.statusCode).toBe(429);
    expect(last!.json().error.code).toBe('rate_limited');
    expect(Number(last!.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('unieważniony klucz przestaje działać, a zablokowane konto wyłącza klucze', async () => {
    const keys = (await app.inject({ url: '/api/account/api-keys', headers: { cookie } })).json().keys;
    const basic = keys.find((k: { name: string }) => k.name === 'Bez lokalizacji');
    expect((await app.inject({ method: 'DELETE', url: `/api/account/api-keys/${basic.id}`, headers: { cookie } })).statusCode).toBe(200);
    expect((await get(basicKey, '/api/v1/me')).statusCode).toBe(401);
    expect((await get(fullKey, '/api/v1/me')).statusCode).toBe(200);
    await q(`UPDATE users SET disabled=true WHERE email='ala@example.com'`);
    expect((await get(fullKey, '/api/v1/me')).statusCode).toBe(401);
  });
});
