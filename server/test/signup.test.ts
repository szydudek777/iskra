/** Rejestracja i „Nie pamiętam hasła” na prawdziwej bazie (TEST_DATABASE_URL); poczta jest podstawiona. Czyści tę bazę! */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { currentStep, hotp } from '../src/lib/totp.js';

const url = process.env.TEST_DATABASE_URL;
const smtp = vi.hoisted(() => ({ sendMail: vi.fn() }));
vi.mock('nodemailer', () => ({ default: { createTransport: () => smtp } }));

describe.skipIf(!url)('rejestracja i odzyskiwanie hasła', () => {
  let app: Awaited<ReturnType<typeof import('../src/app.js')['buildApp']>>;
  let q: typeof import('../src/db.js')['query'];
  let pool: typeof import('../src/db.js')['pool'];
  let config: typeof import('../src/config.js')['config'];
  let admin = '';
  let ip = 1;

  // Każde zapytanie z innego adresu IP, żeby limity nie mieszały testów
  const post = (path: string, payload: object, from = `10.0.0.${ip++}`) =>
    app.inject({ method: 'POST', url: path, payload, headers: { 'x-forwarded-for': from } });
  const cookieOf = (r: { cookies: { name: string; value: string }[] }) => {
    const c = r.cookies.find((x) => x.name === 'iskra_session' && x.value);
    return c ? `iskra_session=${c.value}` : '';
  };
  const me = async (cookie: string) => (await app.inject({ url: '/api/me', headers: { cookie } })).json();
  const setSignup = (open: boolean, dailyLimit = 10) =>
    app.inject({ method: 'PUT', url: '/api/admin/signup', headers: { cookie: admin }, payload: { open, dailyLimit } });
  const mails = () => smtp.sendMail.mock.calls.map((c) => c[0]);
  const tokenOf = (m: { text: string }) => m.text.match(/https:\/\/app\.example\.com\/set-password#([\w-]{43})/)![1];
  const signup = (email: string, extra = {}) => post('/api/signup', { email, acceptTerms: true, lang: 'pl', ...extra });
  const setPw = (token: string, password: string) => post('/api/account-link/password', { token, password, lang: 'pl' });
  const signupToken = async (email: string) => { smtp.sendMail.mockClear(); await signup(email); return tokenOf(mails()[0]); };
  const resetToken = async (email: string) => {
    smtp.sendMail.mockClear();
    expect((await post('/api/password-reset', { email })).json()).toEqual({ ok: true });
    await vi.waitFor(() => expect(smtp.sendMail).toHaveBeenCalled());
    return tokenOf(mails()[0]);
  };

  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: url, SESSION_SECRET: 'test', APP_PASSWORD: '', PUBLIC_URL: 'https://app.example.com',
      SMTP_HOST: 'smtp.example.com', SMTP_USER: 'login', SMTP_PASSWORD: 'x', SMTP_FROM: 'kontakt@example.com' });
    const db = await import('../src/db.js');
    q = db.query; pool = db.pool;
    ({ config } = await import('../src/config.js'));
    await q('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    await (await import('../src/migrate.js')).migrate();
    await (await import('../src/lib/users.js')).bootstrapAdmin('szef@example.com', 'haslo-szefa');
    app = await (await import('../src/app.js')).buildApp({ logger: false });
    admin = cookieOf(await post('/api/login', { email: 'szef@example.com', password: 'haslo-szefa' }));
  });
  beforeEach(() => { smtp.sendMail.mockReset(); smtp.sendMail.mockResolvedValue({}); });
  afterAll(async () => { await app?.close(); await pool?.end(); });

  it('domyślnie zamknięta; włącza ją tylko administrator i tylko z ustawioną pocztą', async () => {
    expect((await app.inject('/api/auth-options')).json()).toEqual({ signup: false, passwordReset: true, fleet: false });
    expect((await signup('ala@example.com')).statusCode).toBe(403);
    expect(smtp.sendMail).not.toHaveBeenCalled();

    expect((await app.inject({ method: 'PUT', url: '/api/admin/signup', payload: { open: true, dailyLimit: 5 } })).statusCode).toBe(401);
    expect((await setSignup(true, 0)).statusCode).toBe(400);
    config.smtp.host = '';
    expect((await setSignup(true)).statusCode).toBe(409);
    expect((await app.inject('/api/auth-options')).json()).toEqual({ signup: false, passwordReset: false, fleet: false });
    expect((await post('/api/password-reset', { email: 'szef@example.com' })).statusCode).toBe(403);
    config.smtp.host = 'smtp.example.com';
    expect((await setSignup(true)).json()).toEqual({ open: true, dailyLimit: 10, mailConfigured: true, recent: 0 });
    expect((await app.inject('/api/auth-options')).json()).toEqual({ signup: true, passwordReset: true, fleet: false });
  });

  it('konto dla firmy: tylko gdy administrator pozwolił na samodzielną flotę', async () => {
    const { setFleetSettings } = await import('../src/lib/fleet.js');
    const register = async (email: string) => {
      smtp.sendMail.mockClear();
      await signup(email, { fleet: true });
      return (await me(cookieOf(await setPw(tokenOf(mails()[0]), 'moje-haslo-1')))).user.fleet;
    };
    await setFleetSettings({ enabled: true, self_service: false });
    expect(await register('firma1@example.com')).toBe(false);
    await setFleetSettings({ enabled: true, self_service: true });
    expect((await app.inject('/api/auth-options')).json().fleet).toBe(true);
    expect(await register('firma2@example.com')).toBe(true);
    // Administrator zakłada konto firmy od razu z flotą
    for (const fleet of [true, false]) {
      const email = `biuro-${fleet}@example.com`;
      await app.inject({ method: 'POST', url: '/api/admin/users', headers: { cookie: admin }, payload: { email, fleet } });
      expect((await q('SELECT fleet FROM users WHERE email=$1', [email])).rows[0].fleet).toBe(fleet);
    }
    await setFleetSettings({ enabled: false, self_service: false });
    await q(`DELETE FROM users WHERE email LIKE 'firma%' OR email LIKE 'biuro%'`);
  });

  it('mail z linkiem, własne hasło, konto dopiero po kliknięciu, link działa raz', async () => {
    expect((await signup('to-nie-mail')).statusCode).toBe(400);
    expect((await signup('ala@example.com', { acceptTerms: false })).statusCode).toBe(400);
    expect((await signup('Ala@Example.com')).json()).toEqual({ ok: true });
    const [m] = mails();
    expect(m.to.address).toBe('ala@example.com');
    expect(m.from.address).toBe('kontakt@example.com');
    const token = tokenOf(m);
    expect(m.html).toContain(token);
    expect((await q(`SELECT 1 FROM users WHERE email='ala@example.com'`)).rowCount).toBe(0);
    expect(JSON.stringify((await q('SELECT * FROM account_links')).rows)).not.toContain(token);

    // Samo sprawdzenie linku go nie zużywa
    for (let i = 0; i < 2; i++) expect((await post('/api/account-link', { token })).json()).toEqual({ kind: 'signup', email: 'ala@example.com' });
    expect((await setPw(token, 'krotkie')).statusCode).toBe(400);
    const both = await Promise.all([setPw(token, 'haslo-ali-1'), setPw(token, 'haslo-ali-1')]);
    expect(both.map((r) => r.statusCode).sort()).toEqual([200, 410]);
    const u = (await me(cookieOf(both.find((r) => r.statusCode === 200)!))).user;
    expect(u).toMatchObject({ email: 'ala@example.com', isAdmin: false, mustChangePassword: false, locationConsent: null });
    expect((await q(`SELECT terms_accepted_at, email_verified_at, self_signup FROM users WHERE email='ala@example.com'`)).rows[0])
      .toMatchObject({ terms_accepted_at: expect.any(Date), email_verified_at: expect.any(Date), self_signup: true });
    expect((await post('/api/account-link', { token })).statusCode).toBe(410);
    expect((await post('/api/login', { email: 'ala@example.com', password: 'haslo-ali-1' })).statusCode).toBe(200);
  });

  it('adres z kontem: ta sama odpowiedź, a w mailu nie ma linku do hasła', async () => {
    expect((await signup('ala@example.com')).json()).toEqual({ ok: true });
    expect(mails()[0].subject).toBe('Masz już konto w Milevie');
    expect(mails()[0].text).not.toContain('/set-password');
  });

  it('wygasły link i zamknięta rejestracja', async () => {
    const old = await signupToken('stary@example.com');
    await q(`UPDATE account_links SET expires_at = now() - interval '1 minute' WHERE email='stary@example.com'`);
    expect((await setPw(old, 'jakies-haslo')).statusCode).toBe(410);
    await (await import('../src/lib/signup.js')).pruneLinks();
    expect((await q(`SELECT 1 FROM account_links WHERE email='stary@example.com'`)).rowCount).toBe(0);

    const t = await signupToken('ela@example.com');
    await setSignup(false);
    expect((await setPw(t, 'haslo-eli-1')).statusCode).toBe(403);
    await setSignup(true);
    expect((await setPw(t, 'haslo-eli-1')).statusCode).toBe(200);
  });

  it('dzienny limit nowych kont, także przy linkach wysłanych wcześniej', async () => {
    const [a, b] = [await signupToken('a@example.com'), await signupToken('b@example.com')];
    await setSignup(true, 3); // są już konta: ala i ela
    const r = await Promise.all([setPw(a, 'haslo-aaaa'), setPw(b, 'haslo-bbbb')]);
    expect(r.map((x) => x.statusCode).sort()).toEqual([200, 429]);
    expect((await signup('c@example.com')).statusCode).toBe(429);
    await setSignup(true, 10);
  });

  it('limity maili: 3 na odbiorcę, 10 z jednego adresu IP', async () => {
    for (let i = 0; i < 5; i++) expect((await signup('duzo@example.com')).json()).toEqual({ ok: true });
    expect(smtp.sendMail).toHaveBeenCalledTimes(3);
    const codes = [];
    for (let i = 0; i < 11; i++) codes.push((await post('/api/signup', { email: `x${i}@example.com`, acceptTerms: true }, '10.9.9.9')).statusCode);
    expect(codes.slice(0, 10).every((c) => c === 200)).toBe(true);
    expect(codes[10]).toBe(429);
  });

  it('nieudana wysyłka: czytelny błąd, a w logu nie ma adresu ani linku', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    smtp.sendMail.mockRejectedValue(Object.assign(new Error('odmowa ula@example.com'), { code: 'EAUTH', responseCode: 535 }));
    expect((await signup('ula@example.com')).statusCode).toBe(502);
    expect(log.mock.calls.flat().join()).toBe('mail niewysłany: EAUTH (SMTP 535)');
    log.mockRestore();
  });

  it('nowe hasło: stare i inne sesje przestają działać, nieznany adres nic nie zdradza', async () => {
    expect((await post('/api/password-reset', { email: 'nikt@example.com' })).json()).toEqual({ ok: true });
    const oldSession = cookieOf(await post('/api/login', { email: 'ala@example.com', password: 'haslo-ali-1' }));
    const [t1, t2] = [await resetToken('ala@example.com'), await resetToken('ala@example.com')];
    expect(mails().every((m) => m.to.address === 'ala@example.com')).toBe(true);
    const r = await setPw(t2, 'haslo-ali-2');
    expect(r.statusCode).toBe(200);
    expect((await me(cookieOf(r))).loggedIn).toBe(true);
    expect((await me(oldSession)).loggedIn).toBe(false);
    expect((await post('/api/login', { email: 'ala@example.com', password: 'haslo-ali-1' })).statusCode).toBe(401);
    expect((await setPw(t1, 'haslo-ali-3')).statusCode).toBe(410); // wcześniejszy link też już nie działa
    await vi.waitFor(() => expect(mails().at(-1).subject).toBe('Hasło do Milevy zostało zmienione'));
  });

  it('konto od administratora: mail z loginem i linkiem do pierwszego hasła, bez hasła startowego', async () => {
    const adminPost = (path: string, payload: object = {}, cookie = admin) => app.inject({ method: 'POST', url: `/api/admin/users${path}`, headers: { cookie }, payload });
    const made = (await adminPost('', { email: 'Nowa@Example.com' })).json();
    expect(made.canMail).toBe(true);
    const path = `/${made.user.id}/welcome-mail`;
    expect((await adminPost(path, {}, '')).statusCode).toBe(401);
    const plain = cookieOf(await post('/api/login', { email: 'ala@example.com', password: 'haslo-ali-2' }));
    expect((await adminPost(path, {}, plain)).statusCode).toBe(403);
    expect((await adminPost('/999999/welcome-mail')).statusCode).toBe(404);
    expect(smtp.sendMail).not.toHaveBeenCalled();

    expect((await adminPost(path)).json()).toEqual({ ok: true });
    const [m] = mails();
    expect(m.to.address).toBe('nowa@example.com');
    expect(m.text).toContain('Twój login: nowa@example.com');
    expect(m.text + m.html).not.toContain(made.password);
    const hours = (await q(`SELECT extract(epoch FROM expires_at - now()) / 3600 AS h FROM account_links WHERE kind='welcome'`)).rows[0].h;
    expect(Math.round(Number(hours))).toBe(168);
    await adminPost(path, { lang: 'en' });
    expect(mails()[1].subject).toBe('Your Mileva account is ready');

    // „Nowe hasło” kasuje stare linki, a mail można wysłać ponownie, dopóki nikt się nie zalogował
    const reset = (await adminPost(`/${made.user.id}/reset-password`)).json();
    expect(reset.canMail).toBe(true);
    expect((await setPw(tokenOf(m), 'haslo-nowe-1')).statusCode).toBe(410);
    smtp.sendMail.mockRejectedValueOnce(new Error('awaria'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await adminPost(path)).statusCode).toBe(502);
    log.mockRestore();
    smtp.sendMail.mockClear();
    await adminPost(path);
    const token = tokenOf(mails()[0]);
    expect((await post('/api/account-link', { token })).json()).toEqual({ kind: 'welcome', email: 'nowa@example.com' });
    const r = await setPw(token, 'haslo-nowe-1');
    expect((await me(cookieOf(r))).user).toMatchObject({ email: 'nowa@example.com', mustChangePassword: false });
    expect((await post('/api/login', { email: 'nowa@example.com', password: reset.password })).statusCode).toBe(401);
    expect((await setPw(token, 'haslo-nowe-2')).statusCode).toBe(410);
    expect(smtp.sendMail).toHaveBeenCalledTimes(1); // bez maila „hasło zostało zmienione”

    // Po pierwszym logowaniu mail powitalny już nie pasuje
    expect((await adminPost(path)).statusCode).toBe(409);
    expect((await adminPost(`/${made.user.id}/reset-password`)).json().canMail).toBe(false);
  });

  it('zablokowane konto nie odzyska hasła, a 2FA nie da się ominąć', async () => {
    const t = await resetToken('ela@example.com');
    await q(`UPDATE users SET disabled=true WHERE email='ela@example.com'`);
    expect((await setPw(t, 'haslo-eli-2')).statusCode).toBe(410);
    smtp.sendMail.mockClear();
    await (await import('../src/lib/signup.js')).requestReset('ela@example.com', 'pl');
    expect(smtp.sendMail).not.toHaveBeenCalled();

    const s = cookieOf(await post('/api/login', { email: 'ala@example.com', password: 'haslo-ali-2' }));
    const auth = (path: string, payload: object) => app.inject({ method: 'POST', url: path, headers: { cookie: s }, payload });
    const { secret } = (await auth('/api/account/2fa/setup', { current: 'haslo-ali-2' })).json();
    expect((await auth('/api/account/2fa/enable', { code: hotp(secret, currentStep()) })).statusCode).toBe(200);
    const r = await setPw(await resetToken('ala@example.com'), 'haslo-ali-4');
    expect(r.json()).toEqual({ ok: false, twoFactor: true });
    expect(cookieOf(r)).toBe('');
    const pending = r.cookies.filter((c) => c.value).map((c) => `${c.name}=${c.value}`).join('; ');
    expect((await me(pending)).loggedIn).toBe(false);
    const code = await app.inject({ method: 'POST', url: '/api/login/2fa', headers: { cookie: pending }, payload: { code: hotp(secret, currentStep() + 1) } });
    expect(code.statusCode).toBe(200);
  });

  it('nowe hasło z maila unieważnia klucze API tylko tego konta, a zmiana w Ustawieniach nie', async () => {
    const { createUser } = await import('../src/lib/users.js');
    const { createKey } = await import('../src/lib/apiKeys.js');
    const [iga, jan] = [await createUser({ email: 'iga@example.com', password: 'haslo-igi-1' }), await createUser({ email: 'jan@example.com', password: 'haslo-jana-1' })];
    const key = async (id: number) => (await createKey(id, { name: 'test', scopes: ['vehicles:read'], expiresDays: null })).key;
    const [kIga, kJan] = [await key(iga.id), await key(jan.id)];
    const use = async (k: string) => (await app.inject({ url: '/api/v1/me', headers: { authorization: `Bearer ${k}` } })).statusCode;
    const cookie = cookieOf(await post('/api/login', { email: 'iga@example.com', password: 'haslo-igi-1' }));
    expect((await app.inject({ method: 'POST', url: '/api/account/password', headers: { cookie }, payload: { current: 'haslo-igi-1', password: 'haslo-igi-2' } })).statusCode).toBe(200);
    expect(await use(kIga)).toBe(200);
    expect((await setPw(await resetToken('iga@example.com'), 'haslo-igi-3')).statusCode).toBe(200);
    expect([await use(kIga), await use(kJan)]).toEqual([401, 200]);
  });
});
