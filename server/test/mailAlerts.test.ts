/** Powiadomienia mailowe o aucie: reguły oraz kolejka wysyłki na prawdziwej bazie (TEST_DATABASE_URL, czyści ją); poczta jest podstawiona. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const url = process.env.TEST_DATABASE_URL;
process.env.DATABASE_URL ??= url ?? 'postgres://nikt@127.0.0.1:1/brak';
process.env.SESSION_SECRET ??= 'test';
const smtp = vi.hoisted(() => ({ sendMail: vi.fn() }));
vi.mock('nodemailer', () => ({ default: { createTransport: () => smtp } }));

const { MAIL_ALERT_DEFAULTS, mailRules } = await import('../src/lib/mailAlerts.js');

describe('reguły maili', () => {
  const now = new Date('2026-12-25T20:00:00Z');
  const all = { ...MAIL_ALERT_DEFAULTS, unlocked: true, update: true, charged: true, lowBattery: true };
  const base = { now, driving: false, name: 'Iskra', settings: all, lastChargeId: 7, finished: [] };
  const charge = { id: 9, minutes: 95, end_soc: 80, energy_added_kwh: 32.44, cost_pln: 28.5 };
  const bad = { Locked: false, Gear: 'ShiftStateP', _LockedChangedAt: '2026-12-25T18:00:00Z', Soc: 12, SoftwareUpdateVersion: '2026.44.1' };

  it('domyślnie nic nie wysyła', () => {
    expect(mailRules({ ...base, settings: MAIL_ALERT_DEFAULTS, state: bad, finished: [charge] })).toEqual([]);
  });
  it('pisze w języku użytkownika', () => {
    const pl = mailRules({ ...base, state: bad, finished: [charge] });
    expect(pl.map((a) => a.kind)).toEqual(['unlocked', 'update', 'charged', 'low_battery']);
    expect(pl[0].body).toContain('od 2 h 0 min');
    expect(pl[2].body).toBe('Bateria: 80%. Pobrana energia: 32,4 kWh. Czas: 1 h 35 min. Szacowany koszt: 28,50 zł.');
    const en = mailRules({ ...base, settings: { ...all, lang: 'en' }, state: bad, finished: [charge] });
    expect(en[2].title).toBe('Iskra: charging finished');
    expect(en.map((a) => a.title + a.body).join()).not.toMatch(/[ąćęłńóśźż]/i);
  });
  it('niska bateria: nie w trakcie jazdy ani ładowania, raz na ładowanie', () => {
    const low = (x: object, driving = false) => mailRules({ ...base, driving, state: { Soc: 12, ...x } });
    expect(low({})[0].ref).toBe('po-7');
    expect(low({}, true)).toEqual([]);
    expect(low({ DetailedChargeState: 'DetailedChargeStateCharging' })).toEqual([]);
    expect(low({ Soc: 20 })).toEqual([]);
  });
  it('utrata zasięgu w trakcie ładowania to nie koniec ładowania', () => {
    expect(mailRules({ ...base, state: { DetailedChargeState: 'DetailedChargeStateCharging' }, finished: [charge] })).toEqual([]);
  });
});

describe.skipIf(!url)('wysyłka', () => {
  const VIN = 'VINMAIL000000001', OTHER = 'VINMAIL000000002';
  let app: Awaited<ReturnType<typeof import('../src/app.js')['buildApp']>>;
  let db: typeof import('../src/db.js');
  let lib: typeof import('../src/lib/mailAlerts.js');
  let config: typeof import('../src/config.js')['config'];
  let ala = 0, cookie = '', bob = '', login = '';
  const state = { Locked: false, Gear: 'ShiftStateP', _LockedChangedAt: new Date(Date.now() - 30 * 60_000).toISOString() };
  const call = (c: string, path: string, method = 'GET', payload?: object) => app.inject({ method: method as 'GET', url: path, headers: { cookie: c }, payload });
  const check = () => lib.checkMailAlerts(ala, VIN, state, false, 'Iskra');
  const mails = () => smtp.sendMail.mock.calls.map((c) => c[0]);

  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: url, APP_PASSWORD: '' });
    db = await import('../src/db.js');
    ({ config } = await import('../src/config.js'));
    Object.assign(config, { publicUrl: 'https://app.example.com' });
    Object.assign(config.smtp, { host: 'smtp.example.com', user: 'login', password: 'x', from: 'kontakt@example.com' });
    await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    await (await import('../src/migrate.js')).migrate();
    lib = await import('../src/lib/mailAlerts.js');
    app = await (await import('../src/app.js')).buildApp({ logger: false });
    const { createUser } = await import('../src/lib/users.js');
    const mk = async (email: string) => {
      const { id } = await createUser({ email, password: 'dlugie-haslo-123' });
      const r = await app.inject({ method: 'POST', url: '/api/login', payload: { email, password: 'dlugie-haslo-123' } });
      return { id, cookie: `iskra_session=${r.cookies.find((x) => x.name === 'iskra_session')!.value}` };
    };
    ({ id: ala, cookie } = await mk('ala@example.com'));
    const b = await mk('bob@example.com'); bob = b.cookie;
    login = (await mk('szef')).cookie;
    await db.query('INSERT INTO vehicles (vin, user_id) VALUES ($1,$2), ($3,$4)', [VIN, ala, OTHER, b.id]);
  });
  beforeEach(() => { smtp.sendMail.mockReset(); smtp.sendMail.mockResolvedValue({}); });
  afterAll(async () => { await app?.close(); await db?.pool.end(); });

  it('ustawienia: domyślnie wyłączone, złe wartości pomijane, login bez e-maila odrzucony', async () => {
    expect((await call(cookie, '/api/settings/mail-alerts')).json()).toMatchObject({ unlocked: false, charged: false, available: true, email: 'ala@example.com' });
    await check(); await lib.sendQueuedMails();
    expect(smtp.sendMail).not.toHaveBeenCalled();
    expect((await call(cookie, '/api/settings/mail-alerts', 'PUT', { unlocked: true, charged: true, unlockedMinutes: 9999, lang: 'xx' })).json())
      .toMatchObject({ unlocked: true, charged: true, unlockedMinutes: 10, lang: 'pl' });
    expect((await call(login, '/api/settings/mail-alerts', 'PUT', { unlocked: true })).statusCode).toBe(409);
    expect((await call(login, '/api/settings/mail-alerts')).json().email).toBeNull();
  });

  it('awaria poczty: ponawia, a po udanej wysyłce nie wysyła drugi raz', async () => {
    smtp.sendMail.mockRejectedValueOnce(new Error('awaria'));
    await check(); await lib.sendQueuedMails();
    expect((await call(cookie, '/api/notifications')).json()).toEqual([]);
    await check(); await lib.sendQueuedMails(); await check(); await lib.sendQueuedMails();
    expect(smtp.sendMail).toHaveBeenCalledTimes(2);
    const m = mails()[1];
    expect(m).toMatchObject({ to: { address: 'ala@example.com' }, subject: 'Iskra: auto jest otwarte' });
    expect(m.text).toContain('https://app.example.com/settings#notifications');
    expect((await call(cookie, '/api/notifications')).json()).toMatchObject([{ vin: VIN, kind: 'unlocked', channel: 'mail' }]);
    expect((await call(bob, '/api/notifications')).json()).toEqual([]);
  });

  it('koniec ładowania: tylko świeże, zapisane przez Milevę i większe niż 0,5 kWh', async () => {
    const add = (endedMin: number, kwh: number) => db.query(
      `INSERT INTO charges (vin, started_at, ended_at, end_soc, energy_added_kwh, cost_pln) VALUES ($1, now() - $2 * interval '1 minute' - interval '40 minutes', now() - $2 * interval '1 minute', 80, $3, 10)`, [VIN, endedMin, kwh]);
    await add(180, 20); await add(3, 0.1); await add(2, 20);
    await check(); await lib.sendQueuedMails();
    expect(mails().map((m) => m.subject)).toEqual(['Iskra: ładowanie zakończone']);
    expect(mails()[0].text).toContain('Czas: 40 min.');
  });

  it('najwyżej 20 maili na dobę, a stare z kolejki przepadają', async () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ kind: 'update' as const, ref: `v${i}`, title: 'T', body: 'B' }));
    expect(await lib.queueMailAlerts(ala, VIN, many)).toBe(lib.DAILY_LIMIT - 2);
    await db.query(`UPDATE notifications_log SET created_at = now() - interval '2 hours' WHERE status='pending'`);
    await lib.sendQueuedMails();
    expect(smtp.sendMail).not.toHaveBeenCalled();
    expect((await db.query(`SELECT 1 FROM notifications_log WHERE status='failed'`)).rowCount).toBe(lib.DAILY_LIMIT - 2);
  });

  it('próbny mail: limit na godzinę i brak poczty na serwerze', async () => {
    const codes = [];
    for (let i = 0; i < 6; i++) codes.push((await call(cookie, '/api/settings/mail-alerts/test', 'POST')).statusCode);
    expect(codes).toEqual([200, 200, 200, 200, 200, 429]);
    config.smtp.host = '';
    expect((await call(cookie, '/api/settings/mail-alerts')).json().available).toBe(false);
    expect((await call(cookie, '/api/settings/mail-alerts/test', 'POST')).statusCode).toBe(503);
    config.smtp.host = 'smtp.example.com';
  });

  it('usunięcie konta kasuje dziennik', async () => {
    await (await import('../src/lib/users.js')).deleteUser(ala);
    expect((await db.query('SELECT 1 FROM notifications_log')).rowCount).toBe(0);
  });
});
