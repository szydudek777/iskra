/** Konto firmy z rolami na prawdziwej bazie (TEST_DATABASE_URL); poczta jest podstawiona. Czyści tę bazę! */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const url = process.env.TEST_DATABASE_URL;
const smtp = vi.hoisted(() => ({ sendMail: vi.fn() }));
vi.mock('nodemailer', () => ({ default: { createTransport: () => smtp } }));

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
describe.skipIf(!url)('konto firmy z rolami', () => {
  let app: Awaited<ReturnType<typeof import('../src/app.js')['buildApp']>>;
  let q: typeof import('../src/db.js')['query'];
  let pool: typeof import('../src/db.js')['pool'];
  let boss = '', rival = '', admin = '';
  let bossId = 0, driveId = 0, ip = 1;
  const call = (cookie: string, path: string, method: Method = 'GET', payload?: object) =>
    app.inject({ method, url: path, headers: { cookie, 'x-forwarded-for': `10.0.0.${ip++ % 250}` }, payload });
  const cookieOf = (r: { cookies: { name: string; value: string }[] }) => `iskra_session=${r.cookies.find((x) => x.name === 'iskra_session')?.value}`;
  const login = async (email: string) => cookieOf(await call('', '/api/login', 'POST', { email, password: 'haslo-123-abc' }));
  const invite = async (email: string, role: string) => {
    smtp.sendMail.mockClear();
    const r = await call(boss, '/api/fleet/team/invites', 'POST', { email, role });
    expect(r.statusCode).toBe(200);
    return smtp.sendMail.mock.calls[0]![0].text.match(/set-password#([\w-]{43})/)![1] as string;
  };
  const join = async (email: string, role: string) => {
    const r = await call('', '/api/account-link/password', 'POST', { token: await invite(email, role), password: 'haslo-123-abc', acceptTerms: true });
    expect(r.json()).toEqual({ ok: true });
    return cookieOf(r);
  };
  const idOf = async (email: string) => (await q<{ id: number }>('SELECT id FROM users WHERE email=$1', [email])).rows[0]!.id;

  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: url, SESSION_SECRET: 'test', APP_PASSWORD: '', SMTP_HOST: 'smtp.example.com', SMTP_USER: 'x', SMTP_PASSWORD: 'x' });
    ({ query: q, pool } = await import('../src/db.js'));
    await q('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    await (await import('../src/migrate.js')).migrate();
    const { createUser } = await import('../src/lib/users.js');
    const pw = { password: 'haslo-123-abc' };
    // Właściciel floty jest też administratorem: jego uprawnienia nie mogą przejść na osoby z firmy
    bossId = (await createUser({ email: 'szef@example.com', name: 'Firma', isAdmin: true, ...pw })).id;
    const r = await createUser({ email: 'inna@example.com', ...pw });
    await createUser({ email: 'admin@example.com', isAdmin: true, ...pw });
    await q('UPDATE users SET fleet=true WHERE id=$1', [r.id]);
    await q(`INSERT INTO vehicles (vin, name, user_id) VALUES ('A', 'A', $1), ('X', 'X', $2)`, [bossId, r.id]);
    driveId = (await q<{ id: number }>(`INSERT INTO drives (vin, started_at, ended_at, distance_km) VALUES ('A', now() - interval '2 hours', now() - interval '1 hour', 10) RETURNING id`)).rows[0]!.id;
    await q(`INSERT INTO settings (key, value) VALUES ('fleet', '{"enabled":true}')`);
    app = await (await import('../src/app.js')).buildApp({ logger: false });
    boss = await login('szef@example.com'); rival = await login('inna@example.com'); admin = await login('admin@example.com');
  });
  beforeEach(() => { smtp.sendMail.mockReset(); smtp.sendMail.mockResolvedValue({}); });
  afterAll(async () => { await app?.close(); await pool?.end(); });

  it('zaproszenie: konto powstaje po akceptacji regulaminu i ustawieniu hasła, link działa raz', async () => {
    const token = await invite('ola@example.com', 'viewer');
    expect((await call('', '/api/account-link', 'POST', { token })).json()).toMatchObject({ kind: 'invite', email: 'ola@example.com' });
    const set = (acceptTerms: boolean) => call('', '/api/account-link/password', 'POST', { token, password: 'haslo-123-abc', acceptTerms });
    expect((await set(false)).statusCode).toBe(400);
    expect((await q(`SELECT 1 FROM users WHERE email='ola@example.com'`)).rowCount).toBe(0);
    const ola = cookieOf(await set(true));
    expect((await set(true)).statusCode).toBe(410);
    expect((await call(ola, '/api/me')).json()).toMatchObject({ user: { isAdmin: false, fleet: true, company: { role: 'viewer', name: 'Firma' } }, trial: { status: 'none' }, subscription: { available: false } });
    expect((await call(boss, '/api/fleet/team')).json()).toMatchObject({ members: [{ email: 'ola@example.com', role: 'viewer' }], invites: [] });
  });

  it('podgląd: tylko panel i raporty', async () => {
    const c = await join('podglad@example.com', 'viewer');
    expect((await call(c, '/api/fleet')).json().vehicles.map((v: { vin: string }) => v.vin)).toEqual(['A']);
    expect((await call(c, '/api/fleet/report.csv')).statusCode).toBe(200);
    for (const p of ['/api/vehicles', '/api/live', '/api/drives', `/api/drives/${driveId}`, '/api/drives/heatmap', '/api/places', '/api/charges', '/api/activity']) expect([p, (await call(c, p)).statusCode]).toEqual([p, 403]);
  });

  it('manager: ogląda auta firmy, ale niczego nie zmienia', async () => {
    const c = await join('manager@example.com', 'manager');
    expect((await call(c, '/api/vehicles')).json().map((v: { vin: string }) => v.vin)).toEqual(['A']);
    expect((await call(c, `/api/drives/${driveId}`)).statusCode).toBe(200);
    expect((await call(c, '/api/drives?vin=X')).statusCode).toBe(404);
    for (const [m, p] of [['PATCH', '/api/vehicles/A'], ['POST', '/api/places'], ['POST', '/api/vehicles/sync'], ['PUT', '/api/settings/fuel'], ['DELETE', '/api/tesla'], ['POST', '/api/imports'],
      ['GET', '/api/admin/users'], ['PUT', '/api/admin/fleet'], ['GET', '/api/fleet/team'], ['POST', '/api/fleet/team/invites'], ['GET', '/api/account/api-keys'], ['POST', '/api/account/api-keys'],
      ['GET', '/api/account/export'], ['POST', '/api/account/delete'], ['PUT', '/api/account/location-consent'], ['GET', '/api/live']] as [Method, string][]) {
      expect([m, p, (await call(c, p, m, m === 'GET' ? undefined : {})).statusCode]).toEqual([m, p, 403]);
    }
    expect((await call(c, '/auth/tesla')).headers.location).toBe('/');
    expect((await call(c, '/api/v1/vehicles')).statusCode).toBe(401);
    // Hasło zmienia sobie, a nie firmie
    expect((await call(c, '/api/account/password', 'POST', { current: 'haslo-123-abc', password: 'nowe-haslo-1' })).statusCode).toBe(200);
    expect((await call('', '/api/login', 'POST', { email: 'szef@example.com', password: 'haslo-123-abc' })).statusCode).toBe(200);
  });

  it('pozycję zaparkowanych aut widzi manager, a podgląd nie', async () => {
    await q(`INSERT INTO vehicle_state (vin, state, online, updated_at) VALUES ('A', '{"Location":{"latitude":52,"longitude":21}}', false, now())`);
    const fleet = async (email: string, password = 'haslo-123-abc') => (await call(cookieOf(await call('', '/api/login', 'POST', { email, password })), '/api/fleet')).json();
    expect((await fleet('manager@example.com', 'nowe-haslo-1')).positions).toEqual([{ vin: 'A', moving: false, location: { lat: 52, lon: 21, place: null } }]);
    const viewer = await fleet('podglad@example.com');
    expect(viewer.vehicles).toHaveLength(1);
    expect(viewer.positions).toBeNull();
  });

  it('auto spoza floty jest dla osób z firmy niewidoczne', async () => {
    const c = await join('drugi@example.com', 'manager');
    const cars = async () => (await call(c, '/api/vehicles')).json().map((v: { vin: string }) => v.vin);
    expect((await call(c, '/api/fleet/vehicles/A', 'PUT', { in_fleet: false })).statusCode).toBe(403);
    expect((await call(boss, '/api/fleet/vehicles/A', 'PUT', { in_fleet: false })).statusCode).toBe(200);
    expect(await cars()).toEqual([]);
    for (const p of ['/api/drives?vin=A', `/api/drives/${driveId}`, '/api/vehicles/A/details', '/api/charges?vin=A']) expect([p, (await call(c, p)).statusCode]).toEqual([p, 404]);
    expect((await call(c, '/api/places')).statusCode).toBe(403);
    await call(boss, '/api/fleet/vehicles/A', 'PUT', { in_fleet: true });
    expect(await cars()).toEqual(['A']);
    expect((await call(boss, `/api/fleet/team/${await idOf('drugi@example.com')}`, 'DELETE')).statusCode).toBe(200);
  });

  it('wybrane auta: osoba widzi tylko je na każdej trasie, także w sumach i raportach', async () => {
    await q(`INSERT INTO vehicles (vin, name, user_id) VALUES ('B', 'B', $1), ('C', 'C', $1)`, [bossId]);
    const bDrive = (await q<{ id: number }>(`INSERT INTO drives (vin, started_at, ended_at, distance_km) VALUES ('B', now() - interval '2 hours', now() - interval '1 hour', 500) RETURNING id`)).rows[0]!.id;
    const bCharge = (await q<{ id: number }>(`INSERT INTO charges (vin, started_at, ended_at, energy_added_kwh) VALUES ('B', now() - interval '2 hours', now() - interval '1 hour', 20) RETURNING id`)).rows[0]!.id;
    const send = (vins: unknown, email = 'zle@example.com') => call(boss, '/api/fleet/team/invites', 'POST', { email, role: 'manager', vins });
    expect((await send([])).statusCode).toBe(400);
    expect((await send('A')).statusCode).toBe(400);
    expect((await send(['A', 'X'])).statusCode).toBe(404); // auto innej firmy
    expect(smtp.sendMail).not.toHaveBeenCalled();
    expect((await send(['A'], 'jedno@example.com')).statusCode).toBe(200);
    expect((await call(boss, '/api/fleet/team')).json()).toMatchObject({ cars: [{ vin: 'A' }, { vin: 'B' }, { vin: 'C' }], invites: [{ email: 'jedno@example.com', vins: ['A'] }] });
    const token = smtp.sendMail.mock.calls[0]![0].text.match(/set-password#([\w-]{43})/)![1];
    const c = cookieOf(await call('', '/api/account-link/password', 'POST', { token, password: 'haslo-123-abc', acceptTerms: true }));
    const id = await idOf('jedno@example.com'), set = (body: object, who = boss) => call(who, `/api/fleet/team/${id}`, 'PATCH', body);
    const cars = async () => [(await call(c, '/api/vehicles')).json(), (await call(c, '/api/fleet')).json().vehicles].map((l) => l.map((v: { vin: string }) => v.vin));

    expect(await cars()).toEqual([['A'], ['A']]);
    const fleet = (await call(c, '/api/fleet')).json();
    expect(fleet.totals.distance_km).toBe(10);
    expect(fleet.positions.map((p: { vin: string }) => p.vin)).toEqual(['A']);
    expect(JSON.stringify([fleet, (await call(c, '/api/fleet/report.csv')).body])).not.toMatch(/500|"B"|;B;/);
    for (const p of ['/api/vehicles/B/details', '/api/drives?vin=B', `/api/drives/${bDrive}`, '/api/charges?vin=B', `/api/charges/${bCharge}/curve`, '/api/battery?vin=B', '/api/battery/report.pdf?vin=B', '/api/software?vin=B', '/api/activity?vin=B', '/api/stats/summary?vin=B']) {
      expect([p, (await call(c, p)).statusCode]).toEqual([p, 404]);
    }
    expect((await call(c, '/api/drives')).body).not.toContain('"B"');

    // Zmiana aut nie rusza roli i odwrotnie
    expect((await set({ vins: ['C', 'B'] })).json().members.find((m: { id: number }) => m.id === id)).toMatchObject({ role: 'manager', vins: ['B', 'C'] });
    expect(await cars()).toEqual([['B', 'C'], ['B', 'C']]);
    await set({ role: 'viewer' });
    expect((await call(c, '/api/fleet')).json().vehicles.map((v: { vin: string }) => v.vin)).toEqual(['B', 'C']);
    await set({ role: 'manager' });
    for (const [body, code] of [[{}, 400], [{ vins: [] }, 400], [{ vins: ['X'] }, 404]] as const) expect((await set(body)).statusCode).toBe(code);
    expect((await set({ vins: ['X'] }, rival)).statusCode).toBe(404);
    expect((await call(c, `/api/fleet/team/${id}`, 'PATCH', { vins: null })).statusCode).toBe(403);
    // Wybór nie przywraca auta wyjętego z floty, a po wyjęciu ostatniego nie otwiera całej floty
    await call(boss, '/api/fleet/vehicles/B', 'PUT', { in_fleet: false });
    expect(await cars()).toEqual([['C'], ['C']]);
    await call(boss, '/api/fleet/vehicles/C', 'PUT', { in_fleet: false });
    expect(await cars()).toEqual([[], []]);
    await set({ vins: null });
    expect(await cars()).toEqual([['A'], ['A']]);
    await q(`DELETE FROM drives WHERE vin='B'`); await q(`DELETE FROM charges WHERE vin='B'`); await q(`DELETE FROM vehicles WHERE vin IN ('B', 'C')`);
    expect((await call(boss, `/api/fleet/team/${id}`, 'DELETE')).statusCode).toBe(200);
  });

  it('nowa trasa jest dla osób z firmy zamknięta, dopóki ktoś jej nie dopisze', async () => {
    const c = await login('podglad@example.com');
    expect((await call(c, '/api/subscription')).statusCode).toBe(403);
    expect((await call(c, '/api/settings/mail-alerts')).statusCode).toBe(403);
  });

  it('zmiana roli i odebranie dostępu działają od razu; obca firma nic nie zmieni', async () => {
    const c = await login('podglad@example.com'), id = await idOf('podglad@example.com');
    expect((await call(rival, `/api/fleet/team/${id}`, 'PATCH', { role: 'manager' })).statusCode).toBe(404);
    expect((await call(rival, `/api/fleet/team/${id}`, 'DELETE')).statusCode).toBe(404);
    expect((await call(boss, `/api/fleet/team/${bossId}`, 'DELETE')).statusCode).toBe(404);
    expect((await call(boss, `/api/fleet/team/${id}`, 'PATCH', { role: 'szef' })).statusCode).toBe(400);
    expect((await call(boss, `/api/fleet/team/${id}`, 'PATCH', { role: 'manager' })).statusCode).toBe(200);
    expect((await call(c, '/api/drives')).statusCode).toBe(200);
    expect((await call(admin, `/api/admin/users/${id}`, 'PATCH', { isAdmin: true })).statusCode).toBe(409);
    expect((await call(boss, `/api/fleet/team/${id}`, 'DELETE')).statusCode).toBe(200);
    expect((await call(c, '/api/fleet')).statusCode).toBe(401);
  });

  it('zaproszenia: istniejące konto, ponowienie, cofnięcie i błąd poczty', async () => {
    const send = (email: string) => call(boss, '/api/fleet/team/invites', 'POST', { email, role: 'viewer' });
    expect((await send('inna@example.com')).statusCode).toBe(409);
    expect((await send('zly')).statusCode).toBe(400);
    const old = await invite('ewa@example.com', 'viewer'), fresh = await invite('ewa@example.com', 'manager');
    expect((await call('', '/api/account-link', 'POST', { token: old })).statusCode).toBe(410);
    const [inv] = (await call(boss, '/api/fleet/team')).json().invites;
    expect(inv).toMatchObject({ email: 'ewa@example.com', role: 'manager' });
    expect((await call(rival, `/api/fleet/team/invites/${inv.id}`, 'DELETE')).statusCode).toBe(404);
    expect((await call(boss, `/api/fleet/team/invites/${inv.id}`, 'DELETE')).statusCode).toBe(200);
    expect((await call('', '/api/account-link', 'POST', { token: fresh })).statusCode).toBe(410);
    smtp.sendMail.mockRejectedValueOnce(new Error('padło'));
    expect((await send('jan@example.com')).statusCode).toBe(502);
    expect((await call(boss, '/api/fleet/team')).json().invites).toEqual([]);
    // Jedna osoba dostanie najwyżej 3 zaproszenia na godzinę, także od różnych firm
    for (let i = 0; i < 3; i++) expect((await send('obca@example.com')).statusCode).toBe(200);
    smtp.sendMail.mockClear();
    expect((await send(' OBCA@example.com')).statusCode).toBe(429);
    expect((await call(rival, '/api/fleet/team/invites', 'POST', { email: 'obca@example.com', role: 'viewer' })).statusCode).toBe(429);
    expect(smtp.sendMail).not.toHaveBeenCalled();
  });

  it('wyłączony suwak odcina osoby z firmy, a usunięcie konta firmy usuwa ich konta', async () => {
    const c = await login('ola@example.com');
    await call(admin, '/api/admin/fleet', 'PUT', { enabled: false });
    expect((await call(c, '/api/fleet')).statusCode).toBe(404);
    expect((await call(c, '/api/me')).json().user).toMatchObject({ fleet: false, company: { role: 'viewer', name: null } });
    await call(admin, '/api/admin/fleet', 'PUT', { enabled: true });
    expect((await call(c, '/api/fleet')).statusCode).toBe(200);
    await (await import('../src/lib/users.js')).deleteUser(bossId);
    expect((await call(c, '/api/me')).json().loggedIn).toBe(false);
  });
});
