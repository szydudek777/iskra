/**
 * Zmiana aplikacji w Tesla Developer i adresu aplikacji. Udawany serwer Tesli, prawdziwa baza
 * (jak w multiuser.test.ts: tylko z TEST_DATABASE_URL, czyści tę bazę).
 */
import { createServer, type Server } from 'node:http';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('zmiana aplikacji Tesli i adresu', () => {
  let tesla: Server;
  let pool: typeof import('../src/db.js')['pool'];
  let q: typeof import('../src/db.js')['query'];
  let app: Awaited<ReturnType<typeof import('../src/app.js')['buildApp']>>;
  let config: typeof import('../src/config.js')['config'];
  let lib: typeof import('../src/lib/tesla.js');
  let tel: typeof import('../src/lib/telemetryConfig.js');
  let userId = 0;
  let failDelete = false;
  let telemetryHost = '';
  let account: { vin: string }[] | null = [{ vin: 'VIN1' }]; // auta na koncie, na które się logujemy; null = błąd Tesli
  const calls: { method: string; url: string; auth?: string; body: string }[] = [];

  beforeAll(async () => {
    tesla = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        calls.push({ method: req.method!, url: req.url!, auth: req.headers.authorization, body });
        res.setHeader('content-type', 'application/json');
        if (req.url === '/token') {
          const client = new URLSearchParams(body).get('client_id');
          return res.end(JSON.stringify({ access_token: `dostep-${client}`, refresh_token: `odswiez-${client}`, expires_in: 28800 }));
        }
        if (req.method === 'DELETE' && failDelete) { res.statusCode = 500; return res.end('{}'); }
        if (req.url === '/api/1/vehicles') {
          if (!account) { res.statusCode = 500; return res.end('{}'); }
          return res.end(JSON.stringify({ response: account }));
        }
        if (req.method === 'GET') return res.end(JSON.stringify({ response: { synced: true, config: { hostname: telemetryHost } } }));
        res.end(JSON.stringify({ response: { updated_vehicles: 1 } }));
      });
    });
    await new Promise<void>((r) => tesla.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(tesla.address() as AddressInfo).port}`;
    const ca = path.join(mkdtempSync(path.join(tmpdir(), 'mileva-')), 'ca.pem');
    writeFileSync(ca, 'CA');
    Object.assign(process.env, {
      DATABASE_URL: url, SESSION_SECRET: 'test', APP_PASSWORD: '', TESLA_CLIENT_ID: 'stara', TESLA_CLIENT_SECRET: 's',
      TESLA_TOKEN_URL: `${base}/token`, TESLA_API_BASE: base, TESLA_PROXY_URL: base,
      TELEMETRY_HOSTNAME: 'stary.example.pl', TELEMETRY_CA_FILE: ca,
      PUBLIC_URL: 'https://nowy.example.pl', OLD_HOST: 'stary.example.pl', TESLA_KEY_DOMAIN: '',
    });
    ({ query: q, pool } = await import('../src/db.js'));
    await q('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    await (await import('../src/migrate.js')).migrate();
    ({ config } = await import('../src/config.js'));
    lib = await import('../src/lib/tesla.js');
    tel = await import('../src/lib/telemetryConfig.js');
    app = await (await import('../src/app.js')).buildApp({ logger: false });
    const { createUser } = await import('../src/lib/users.js');
    userId = (await createUser({ email: 'a@example.com', name: 'A', password: 'dlugie-haslo-123', isAdmin: true })).id;
    await q(`INSERT INTO vehicles (vin, user_id) VALUES ('VIN1', $1), ('VIN2', $1)`, [userId]);
  });
  afterAll(async () => { await app?.close(); await pool?.end(); tesla?.close(); });

  it('tokeny sprzed aktualizacji dostają obecną aplikację i odświeżają się nią po zmianie Client ID', async () => {
    await q(`INSERT INTO tesla_accounts (user_id, access_token, refresh_token, expires_at) VALUES ($1, 'x', 'y', now() - interval '1 day')`, [userId]);
    await lib.tagTeslaClient();
    config.tesla.clientId = 'nowa';
    await lib.tagTeslaClient();
    expect(await lib.needsReconnect(userId)).toBe(true);
    expect(await lib.accessToken(userId)).toBe('dostep-stara');
    expect(await lib.needsReconnect(userId)).toBe(true);
    // Proxy podpisuje już kluczem nowej aplikacji, więc przed ponownym połączeniem nie wysyłamy konfiguracji
    await expect(tel.configureTelemetry(userId, ['VIN1'])).rejects.toThrow('połącz ponownie');
  });

  it('po ponownym połączeniu stara telemetria znika dopiero, gdy nowa jest włączona', async () => {
    await lib.exchangeCode(userId, 'kod');
    expect(await lib.needsReconnect(userId)).toBe(false);
    expect(await lib.accessToken(userId)).toBe('dostep-nowa');
    calls.length = 0;
    failDelete = true;
    await tel.configureTelemetry(userId, ['VIN1']);
    expect(calls.map((c) => `${c.method} ${c.auth}`)).toEqual(['POST Bearer dostep-nowa', 'DELETE Bearer dostep-stara']);
    expect((await q('SELECT vins_done FROM tesla_accounts_previous')).rows[0].vins_done).toEqual([]);
    failDelete = false;
    await tel.configureTelemetry(userId, ['VIN1']);
    expect((await q('SELECT vins_done FROM tesla_accounts_previous')).rows[0].vins_done).toEqual(['VIN1']);
    await tel.configureTelemetry(userId, ['VIN2']);
    expect((await q('SELECT 1 FROM tesla_accounts_previous')).rowCount).toBe(0);
    calls.length = 0;
    await tel.configureTelemetry(userId, ['VIN1']);
    expect(calls.map((c) => c.method)).toEqual(['POST']);
  });

  it('logowanie na konto Tesli bez aut użytkownika nie podmienia działającego połączenia', async () => {
    const token = async () => (await q('SELECT refresh_token, updated_at FROM tesla_accounts WHERE user_id=$1', [userId])).rows[0];
    const before = await token();
    for (const other of [[], [{ vin: 'OBCE' }]]) {
      account = other;
      await expect(lib.exchangeCode(userId, 'kod')).rejects.toBeInstanceOf(lib.WrongTeslaAccount);
      expect(await token()).toEqual(before);
    }
    const login = (await app.inject({ method: 'POST', url: '/api/login', payload: { email: 'a@example.com', password: 'dlugie-haslo-123' } })).headers['set-cookie'];
    const session = String([login].flat().find((c) => c?.startsWith('iskra_session='))).split(';')[0];
    const back = async (state: string) => (await app.inject({ url: `/auth/tesla/callback?code=x&state=${state}`, headers: { cookie: `${session}; tesla_oauth_state=${state}`, host: 'nowy.example.pl' } })).headers.location;
    expect(await back('abc')).toBe('/settings?tesla=account');
    expect(await back('abc-sc')).toBe('/charges?superchargers=account');
    account = null; // Tesla nie podała listy: nie blokujemy
    await lib.exchangeCode(userId, 'kod');
    account = [{ vin: 'VIN2' }]; // wystarczy jedno wspólne auto
    await lib.exchangeCode(userId, 'kod');
    expect(await token()).not.toEqual(before);
  });

  it('auto na poprzednim adresie telemetrii jest pokazywane jako włączone, na obcym nie', async () => {
    config.telemetry.hostname = 'nowy.example.pl';
    for (const [host, on] of [['nowy.example.pl', true], ['stary.example.pl', true], ['obcy.example.com', false]] as const) {
      telemetryHost = host;
      expect((await tel.telemetryStatus(userId, 'VIN1')).configured).toBe(on);
    }
  });

  it('token partnera nie prosi o uprawnienia do komend', async () => {
    calls.length = 0;
    await lib.partnerToken();
    expect(new URLSearchParams(calls[0].body).get('scope')).not.toMatch(/cmds/);
    // Specyfikacja auta ma osobny token, żeby brak tego zakresu nie zablokował rejestracji aplikacji
    expect(new URLSearchParams(calls[0].body).get('scope')).not.toMatch(/vehicle_specs/);
    calls.length = 0;
    await lib.partnerToken(lib.SPECS_SCOPE);
    expect(new URLSearchParams(calls[0].body).get('scope')).toBe('openid vehicle_specs');
  });

  it('stary adres przekierowuje strony, a API odpowiada na nim dalej', async () => {
    const get = (host: string, u: string, method = 'GET') => app.inject({ method: method as 'GET', url: u, headers: { host } });
    const r = await get('stary.example.pl', '/drives?x=1');
    expect(r.statusCode).toBe(302);
    expect(r.headers.location).toBe('https://nowy.example.pl/drives?x=1');
    expect((await get('stary.example.pl', '//zla.example.com/')).headers.location).toBe('https://nowy.example.pl//zla.example.com/');
    expect((await get('stary.example.pl', '/api/me')).statusCode).toBe(200);
    expect((await get('stary.example.pl', '/healthz')).statusCode).toBe(200);
    expect((await get('nowy.example.pl', '/drives')).statusCode).toBe(404); // brak frontendu w teście = bez przekierowania
  });
});
