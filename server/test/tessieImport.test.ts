/**
 * Import historii z Tessie. Pliki w fixtures/tessie to szablony z pomocy Tessie (help.tessie.com, „Import Data”).
 * Część z bazą uruchamia się tylko z TEST_DATABASE_URL (czyści tę bazę!).
 */
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseCsv } from '../src/lib/csv.js';

process.env.DATABASE_URL ??= process.env.TEST_DATABASE_URL ?? 'postgres://nikt@127.0.0.1:1/brak';
process.env.SESSION_SECRET ??= 'test';
const { parseTessie, parseTime, splitDuplicates } = await import('../src/lib/tessieImport.js');

const file = (n: string) => readFileSync(new URL(`./fixtures/tessie/${n}.csv`, import.meta.url), 'utf8');
const WAW = 'Europe/Warsaw';
const iso = (s: string, tz = WAW) => parseTime(s, tz)?.toISOString();
const NOW = new Date('2026-12-25T12:00:00Z');

describe('czytnik CSV', () => {
  it('cudzysłowy, przecinki w polu, średniki, BOM i numery linii', () => {
    const c = parseCsv('\uFEFFa,b\r\n"x, ""y""",2\r\n\r\n"dwie\nlinie",3\n5,6');
    expect(c.header).toEqual(['a', 'b']);
    expect(c.rows).toEqual([{ line: 2, cells: ['x, "y"', '2'] }, { line: 4, cells: ['dwie\nlinie', '3'] }, { line: 6, cells: ['5', '6'] }]);
    expect(parseCsv('a;b,c;d\n1;2;3').rows[0].cells).toEqual(['1', '2', '3']);
    expect(parseCsv('').header).toEqual([]);
  });
});

describe('czas z pliku', () => {
  it('czas lokalny zamieniamy na UTC z uwzględnieniem czasu letniego', () => {
    expect(iso('2026-01-01 09:42')).toBe('2026-01-01T08:42:00.000Z');
    expect(iso('2026-07-01 09:42')).toBe('2026-07-01T07:42:00.000Z');
    expect(iso('2026-07-01 09:42', 'America/Los_Angeles')).toBe('2026-07-01T16:42:00.000Z');
    expect(iso('2026-07-01T09:42:30Z')).toBe('2026-07-01T09:42:30.000Z');
    expect(iso('2026-07-01 09:42:30+02:00')).toBe('2026-07-01T07:42:30.000Z');
    expect(iso('01.07.2026 09:42')).toBe('2026-07-01T07:42:00.000Z');
  });
  it('odrzuca daty, których nie da się odczytać jednoznacznie', () => {
    for (const s of ['', '07/01/2026 09:42', '2026-02-30 10:00', '2026-01-01 25:00', '2026-01-01']) expect(parseTime(s, WAW), s).toBeNull();
  });
});

