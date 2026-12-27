/** Firmowe konto Tesli (Third-Party Business Token). Udawany serwer Tesli, prawdziwa baza (TEST_DATABASE_URL, czyści ją!). */
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('firmowe konto Tesli', () => {
  let tesla: Server;
  let q: typeof import('../src/db.js')['query'];
  let pool: typeof import('../src/db.js')['pool'];
  let app: Awaited<ReturnType<typeof import('../src/app.js')['buildApp']>>;
  let lib: typeof import('../src/lib/tesla.js');
  let admin = '', firm = 0, plain = 0, n = 0;
  let tokenStatus = 200;
  let cars = ['F1', 'F2'];
  const tokens: URLSearchParams[] = [];
  const connect = (id: number, code: unknown) => app.inject({ method: 'POST', url: `/api/admin/users/${id}/tesla-business`, headers: { cookie: admin }, payload: { code } });
  const row = async () => (await q('SELECT * FROM tesla_accounts WHERE user_id=$1', [firm])).rows[0] as Record<string, any>;

  beforeAll(async () => {
    tesla = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        res.setHeader('content-type', 'application/json');
        if (req.url === '/token') {
          tokens.push(new URLSearchParams(body));
          res.statusCode = tokenStatus;
          // Bez refresh_token, jak w dokumentacji
          return res.end(tokenStatus === 200 ? JSON.stringify({ access_token: `firmowy-${++n}`, expires_in: 28800 }) : '{"error":"invalid_auth_code"}');
        }
        res.end(JSON.stringify({ response: cars.map((vin) => ({ vin, display_name: vin })) }));
      });
    });
    await new Promise<void>((r) => tesla.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(tesla.address() as AddressInfo).port}`;
    Object.assign(process.env, { DATABASE_URL: url, SESSION_SECRET: 'test', APP_PASSWORD: '', TESLA_CLIENT_ID: 'mileva', TESLA_CLIENT_SECRET: 'tajne',
      TESLA_TOKEN_URL: `${base}/token`, TESLA_API_BASE: base });
    ({ query: q, pool } = await import('../src/db.js'));
    await q('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    await (await import('../src/migrate.js')).migrate();
    lib = await import('../src/lib/tesla.js');
    const { createUser } = await import('../src/lib/users.js');
    const pw = { password: 'haslo-123-abc' };
    await createUser({ email: 'admin@example.com', isAdmin: true, ...pw });
    firm = (await createUser({ email: 'firma@example.com', ...pw })).id;
    plain = (await createUser({ email: 'zwykly@example.com', ...pw })).id;
    await q('UPDATE users SET fleet=true WHERE id=$1', [firm]);
    await q(`INSERT INTO settings (key, value) VALUES ('fleet', '{"enabled":true}')`);
    app = await (await import('../src/app.js')).buildApp({ logger: false });
    const r = await app.inject({ method: 'POST', url: '/api/login', payload: { email: 'admin@example.com', ...pw } });
    admin = `iskra_session=${r.cookies.find((c) => c.name === 'iskra_session')!.value}`;
  });
  afterAll(async () => { await app?.close(); await pool?.end(); tesla?.close(); });

  it('kod zgody łączy konto i dodaje auta firmy; kod w bazie jest zaszyfrowany', async () => {
    expect((await connect(firm, ' kod-zgody ')).json()).toEqual({ cars: 2, taken: 0 });
    expect(Object.fromEntries(tokens.at(-1)!)).toMatchObject({ grant_type: 'client_credentials', client_id: 'mileva', client_secret: 'tajne', auth_code: 'kod-zgody', scope: 'vehicle_device_data vehicle_location' });
    expect((await q('SELECT vin FROM vehicles WHERE user_id=$1 ORDER BY vin', [firm])).rows.map((r) => r.vin)).toEqual(['F1', 'F2']);
    expect(JSON.stringify(await row())).not.toContain('kod-zgody');
    const u = (await app.inject({ url: '/api/admin/users', headers: { cookie: admin } })).json().find((x: { id: number }) => x.id === firm);
    expect(u).toMatchObject({ tesla_connected: true, tesla_business: true, tesla_business_failed_at: null });
    expect(JSON.stringify(u)).not.toContain('kod-zgody');
  });

  it('wygasły token odnawia tym samym kodem, a odmowę zapisuje przy koncie', async () => {
    const expire = () => q(`UPDATE tesla_accounts SET expires_at=now() WHERE user_id=$1`, [firm]);
    await expire();
    expect(await lib.accessToken(firm)).toBe(`firmowy-${n}`);
    expect(tokens.at(-1)!.get('auth_code')).toBe('kod-zgody');
    await expire(); tokenStatus = 503;
    await expect(lib.accessToken(firm)).rejects.toThrow();
    expect((await row()).business_failed_at).toBeNull(); // awaria Tesli to nie cofnięta zgoda
    tokenStatus = 401;
    await expect(lib.accessToken(firm)).rejects.toThrow();
    expect((await row()).business_failed_at).not.toBeNull();
    tokenStatus = 200;
    await lib.accessToken(firm);
    expect((await row()).business_failed_at).toBeNull();
  });

  it('zły kod albo obce konto nie psuje działającego połączenia', async () => {
    const before = await row();
    tokenStatus = 400;
    expect((await connect(firm, 'zly')).statusCode).toBe(502);
    tokenStatus = 200; cars = ['OBCE'];
    expect((await connect(firm, 'inna-firma')).statusCode).toBe(409);
    expect(await row()).toEqual(before);
    cars = ['F1', 'F2'];
  });

  it('tylko administrator i tylko dla konta z flotą; zwykłe logowanie do Tesli zastępuje kod', async () => {
    expect((await connect(plain, 'kod')).statusCode).toBe(409);
    expect((await connect(9999, 'kod')).statusCode).toBe(404);
    expect((await connect(firm, '')).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: `/api/admin/users/${firm}/tesla-business`, payload: { code: 'kod' } })).statusCode).toBe(401);
    await lib.saveNewTokens(firm, { access_token: 'a', refresh_token: 'r', expires_in: 100 });
    expect((await row()).business_code).toBeNull();
  });
});
