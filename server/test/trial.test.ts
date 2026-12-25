/** Okres próbny: treść maili oraz odliczanie, przypomnienia i wstrzymanie konta na prawdziwej bazie (TEST_DATABASE_URL, czyści ją). Tesla i poczta są podstawione. */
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

const { trialMail } = await import('../src/lib/mail.js');

describe('treść przypomnień', () => {
  it('pierwsze z humorem, drugie rzeczowe, zgodnie z tym, co stanie się po końcu', () => {
    const three = trialMail('pl', 3, '2027-01-08', 'pause', 'https://app.example.com');
    expect(three.subject).toBe('Jeszcze 3 dni. Twoja Tesla zdążyła się przyzwyczaić');
    expect(three.text).toContain('do 8 stycznia, zostały 3 dni');
    expect(three.text).toContain('przestanie zapisywać nowe dane');
    const one = trialMail('pl', 1, '2027-01-08', 'free', 'https://app.example.com');
    expect(one.text).toContain('Jutro, 8 stycznia');
    expect(one.text).toContain('nic się nie wyłączy');
    const en = trialMail('en', 1, '2027-01-08', 'pause', 'https://app.example.com');
    expect(en.text).toContain('Tomorrow, 8 January');
    expect(en.subject + en.text.split('Mileva\nDDK')[0]).not.toMatch(/[ąćęłńóśźż]/i);
  });
});

