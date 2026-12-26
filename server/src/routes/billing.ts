import type { FastifyInstance } from 'fastify';
import { query } from '../db.js';
import { HttpError } from '../lib/access.js';
import { cancelTransfer, createOrder, handleNotification, markRefunded, markTransferPaid, pendingTransfer, userOrder, userOrders, validNip, type Invoice } from '../lib/orders.js';
import { config } from '../config.js';
import { p24Ready } from '../lib/p24.js';
import { RateLimiter } from '../lib/rateLimit.js';
import { getBilling, getSubscription, getTransferAccount, normCode, parseAccount, redeemCoupon, setBilling, setTransferAccount } from '../lib/subscription.js';
import { refreshPauses } from '../lib/trial.js';

const couponTries = new RateLimiter(10, 3600_000);
const orderTries = new RateLimiter(20, 3600_000);
const TOO_MANY = 'Za dużo prób, spróbuj za chwilę';

/** Powiadomienia o wpłatach z serwerów Przelewy24: bez logowania, wiarygodność daje podpis i potwierdzenie transakcji. */
export async function p24Routes(app: FastifyInstance) {
  app.post('/api/p24/status', { bodyLimit: 16_384 }, async (req, reply) => {
    if (!p24Ready()) return reply.code(404).send({ error: 'Nie znaleziono' });
    const code = await handleNotification(req.body);
    return reply.code(code).send({ ok: code === 200 });
  });
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
function parseInvoice(v: unknown): Invoice | null {
  if (!v || typeof v !== 'object') return null;
  const b = v as Record<string, unknown>;
  const invoice = { nip: text(b.nip, 30).replace(/^PL/i, '').replace(/[\s-]/g, ''), name: text(b.name, 200), address: text(b.address, 300) };
  if (!validNip(invoice.nip)) throw new HttpError(400, 'Podaj poprawny NIP');
  if (!invoice.name || !invoice.address) throw new HttpError(400, 'Podaj nazwę i adres firmy');
  return invoice;
}

/** Abonament zalogowanego użytkownika. */
export async function subscriptionRoutes(app: FastifyInstance) {
  const view = async (user: { id: number; is_admin: boolean }, lang?: unknown) =>
    ({ ...(await getSubscription(user)), pending: await pendingTransfer(user.id, lang === 'en' ? 'en' : 'pl'), orders: await userOrders(user.id) });
  app.get<{ Querystring: { lang?: string } }>('/api/subscription', async (req) => view(req.user, req.query.lang));

  app.post<{ Body: { code?: unknown } }>('/api/subscription/coupon', async (req, reply) => {
    if (!couponTries.hit(String(req.user.id)).ok) return reply.code(429).send({ error: TOO_MANY });
    await redeemCoupon(req.user, text(req.body?.code, 40));
    await refreshPauses();
    return view(req.user);
  });

  app.post<{ Body: { amount?: unknown; method?: unknown; acceptTerms?: unknown; startNow?: unknown; invoice?: unknown; lang?: unknown } }>('/api/subscription/order', async (req, reply) => {
    const b = req.body ?? {};
    if (b.acceptTerms !== true || b.startNow !== true) return reply.code(400).send({ error: 'Zaznacz obie zgody, żeby zamówić' });
    if (!orderTries.hit(String(req.user.id)).ok) return reply.code(429).send({ error: TOO_MANY });
    return createOrder(req.user, { amount: Number(b.amount), method: b.method === 'transfer' ? 'transfer' : 'p24', invoice: parseInvoice(b.invoice), lang: b.lang === 'en' ? 'en' : 'pl' });
  });

  // Nieopłacone zamówienie z przelewem można anulować bez kosztów
  app.post<{ Params: { id: string } }>('/api/subscription/orders/:id/cancel', async (req, reply) =>
    ((await cancelTransfer(req.user.id, Number(req.params.id))) ? { ok: true } : reply.code(404).send({ error: 'Nie znaleziono' })));

  app.get<{ Params: { id: string } }>('/api/subscription/orders/:id', async (req, reply) =>
    (await userOrder(req.user.id, Number(req.params.id))) ?? reply.code(404).send({ error: 'Nie znaleziono' }));
}

/** Panel administratora: sprzedaż, kupony i zamówienia. Dostęp sprawdza adminRoutes. */
export async function adminBillingRoutes(app: FastifyInstance) {
  const state = async () => ({ ...(await getBilling()), configured: p24Ready(), test: config.p24.test, account: await getTransferAccount() });
  app.get('/api/admin/billing', state);
  app.put<{ Body: { open?: unknown; account?: unknown } }>('/api/admin/billing', async (req, reply) => {
    const { open, account } = req.body ?? {};
    if (typeof open !== 'boolean' && typeof account !== 'string') return reply.code(400).send({ error: 'Nieprawidłowe dane w zapytaniu' });
    if (typeof account === 'string') {
      // Pusty numer wyłącza przelewy; literówkę wyłapie suma kontrolna
      const digits = account.trim() ? parseAccount(account) : '';
      if (digits === null) return reply.code(400).send({ error: 'Ten numer konta jest nieprawidłowy. Sprawdź, czy ma 26 cyfr i nie ma literówki.' });
      await setTransferAccount(digits);
    }
    if (typeof open === 'boolean') await setBilling({ open });
    return state();
  });

  const coupons = async () => (await query(
    `SELECT id, code, kind, percent, months, valid_to::text AS "validTo", max_uses AS "maxUses", uses, active, note,
            valid_to < (now() AT TIME ZONE 'Europe/Warsaw')::date AS expired FROM coupons ORDER BY created_at DESC, id DESC`)).rows;
  app.get('/api/admin/coupons', coupons);
  app.post<{ Body: Record<string, unknown> }>('/api/admin/coupons', async (req, reply) => {
    const b = req.body ?? {};
    const code = normCode(text(b.code, 40));
    const int = (v: unknown, min: number, max: number) => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
    const validTo = text(b.validTo, 10);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(validTo) && !Number.isNaN(Date.parse(validTo));
    if (!/^[A-Z0-9-]{3,30}$/.test(code)) return reply.code(400).send({ error: 'Kod: od 3 do 30 znaków, tylko litery bez ogonków, cyfry i myślnik' });
    if (!['percent', 'free'].includes(b.kind as string) || !int(b.months, 1, 12) || !int(b.maxUses, 1, 100_000) || !date || (b.kind === 'percent' && !int(b.percent, 1, 90))) {
      return reply.code(400).send({ error: 'Nieprawidłowe dane w zapytaniu' });
    }
    const r = await query('INSERT INTO coupons (code, kind, percent, months, valid_to, max_uses, note) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (code) DO NOTHING',
      [code, b.kind, b.kind === 'percent' ? b.percent : null, b.months, validTo, b.maxUses, text(b.note, 100) || null]);
    if (!r.rowCount) return reply.code(409).send({ error: 'Taki kod już istnieje' });
    return coupons();
  });
  // Wyłączony kod nie przyjmuje nowych osób; kto już go wpisał, zachowuje rabat
  app.patch<{ Params: { id: string }; Body: { active?: unknown } }>('/api/admin/coupons/:id', async (req, reply) => {
    if (typeof req.body?.active !== 'boolean') return reply.code(400).send({ error: 'Nieprawidłowe dane w zapytaniu' });
    const r = await query('UPDATE coupons SET active=$2 WHERE id=$1', [Number(req.params.id), req.body.active]);
    if (!r.rowCount) return reply.code(404).send({ error: 'Nie znaleziono' });
    return coupons();
  });

  const orders = async () => (await query(
    `SELECT o.id, o.user_id AS "userId", o.status, o.method, o.test, o.email, o.cars, o.list_grosz AS "listGrosz", o.amount_grosz AS "amountGrosz", c.code AS coupon,
            o.period_from::text AS "from", o.period_to::text AS "to", o.p24_order_id AS "p24OrderId", o.paid_at AS "paidAt", o.created_at AS "createdAt",
            o.invoice_nip AS nip, o.invoice_name AS company, o.invoice_address AS address
     FROM orders o LEFT JOIN coupons c ON c.id = o.coupon_id WHERE o.status IN ('paid','refunded') OR (o.method = 'transfer' AND o.status IN ('new','cancelled'))
     ORDER BY o.status = 'new' DESC, coalesce(o.paid_at, o.created_at) DESC LIMIT 500`)).rows;
  app.get('/api/admin/orders', orders);
  // Przelew dotarł na konto firmy
  app.post<{ Params: { id: string } }>('/api/admin/orders/:id/paid', async (req, reply) => {
    if (!(await markTransferPaid(Number(req.params.id)))) return reply.code(409).send({ error: 'Tego zamówienia nie można oznaczyć jako opłacone' });
    return orders();
  });
  app.post<{ Params: { id: string } }>('/api/admin/orders/:id/refunded', async (req, reply) => {
    if (!(await markRefunded(Number(req.params.id)))) return reply.code(409).send({ error: 'Tego zamówienia nie można oznaczyć jako zwrócone' });
    return orders();
  });
}
