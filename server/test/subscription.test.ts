/** Abonament: cennik, kupony, płatność Przelewy24 i „opłacone do dnia” na prawdziwej bazie (TEST_DATABASE_URL, czyści ją). Przelewy24 i poczta są podstawione. */
import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const url = process.env.TEST_DATABASE_URL;
process.env.DATABASE_URL ??= url ?? 'postgres://nikt@127.0.0.1:1/brak';
process.env.SESSION_SECRET ??= 'test';
const smtp = vi.hoisted(() => ({ sendMail: vi.fn() }));
vi.mock('nodemailer', () => ({ default: { createTransport: () => smtp } }));

const { discounted, fleetNet, listPrice, parseAccount, withVat } = await import('../src/lib/subscription.js');
const { validNip } = await import('../src/lib/orders.js');
const { trialMail } = await import('../src/lib/mail.js');

describe('cennik', () => {
  it('19,90 zł za pierwsze auto, 18,99 zł za auta 2–5, 17,99 zł od szóstego', () => {
    expect([0, 1, 2, 5, 6, 7].map(listPrice)).toEqual([0, 1990, 3889, 9586, 11385, 13184]);
  });
  it('firmy: 29,90 zł netto za auto do 3 aut, 26,90 zł netto za każde przy 4–10, 24,90 zł od 11', () => {
    expect([0, 1, 2, 3, 4, 10, 11].map(fleetNet)).toEqual([0, 2990, 5980, 8970, 10760, 26900, 27390]);
    expect([1, 3, 10].map((n) => withVat(fleetNet(n)))).toEqual([3678, 11033, 33087]);
  });
  it('rabat od sumy, zaokrąglony do grosza', () => {
    expect(discounted(3889, 20)).toBe(3111);
    expect(discounted(1990, 20)).toBe(1592);
  });
  it('numer konta z sumą kontrolną', () => {
    expect(parseAccount('PL32 1020 1234 0000 0000 0000 0042')).toBe('32102012340000000000000042');
    expect(parseAccount('32102012340000000000000024')).toBeNull();
    expect(parseAccount('123')).toBeNull();
  });
  it('NIP z cyfrą kontrolną', () => {
    expect(validNip('5532588947')).toBe(true);
    expect(validNip('5532588948')).toBe(false);
    expect(validNip('553-258')).toBe(false);
  });
  it('przypomnienie o końcu próby z ceną prowadzi do abonamentu', () => {
    const m = trialMail('pl', 1, '2027-01-29', 'pause', 'https://app.example.com', 3889);
    expect(m.text).toContain('38,89 zł za wszystkie Twoje auta');
    expect(m.text).toContain('https://app.example.com/subscription');
    expect(trialMail('en', 3, '2027-01-29', 'pause', 'https://app.example.com', 1990).text).toContain('PLN 19.90');
  });
});

