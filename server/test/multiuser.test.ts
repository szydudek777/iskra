/**
 * Konta wielu użytkowników: każdy widzi wyłącznie swoje auta i ich historię.
 * Test na prawdziwej bazie PostgreSQL; uruchamia się tylko z TEST_DATABASE_URL
 * (np. TEST_DATABASE_URL=postgres://iskra:iskra@localhost:5432/iskra_test npm test). Czyści tę bazę!
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { currentStep, hotp } from '../src/lib/totp.js';

const url = process.env.TEST_DATABASE_URL;
const smtp = vi.hoisted(() => ({ sendMail: vi.fn() }));
vi.mock('nodemailer', () => ({ default: { createTransport: () => smtp } }));

describe.skipIf(!url)('wielu użytkowników', () => {
  let app: Awaited<ReturnType<typeof import('../src/app.js')['buildApp']>>;
  let q: typeof import('../src/db.js')['query'];
  let pool: typeof import('../src/db.js')['pool'];
  let adminCookie = '';
  let bobCookie = '';
  let bobId = 0;
  let aliceDrive = 0;
  let aliceCharge = 0;

  const cookieOf = (res: { headers: Record<string, unknown> }) => {
    const h = res.headers['set-cookie'];
    const raw = Array.isArray(h) ? h.find((c: string) => c.startsWith('iskra_session=')) : String(h);
    return String(raw).split(';')[0];
  };
  const call = (cookie: string, method: string, path: string, payload?: unknown) =>
    app.inject({ method: method as 'GET', url: path, headers: { cookie }, payload: payload as object });
  const login = async (email: string, password: string) => {
    const r = await app.inject({ method: 'POST', url: '/api/login', payload: { email, password } });
    expect(r.statusCode).toBe(200);
    return cookieOf(r);
  };

  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: url, SESSION_SECRET: 'test', APP_PASSWORD: '',
      PUBLIC_URL: 'https://app.example.com', SMTP_HOST: 'smtp.example.com', SMTP_USER: 'kontakt@example.com', SMTP_PASSWORD: 'x' });
    const db = await import('../src/db.js');
    q = db.query; pool = db.pool;
    await q('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    await (await import('../src/migrate.js')).migrate();

    // Dane sprzed 0.9.0: jedno auto, jazda, ładowanie, miejsce, tokeny Tesli i ustawienie paliwa bez właściciela
    await q(`INSERT INTO vehicles (vin, name) VALUES ('VINALICE00000001', 'Model 3')`);
    await q(`INSERT INTO vehicle_state (vin) VALUES ('VINALICE00000001')`);
    aliceDrive = (await q(`INSERT INTO drives (vin, started_at, ended_at, distance_km, energy_kwh) VALUES ('VINALICE00000001', now() - interval '2 hours', now() - interval '1 hour', 42, 6) RETURNING id`)).rows[0].id;
    aliceCharge = (await q(`INSERT INTO charges (vin, started_at, ended_at, energy_added_kwh, cost_pln) VALUES ('VINALICE00000001', now() - interval '5 hours', now() - interval '4 hours', 20, 22) RETURNING id`)).rows[0].id;
    await q(`INSERT INTO places (name, lat, lon) VALUES ('Dom', 52.2, 21.0)`);
    await q(`INSERT INTO tesla_tokens (id, access_token, refresh_token, expires_at) VALUES (1, 'a', 'r', now() + interval '1 hour')`);
    await q(`INSERT INTO settings (key, value) VALUES ('fuel', '{"pricePerL": 6.5, "lPer100km": 8}')`);

    const { bootstrapAdmin } = await import('../src/lib/users.js');
    await expect(bootstrapAdmin('admin', '')).rejects.toThrow(/APP_PASSWORD/);
    await bootstrapAdmin('admin', 'stare-haslo-123');
    app = await (await import('../src/app.js')).buildApp({ logger: false });
  });

  afterAll(async () => { await app?.close(); await pool?.end(); });

  it('administrator dostaje dotychczasowe dane i loguje się starym hasłem', async () => {
    expect((await app.inject({ method: 'POST', url: '/api/login', payload: { email: 'admin', password: 'zle' } })).statusCode).toBe(401);
    adminCookie = await login('admin', 'stare-haslo-123');
    const me = (await call(adminCookie, 'GET', '/api/me')).json();
    expect(me.user.isAdmin).toBe(true);
    expect(me.teslaConnected).toBe(true);
    expect((await call(adminCookie, 'GET', '/api/vehicles')).json().map((v: { vin: string }) => v.vin)).toEqual(['VINALICE00000001']);
    expect((await call(adminCookie, 'GET', '/api/places')).json()).toHaveLength(1);
    expect((await call(adminCookie, 'GET', '/api/settings/fuel')).json().pricePerL).toBe(6.5);
  });

  it('administrator zmienia login „admin” na swój e-mail', async () => {
    expect((await call(adminCookie, 'POST', '/api/account/email', { email: 'nie-email', current: 'stare-haslo-123' })).statusCode).toBe(400);
    expect((await call(adminCookie, 'POST', '/api/account/email', { email: 'szef@example.com', current: 'zle' })).statusCode).toBe(400);
    expect((await call(adminCookie, 'POST', '/api/account/email', { email: 'Szef@Example.com', current: 'stare-haslo-123' })).statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: '/api/login', payload: { email: 'admin', password: 'stare-haslo-123' } })).statusCode).toBe(401);
    adminCookie = await login('szef@example.com', 'stare-haslo-123');
    expect((await call(adminCookie, 'GET', '/api/me')).json().user.email).toBe('szef@example.com');
  });

  it('administrator zakłada konto, a nowy użytkownik musi zmienić hasło startowe', async () => {
    const r = await call(adminCookie, 'POST', '/api/admin/users', { email: 'Bob@Example.com', name: 'Bob' });
    expect(r.statusCode).toBe(200);
    const { user, password } = r.json();
    bobId = user.id;
    expect(user.email).toBe('bob@example.com');
    expect(password).toHaveLength(12);
    expect((await call(adminCookie, 'POST', '/api/admin/users', { email: 'bob@example.com' })).statusCode).toBe(409);

    bobCookie = await login('bob@example.com', password);
    expect((await call(bobCookie, 'GET', '/api/vehicles')).statusCode).toBe(403);
    const ch = await call(bobCookie, 'POST', '/api/account/password', { current: password, password: 'nowe-haslo-bob' });
    expect(ch.statusCode).toBe(200);
    bobCookie = cookieOf(ch);
    expect((await call(bobCookie, 'GET', '/api/vehicles')).json()).toEqual([]);
    expect((await call(bobCookie, 'GET', '/api/me')).json().teslaConnected).toBe(false);
  });

  it('lista aut podaje wizualizację z konfiguratora Tesli, bez surowych kodów', async () => {
    await q(`UPDATE vehicles SET option_codes=$1 WHERE vin='VINALICE00000001'`, [JSON.stringify([{ code: '$MT369', name: 'LR' }, { code: '$PN01', name: 'Stealth Grey' }])]);
    const v = (await call(adminCookie, 'GET', '/api/vehicles')).json()[0];
    expect(v.tesla_images[0]).toContain('options=$MT369,$PN01');
    expect(v.paint_name).toBe('Stealth Grey');
    expect(v.option_codes).toBeUndefined();
    expect(v.tesla_image).toBe(true);
    expect((await call(adminCookie, 'PATCH', '/api/vehicles/VINALICE00000001', { look: 'm3', tesla_image: false })).statusCode).toBe(200);
    expect((await call(adminCookie, 'GET', '/api/vehicles')).json()[0]).toMatchObject({ look: 'm3', tesla_image: false });
    expect((await call(bobCookie, 'POST', '/api/vehicles/VINALICE00000001/look')).statusCode).toBe(404);
  });

  it('każdy widzi wyłącznie swoje auta i ich historię', async () => {
    await q(`INSERT INTO vehicles (vin, name, user_id) VALUES ('VINBOB0000000001', 'Model Y', $1)`, [bobId]);
    await q(`INSERT INTO vehicle_state (vin) VALUES ('VINBOB0000000001')`);
    await q(`INSERT INTO drives (vin, started_at, ended_at, distance_km, energy_kwh) VALUES ('VINBOB0000000001', now() - interval '3 hours', now() - interval '2 hours', 10, 2)`);

    const vins = (c: string) => call(c, 'GET', '/api/vehicles').then((r) => r.json().map((v: { vin: string }) => v.vin));
    expect(await vins(bobCookie)).toEqual(['VINBOB0000000001']);
    expect(await vins(adminCookie)).toEqual(['VINALICE00000001']);

    const bobDrives = (await call(bobCookie, 'GET', '/api/drives')).json();
    expect(bobDrives.map((d: { vin: string }) => d.vin)).toEqual(['VINBOB0000000001']);
    expect((await call(adminCookie, 'GET', '/api/drives')).json().map((d: { vin: string }) => d.vin)).toEqual(['VINALICE00000001']);
    expect((await call(bobCookie, 'GET', '/api/stats/summary')).json().drives).toBe(1);
    expect((await call(bobCookie, 'GET', '/api/charges')).json()).toEqual([]);
    expect((await call(bobCookie, 'GET', '/api/places')).json()).toEqual([]);

    // Cudze auto i cudze rekordy: 404, jakby nie istniały
    for (const path of ['/api/drives?vin=VINALICE00000001', '/api/charges?vin=VINALICE00000001', '/api/battery?vin=VINALICE00000001',
      '/api/battery/history?vin=VINALICE00000001', '/api/stats/monthly?vin=VINALICE00000001', '/api/stats/idle?vin=VINALICE00000001',
      '/api/activity?vin=VINALICE00000001', '/api/software?vin=VINALICE00000001', '/api/routes?vin=VINALICE00000001',
      '/api/drives/records?vin=VINALICE00000001', '/api/charges/summary?vin=VINALICE00000001', `/api/drives/${aliceDrive}`,
      `/api/charges/${aliceCharge}/curve`, '/api/charges/curves?vin=VINALICE00000001',
      '/api/vehicles/VINALICE00000001/setup']) {
      expect((await call(bobCookie, 'GET', path)).statusCode, path).toBe(404);
    }
    expect((await call(bobCookie, 'PATCH', '/api/vehicles/VINALICE00000001', { name: 'moje' })).statusCode).toBe(404);
    expect((await call(bobCookie, 'PATCH', `/api/charges/${aliceCharge}`, { cost_pln: 0 })).statusCode).toBe(404);
    expect((await call(bobCookie, 'POST', '/api/vehicles/VINALICE00000001/telemetry')).statusCode).toBe(404);
    const place = (await call(adminCookie, 'GET', '/api/places')).json()[0];
    await call(bobCookie, 'DELETE', `/api/places/${place.id}`);
    expect((await call(adminCookie, 'GET', '/api/places')).json()).toHaveLength(1);
    expect((await q(`SELECT name FROM vehicles WHERE vin='VINALICE00000001'`)).rows[0].name).toBe('Model 3');
    expect((await q(`SELECT cost_pln FROM charges WHERE id=$1`, [aliceCharge])).rows[0].cost_pln).toBe(22);

    // Ustawienia są osobne
    await call(bobCookie, 'PUT', '/api/settings/fuel', { pricePerL: 7, lPer100km: 5 });
    expect((await call(adminCookie, 'GET', '/api/settings/fuel')).json().pricePerL).toBe(6.5);
  });

  it('panel administratora jest tylko dla administratora', async () => {
    expect((await call(bobCookie, 'GET', '/api/admin/users')).statusCode).toBe(403);
    expect((await call(bobCookie, 'POST', '/api/admin/users', { email: 'x@y.pl' })).statusCode).toBe(403);
    const users = (await call(adminCookie, 'GET', '/api/admin/users')).json();
    expect(users.map((u: { email: string }) => u.email)).toEqual(['szef@example.com', 'bob@example.com']);
    expect(users[1].vehicles.map((v: { vin: string }) => v.vin)).toEqual(['VINBOB0000000001']);
    expect((await call(adminCookie, 'DELETE', `/api/admin/users/${users[0].id}`)).statusCode).toBe(400);
  });

  it('reset hasła i blokada wylogowują użytkownika', async () => {
    const r = await call(adminCookie, 'POST', `/api/admin/users/${bobId}/reset-password`);
    expect((await call(bobCookie, 'GET', '/api/vehicles')).statusCode).toBe(401);
    bobCookie = await login('bob@example.com', r.json().password);
    await call(adminCookie, 'PATCH', `/api/admin/users/${bobId}`, { disabled: true });
    expect((await call(bobCookie, 'GET', '/api/vehicles')).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/api/login', payload: { email: 'bob@example.com', password: r.json().password } })).statusCode).toBe(401);
  });

  it('mail powitalny: dane do pierwszego logowania, a błąd wysyłki nie blokuje założenia konta', async () => {
    expect((await call(adminCookie, 'GET', '/api/admin/mail')).json()).toEqual({ configured: true });
    // Bez zgody w formularzu nic nie wychodzi (konto Boba powstało wcześniej)
    expect(smtp.sendMail).not.toHaveBeenCalled();

    const ok = (await call(adminCookie, 'POST', '/api/admin/users', { email: 'Ela@Example.com', name: 'Ela', sendMail: true, mailLang: 'pl' })).json();
    expect(ok.mail).toBe('sent');
    const sent = smtp.sendMail.mock.calls[0][0];
    expect(sent.to.address).toBe('ela@example.com');
    expect(sent.from.address).toBe('kontakt@example.com');
    for (const part of [sent.text, sent.html]) for (const x of ['https://app.example.com', 'ela@example.com', ok.password]) expect(part).toContain(x);
    await login('ela@example.com', ok.password);

    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    smtp.sendMail.mockRejectedValueOnce(Object.assign(new Error('odmowa'), { code: 'EAUTH', responseCode: 535 }));
    const bad = (await call(adminCookie, 'POST', '/api/admin/users', { email: 'jan@example.com', sendMail: true })).json();
    expect(bad.mail).toBe('failed');
    expect(log.mock.calls.flat().join()).not.toMatch(new RegExp(`${bad.password}|jan@example.com`));
    log.mockRestore();
    await login('jan@example.com', bad.password);

    for (const u of [ok, bad]) await call(adminCookie, 'DELETE', `/api/admin/users/${u.user.id}`);
  });

  it('usunięcie konta usuwa auta i historię tylko tego użytkownika', async () => {
    expect((await call(adminCookie, 'DELETE', `/api/admin/users/${bobId}`)).statusCode).toBe(200);
    expect((await q(`SELECT count(*)::int AS n FROM vehicles WHERE vin='VINBOB0000000001'`)).rows[0].n).toBe(0);
    expect((await q(`SELECT count(*)::int AS n FROM drives`)).rows[0].n).toBe(1);
    expect((await call(adminCookie, 'GET', '/api/vehicles')).json()).toHaveLength(1);
  });

  it('weryfikacja dwuetapowa: włączenie, logowanie kodem, zaufane urządzenie, kody zapasowe', async () => {
    const named = (res: { headers: Record<string, unknown> }, name: string) => {
      const h = res.headers['set-cookie'];
      const list = Array.isArray(h) ? h : h ? [String(h)] : [];
      const c = list.find((x: string) => x.startsWith(`${name}=`));
      return c ? c.split(';')[0] : '';
    };
    const created = (await call(adminCookie, 'POST', '/api/admin/users', { email: 'carol@example.com', password: 'carol-start-1' })).json();
    let cookie = await login('carol@example.com', 'carol-start-1');
    expect((await call(cookie, 'POST', '/api/account/password', { current: 'carol-start-1', password: 'carol-haslo-123' })).statusCode).toBe(200);
    cookie = await login('carol@example.com', 'carol-haslo-123');
    expect((await call(cookie, 'GET', '/api/account/2fa')).json()).toEqual({ enabled: false, backupCodesLeft: 0 });

    // Włączenie: hasło → kod QR → pierwszy kod
    expect((await call(cookie, 'POST', '/api/account/2fa/setup', { current: 'zle' })).statusCode).toBe(400);
    const setup = (await call(cookie, 'POST', '/api/account/2fa/setup', { current: 'carol-haslo-123' })).json();
    expect(setup.qrSvg).toContain('<svg');
    expect(setup.otpauthUrl).toContain(setup.secret);
    expect((await call(cookie, 'POST', '/api/account/2fa/enable', { code: '000000' === hotp(setup.secret, currentStep()) ? '111111' : '000000' })).statusCode).toBe(400);
    let step = currentStep();
    const enabled = await call(cookie, 'POST', '/api/account/2fa/enable', { code: hotp(setup.secret, step) });
    expect(enabled.statusCode).toBe(200);
    const backup: string[] = enabled.json().backupCodes;
    expect(backup).toHaveLength(10);
    expect((await call(cookie, 'GET', '/api/me')).json().user.twoFactor).toBe(true);
    expect((await call(adminCookie, 'GET', '/api/admin/users')).json().find((u: { id: number }) => u.id === created.user.id).totp_enabled).toBe(true);

    // Samo hasło nie loguje
    const first = await app.inject({ method: 'POST', url: '/api/login', payload: { email: 'carol@example.com', password: 'carol-haslo-123' } });
    expect(first.json()).toEqual({ ok: false, twoFactor: true });
    expect(named(first, 'iskra_session')).toBe('');
    const pending = named(first, 'iskra_2fa');
    expect(pending).not.toBe('');
    expect((await call(pending, 'GET', '/api/me')).json().loggedIn).toBe(false);
    expect((await call(pending, 'GET', '/api/vehicles')).statusCode).toBe(401);
    expect((await call('', 'POST', '/api/login/2fa', { code: '123456' })).statusCode).toBe(401);

    // Zły kod i ten sam kod drugi raz są odrzucane; następny kod działa
    expect((await call(pending, 'POST', '/api/login/2fa', { code: hotp(setup.secret, step + 5) })).statusCode).toBe(401);
    expect((await call(pending, 'POST', '/api/login/2fa', { code: hotp(setup.secret, step) })).statusCode).toBe(401);
    const second = await call(pending, 'POST', '/api/login/2fa', { code: hotp(setup.secret, step + 1), remember: true });
    expect(second.statusCode).toBe(200);
    const session = named(second, 'iskra_session');
    const trusted = named(second, 'iskra_trusted');
    expect(trusted).not.toBe('');
    expect((await call(session, 'GET', '/api/me')).json().user.email).toBe('carol@example.com');

    // Zapamiętane urządzenie loguje samym hasłem
    const again = await app.inject({ method: 'POST', url: '/api/login', headers: { cookie: trusted }, payload: { email: 'carol@example.com', password: 'carol-haslo-123' } });
    expect(again.json()).toEqual({ ok: true });

    // Kod zapasowy działa raz
    const p2 = named(await app.inject({ method: 'POST', url: '/api/login', payload: { email: 'carol@example.com', password: 'carol-haslo-123' } }), 'iskra_2fa');
    const viaBackup = await call(p2, 'POST', '/api/login/2fa', { code: backup[0].toUpperCase() });
    expect(viaBackup.json()).toMatchObject({ ok: true, usedBackupCode: true, backupCodesLeft: 9 });
    expect((await call(p2, 'POST', '/api/login/2fa', { code: backup[0] })).statusCode).toBe(401);

    // Minutę później: nowe kody zapasowe (stare przestają działać)
    const now = Date.now();
    const spy = vi.spyOn(Date, 'now').mockReturnValue(now + 90_000);
    step = currentStep();
    const regen = await call(session, 'POST', '/api/account/2fa/backup-codes', { code: hotp(setup.secret, step) });
    expect(regen.statusCode).toBe(200);
    expect((await call(session, 'GET', '/api/account/2fa')).json()).toEqual({ enabled: true, backupCodesLeft: 10 });
    const p3 = named(await app.inject({ method: 'POST', url: '/api/login', payload: { email: 'carol@example.com', password: 'carol-haslo-123' } }), 'iskra_2fa');
    expect((await call(p3, 'POST', '/api/login/2fa', { code: backup[1] })).statusCode).toBe(401);

    // Zmiana hasła unieważnia zapamiętane urządzenie
    expect((await call(session, 'POST', '/api/account/password', { current: 'carol-haslo-123', password: 'carol-haslo-456' })).statusCode).toBe(200);
    const afterPw = await app.inject({ method: 'POST', url: '/api/login', headers: { cookie: trusted }, payload: { email: 'carol@example.com', password: 'carol-haslo-456' } });
    expect(afterPw.json().twoFactor).toBe(true);
    spy.mockRestore();

    // Administrator wyłącza 2FA (zgubiony telefon); potem samo hasło wystarcza
    expect((await call(adminCookie, 'POST', `/api/admin/users/${created.user.id}/disable-2fa`)).statusCode).toBe(200);
    const plain = await app.inject({ method: 'POST', url: '/api/login', payload: { email: 'carol@example.com', password: 'carol-haslo-456' } });
    expect(plain.json()).toEqual({ ok: true });
  });

  it('wyłączenie 2FA przez użytkownika wymaga hasła i kodu', async () => {
    let cookie = await login('carol@example.com', 'carol-haslo-456');
    const setup = (await call(cookie, 'POST', '/api/account/2fa/setup', { current: 'carol-haslo-456' })).json();
    const step = currentStep();
    expect((await call(cookie, 'POST', '/api/account/2fa/enable', { code: hotp(setup.secret, step) })).statusCode).toBe(200);
    expect((await call(cookie, 'POST', '/api/account/2fa/disable', { current: 'carol-haslo-456', code: hotp(setup.secret, step) })).statusCode).toBe(400);
    expect((await call(cookie, 'POST', '/api/account/2fa/disable', { current: 'zle', code: hotp(setup.secret, step + 1) })).statusCode).toBe(400);
    expect((await call(cookie, 'POST', '/api/account/2fa/disable', { current: 'carol-haslo-456', code: hotp(setup.secret, step + 1) })).statusCode).toBe(200);
    expect((await call(cookie, 'GET', '/api/account/2fa')).json().enabled).toBe(false);
  });

  it('krzywa ładowania: próbki z sesji, typowa krzywa z innych ładowań DC', async () => {
    // Trzy ładowania DC Alicji z próbkami co 20 s; ostatnie wolniejsze
    const ids: number[] = [];
    for (const [i, scale] of [[3, 1], [2, 1], [1, 0.5]] as const) {
      const id = (await q(`INSERT INTO charges (vin, started_at, ended_at, fast_charger, start_soc, end_soc)
        VALUES ('VINALICE00000001', now() - interval '${i} days', now() - interval '${i} days' + interval '20 minutes', true, 10, 80) RETURNING id`)).rows[0].id;
      ids.push(id);
      for (let k = 0; k <= 60; k++) {
        const soc = 10 + k * (70 / 60);
        await q(`INSERT INTO charge_samples (charge_id, vin, ts, soc, power_kw, module_temp_max)
          VALUES ($1, 'VINALICE00000001', now() - interval '${i} days' + $2::interval, $3, $4, 25)`,
        [id, `${k * 20} seconds`, Math.round(soc), (soc < 40 ? 180 : 180 - (soc - 40) * 3) * scale]);
      }
    }
    const r = (await call(adminCookie, 'GET', `/api/charges/${ids[2]}/curve`)).json();
    expect(r.source).toBe('detailed');
    expect(r.stats.peak_kw).toBe(90);
    expect(r.typical.sessions).toBe(2);
    expect(r.comparison.diff_pct).toBe(-50);
    expect(r.insights.join(' ')).toContain('wolniejsze');
    // Starsze ładowanie bez próbek: krzywa niedostępna, ale odpowiedź poprawna
    expect((await call(adminCookie, 'GET', `/api/charges/${aliceCharge}/curve`)).json().source).toBe('none');
    const sum = (await call(adminCookie, 'GET', '/api/charges/curves?vin=VINALICE00000001')).json();
    expect(sum.dc.sessions).toBe(3);
    expect(sum.dc.best.peak_kw).toBe(180);
    expect(sum.ac).toBeNull();
  });
  it('tokeny Tesli i sekrety 2FA są w bazie zaszyfrowane', async () => {
    const { sealStoredSecrets, seal, unseal } = await import('../src/lib/secrets.js');
    const adminId = (await call(adminCookie, 'GET', '/api/me')).json().user.id;
    // Tokeny przeniesione z tesla_tokens są jeszcze jawne; sekret 2FA zapisany przed 0.15.0 też
    expect((await q('SELECT access_token FROM tesla_accounts WHERE user_id=$1', [adminId])).rows[0].access_token).toBe('a');
    await q(`UPDATE users SET totp_secret='JBSWY3DPEHPK3PXP' WHERE email='carol@example.com'`);
    expect(await sealStoredSecrets()).toEqual({ teslaAccounts: 1, users: 1 });
    const row = (await q('SELECT access_token, refresh_token FROM tesla_accounts WHERE user_id=$1', [adminId])).rows[0];
    expect(row.access_token).toMatch(/^enc1:/);
    expect(unseal(row.access_token)).toBe('a');
    expect(unseal(row.refresh_token)).toBe('r');
    const totp = (await q(`SELECT totp_secret FROM users WHERE email='carol@example.com'`)).rows[0].totp_secret;
    expect(totp).toMatch(/^enc1:/);
    expect(unseal(totp)).toBe('JBSWY3DPEHPK3PXP');
    expect((await q('SELECT count(*)::int AS n FROM tesla_tokens')).rows[0].n).toBe(0);
    // Drugie uruchomienie nic nie zmienia, a aplikacja nadal dostaje prawdziwy token
    expect(await sealStoredSecrets()).toEqual({ teslaAccounts: 0, users: 0 });
    const { accessToken } = await import('../src/lib/tesla.js');
    expect(await accessToken(adminId)).toBe('a');
    // Zmieniony szyfrogram jest odrzucany
    const sealed = seal('tajne');
    expect(() => unseal(sealed.slice(0, -2) + (sealed.endsWith('A') ? 'BB' : 'AA'))).toThrow();
    await q(`UPDATE users SET totp_secret=NULL WHERE email='carol@example.com'`);
  });

  it('lokalizacja jest zapisywana tylko za zgodą, a po wycofaniu można ją usunąć', async () => {
    const { locationAllowed } = await import('../src/lib/privacy.js');
    const vin = 'VINALICE00000001';
    expect((await call(adminCookie, 'GET', '/api/me')).json().user.locationConsent).toBeNull();
    expect(await locationAllowed(vin)).toBe(false);
    expect((await call(adminCookie, 'PUT', '/api/account/location-consent', {})).statusCode).toBe(400);
    expect((await call(adminCookie, 'PUT', '/api/account/location-consent', { consent: true })).statusCode).toBe(200);
    expect((await call(adminCookie, 'GET', '/api/me')).json().user.locationConsent).toBe(true);
    expect(await locationAllowed(vin)).toBe(true);

    await q(`INSERT INTO positions (vin, ts, lat, lon) VALUES ($1, now(), 52.1, 21.1)`, [vin]);
    await q(`UPDATE drives SET start_lat=52.1, start_lon=21.1, end_lat=52.2, end_lon=21.2, route_key='a>b' WHERE vin=$1`, [vin]);
    await q(`UPDATE charges SET lat=52.1, lon=21.1 WHERE vin=$1`, [vin]);
    await q(`UPDATE vehicle_state SET state='{"Location": {"latitude": 52.1, "longitude": 21.1}, "Soc": 55}' WHERE vin=$1`, [vin]);
    expect((await q('SELECT count(*)::int AS n FROM places')).rows[0].n).toBeGreaterThan(0);

    // Wycofanie zgody bez usuwania: historia zostaje, nowe pozycje nie są przyjmowane
    expect((await call(adminCookie, 'PUT', '/api/account/location-consent', { consent: false })).statusCode).toBe(200);
    expect(await locationAllowed(vin)).toBe(false);
    expect((await q('SELECT count(*)::int AS n FROM positions')).rows[0].n).toBe(1);
    // …a z usunięciem historii znika wszystko, co zdradza położenie; statystyki jazd zostają
    expect((await call(adminCookie, 'PUT', '/api/account/location-consent', { consent: false, deleteHistory: true })).statusCode).toBe(200);
    expect((await q('SELECT count(*)::int AS n FROM positions')).rows[0].n).toBe(0);
    expect((await q('SELECT count(*)::int AS n FROM places')).rows[0].n).toBe(0);
    const d = (await q('SELECT start_lat, end_lon, route_key, distance_km FROM drives WHERE vin=$1', [vin])).rows[0];
    expect(d).toMatchObject({ start_lat: null, end_lon: null, route_key: null });
    expect(Number(d.distance_km)).toBe(42);
    expect((await q('SELECT lat FROM charges WHERE vin=$1', [vin])).rows[0].lat).toBeNull();
    expect((await q('SELECT state FROM vehicle_state WHERE vin=$1', [vin])).rows[0].state).toEqual({ Soc: 55 });
  });

  it('jazda bez zgody na lokalizację jest liczona z licznika i energii', async () => {
    const { statsWithoutRoute } = await import('../src/ingest.js');
    const start = new Date('2026-12-01T10:00:00Z');
    const end = new Date('2026-12-01T10:30:00Z');
    expect(statsWithoutRoute({ started_at: start, start_odometer: 1000, start_energy_kwh: 50 }, end, { odometerKm: 1025, energyKwh: 46 }))
      .toEqual({ distance_km: 25, energy_kwh: 4, wh_per_km: 160, avg_speed_kmh: 50 });
    // Przestawienie auta (poniżej 0,2 km) albo brak licznika: to nie jazda
    expect(statsWithoutRoute({ started_at: start, start_odometer: 1000, start_energy_kwh: 50 }, end, { odometerKm: 1000.1, energyKwh: 50 })).toBeNull();
    expect(statsWithoutRoute({ started_at: start, start_odometer: null, start_energy_kwh: 50 }, end, { odometerKm: 1025, energyKwh: 46 })).toBeNull();
  });

  it('eksport danych zawiera historię, ale nie hasła ani tokeny', async () => {
    const r = await call(adminCookie, 'GET', '/api/account/export');
    expect(r.statusCode).toBe(200);
    expect(String(r.headers['content-disposition'])).toMatch(/attachment; filename="iskra-moje-dane-/);
    const data = JSON.parse(r.body);
    expect(data.format).toBe('iskra-export-1');
    expect(data.vehicles.map((v: { vin: string }) => v.vin)).toEqual(['VINALICE00000001']);
    const n = async (t: string) => (await q(`SELECT count(*)::int AS n FROM ${t} WHERE vin='VINALICE00000001'`)).rows[0].n;
    expect(data.drives).toHaveLength(await n('drives'));
    expect(data.charges).toHaveLength(await n('charges'));
    expect(data.drives.length).toBeGreaterThan(0);
    expect(data.user.password_hash).toBeUndefined();
    expect(r.body).not.toContain('scrypt$');
    expect(r.body).not.toContain('enc1:');
    expect(r.body).not.toContain('VINBOB');
    // Kolejny eksport dopiero po chwili
    expect((await call(adminCookie, 'GET', '/api/account/export')).statusCode).toBe(429);
  });

  it('użytkownik usuwa własne konto hasłem (i kodem 2FA), jedyny administrator nie może', async () => {
    expect((await call(adminCookie, 'POST', '/api/account/delete', { current: 'stare-haslo-123' })).statusCode).toBe(400);

    const dave = (await call(adminCookie, 'POST', '/api/admin/users', { email: 'dave@example.com', password: 'dave-start-12' })).json();
    let cookie = await login('dave@example.com', 'dave-start-12');
    expect((await call(cookie, 'POST', '/api/account/password', { current: 'dave-start-12', password: 'dave-haslo-123' })).statusCode).toBe(200);
    cookie = await login('dave@example.com', 'dave-haslo-123');
    await q(`INSERT INTO vehicles (vin, name, user_id) VALUES ('VINDAVE000000001', 'Y', $1)`, [dave.user.id]);
    await q(`INSERT INTO drives (vin, started_at, ended_at, distance_km) VALUES ('VINDAVE000000001', now() - interval '1 hour', now(), 5)`);
    await q(`INSERT INTO positions (vin, ts, lat, lon) VALUES ('VINDAVE000000001', now(), 52.1, 21.1)`);
    await q(`INSERT INTO telemetry_daily (day, vin, user_id, signals) VALUES (current_date, 'VINDAVE000000001', $1, 77)`, [dave.user.id]);
    await q(`INSERT INTO telemetry_fields_daily (day, vin, field, user_id, signals) VALUES (current_date, 'VINDAVE000000001', 'Soc', $1, 77)`, [dave.user.id]);

    // 2FA włączona: potrzebny także kod
    const setup = (await call(cookie, 'POST', '/api/account/2fa/setup', { current: 'dave-haslo-123' })).json();
    const step = currentStep();
    expect((await call(cookie, 'POST', '/api/account/2fa/enable', { code: hotp(setup.secret, step) })).statusCode).toBe(200);
    expect((await call(cookie, 'POST', '/api/account/delete', { current: 'zle-haslo' })).statusCode).toBe(400);
    expect((await call(cookie, 'POST', '/api/account/delete', { current: 'dave-haslo-123' })).statusCode).toBe(400);
    const del = await call(cookie, 'POST', '/api/account/delete', { current: 'dave-haslo-123', code: hotp(setup.secret, step + 1) });
    expect(del.statusCode).toBe(200);
    expect((await q(`SELECT count(*)::int AS n FROM users WHERE email='dave@example.com'`)).rows[0].n).toBe(0);
    expect((await q(`SELECT count(*)::int AS n FROM drives WHERE vin='VINDAVE000000001'`)).rows[0].n).toBe(0);
    expect((await q(`SELECT count(*)::int AS n FROM positions WHERE vin='VINDAVE000000001'`)).rows[0].n).toBe(0);
    // Statystyki kosztów zostają, ale bez VIN-u i bez powiązania z kontem
    for (const t of ['telemetry_daily', 'telemetry_fields_daily']) {
      expect((await q(`SELECT count(*)::int AS n FROM ${t} WHERE vin='VINDAVE000000001'`)).rows[0].n).toBe(0);
      const left = (await q(`SELECT vin, user_id, signals::int AS signals FROM ${t} WHERE signals=77`)).rows;
      expect(left).toHaveLength(1);
      expect(left[0]).toMatchObject({ user_id: null });
      expect(left[0].vin).toMatch(/^usuniete-[0-9a-f]{12}$/);
    }
    expect((await call(cookie, 'GET', '/api/me')).json().loggedIn).toBe(false);
    // Reszta danych nietknięta
    expect((await call(adminCookie, 'GET', '/api/vehicles')).json()).toHaveLength(1);
  });
  it('codzienne sprzątanie usuwa auta bez właściciela, osieroconą historię i VIN-y w statystykach', async () => {
    await q(`INSERT INTO vehicles (vin) VALUES ('VINORPHAN0000001')`);
    await q(`INSERT INTO vehicle_state (vin) VALUES ('VINORPHAN0000001')`);
    await q(`INSERT INTO drives (vin, started_at, ended_at, distance_km) VALUES ('VINORPHAN0000001', now() - interval '1 hour', now(), 3)`);
    await q(`INSERT INTO positions (vin, ts, lat, lon) VALUES ('VINORPHAN0000001', now(), 50.1, 19.9), ('VINGONE000000001', now(), 50.2, 19.8)`);
    await q(`INSERT INTO battery_samples (vin, ts) VALUES ('VINGONE000000001', now())`);
    await q(`INSERT INTO telemetry_daily (day, vin, signals) VALUES ((now() AT TIME ZONE 'Europe/Warsaw')::date, 'VINGONE000000001', 5), ((now() AT TIME ZONE 'Europe/Warsaw')::date, 'bez-wlasciciela', 9)`);
    await q(`INSERT INTO telemetry_fields_daily (day, vin, field, signals) VALUES (current_date, 'VINGONE000000001', 'Soc', 5)`);
    const kept = (await q(`SELECT count(*)::int AS n FROM positions WHERE vin='VINALICE00000001'`)).rows[0].n;

    const { purgeOrphanData } = await import('../src/lib/users.js');
    expect(await purgeOrphanData()).toEqual({ vehicles: 1, stats: 1 });
    for (const vin of ['VINORPHAN0000001', 'VINGONE000000001']) {
      for (const t of ['vehicles', 'vehicle_state', 'drives', 'positions', 'battery_samples', 'telemetry_daily', 'telemetry_fields_daily']) {
        expect((await q(`SELECT count(*)::int AS n FROM ${t} WHERE vin=$1`, [vin])).rows[0].n, `${t} ${vin}`).toBe(0);
      }
    }
    expect((await q(`SELECT count(*)::int AS n FROM telemetry_daily WHERE vin LIKE 'usuniete-%' AND signals=5`)).rows[0].n).toBe(1);
    expect((await q(`SELECT signals::int AS n FROM telemetry_daily WHERE vin='bez-wlasciciela'`)).rows[0].n).toBe(9);
    // Dane aut z właścicielem nietknięte, drugie uruchomienie nic już nie robi
    expect((await q(`SELECT count(*)::int AS n FROM positions WHERE vin='VINALICE00000001'`)).rows[0].n).toBe(kept);
    expect((await call(adminCookie, 'GET', '/api/vehicles')).json()).toHaveLength(1);
    expect(await purgeOrphanData()).toEqual({ vehicles: 0, stats: 0 });

    // Sygnały auta bez konta: liczone bez VIN-u
    const { countSignal, flushSignals } = await import('../src/lib/apiUsage.js');
    countSignal('VINSTRANGER00001', 'Soc', 4);
    await flushSignals();
    expect((await q(`SELECT count(*)::int AS n FROM telemetry_daily WHERE vin='VINSTRANGER00001'`)).rows[0].n).toBe(0);
    expect((await q(`SELECT signals::int AS n FROM telemetry_daily WHERE vin='bez-wlasciciela'`)).rows[0].n).toBe(13);
    await q(`DELETE FROM telemetry_daily; DELETE FROM telemetry_fields_daily`);
  });

  it('zabezpieczenia: nagłówki, walidacja danych, błędy bazy bez szczegółów, push tylko do usług przeglądarek', async () => {
    const r = await call(adminCookie, 'GET', '/api/places');
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['cache-control']).toBe('no-store');
    // Zły identyfikator: 400 bez komunikatu z bazy
    const bad = await call(adminCookie, 'GET', '/api/drives/abc');
    expect(bad.statusCode).toBe(400);
    expect(bad.body).not.toMatch(/bigint|syntax/);
    // Miejsca: nazwa i współrzędne w rozsądnych granicach
    expect((await call(adminCookie, 'POST', '/api/places', { name: 'x'.repeat(81), lat: 52, lon: 21 })).statusCode).toBe(400);
    expect((await call(adminCookie, 'POST', '/api/places', { name: 'Biuro', lat: 999, lon: 21 })).statusCode).toBe(400);
    expect((await call(adminCookie, 'POST', '/api/places', { name: 'Biuro', lat: 52, lon: 21, radius_m: -5 })).statusCode).toBe(400);
    expect((await call(adminCookie, 'POST', '/api/places', { name: ' Biuro ', lat: 52, lon: 21 })).json().name).toBe('Biuro');
    // Subskrypcja push tylko z adresem usługi powiadomień przeglądarki
    const keys = { p256dh: 'a', auth: 'b' };
    expect((await call(adminCookie, 'POST', '/api/push/subscribe', { endpoint: 'https://tesla-proxy:4443/x', keys })).statusCode).toBe(400);
    expect((await call(adminCookie, 'POST', '/api/push/subscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys })).statusCode).toBe(200);
  });

  it('po wylogowaniu skopiowane ciasteczko sesji przestaje działać, inne sesje działają dalej', async () => {
    const email = 'wyloguj@example.com';
    const created = (await call(adminCookie, 'POST', '/api/admin/users', { email, password: 'haslo-startowe-1' })).json();
    let cookie = await login(email, created.password);
    await call(cookie, 'POST', '/api/account/password', { current: created.password, password: 'nowe-haslo-123' });
    const a = await login(email, 'nowe-haslo-123');
    const b = await login(email, 'nowe-haslo-123');
    expect((await call(a, 'GET', '/api/places')).statusCode).toBe(200);
    expect((await call(a, 'POST', '/api/logout')).statusCode).toBe(200);
    expect((await call(a, 'GET', '/api/places')).statusCode).toBe(401);
    expect((await call(a, 'GET', '/api/me')).json().loggedIn).toBe(false);
    expect((await call(b, 'GET', '/api/places')).statusCode).toBe(200);
  });
});