describe('pliki z Tessie', () => {
  it('jazdy w kilometrach', () => {
    const p = parseTessie(file('drives_km'), WAW, NOW);
    expect(p).toMatchObject({ kind: 'drives', unit: 'km', errors: [] });
    expect(p.rows).toHaveLength(1);
    expect(p.rows[0]).toMatchObject({
      tag: 'Work', start_address: '123 Main Street, San Francisco, California 94105, United States', start_lat: 37.791664, end_lon: -122.4105401,
      start_odometer: 10.36, end_odometer: 27.7, start_soc: 72, end_soc: 65, distance_km: 17.34, energy_kwh: 6.98, max_speed_kmh: 85, avg_outside_temp: 62.11,
    });
    const d = p.rows[0] as { avg_speed_kmh: number; wh_per_km: number };
    expect(d.avg_speed_kmh).toBeCloseTo(17.34 / 0.55, 3);
    expect(d.wh_per_km).toBeCloseTo(402.5, 1);
  });
  it('jazdy w milach i stopniach Fahrenheita', () => {
    const p = parseTessie(file('drives_mi'), WAW, NOW);
    const d = p.rows[0] as { distance_km: number; end_odometer: number; max_speed_kmh: number; avg_outside_temp: number };
    expect(p.unit).toBe('mi');
    expect(d.distance_km).toBeCloseTo(27.906, 3);
    expect(d.end_odometer).toBeCloseTo(44.579, 3);
    expect(d.max_speed_kmh).toBeCloseTo(136.79, 2);
    expect(d.avg_outside_temp).toBeCloseTo(16.73, 2);
  });
  it('ładowania: energia z ładowarki, koszt i typ', () => {
    for (const f of ['charges_km', 'charges_mi']) {
      expect(parseTessie(file(f), WAW, NOW)).toMatchObject({ kind: 'charges', errors: [], rows: [{ energy_added_kwh: 27.65, start_soc: 51, end_soc: 75, cost: 7.52, fast_charger: false, lat: 37.791664 }] });
    }
  });
  it('postoje i obce pliki dają jasny komunikat', () => {
    expect(() => parseTessie(file('idles_km'), WAW)).toThrow(/postojami/);
    expect(() => parseTessie('a,b\n1,2', WAW)).toThrow(/Nie rozpoznaję/);
    expect(() => parseTessie(file('drives_km').split('\n')[0], WAW)).toThrow(/żadnych wierszy/);
  });
  it('plik zapisany przez polskiego Excela: średniki i przecinki dziesiętne', () => {
    const p = parseTessie('Started At;Ended At;Distance (km);Total Energy Used (kWh)\n01.01.2026 09:42;01.01.2026 10:15;1.017,34;6,98', WAW, NOW);
    expect(p.rows[0]).toMatchObject({ distance_km: 1017.34, energy_kwh: 6.98 });
  });
  it('złe wiersze trafiają na listę błędów z numerem linii, reszta się wczytuje', () => {
    const head = 'Started At,Ended At,Distance (km)';
    const p = parseTessie([head, '2026-01-01 10:00,2026-01-01 11:00,5', 'x,y,5', '2026-01-02 10:00,2026-01-02 09:00,5', '2026-01-03 10:00,2026-01-03 11:00,', '2030-01-01 10:00,2030-01-01 11:00,5'].join('\n'), WAW, NOW);
    expect(p.rows).toHaveLength(1);
    expect(p.errors).toEqual([
      { line: 3, reason: 'nieczytelna data' }, { line: 4, reason: 'koniec wcześniej niż początek' }, { line: 5, reason: 'brak dystansu' }, { line: 6, reason: 'data z przyszłości' }]);
  });
  it('jazda przez jesienną zmianę czasu', () => {
    const p = parseTessie('Started At,Ended At,Distance (km)\n2026-10-25 02:50,2026-10-25 02:10,20', WAW, NOW);
    expect(p.rows[0]).toMatchObject({ start: new Date('2026-10-25T00:50:00Z'), end: new Date('2026-10-25T01:10:00Z') });
  });
});

