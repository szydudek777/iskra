import { randomUUID } from 'node:crypto';
import { config } from '../config.js';
import { query } from '../db.js';
import { HttpError } from './access.js';
import { COMPANY_NAME, COMPANY_ADDRESS, mailConfigured, orderMail, paidMail, transferMail, trySendMail, type MailLang } from './mail.js';
import { readNotification, registerPayment, verifyPayment } from './p24.js';
import { extendAccess, getQuote, getSubscription, getTransferAccount, inTx, salesOpen, startGrace, type PayMethod } from './subscription.js';
import { refreshPauses } from './trial.js';
import { validEmail, type User } from './users.js';

/** Zamówienia abonamentu: założenie, płatność w Przelewy24 albo przelewem na konto firmy, zwrot i przypomnienia o końcu opłaconego okresu. */

export interface Invoice { nip: string; name: string; address: string }

export function validNip(nip: string): boolean {
  if (!/^\d{10}$/.test(nip)) return false;
  const sum = [6, 5, 7, 2, 3, 4, 5, 6, 7].reduce((s, w, i) => s + w * Number(nip[i]), 0);
  return sum % 11 === Number(nip[9]);
}

/** Tytuł przelewu, po którym administrator rozpoznaje zamówienie. */
const transferTitle = (id: number, lang: MailLang) => (lang === 'en' ? `Mileva order ${id}` : `Mileva zamówienie ${id}`);
export const transferDetails = (o: { id: number; amountGrosz: number; account: string }, lang: MailLang) =>
  ({ recipient: COMPANY_NAME, address: COMPANY_ADDRESS, account: o.account.replace(/^(..)|(....)/g, '$& ').trim(), title: transferTitle(o.id, lang), amountGrosz: o.amountGrosz });

/** Zamówienie czekające na przelew (najwyżej jedno na konto). */
export async function pendingTransfer(userId: number, lang: MailLang) {
  const o = (await query<{ id: number; amountGrosz: number; account: string }>(
    `SELECT id, amount_grosz AS "amountGrosz", transfer_account AS account FROM orders WHERE user_id=$1 AND method='transfer' AND status='new' ORDER BY id DESC LIMIT 1`, [userId])).rows[0];
  return o ? { id: o.id, ...transferDetails(o, lang) } : null;
}

export const cancelTransfer = async (userId: number, id: number) =>
  !!(await query(`UPDATE orders SET status='cancelled' WHERE id=$1 AND user_id=$2 AND method='transfer' AND status='new'`, [id, userId])).rowCount;