describe.skipIf(!url)('abonament', () => {
  const CRC = 'crc-test';
  let p24: Server;
  let app: Awaited<ReturnType<typeof import('../src/app.js')['buildApp']>>;
  let db: typeof import('../src/db.js');
  let config: typeof import('../src/config.js')['config'];
  let orders: typeof import('../src/lib/orders.js');
  let trial: typeof import('../src/lib/trial.js');
  let ala = 0, ola = 0, cAla = '', cOla = '', admin = '';
  let registerOk = true, verifyOk = true;
  const requests: { method: string; url: string; auth?: string; body: any }[] = [];
  const sha = (o: object) => createHash('sha384').update(JSON.stringify(o)).digest('hex');
  const call = (cookie: string, u: string, method = 'GET', payload?: object) => app.inject({ method: method as 'GET', url: u, headers: { cookie }, payload });
  const sub = async (c = cAla) => (await call(c, '/api/subscription')).json();
  const plus = async (n: string) => (await db.query(`SELECT ((now() AT TIME ZONE 'Europe/Warsaw')::date + $1::interval)::date::text AS d`, [n])).rows[0].d;
  const set = (id: number, trialDays: number, paid: number | null = null) => db.query(
    `UPDATE users SET trial_last_day=(now() AT TIME ZONE 'Europe/Warsaw')::date + $2::int, paid_until=(now() AT TIME ZONE 'Europe/Warsaw')::date + $3::int WHERE id=$1`, [id, trialDays, paid]);
  const order = async (amount: number, c = cAla, extra = {}) => call(c, '/api/subscription/order', 'POST', { amount, acceptTerms: true, startNow: true, lang: 'pl', ...extra });
  const notice = (over: Record<string, unknown> = {}) => {
    const b = requests.filter((r) => r.url === '/api/v1/transaction/register').at(-1)!.body;
    const n = { merchantId: 1234, posId: 1234, sessionId: b.sessionId, amount: b.amount, originAmount: b.amount, currency: 'PLN', orderId: 777, methodId: 154, statement: 'p24-Płatność/1', ...over };
    return { ...n, sign: sha({ ...n, crc: CRC }) };
  };
  const notify = (payload: object) => app.inject({ method: 'POST', url: '/api/p24/status', payload });

  beforeAll(async () => {
    p24 = createServer((req, res) => {
      let raw = '';
      req.on('data', (d) => { raw += d; });
      req.on('end', () => {
        requests.push({ method: req.method!, url: req.url!, auth: req.headers.authorization, body: JSON.parse(raw) });
        res.setHeader('content-type', 'application/json');
        const ok = req.url!.endsWith('/register') ? registerOk : verifyOk;
        if (!ok) { res.statusCode = 400; return res.end(JSON.stringify({ error: 'zły podpis', code: 400 })); }
        res.end(JSON.stringify({ data: req.url!.endsWith('/register') ? { token: 'TOKEN' } : { status: 'success' }, responseCode: 0 }));
      });
    });
    await new Promise<void>((r) => p24.listen(0, '127.0.0.1', r));
    ({ config } = await import('../src/config.js'));
    Object.assign(config, { publicUrl: 'https://app.example.com' });
    Object.assign(config.smtp, { host: 'smtp.example.com', user: 'login', password: 'x', from: 'kontakt@example.com' });
    Object.assign(config.p24, { merchantId: 1234, posId: 0, crc: CRC, apiKey: 'klucz', test: false, url: `http://127.0.0.1:${(p24.address() as AddressInfo).port}` });
    db = await import('../src/db.js');
    await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    await (await import('../src/migrate.js')).migrate();
    orders = await import('../src/lib/orders.js');
    trial = await import('../src/lib/trial.js');
    app = await (await import('../src/app.js')).buildApp({ logger: false });
    const { createUser } = await import('../src/lib/users.js');
    const mk = async (email: string, isAdmin = false) => {
      const { id } = await createUser({ email, password: 'dlugie-haslo-123', isAdmin });
      const r = await app.inject({ method: 'POST', url: '/api/login', payload: { email, password: 'dlugie-haslo-123' } });
      return { id, cookie: `iskra_session=${r.cookies.find((x) => x.name === 'iskra_session')!.value}` };
    };
    ({ id: ala, cookie: cAla } = await mk('ala@example.com'));
    ({ id: ola, cookie: cOla } = await mk('ola@example.com'));
    admin = (await mk('szef@example.com', true)).cookie;
    await db.query(`INSERT INTO vehicles (vin, user_id) VALUES ('VINALA1',$1),('VINALA2',$1),('VINOLA1',$2)`, [ala, ola]);
  });
  beforeEach(() => { smtp.sendMail.mockReset(); smtp.sendMail.mockResolvedValue({}); requests.length = 0; registerOk = true; verifyOk = true; });
  afterAll(async () => { await app?.close(); await db?.pool.end(); p24?.close(); });

  it('domyślnie wyłączony; włącza go tylko administrator', async () => {
    await set(ala, -1);
    expect(await sub()).toMatchObject({ available: false, methods: [], status: 'none' });
    expect((await order(3889)).statusCode).toBe(409);
    expect((await call(cAla, '/api/admin/billing', 'PUT', { open: true })).statusCode).toBe(403);
    expect((await call(admin, '/api/admin/billing', 'PUT', { open: true })).json()).toEqual({ open: true, configured: true, test: false, account: '' });
    expect(await sub()).toMatchObject({ available: true, methods: ['p24'], quote: { cars: 2, listGrosz: 3889, amountGrosz: 3889, coupon: null } });
  });

  it('w trybie testowym płaci tylko administrator, więc nikt nie dostanie dostępu za darmo', async () => {
    config.p24.test = true;
    expect(await sub()).toMatchObject({ available: true, methods: [] });
    expect((await order(3889)).statusCode).toBe(409);
    expect(await sub(admin)).toMatchObject({ available: true, methods: ['p24'], test: true });
    config.p24.test = false;
    expect(await sub(admin)).toMatchObject({ available: false, methods: [] });
  });

  it('zamówienie: zgody, zgodna kwota, NIP i podpis rejestracji', async () => {
    expect((await order(3889, cAla, { startNow: false })).statusCode).toBe(400);
    expect((await order(1990)).statusCode).toBe(409);
    expect((await order(3889, cAla, { invoice: { nip: '123', name: 'X', address: 'Y' } })).json().error).toBe('Podaj poprawny NIP');
    expect(requests).toHaveLength(0);
    const r = await order(3889, cAla, { invoice: { nip: 'PL 553-258-89-47', name: 'Firma', address: 'Ulica 1' } });
    expect(r.json().url).toBe(`${config.p24.url}/trnRequest/TOKEN`);
    const { body, auth } = requests[0];
    expect(auth).toBe(`Basic ${Buffer.from('1234:klucz').toString('base64')}`);
    expect(body).toMatchObject({ amount: 3889, currency: 'PLN', email: 'ala@example.com', urlStatus: 'https://app.example.com/api/p24/status', urlReturn: `https://app.example.com/subscription?order=${r.json().id}` });
    expect(body.sign).toBe(sha({ sessionId: body.sessionId, merchantId: 1234, amount: 3889, currency: 'PLN', crc: CRC }));
    registerOk = false;
    expect((await order(3889)).statusCode).toBe(502);
  });

  it('wpłata: dopiero po poprawnym podpisie i potwierdzeniu, tylko raz; wznawia wstrzymane konto', async () => {
    await trial.markPauses();
    expect((await call(cAla, '/api/me')).json().trial.paused).toBe(true);
    const { id } = (await order(3889)).json();
    expect((await notify({ ...notice(), amount: 1 })).statusCode).toBe(400);
    expect((await notify({ ...notice(), sign: 'x' })).statusCode).toBe(400);
    expect((await notify({})).statusCode).toBe(400);
    expect((await notify(notice({ amount: 100 }))).statusCode).toBe(400);
    expect((await notify(notice({ sessionId: 'obce' }))).statusCode).toBe(404);
    verifyOk = false;
    expect((await notify(notice())).statusCode).toBe(502);
    expect((await sub()).status).toBe('none');
    verifyOk = true;
    const both = await Promise.all([notify(notice()), notify(notice())]);
    expect(both.map((r) => r.statusCode)).toEqual([200, 200]);
    expect((await notify(notice())).statusCode).toBe(200);
    const verify = requests.filter((r) => r.url.endsWith('/verify')).at(-1)!;
    expect(verify.method).toBe('PUT');
    expect(verify.body.sign).toBe(sha({ sessionId: verify.body.sessionId, orderId: 777, amount: 3889, currency: 'PLN', crc: CRC }));
    const end = (await db.query(`SELECT (((now() AT TIME ZONE 'Europe/Warsaw')::date + interval '1 month')::date - 1)::text AS d`)).rows[0].d;
    const s = await sub();
    expect(s).toMatchObject({ status: 'active', paidUntil: end });
    expect(s.orders).toHaveLength(1);
    expect((await call(cAla, `/api/subscription/orders/${id}`)).json()).toMatchObject({ status: 'paid', from: await plus('0 days'), to: end });
    expect((await call(cOla, `/api/subscription/orders/${id}`)).statusCode).toBe(404);
    await vi.waitFor(async () => expect((await call(cAla, '/api/me')).json().trial.paused).toBe(false));
    await vi.waitFor(() => expect(smtp.sendMail).toHaveBeenCalledTimes(1));
    expect(smtp.sendMail.mock.calls[0][0].text).toContain('38,89 zł');
  });

  it('kolejny miesiąc zaczyna się po opłaconym albo po okresie próbnym; dalej naprzód nie sprzedajemy', async () => {
    await set(ala, -5, 3);
    expect((await sub()).quote).toMatchObject({ from: await plus('4 days'), tooEarly: false });
    await set(ala, 9);
    expect((await sub()).quote.from).toBe(await plus('10 days'));
    await set(ala, -5, 41);
    expect((await order(3889)).statusCode).toBe(409);
  });

  const coupon = (o: object) => call(admin, '/api/admin/coupons', 'POST', { months: 3, validTo: '2099-01-01', maxUses: 10, ...o });
  const redeem = (code: string, c = cAla) => call(c, '/api/subscription/coupon', 'POST', { code });

  it('kupon procentowy: jeden na konto, tańsze tylko opłacone miesiące', async () => {
    await set(ala, -1);
    expect((await coupon({ code: 'źle', kind: 'percent', percent: 20 })).statusCode).toBe(400);
    expect((await coupon({ code: 'KLUB20', kind: 'percent' })).statusCode).toBe(400);
    expect((await coupon({ code: 'klub20', kind: 'percent', percent: 20, months: 1 })).statusCode).toBe(200);
    expect((await coupon({ code: 'KLUB20', kind: 'percent', percent: 20 })).statusCode).toBe(409);
    await coupon({ code: 'STARY', kind: 'percent', percent: 20, validTo: '2026-01-01' });
    expect((await redeem('STARY')).statusCode).toBe(404);
    expect((await redeem('NIEMA')).statusCode).toBe(404);
    expect((await redeem(' klub20 ')).json().quote).toMatchObject({ listGrosz: 3889, amountGrosz: 3111, coupon: { code: 'KLUB20', monthsLeft: 1 } });
    expect((await redeem('KLUB20')).json().error).toBe('Na tym koncie wykorzystano już kupon');
    await order(3111);
    expect((await notify(notice({ orderId: 778 }))).statusCode).toBe(200);
    expect((await sub()).quote).toMatchObject({ amountGrosz: 3889, coupon: { monthsLeft: 0 } });
  });

  it('darmowe miesiące: od razu, raz na auto, z limitem użyć', async () => {
    await set(ola, 5);
    await coupon({ code: 'TWORCA', kind: 'free', months: 1, maxUses: 1 });
    await db.query(`INSERT INTO coupon_free_cars (vin, user_id) VALUES ('VINOLA1', $1)`, [ala]);
    expect((await redeem('TWORCA', cOla)).statusCode).toBe(409);
    expect((await sub(cOla)).quote.coupon).toBeNull(); // nieudana próba nie zużywa kuponu
    await db.query('DELETE FROM coupon_free_cars');
    const r = (await redeem('TWORCA', cOla)).json();
    expect(r).toMatchObject({ status: 'active' });
    expect(r.paidUntil).toBe((await db.query(`SELECT ((trial_last_day + 1 + interval '1 month')::date - 1)::text AS d FROM users WHERE id=$1`, [ola])).rows[0].d);
    await db.query('DELETE FROM coupon_uses WHERE user_id=$1', [ola]);
    expect((await redeem('TWORCA', cOla)).json().error).toBe('Ten kod został już wykorzystany');
  });

  it('przelew: dostępny po wpisaniu konta, 3 dni zapasu raz, dostęp po oznaczeniu wpłaty przez administratora', async () => {
    const account = '32102012340000000000000042';
    await db.query('UPDATE users SET grace_until=NULL, trial_exempt=false WHERE id=$1', [ola]);
    await set(ola, -1);
    await trial.refreshPauses();
    const pay = () => order(1990, cOla, { method: 'transfer' });
    expect((await pay()).statusCode).toBe(409);
    expect((await call(admin, '/api/admin/billing', 'PUT', { account: '32102012340000000000000043' })).statusCode).toBe(400);
    expect((await call(admin, '/api/admin/billing', 'PUT', { account: '32 1020 1234 0000 0000 0000 0042' })).json()).toMatchObject({ open: true, account });
    config.p24.test = true; // zanim ruszy Przelewy24, przelew jest jedyną metodą
    expect(await sub(cOla)).toMatchObject({ methods: ['transfer'], pending: null });
    const { id, url: to } = (await pay()).json();
    expect(to).toBeNull();
    expect(requests).toHaveLength(0);
    expect(await sub(cOla)).toMatchObject({ status: 'none', graceUntil: await plus('3 days'),
      pending: { id, account: '32 1020 1234 0000 0000 0000 0042', title: `Mileva zamówienie ${id}`, amountGrosz: 1990, recipient: 'DDK Services Sp. z o.o.' } });
    expect(smtp.sendMail.mock.calls[0][0].text).toContain('32 1020 1234 0000 0000 0000 0042');
    await vi.waitFor(async () => expect((await call(cOla, '/api/me')).json().trial.paused).toBe(false));
    expect((await pay()).statusCode).toBe(409);

    // Anulowanie i nowe zamówienie nie dają kolejnych dni zapasu
    await db.query(`UPDATE users SET grace_until = grace_until - 4 WHERE id=$1`, [ola]);
    expect((await call(cAla, `/api/subscription/orders/${id}/cancel`, 'POST')).statusCode).toBe(404);
    expect((await call(cOla, `/api/subscription/orders/${id}/cancel`, 'POST')).statusCode).toBe(200);
    // Pięć zamówień wysłanych naraz: powstaje jedno
    const burst = await Promise.all(Array.from({ length: 5 }, pay));
    expect(burst.map((r) => r.statusCode).sort()).toEqual([200, 409, 409, 409, 409]);
    const second = burst.find((r) => r.statusCode === 200)!.json().id;
    await trial.refreshPauses();
    expect(await sub(cOla)).toMatchObject({ graceUntil: null, pending: { id: second } });
    expect((await call(cOla, '/api/me')).json().trial.paused).toBe(true);

    expect((await call(cOla, `/api/admin/orders/${second}/paid`, 'POST')).statusCode).toBe(403);
    const list = (await call(admin, `/api/admin/orders/${second}/paid`, 'POST')).json();
    expect(list.find((o: { id: number }) => o.id === second)).toMatchObject({ status: 'paid', method: 'transfer', from: await plus('0 days') });
    expect((await call(admin, `/api/admin/orders/${second}/paid`, 'POST')).statusCode).toBe(409);
    expect(await sub(cOla)).toMatchObject({ status: 'active', pending: null });
    // Następne zamówienie, złożone przed końcem: zapas liczy się od końca opłaconego okresu
    await set(ola, -40, 2);
    const third = (await pay()).json().id;
    expect((await db.query('SELECT grace_until::text AS d FROM users WHERE id=$1', [ola])).rows[0].d).toBe(await plus('5 days'));
    expect((await sub(cOla)).graceUntil).toBeNull();
    // Przelew bywa w drodze, gdy klient anuluje: administrator nadal może go przyjąć
    await call(cOla, `/api/subscription/orders/${third}/cancel`, 'POST');
    expect((await call(admin, `/api/admin/orders/${third}/paid`, 'POST')).statusCode).toBe(200);
    await db.query('DELETE FROM orders WHERE user_id=$1', [ola]);
    await call(admin, '/api/admin/billing', 'PUT', { account: '' });
    config.p24.test = false;
    expect((await sub(cOla)).methods).toEqual(['p24']);
  });

  it('cennik dla firm: tylko konto z flotą przy włączonym przełączniku, zawsze z danymi do faktury', async () => {
    await set(ala, -1);
    await db.query('UPDATE users SET fleet=true WHERE id=$1', [ala]);
    expect((await sub()).quote).toMatchObject({ amountGrosz: 3889, netGrosz: null });
    await call(admin, '/api/admin/fleet', 'PUT', { enabled: true });
    expect(await sub()).toMatchObject({ tiers: [{ from: 1, grosz: 2990 }, { from: 4, grosz: 2690 }, { from: 11, grosz: 2490 }], quote: { netGrosz: 5980, listGrosz: 7355, amountGrosz: 7355 } });
    expect((await sub(cOla)).quote).toMatchObject({ amountGrosz: 1990, netGrosz: null });
    expect((await order(7355)).json().error).toBe('Podaj dane firmy do faktury');
    expect((await order(7355, cAla, { invoice: { nip: '5532588947', name: 'Firma', address: 'Ulica 1' } })).statusCode).toBe(200);
    expect(requests.at(-1)!.body.amount).toBe(7355);
    // Rabat od kwoty netto, VAT od kwoty po rabacie
    await db.query('UPDATE coupon_uses SET months_left=1 WHERE user_id=$1', [ala]);
    expect((await sub()).quote).toMatchObject({ netGrosz: 4784, listGrosz: 7355, amountGrosz: 5884 });
    await db.query('UPDATE coupon_uses SET months_left=0 WHERE user_id=$1', [ala]);
    await call(admin, '/api/admin/fleet', 'PUT', { enabled: false });
    await db.query('UPDATE users SET fleet=false WHERE id=$1', [ala]);
    await db.query(`DELETE FROM orders WHERE user_id=$1 AND status='new' AND amount_grosz=7355`, [ala]);
  });

  it('przypomnienia przed końcem opłaconego okresu; maile o końcu próby nie idą do osób, które zapłaciły', async () => {
    await db.query('UPDATE users SET trial_mail1_for=NULL, trial_mail3_for=NULL');
    await db.query(`UPDATE users SET trial_last_day='2027-02-01', paid_until='2027-02-10' WHERE id=$1`, [ala]);
    await db.query(`UPDATE users SET trial_last_day='2027-01-01', paid_until=NULL WHERE id=$1`, [ola]);
    expect(await trial.sendTrialMails(new Date('2027-01-31T12:00:00+01:00'))).toBe(0);
    expect(await orders.sendPaidMails(new Date('2027-02-06T12:00:00+01:00'))).toBe(0);
    expect(await orders.sendPaidMails(new Date('2027-02-07T12:00:00+01:00'))).toBe(1);
    expect(await orders.sendPaidMails(new Date('2027-02-08T12:00:00+01:00'))).toBe(0);
    expect(await orders.sendPaidMails(new Date('2027-02-09T12:00:00+01:00'))).toBe(1);
    expect(smtp.sendMail.mock.calls.map((c) => c[0].subject)).toEqual(['Twój dostęp do Milevy kończy się za 3 dni', 'Jutro kończy się Twój opłacony dostęp do Milevy']);
  });

  it('po końcu opłaconego okresu dane się wstrzymują', async () => {
    await set(ala, -40, -1);
    await trial.refreshPauses();
    expect((await call(cAla, '/api/me')).json()).toMatchObject({ trial: { paused: true }, subscription: { status: 'expired', available: true } });
    await expect((await import('../src/lib/pause.js')).assertNotPaused(ala)).rejects.toThrow('Opłacony dostęp się skończył');
    await set(ala, -40, 0);
    await trial.refreshPauses();
    expect((await call(cAla, '/api/me')).json()).toMatchObject({ trial: { paused: false }, subscription: { status: 'active', daysLeft: 0 } });
  });

  it('zwrot skraca dostęp raz; po usunięciu konta zostają tylko opłacone zamówienia', async () => {
    const list = (await call(admin, '/api/admin/orders')).json();
    expect(list).toHaveLength(2);
    await set(ala, -40, 60);
    const o = list[0];
    expect((await call(admin, `/api/admin/orders/${o.id}/refunded`, 'POST')).statusCode).toBe(200);
    expect((await call(admin, `/api/admin/orders/${o.id}/refunded`, 'POST')).statusCode).toBe(409);
    expect((await sub()).daysLeft).toBe(60 - ((Date.parse(o.to) - Date.parse(o.from)) / 86_400_000 + 1));
    const dump = (await call(cAla, '/api/account/export')).json();
    expect(dump.orders.length).toBeGreaterThan(2);
    expect(dump.coupon).toMatchObject([{ code: 'KLUB20' }]);
    // Nieopłacone zamówienie znika z kontem, więc spóźnionej wpłaty nie potwierdzamy i Przelewy24 jej nam nie zaliczy
    await set(ala, -1);
    await order(3889);
    const late = notice({ orderId: 779 });
    await (await import('../src/lib/users.js')).deleteUser(ala);
    expect((await db.query('SELECT status, user_id FROM orders ORDER BY id')).rows).toEqual([{ status: 'paid', user_id: null }, { status: 'refunded', user_id: null }]);
    expect((await notify(late)).statusCode).toBe(404);
  });
});