describe('duplikaty', () => {
  const span = (a: string, b: string) => ({ start: new Date(`2026-01-01T${a}Z`), end: new Date(`2026-01-01T${b}Z`) });
  it('pomija jazdy, które Mileva już zapisała, i powtórki w pliku, ale nie sąsiednie jazdy', () => {
    const known = [span('10:00:40', '10:30:20'), span('12:00:10', '13:00:00')];
    const rows = [span('10:30:00', '10:45:00'), span('10:00:00', '10:30:00'), span('12:20:00', '12:40:00'), span('14:00:00', '14:01:00'), span('14:01:00', '14:05:00'), span('14:01:00', '14:05:00')];
    const r = splitDuplicates(rows, known);
    expect(r.fresh.map((x) => x.start.toISOString().slice(11, 16))).toEqual(['10:30', '14:00', '14:01']);
    expect(r.duplicates).toBe(3);
  });
});

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)('import w aplikacji', () => {
  let app: Awaited<ReturnType<typeof import('../src/app.js')['buildApp']>>;
  let q: typeof import('../src/db.js')['query'];
  let pool: typeof import('../src/db.js')['pool'];
  let ala = '', ola = '', key = '';
  const VIN = 'VINALA0000000001';
  const login = async (email: string) => {
    const h = (await app.inject({ method: 'POST', url: '/api/login', payload: { email, password: 'haslo-testowe-1' } })).headers['set-cookie'];
    return String(Array.isArray(h) ? h.find((c) => c.startsWith('iskra_session=')) : h).split(';')[0];
  };
  const call = (cookie: string, method: string, path: string, payload?: unknown) => app.inject({ method: method as 'GET', url: path, headers: { cookie }, payload: payload as object });
  const body = (csv: string, extra = {}) => ({ vin: VIN, tz: WAW, csv, file_name: 'plik.csv', ...extra });
  const count = async (t: string) => (await q(`SELECT count(*)::int AS n FROM ${t} WHERE vin=$1`, [VIN])).rows[0].n;

  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: url, APP_PASSWORD: '' });
    const db = await import('../src/db.js');
    q = db.query; pool = db.pool;
    await q('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    await (await import('../src/migrate.js')).migrate();
    const { createUser } = await import('../src/lib/users.js');
    const a = await createUser({ email: 'ala@example.com', name: 'Ala', password: 'haslo-testowe-1' });
    await createUser({ email: 'ola@example.com', name: 'Ola', password: 'haslo-testowe-1' });
    await q(`INSERT INTO vehicles (vin, name, user_id, battery_kwh) VALUES ($1, 'Model 3', $2, 75)`, [VIN, a.id]);
    await q('INSERT INTO vehicle_state (vin) VALUES ($1)', [VIN]);
    await q(`INSERT INTO places (name, lat, lon, price_per_kwh, user_id) VALUES ('Dom', 37.791664, -122.394421, 0.5, $1)`, [a.id]);
    app = await (await import('../src/app.js')).buildApp({ logger: false });
    ala = await login('ala@example.com'); ola = await login('ola@example.com');
    key = (await call(ala, 'POST', '/api/account/api-keys', { name: 'k', scopes: ['history:read', 'location:read'], expires_days: null, current: 'haslo-testowe-1' })).json().key;
  });
  afterAll(async () => { await app?.close(); await pool?.end(); });

  it('podgląd niczego nie zapisuje', async () => {
    const r = await call(ala, 'POST', '/api/imports/preview', body(file('drives_km')));
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ kind: 'drives', total: 1, ready: 1, duplicates: 0, error_count: 0, distance_km: 17.34, location: false, first_at: '2026-01-01T08:42:00.000Z' });
    expect(await count('drives')).toBe(0);
    expect(await count('imports')).toBe(0);
  });

  it('cudze auto, zła strefa i pusty plik są odrzucane', async () => {
    expect((await call(ola, 'POST', '/api/imports', body(file('drives_km')))).statusCode).toBe(404);
    expect((await call(ala, 'POST', '/api/imports', body(file('drives_km'), { tz: 'Mars/Baza' }))).statusCode).toBe(400);
    expect((await call(ala, 'POST', '/api/imports', body(' '))).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/api/imports', payload: body('x') })).statusCode).toBe(401);
  });

  it('bez zgody na lokalizację zapisuje jazdę bez adresów i współrzędnych', async () => {
    const r = (await call(ala, 'POST', '/api/imports', body(file('drives_km')))).json();
    expect(r).toMatchObject({ kind: 'drives', imported: 1 });
    expect((await q('SELECT start_lat, end_lon, start_address, end_address, route_key, distance_km FROM drives WHERE import_id=$1', [r.id])).rows[0])
      .toMatchObject({ start_lat: null, end_lon: null, start_address: null, end_address: null, route_key: null, distance_km: 17.34 });
    expect((await call(ola, 'DELETE', `/api/imports/${r.id}`)).statusCode).toBe(404);
    expect((await call(ala, 'DELETE', `/api/imports/${r.id}`)).statusCode).toBe(200);
    expect(await count('drives')).toBe(0);
  });

  it('ze zgodą zapisuje adresy, a powtórny i równoległy import niczego nie dubluje', async () => {
    await call(ala, 'PUT', '/api/account/location-consent', { consent: true });
    const both = await Promise.all([1, 2].map(() => call(ala, 'POST', '/api/imports', body(file('drives_km')))));
    expect(both.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    expect((await call(ala, 'POST', '/api/imports/preview', body(file('drives_km')))).json()).toMatchObject({ ready: 0, duplicates: 1 });
    const d = (await call(ala, 'GET', '/api/drives')).json()[0];
    expect(d).toMatchObject({ start_place: 'Dom', end_address: '945 Market St, San Francisco, California 94103, United States', tag: 'Work' });
    expect((await call(ala, 'GET', '/api/drives?place=market')).json()).toHaveLength(1);
    expect((await call(ala, 'GET', `/api/drives/${d.id}`)).json().points).toEqual([]);
  });

  it('ładowania: koszt z pliku albo z cen Milevy', async () => {
    const a = (await call(ala, 'POST', '/api/imports', body(file('charges_km')))).json();
    expect((await call(ala, 'GET', '/api/charges')).json()[0]).toMatchObject({ cost_pln: 7.52, cost_manual: true, energy_added_kwh: 27.65 });
    await call(ala, 'DELETE', `/api/imports/${a.id}`);
    await call(ala, 'POST', '/api/imports', body(file('charges_km'), { costs: 'mileva' }));
    const c = (await call(ala, 'GET', '/api/charges')).json()[0];
    expect(c.cost_pln).toBeCloseTo(27.65 * 0.5, 3);
    expect(c.cost_manual).toBe(false);
  });

  it('API v1: lista importów, etykieta, adres i import_id', async () => {
    const get = (p: string) => app.inject({ url: `/api/v1${p}`, headers: { authorization: `Bearer ${key}` } }).then((r) => r.json());
    const imports = (await get('/imports')).data;
    expect(imports.map((i: { kind: string }) => i.kind)).toEqual(['charges', 'drives']);
    expect(imports[0]).toMatchObject({ vin: VIN, source: 'tessie', file_name: 'plik.csv', rows: 1 });
    const d = (await get('/drives')).data[0];
    expect(d).toMatchObject({ tag: 'Work', import_id: imports[1].id });
    expect(d.end.address).toContain('945 Market St');
    expect((await get('/charges')).data[0].import_id).toBe(imports[0].id);
  });

  it('historia z importu nie wpływa na liczniki „od dodania do Milevy”, a usunięcie lokalizacji kasuje adresy', async () => {
    expect((await call(ala, 'GET', `/api/vehicles/${VIN}/details`)).json().lifetime).toMatchObject({ drives: 0, charges: 0 });
    expect(JSON.parse((await call(ala, 'GET', '/api/account/export')).body).imports).toHaveLength(2);
    await call(ala, 'PUT', '/api/account/location-consent', { consent: false, deleteHistory: true });
    expect((await q('SELECT count(*)::int AS n FROM drives WHERE start_address IS NOT NULL OR end_address IS NOT NULL')).rows[0].n).toBe(0);
    expect((await q('SELECT count(*)::int AS n FROM charges WHERE address IS NOT NULL')).rows[0].n).toBe(0);
  });

  it('duży plik: 20 000 jazd', async () => {
    const lines = ['Started At,Ended At,Distance (km),Total Energy Used (kWh)'];
    for (let i = 0; i < 20_000; i++) {
      const at = (m: number) => new Date(Date.UTC(2020, 0, 1) + (i * 120 + m) * 60_000).toISOString().slice(0, 16).replace('T', ' ');
      lines.push(`${at(0)},${at(30)},12.5,2.1`);
    }
    const r = (await call(ala, 'POST', '/api/imports', body(lines.join('\n'), { tz: 'UTC' }))).json();
    expect(r.imported).toBe(20_000);
  }, 30_000);
});