describe.skipIf(!url)('okres próbny', () => {
  const VIN = 'VINTRIAL00000001';
  let tesla: Server;
  let app: Awaited<ReturnType<typeof import('../src/app.js')['buildApp']>>;
  let db: typeof import('../src/db.js');
  let lib: typeof import('../src/lib/trial.js');
  let ingest: typeof import('../src/ingest.js');
  let fleet: typeof import('../src/lib/tesla.js')['fleet'];
  let ala = 0, cookie = '', admin = '';
  let failDelete = false;
  const calls: string[] = [];
  const call = (c: string, p: string, method = 'GET', payload?: object) => app.inject({ method: method as 'GET', url: p, headers: { cookie: c }, payload });
  const trial = async () => (await call(cookie, '/api/me')).json().trial;
  const at = (day: string, hour = '12:00') => new Date(`${day}T${hour}:00+01:00`);
  const row = async () => (await db.query('SELECT paused, pause_pending, paused_vins FROM users WHERE id=$1', [ala])).rows[0];

  beforeAll(async () => {
    tesla = createServer((req, res) => {
      calls.push(`${req.method} ${req.url}`);
      req.resume();
      res.setHeader('content-type', 'application/json');
      if (req.method === 'DELETE' && failDelete) res.statusCode = 500;
      res.end(JSON.stringify({ response: { updated_vehicles: 1 } }));
    });
    await new Promise<void>((r) => tesla.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(tesla.address() as AddressInfo).port}`;
    const ca = path.join(mkdtempSync(path.join(tmpdir(), 'mileva-')), 'ca.pem');
    writeFileSync(ca, 'CA');
    const { config } = await import('../src/config.js');
    Object.assign(config, { publicUrl: 'https://app.example.com' });
    Object.assign(config.smtp, { host: 'smtp.example.com', user: 'login', password: 'x', from: 'kontakt@example.com' });
    Object.assign(config.tesla, { apiBase: base, proxyUrl: base, clientId: 'mileva' });
    Object.assign(config.telemetry, { hostname: 'app.example.com', caFile: ca });
    db = await import('../src/db.js');
    await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    await (await import('../src/migrate.js')).migrate();
    lib = await import('../src/lib/trial.js');
    ingest = await import('../src/ingest.js');
    ({ fleet } = await import('../src/lib/tesla.js'));
    app = await (await import('../src/app.js')).buildApp({ logger: false });
    const { createUser } = await import('../src/lib/users.js');
    const mk = async (email: string, isAdmin = false) => {
      const { id } = await createUser({ email, password: 'dlugie-haslo-123', isAdmin });
      const r = await app.inject({ method: 'POST', url: '/api/login', payload: { email, password: 'dlugie-haslo-123' } });
      return { id, cookie: `iskra_session=${r.cookies.find((x) => x.name === 'iskra_session')!.value}` };
    };
    ({ id: ala, cookie } = await mk('ala@example.com'));
    admin = (await mk('szef@example.com', true)).cookie;
    await db.query('INSERT INTO vehicles (vin, user_id) VALUES ($1,$2)', [VIN, ala]);
  });
  beforeEach(() => { smtp.sendMail.mockReset(); smtp.sendMail.mockResolvedValue({}); calls.length = 0; });
  afterAll(async () => { await app?.close(); await db?.pool.end(); tesla?.close(); });

  it('rusza dopiero po połączeniu Tesli i tylko raz; administrator nie ma limitu', async () => {
    expect(await trial()).toEqual({ status: 'waiting', lastDay: null, daysLeft: null, paused: false });
    expect((await call(admin, '/api/me')).json().trial.status).toBe('none');
    await db.query(`INSERT INTO tesla_accounts (user_id, access_token, refresh_token, expires_at, client_id) VALUES ($1,'x','y', now() + interval '30 days', 'mileva')`, [ala]);
    await lib.startTrial(ala, at('2027-01-01', '23:30'));
    await lib.startTrial(ala, at('2027-01-05'));
    expect(await lib.getTrial(ala, at('2027-01-01'))).toMatchObject({ status: 'active', lastDay: '2027-01-15', daysLeft: 14 });
    expect(await lib.getTrial(ala, at('2027-01-15', '23:59'))).toMatchObject({ status: 'active', daysLeft: 0 });
    expect(await lib.getTrial(ala, at('2027-01-16', '00:01'))).toMatchObject({ status: 'ended', daysLeft: null });
  });

  it('dwa maile, każdy raz, w dzień i w języku aplikacji; po błędzie poczty ponawia', async () => {
    expect(await lib.sendTrialMails(at('2027-01-11'))).toBe(0);
    expect(await lib.sendTrialMails(at('2027-01-12', '08:59'))).toBe(0);
    smtp.sendMail.mockRejectedValueOnce(new Error('x'));
    expect(await lib.sendTrialMails(at('2027-01-12', '09:00'))).toBe(0);
    expect(await lib.sendTrialMails(at('2027-01-12', '10:00'))).toBe(1);
    expect(await lib.sendTrialMails(at('2027-01-13'))).toBe(0);
    await call(cookie, '/api/me?lang=en');
    expect(await lib.sendTrialMails(at('2027-01-14'))).toBe(1);
    expect(await lib.sendTrialMails(at('2027-01-14', '13:00'))).toBe(0);
    const subjects = smtp.sendMail.mock.calls.map((c) => c[0].subject);
    expect(subjects.slice(1)).toEqual(['Jeszcze 3 dni. Twoja Tesla zdążyła się przyzwyczaić', 'Your Mileva trial ends tomorrow']);
  });

  it('po końcu: telemetria wyłączona, trwająca jazda zamknięta, nowe dane i zapytania do Tesli zatrzymane, historia dostępna', async () => {
    await ingest.onField(VIN, 'Soc', 70, new Date());
    await ingest.onField(VIN, 'Odometer', 1000, new Date());
    await ingest.onField(VIN, 'Gear', 'ShiftStateD', new Date());
    await db.query('UPDATE vehicle_state SET state=$2 WHERE vin=$1', [VIN, { Soc: 70, _updatedAt: new Date().toISOString() }]);
    expect(await lib.markPauses(at('2027-01-15'))).toBe(0);
    expect(await lib.markPauses(at('2027-01-16'))).toBe(1);
    await db.query('UPDATE users SET pause_changed_at=now() WHERE id=$1', [ala]);
    failDelete = true;
    await lib.applyPauses();
    expect(await row()).toMatchObject({ paused: true, pause_pending: true });
    failDelete = false;
    await lib.applyPauses();
    expect(await row()).toEqual({ paused: true, pause_pending: false, paused_vins: [VIN] });
    await ingest.tick();
    expect((await db.query('SELECT 1 FROM drives WHERE vin=$1 AND ended_at IS NULL', [VIN])).rowCount).toBe(0);
    await ingest.onField(VIN, 'Soc', 55, new Date());
    await ingest.tick();
    const st = (await db.query('SELECT state, online FROM vehicle_state WHERE vin=$1', [VIN])).rows[0];
    expect(st.online).toBe(false);
    expect(st.state.Soc).toBe(70);
    calls.length = 0;
    await expect(fleet('/api/1/vehicles', { userId: ala })).rejects.toThrow('Okres próbny się skończył');
    expect((await call(cookie, '/api/vehicles/sync', 'POST')).statusCode).toBe(403);
    expect((await call(cookie, `/api/vehicles/${VIN}/details?refresh=1`)).statusCode).toBe(200);
    expect(calls).toEqual([]);
    expect((await call(cookie, '/api/vehicles')).json()).toHaveLength(1);
    expect((await call(cookie, '/api/drives')).statusCode).toBe(200);
  });

  it('przedłużenie przez administratora wznawia konto i telemetrię', async () => {
    // Test liczy dni od dziś, więc okres kończymy wczoraj
    await db.query(`UPDATE users SET trial_last_day = (now() AT TIME ZONE 'Europe/Warsaw')::date - 1 WHERE id=$1`, [ala]);
    expect((await call(cookie, `/api/admin/users/${ala}/trial`, 'PATCH', { addDays: 7 })).statusCode).toBe(403);
    expect((await call(admin, `/api/admin/users/${ala}/trial`, 'PATCH', { addDays: 0 })).statusCode).toBe(400);
    expect((await call(admin, `/api/admin/users/${ala}/trial`, 'PATCH', { addDays: 7 })).statusCode).toBe(200);
    expect(await trial()).toMatchObject({ status: 'active', daysLeft: 7, paused: false });
    await vi.waitFor(async () => expect(await row()).toEqual({ paused: false, pause_pending: false, paused_vins: [] }));
    expect(calls).toContain('POST /api/1/vehicles/fleet_telemetry_config');
  });

  it('przełącznik „po 14 dniach” i konto bez limitu', async () => {
    const end = () => db.query(`UPDATE users SET trial_last_day = (now() AT TIME ZONE 'Europe/Warsaw')::date - 1 WHERE id=$1`, [ala]);
    await end();
    await lib.refreshPauses();
    expect(await trial()).toMatchObject({ status: 'ended', paused: true });
    expect((await call(admin, '/api/admin/trial', 'PUT', { afterEnd: 'free' })).json()).toEqual({ afterEnd: 'free' });
    expect(await trial()).toMatchObject({ status: 'ended', paused: false });
    expect((await call(admin, '/api/admin/trial', 'PUT', { afterEnd: 'pause' })).statusCode).toBe(200);
    expect((await trial()).paused).toBe(true);
    await call(admin, `/api/admin/users/${ala}/trial`, 'PATCH', { exempt: true });
    expect(await trial()).toMatchObject({ status: 'none', paused: false });
    await call(admin, `/api/admin/users/${ala}/trial`, 'PATCH', { exempt: false });
    expect(await trial()).toMatchObject({ status: 'active', daysLeft: 14 });
    expect((await call(admin, '/api/admin/users')).json().find((u: { id: number }) => u.id === ala)).toMatchObject({ trial_exempt: false, trial_days_left: 14, paused: false });
  });
});