/** Zakłada zamówienie i zwraca adres płatności (url = null przy przelewie: dane pokazuje ekran i mail). amount = kwota, którą klient widział na ekranie. */
export async function createOrder(user: User, input: { amount: number; method: PayMethod; invoice: Invoice | null; lang: MailLang }, now = new Date()): Promise<{ id: number; url: string | null }> {
  const s = await getSubscription(user, now);
  if (!s.methods.includes(input.method)) throw new HttpError(409, 'Płatności nie są jeszcze dostępne');
  if (!validEmail(user.email)) throw new HttpError(409, 'Najpierw ustaw w Ustawieniach swój adres e-mail');
  const q = await getQuote(user.id, now);
  if (!q.cars) throw new HttpError(409, 'Najpierw połącz konto Tesli i dodaj auto');
  if (q.tooEarly) throw new HttpError(409, 'Kolejny miesiąc jest już opłacony');
  if (q.netGrosz !== null && !input.invoice) throw new HttpError(400, 'Podaj dane firmy do faktury');
  if (q.amountGrosz !== input.amount) throw new HttpError(409, 'Cena się zmieniła. Odśwież stronę i sprawdź kwotę.');
  const account = input.method === 'transfer' ? await getTransferAccount() : null;
  const sessionId = `mileva-${randomUUID()}`;
  const withCoupon = q.amountGrosz < q.listGrosz;
  const id = await inTx(async (c) => {
    // Zamówienia jednego konta po kolei: wysłane naraz nie założą kilku czekających na przelew
    await c.query('SELECT 1 FROM users WHERE id=$1 FOR UPDATE', [user.id]);
    if ((await c.query(`SELECT 1 FROM orders WHERE user_id=$1 AND method='transfer' AND status='new'`, [user.id])).rowCount) throw new HttpError(409, 'Masz już zamówienie, które czeka na przelew');
    return (await c.query<{ id: number }>(
      `INSERT INTO orders (user_id, session_id, method, transfer_account, test, email, cars, list_grosz, amount_grosz, coupon_id, invoice_nip, invoice_name, invoice_address)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
      [user.id, sessionId, input.method, account, input.method === 'p24' && config.p24.test, user.email, q.cars, q.listGrosz, q.amountGrosz, withCoupon ? q.coupon!.id : null,
        input.invoice?.nip ?? null, input.invoice?.name ?? null, input.invoice?.address ?? null])).rows[0].id;
  });
  if (account) {
    await startGrace(user.id, now);
    refreshPauses().catch((e) => console.error('płatność: wznowienie', e));
    if (mailConfigured()) void trySendMail(user.email, transferMail(input.lang, id, transferDetails({ id, amountGrosz: q.amountGrosz, account }, input.lang), config.publicUrl));
    return { id, url: null };
  }
  try {
    const url = await registerPayment({
      sessionId, amount: q.amountGrosz, email: user.email, lang: input.lang,
      description: input.lang === 'en' ? `Mileva, 1 month, order ${id}` : `Mileva, 1 miesiąc, zamówienie ${id}`,
      urlReturn: `${config.publicUrl}/subscription?order=${id}`, urlStatus: `${config.publicUrl}/api/p24/status`,
    });
    return { id, url };
  } catch (e) {
    console.error('płatność:', (e as Error).message);
    await query(`UPDATE orders SET status='failed' WHERE id=$1 AND status='new'`, [id]);
    throw new HttpError(502, 'Nie udało się połączyć z Przelewy24. Spróbuj ponownie za chwilę.');
  }
}

/**
 * Powiadomienie o wpłacie. Zwraca kod HTTP: przy innym niż 200 Przelewy24 ponawia je przez kilka godzin.
 * To samo powiadomienie może przyjść kilka razy, ale dostęp przedłużamy raz.
 */
export async function handleNotification(body: unknown, now = new Date()): Promise<number> {
  const n = readNotification(body);
  if (!n) return 400;
  const o = (await query<{ id: number; status: string; amount_grosz: number }>(
    `SELECT id, status, amount_grosz FROM orders WHERE session_id=$1 AND test=$2 AND method='p24'`, [n.sessionId, config.p24.test])).rows[0];
  if (!o) return 404;
  if (o.status === 'paid' || o.status === 'refunded') return 200;
  if (n.amount !== o.amount_grosz || n.currency !== 'PLN') {
    console.error(`płatność: zamówienie ${o.id}, zła kwota ${n.amount} ${n.currency}`);
    return 400;
  }
  try { await verifyPayment(n); } catch (e) {
    console.error(`płatność: zamówienie ${o.id}:`, (e as Error).message);
    return 502;
  }
  await completeOrder(o.id, n.orderId, now);
  return 200;
}

/** Wpłata dotarła: zapisuje ją, przedłuża dostęp i wysyła potwierdzenie. false = zamówienie było już opłacone. */
async function completeOrder(id: number, p24OrderId: number | null, now: Date): Promise<boolean> {
  const paid = await inTx(async (c) => {
    const r = (await c.query(`SELECT user_id, coupon_id, status, amount_grosz FROM orders WHERE id=$1 FOR UPDATE`, [id])).rows[0];
    if (r.status === 'paid' || r.status === 'refunded') return null;
    // Konto usunięte w trakcie płatności: wpłatę zapisujemy, a administrator zwraca ją w panelu Przelewy24
    const period = r.user_id ? await extendAccess(c, r.user_id, 1, now) : null;
    await c.query(`UPDATE orders SET status='paid', paid_at=$2, p24_order_id=$3, period_from=$4, period_to=$5 WHERE id=$1`,
      [id, now, p24OrderId, period?.from ?? null, period?.to ?? null]);
    if (r.user_id && r.coupon_id) await c.query('UPDATE coupon_uses SET months_left = greatest(months_left - 1, 0) WHERE user_id=$1 AND coupon_id=$2', [r.user_id, r.coupon_id]);
    return { userId: r.user_id as number | null, grosz: r.amount_grosz as number, period };
  });
  if (!paid) return false;
  if (!paid.period) { console.error(`płatność: zamówienie ${id} opłacone po usunięciu konta, do zwrotu`); return true; }
  // Pieniądze i dostęp są już zapisane: wznowienie danych i mail nie mogą zepsuć odpowiedzi dla Przelewy24
  refreshPauses().catch((e) => console.error('płatność: wznowienie', e));
  const u = (await query<{ email: string; lang: MailLang | null }>('SELECT email, lang FROM users WHERE id=$1', [paid.userId])).rows[0];
  if (u && mailConfigured()) void trySendMail(u.email, orderMail(u.lang === 'en' ? 'en' : 'pl', { id, grosz: paid.grosz, ...paid.period }, config.publicUrl));
  return true;
}

/** Administrator zobaczył przelew na koncie firmy. Anulowane też można opłacić: przelew mógł już być w drodze. */
export async function markTransferPaid(id: number, now = new Date()): Promise<boolean> {
  const ok = (await query(`SELECT 1 FROM orders WHERE id=$1 AND method='transfer' AND status IN ('new','cancelled')`, [id])).rowCount;
  return !!ok && completeOrder(id, null, now);
}

/** Zwrot zrobiony w panelu Przelewy24 albo przelewem: oznaczamy zamówienie i skracamy opłacony dostęp o jego okres. */
export async function markRefunded(id: number): Promise<boolean> {
  const done = await inTx(async (c) => {
    const o = (await c.query(`UPDATE orders SET status='refunded', refunded_at=now() WHERE id=$1 AND status='paid' RETURNING user_id, period_to - period_from + 1 AS days`, [id])).rows[0];
    if (o?.user_id && o.days) await c.query('UPDATE users SET paid_until = paid_until - $2::int WHERE id=$1', [o.user_id, o.days]);
    return !!o;
  });
  if (done) await refreshPauses();
  return done;
}

const ORDER_COLS = `id, status, method, test, cars, list_grosz AS "listGrosz", amount_grosz AS "amountGrosz", period_from::text AS "from", period_to::text AS "to", created_at AS "createdAt", paid_at AS "paidAt"`;
/** Zamówienia konta; porzucone płatności pomijamy. */
export const userOrders = async (userId: number) =>
  (await query(`SELECT ${ORDER_COLS} FROM orders WHERE user_id=$1 AND status IN ('paid','refunded') ORDER BY paid_at DESC LIMIT 100`, [userId])).rows;
export const userOrder = async (userId: number, id: number) =>
  (await query(`SELECT ${ORDER_COLS} FROM orders WHERE user_id=$1 AND id=$2`, [userId, id])).rows[0] ?? null;

/** Przypomnienia 3 dni i 1 dzień przed końcem opłaconego okresu, między 9 a 20 czasu polskiego. Zwraca liczbę wysłanych. */
export async function sendPaidMails(now = new Date()): Promise<number> {
  const hour = Number(now.toLocaleString('en-GB', { timeZone: 'Europe/Warsaw', hour: '2-digit', hourCycle: 'h23' }));
  if (!mailConfigured() || hour < 9 || hour >= 20 || !(await salesOpen())) return 0;
  let sent = 0;
  // Dwa dni przed końcem nadrabiamy pierwsze przypomnienie, gdyby poprzedniego dnia serwer lub poczta nie działały
  for (const [col, from, to] of [['paid_mail3_for', 2, 3], ['paid_mail1_for', 1, 1]] as const) {
    const rows = (await query<{ id: number; email: string; lang: MailLang | null; last_day: string; days: number }>(
      `SELECT * FROM (SELECT id, email, lang, paid_until::text AS last_day, paid_until - ($1::timestamptz AT TIME ZONE 'Europe/Warsaw')::date AS days FROM users
       WHERE NOT trial_exempt AND NOT is_admin AND NOT disabled AND email LIKE '%@%' AND ${col} IS DISTINCT FROM paid_until) u WHERE days BETWEEN $2 AND $3`,
      [now, from, to])).rows;
    for (const u of rows) {
      const q = await getQuote(u.id, now);
      if (!q.cars) continue;
      if (!(await trySendMail(u.email, paidMail(u.lang === 'en' ? 'en' : 'pl', u.days, u.last_day, q.amountGrosz, q.listGrosz, config.publicUrl)))) continue;
      await query(`UPDATE users SET ${col}=$2 WHERE id=$1`, [u.id, u.last_day]);
      sent++;
    }
  }
  return sent;
}

/** Nieopłacone zamówienia (z danymi do faktury) kasujemy po 30 dniach, a te z przelewem po 90, bo wpłata może się spóźnić. */
export const pruneOrders = () => query(
  `DELETE FROM orders WHERE status IN ('new','failed','cancelled') AND created_at < now() - CASE method WHEN 'transfer' THEN interval '90 days' ELSE interval '30 days' END`);
