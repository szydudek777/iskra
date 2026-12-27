/** Próby obejścia zabezpieczeń na prawdziwej bazie (TEST_DATABASE_URL). Czyści tę bazę! */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AddressInfo } from 'node:net';
import { currentStep, hotp } from '../src/lib/totp.js';

Object.assign(process.env, { DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://x@localhost/x', SESSION_SECRET: 'test', APP_PASSWORD: '', PUBLIC_URL: 'http://localhost:3000' });
const { ipKey } = await import('../src/lib/rateLimit.js');
const { validEmail } = await import('../src/lib/users.js');
const { parseTessie, splitDuplicates } = await import('../src/lib/tessieImport.js');

describe('limity i długie dane', () => {
  it('sieć IPv6 /64 liczy się jako jeden adres', () => {
    expect(ipKey('2001:db8::1')).toBe(ipKey('2001:0db8:0:0:ffff::2'));
    expect(ipKey('2001:db8::1')).not.toBe(ipKey('2001:db8:0:1::1'));
    expect(ipKey('10.0.0.1')).toBe('10.0.0.1');
    expect(ipKey('::ffff:10.0.0.1')).toBe('10.0.0.1');
    expect(ipKey('::1')).toBe('0:0:0:0::/64');
  });

  it('złośliwie długi adres e-mail i nagłówek CSV nie blokują serwera', () => {
    const t = performance.now();
    expect(validEmail(`a@${'.'.repeat(500_000)}@`)).toBe(false);
    expect(() => parseTessie(`Started At,Ended At,Distance,${'('.repeat(500_000)}\n1,2,3,4`, 'UTC')).toThrow(/Nie rozpoznaję/);
    expect(() => parseTessie(`Started At,Ended At,Distance${','.repeat(500)}\n1,2,3`, 'UTC')).toThrow(/Nie rozpoznaję/);
    expect(performance.now() - t).toBeLessThan(1000);
  });

  it('duplikaty: wynik jak przy porównaniu każdego z każdym, także obok bardzo długiej pozycji', () => {
    let seed = 7;
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    const span = (s: number, len: number) => ({ start: new Date(s), end: new Date(s + len) });
    const same = (a: ReturnType<typeof span>, b: ReturnType<typeof span>) => {
      if (Math.abs(+a.start - +b.start) < 60_000) return true;
      const o = Math.min(+a.end, +b.end) - Math.max(+a.start, +b.start);
      return o > 0 && o >= 0.5 * Math.min(+a.end - +a.start, +b.end - +b.start);
    };
    for (let round = 0; round < 60; round++) {
      const make = (n: number) => Array.from({ length: n }, () => span(rnd(20_000_000), rnd(6) ? rnd(600_000) : rnd(8_000_000)));
      const known = make(15);
      for (const r of make(15)) expect(splitDuplicates([r], known).fresh.length).toBe(known.some((k) => same(r, k)) ? 0 : 1);
    }
    const day = 86_400_000;
    const short = Array.from({ length: 50_000 }, (_, i) => span(20 * day + i * 120_000, 20_000));
    const rows = Array.from({ length: 20_000 }, (_, i) => span(25 * day + i * 120_000 + 60_000, 60_000));
    const t = performance.now();
    splitDuplicates(rows, [span(0, 28 * day), ...short]);
    expect(performance.now() - t).toBeLessThan(2000);
  });
});

describe.skipIf(!process.env.TEST_DATABASE_URL)('obejście logowania', () => {
  let app: Awaited<ReturnType<typeof import('../src/app.js')['buildApp']>>;
  let q: typeof import('../src/db.js')['query'];
  let pool: typeof import('../src/db.js')['pool'];
  let ip = 1;
  const call = (method: 'GET' | 'POST' | 'PATCH', url: string, cookie = '', payload?: object, from = `10.1.0.${ip++}`) =>
    app.inject({ method, url, payload, headers: { cookie, 'x-forwarded-for': from } });
  const cookie = (r: { cookies: { name: string; value: string }[] }, name = 'iskra_session') => r.cookies.find((c) => c.name === name && c.value)?.value ?? '';
  const login = (email: string, password: string, from?: string) => call('POST', '/api/login', '', { email, password }, from);
  const count = (rs: { statusCode: number }[], code: number) => rs.filter((r) => r.statusCode === code).length;

  beforeAll(async () => {
    const db = await import('../src/db.js');
    q = db.query; pool = db.pool;
    await q('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    await (await import('../src/migrate.js')).migrate();
    const { createUser } = await import('../src/lib/users.js');
    for (const n of ['ola', 'jan', 'ewa', 'iga']) await createUser({ email: `${n}@example.com`, password: `haslo-${n}-1` });
    app = await (await import('../src/app.js')).buildApp({ logger: false });
  });
  afterAll(async () => { await app?.close(); await pool?.end(); });

  it('ciasteczko „czeka na kod” nie działa jako sesja, a złe kody w Ustawieniach blokują konto kodów', async () => {
    const session = `iskra_session=${cookie(await login('ola@example.com', 'haslo-ola-1'))}`;
    const { secret } = (await call('POST', '/api/account/2fa/setup', session, { current: 'haslo-ola-1' })).json();
    expect((await call('POST', '/api/account/2fa/enable', session, { code: hotp(secret, currentStep() - 1) })).statusCode).toBe(200);

    const first = await login('ola@example.com', 'haslo-ola-1');
    expect(first.json()).toEqual({ ok: false, twoFactor: true });
    const pending = cookie(first, 'iskra_2fa');
    expect(pending).not.toBe('');
    expect((await call('GET', '/api/me', `iskra_session=${pending}`)).json().loggedIn).toBe(false);
    expect((await call('GET', '/api/vehicles', `iskra_session=${pending}`)).statusCode).toBe(401);
    // I odwrotnie: zwykła sesja nie udaje ciasteczka „czeka na kod”
    expect((await call('POST', '/api/login/2fa', `iskra_2fa=${session.split('=')[1]}`, { code: hotp(secret, currentStep()) })).json().expired).toBe(true);

    const tries = await Promise.all(Array.from({ length: 20 }, () => call('POST', '/api/account/2fa/backup-codes', session, { code: 'zlykod12' })));
    expect(count(tries, 400)).toBe(5);
    expect(count(tries, 429)).toBe(15);
    expect((await call('POST', '/api/login/2fa', `iskra_2fa=${pending}`, { code: hotp(secret, currentStep()) })).statusCode).toBe(429);
  });

  it('zgadywanie hasła: naraz z jednego adresu, z wielu adresów i przez przejętą sesję', async () => {
    const burst = await Promise.all(Array.from({ length: 20 }, () => login('jan@example.com', 'zle', '10.9.0.1')));
    expect(count(burst, 401)).toBe(5);
    const many = await Promise.all(Array.from({ length: 40 }, () => login('jan@example.com', 'zle')));
    expect(count(many, 401)).toBe(25);
    expect((await login('JAN@example.com', 'haslo-jan-1')).statusCode).toBe(429);

    const session = `iskra_session=${cookie(await login('ewa@example.com', 'haslo-ewa-1'))}`;
    const confirm = await Promise.all(Array.from({ length: 15 }, () => call('POST', '/api/account/email', session, { email: 'x@example.com', current: 'zle' })));
    expect(count(confirm, 400)).toBe(10);
    expect((await call('POST', '/api/account/delete', session, { current: 'haslo-ewa-1' })).statusCode).toBe(429);
  });

  it('zalogowanie na własne konto nie zeruje pomyłek przy cudzych, a przy swoim tak', async () => {
    const guess = (n: number, from: string, email = `cel${n}@example.com`) => login(email, 'zle', from);
    for (let i = 0; i < 4; i++) expect((await guess(i, '10.8.0.1')).statusCode).toBe(401);
    expect((await login('ewa@example.com', 'haslo-ewa-1', '10.8.0.1')).statusCode).toBe(200);
    expect((await guess(5, '10.8.0.1')).statusCode).toBe(401);
    expect((await guess(6, '10.8.0.1')).statusCode).toBe(429);
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < 4; i++) expect((await guess(0, '10.8.0.2', 'ewa@example.com')).statusCode).toBe(401);
      expect((await login('ewa@example.com', 'haslo-ewa-1', '10.8.0.2')).statusCode).toBe(200);
    }
  });

  it('kod przy włączaniu weryfikacji dwuetapowej ma limit prób, a dziwny podpis ciasteczka nie jest błędem serwera', async () => {
    const value = cookie(await login('iga@example.com', 'haslo-iga-1'));
    const session = `iskra_session=${value}`;
    expect((await call('POST', '/api/account/2fa/setup', session, { current: 'haslo-iga-1' })).statusCode).toBe(200);
    const tries = await Promise.all(Array.from({ length: 15 }, () => call('POST', '/api/account/2fa/enable', session, { code: 'zlykod' })));
    expect(count(tries, 400)).toBe(10);
    expect(count(tries, 429)).toBe(5);
    const odd = await call('GET', '/api/me', `iskra_session=${value.slice(0, -1)}%C4%85`);
    expect([odd.statusCode, odd.json().loggedIn]).toEqual([200, false]);
  });

  it('wylogowanie i unieważnienie klucza zamykają otwarty podgląd na żywo', async () => {
    const session = `iskra_session=${cookie(await login('ewa@example.com', 'haslo-ewa-1'))}`;
    const { live } = await import('../src/ingest.js');
    const { createKey } = await import('../src/lib/apiKeys.js');
    const id = (await q<{ id: number }>(`SELECT id FROM users WHERE email='ewa@example.com'`)).rows[0].id;
    const { key } = await createKey(id, { name: 'test', scopes: ['vehicles:read'], expiresDays: null });
    await app.listen({ port: 0, host: '127.0.0.1' });
    const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      const open = async (path: string, headers: Record<string, string>) => (await fetch(base + path, { headers })).body!.getReader();
      // Nagłówki wychodzą dopiero z pierwszym pingiem, więc czekamy na podłączenie obu strumieni, a nie na odpowiedź
      const opening = [open('/api/live', { cookie: session }), open('/api/v1/stream', { authorization: `Bearer ${key}` })];
      while (live.listenerCount('state') < 2) await new Promise((r) => setTimeout(r, 10));
      vi.advanceTimersByTime(25_000);
      const [web, api] = await Promise.all(opening);
      expect((await web.read()).done).toBe(false);
      expect((await api.read()).done).toBe(false);
      await call('POST', '/api/logout', session);
      await q('UPDATE api_keys SET revoked_at=now() WHERE user_id=$1', [id]);
      vi.advanceTimersByTime(25_000);
      expect((await web.read()).done).toBe(true);
      expect((await api.read()).done).toBe(true);
    } finally { vi.useRealTimers(); }
  });

  it('nazwa auta i pojemność baterii są sprawdzane', async () => {
    const session = `iskra_session=${cookie(await login('ewa@example.com', 'haslo-ewa-1'))}`;
    await q(`INSERT INTO vehicles (vin, user_id) SELECT 'VINEWY', id FROM users WHERE email='ewa@example.com'`);
    const patch = async (body: object) => (await call('PATCH', '/api/vehicles/VINEWY', session, body)).statusCode;
    expect(await patch({ name: 5 })).toBe(400);
    expect(await patch({ name: 'x'.repeat(81) })).toBe(400);
    expect(await patch({ battery_kwh: -1 })).toBe(400);
    expect(await patch({ name: 'Strzała', battery_kwh: 75 })).toBe(200);
  });
});
