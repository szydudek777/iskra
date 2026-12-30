import type { PoolClient } from 'pg';
import { config } from '../config.js';
import { pool, query } from '../db.js';
import { HttpError } from './access.js';
import { getFleetSettings } from './fleet.js';
import { p24Ready } from './p24.js';
import { getSetting, setSetting } from './settings.js';

/**
 * Abonament: cennik, stan „opłacone do dnia” i kupony. Dostęp opłaca się za miesiąc z góry, a płatność nie odnawia się sama.
 * Ostatni opłacony dzień (paid_until) jest jeszcze w całości opłacony. Zamówienia i płatności są w orders.ts.
 */

/** Cena brutto za auto na miesiąc w groszach: od którego auta obowiązuje dana stawka. */
export const TIERS = [{ from: 1, grosz: 1990 }, { from: 2, grosz: 1899 }, { from: 6, grosz: 1799 }];

export function listPrice(cars: number): number {
  let sum = 0;
  for (let n = 1; n <= cars; n++) sum += TIERS.filter((x) => n >= x.from).at(-1)!.grosz;
  return sum;
}
/**
 * Cennik dla firm: cena netto za auto na miesiąc zależy od liczby aut i obowiązuje dla wszystkich aut na koncie
 * (u osób prywatnych każde kolejne auto ma swoją stawkę). VAT doliczamy raz, od sumy.
 */
export const FLEET_TIERS = [{ from: 1, grosz: 2990 }, { from: 4, grosz: 2690 }, { from: 11, grosz: 2490 }];
export const VAT_PCT = 23;
export const fleetNet = (cars: number) => cars * (FLEET_TIERS.filter((x) => cars >= x.from).at(-1)?.grosz ?? 0);
export const withVat = (net: number) => Math.round((net * (100 + VAT_PCT)) / 100);

/** Rabat liczymy od sumy za wszystkie auta. */
export const discounted = (grosz: number, percent: number) => Math.round((grosz * (100 - percent)) / 100);

/** Sprzedaż włącza administrator (Użytkownicy → Abonament). */
export interface BillingSettings { open: boolean }
export const getBilling = () => getSetting<BillingSettings>('billing', { open: false });
export const setBilling = (s: BillingSettings) => setSetting('billing', s);

/** Konto firmy do przelewów (Użytkownicy → Abonament). Puste = klienci nie mogą płacić przelewem. */
export const getTransferAccount = async () => (await getSetting('transfer', { account: '' })).account;
export const setTransferAccount = (account: string) => setSetting('transfer', { account });

/** Polski numer konta: 26 cyfr z sumą kontrolną (mod 97, jak w IBAN z „PL”). Zwraca same cyfry albo null. */
export function parseAccount(s: string): string | null {
  const digits = s.replace(/[\s-]/g, '').replace(/^PL/i, '');
  if (!/^\d{26}$/.test(digits)) return null;
  // Kod kraju PL to 25 21; po nim cyfry kontrolne z początku numeru
  return BigInt(`${digits.slice(2)}2521${digits.slice(0, 2)}`) % 97n === 1n ? digits : null;
}

export type PayMethod = 'p24' | 'transfer';
/** Ile dni po końcu dostępu zbieramy jeszcze dane, gdy klient zamówił z przelewem, a wpłata nie dotarła. */
export const GRACE_DAYS = 3;

/** Dzisiejsza data w Polsce (fragment SQL, $1 = chwila) */
const TODAY = `($1::timestamptz AT TIME ZONE 'Europe/Warsaw')::date`;
/** Pierwszy dzień nowego okresu: po okresie próbnym i po tym, co już opłacone, najwcześniej dziś. */
const NEXT_FROM = `greatest(${TODAY}, trial_last_day + 1, paid_until + 1)`;
/** Najdalej na ile dni naprzód można mieć opłacony dostęp, żeby zamówić kolejny miesiąc (chroni przed zapłaceniem dwa razy). */
const MAX_AHEAD_DAYS = 40;

export interface Access {
  /** none = nic nie opłacono, active = opłacone, expired = opłacony okres minął */
  status: 'none' | 'active' | 'expired';
  paidUntil: string | null;
  /** 0 = dziś jest ostatni dzień; null, gdy nic nie jest opłacone */
  daysLeft: number | null;
  /** Zapas po zamówieniu z przelewem: do kiedy zbieramy dane mimo braku wpłaty; null, gdy nie działa */
  graceUntil: string | null;
}

export async function getAccess(userId: number, now = new Date()): Promise<Access> {
  const r = (await query<{ paid_until: string | null; days: number | null; grace: string | null }>(
    `SELECT paid_until::text, paid_until - ${TODAY} AS days,
            CASE WHEN grace_until >= ${TODAY} AND coalesce(greatest(trial_last_day, paid_until) < ${TODAY}, false) THEN grace_until::text END AS grace
     FROM users WHERE id=$2`, [now, userId])).rows[0];
  const graceUntil = r?.grace ?? null;
  if (!r?.paid_until) return { status: 'none', paidUntil: null, daysLeft: null, graceUntil };
  return { status: r.days! < 0 ? 'expired' : 'active', paidUntil: r.paid_until, daysLeft: r.days! < 0 ? null : r.days, graceUntil };
}

type Account = { id: number; is_admin: boolean };

/** Metody płatności dla klientów. Testowe płatności nie przyjmują pieniędzy, więc klient nie może nimi opłacić dostępu. */
async function openMethods(): Promise<PayMethod[]> {
  const methods: PayMethod[] = [];
  if (p24Ready() && !config.p24.test) methods.push('p24');
  if (await getTransferAccount()) methods.push('transfer');
  return methods;
}

/** Czy konto widzi abonament. W trybie testowym Przelewy24 widzi go też administrator, żeby sprawdzić płatność. */
async function visible(user: Account): Promise<{ shown: boolean; methods: PayMethod[] }> {
  if (user.is_admin) return p24Ready() && config.p24.test ? { shown: true, methods: ['p24'] } : { shown: false, methods: [] };
  const exempt = !!(await query('SELECT 1 FROM users WHERE id=$1 AND trial_exempt', [user.id])).rowCount;
  const shown = !exempt && (await getBilling()).open;
  return { shown, methods: shown ? await openMethods() : [] };
}
export const subscriptionVisible = async (user: Account) => (await visible(user)).shown;
/** Czy klienci mogą już płacić (do treści przypomnień). */
export const salesOpen = async () => (await getBilling()).open && (await openMethods()).length > 0;

export interface Quote {
  cars: number;
  /** Kwoty brutto: przed rabatem i do zapłaty */
  listGrosz: number;
  amountGrosz: number;
  /** Kwota netto do zapłaty w cenniku dla firm; null = cennik dla osób prywatnych */
  netGrosz: number | null;
  coupon: { id: number; code: string; kind: 'percent' | 'free'; percent: number | null; months: number; monthsLeft: number } | null;
  /** Okres, który opłaci następna płatność */
  from: string;
  to: string;
  /** Opłacony okres sięga już tak daleko, że kolejnego nie trzeba kupować */
  tooEarly: boolean;
  /** Ostatni dzień rabatu, jeśli klient płaci bez przerwy; null = bez rabatu */
  discountTo: string | null;
}

export async function getQuote(userId: number, now = new Date()): Promise<Quote> {
  const r = (await query(
    `SELECT f.cars, f.d::text AS "from", ((f.d + interval '1 month')::date - 1)::text AS "to", coalesce(f.paid_until - ${TODAY} > ${MAX_AHEAD_DAYS}, false) AS too_early,
            CASE WHEN c.kind = 'percent' AND cu.months_left > 0 THEN ((f.d + make_interval(months => cu.months_left))::date - 1)::text END AS discount_to,
            c.id, c.code, c.kind, c.percent, c.months, cu.months_left, f.fleet
     FROM (SELECT id, fleet, paid_until, ${NEXT_FROM} AS d, (SELECT count(*)::int FROM vehicles v WHERE v.user_id = users.id AND v.sold_at IS NULL AND v.missing_since IS NULL) AS cars FROM users WHERE id=$2) f
     LEFT JOIN coupon_uses cu ON cu.user_id = f.id LEFT JOIN coupons c ON c.id = cu.coupon_id`, [now, userId])).rows[0];
  const percent = r.kind === 'percent' && r.months_left > 0 ? r.percent : 0;
  // Ceny dla firm działają razem z całą wersją dla firm, więc bez jej przełącznika obowiązuje zwykły cennik
  const fleet = r.fleet && (await getFleetSettings()).enabled;
  const netGrosz = fleet ? discounted(fleetNet(r.cars), percent) : null;
  const listGrosz = fleet ? withVat(fleetNet(r.cars)) : listPrice(r.cars);
  return {
    cars: r.cars, listGrosz, amountGrosz: netGrosz === null ? discounted(listGrosz, percent) : withVat(netGrosz), netGrosz, from: r.from, to: r.to, tooEarly: r.too_early, discountTo: r.discount_to,
    coupon: r.id ? { id: r.id, code: r.code, kind: r.kind, percent: r.percent, months: r.months, monthsLeft: r.months_left } : null,
  };
}

export async function getSubscription(user: Account, now = new Date()) {
  const { shown, methods } = await visible(user);
  const [access, quote] = await Promise.all([getAccess(user.id, now), getQuote(user.id, now)]);
  const { id: _, ...coupon } = quote.coupon ?? { id: 0 };
  return { available: shown, methods, test: user.is_admin && shown, ...access, tiers: quote.netGrosz === null ? TIERS : FLEET_TIERS, quote: { ...quote, coupon: quote.coupon ? coupon : null } };
}

/** Dopisuje miesiące dostępu; zwraca opłacony okres. Wywołuj w transakcji. */
export async function extendAccess(client: PoolClient, userId: number, months: number, now = new Date()): Promise<{ from: string; to: string }> {
  // Blokada wiersza: dwie płatności naraz dają dwa kolejne miesiące, a nie dwa razy ten sam
  await client.query('SELECT 1 FROM users WHERE id=$1 FOR UPDATE', [userId]);
  return (await client.query(
    `WITH p AS (SELECT id, ${NEXT_FROM} AS d FROM users WHERE id=$2)
     UPDATE users u SET paid_until = (p.d + make_interval(months => $3::int))::date - 1, grace_until = NULL FROM p WHERE u.id = p.id
     RETURNING p.d::text AS "from", u.paid_until::text AS "to"`, [now, userId, months])).rows[0];
}

/** Zapas po zamówieniu z przelewem, raz do czasu zapłaty: kolejne nieopłacone zamówienia go nie przedłużają. */
export const startGrace = (userId: number, now = new Date()) => query(
  `UPDATE users SET grace_until = greatest(${TODAY}, trial_last_day, paid_until) + ${GRACE_DAYS} WHERE id=$2 AND grace_until IS NULL`, [now, userId]);

export async function inTx<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const r = await fn(client);
    await client.query('COMMIT');
    return r;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally { client.release(); }
}

export const normCode = (s: string) => s.trim().toUpperCase();

/** Wpisanie kuponu: rabat czeka na najbliższe płatności, a darmowe miesiące od razu przedłużają dostęp. */
export async function redeemCoupon(user: Account, code: string, now = new Date()): Promise<void> {
  if (!(await subscriptionVisible(user))) throw new HttpError(409, 'Abonament nie jest jeszcze dostępny');
  await inTx(async (c) => {
    const k = (await c.query(
      `SELECT id, kind, months, active AND valid_to >= ${TODAY} AS valid, uses < max_uses AS free_slot FROM coupons WHERE code=$2 FOR UPDATE`, [now, normCode(code).slice(0, 40)])).rows[0];
    if (!k?.valid) throw new HttpError(404, 'Ten kod jest nieprawidłowy albo wygasł');
    if (!k.free_slot) throw new HttpError(409, 'Ten kod został już wykorzystany');
    const vins = (await c.query<{ vin: string }>('SELECT vin FROM vehicles WHERE user_id=$1 AND sold_at IS NULL AND missing_since IS NULL', [user.id])).rows.map((r) => r.vin);
    if (!vins.length) throw new HttpError(409, 'Najpierw połącz konto Tesli i dodaj auto');
    const used = await c.query('INSERT INTO coupon_uses (user_id, coupon_id, months_left) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
      [user.id, k.id, k.kind === 'percent' ? k.months : 0]);
    if (!used.rowCount) throw new HttpError(409, 'Na tym koncie wykorzystano już kupon');
    if (k.kind === 'free') {
      const cars = await c.query('INSERT INTO coupon_free_cars (vin, user_id) SELECT v, $2 FROM unnest($1::text[]) v ON CONFLICT DO NOTHING', [vins, user.id]);
      if (cars.rowCount !== vins.length) throw new HttpError(409, 'Jedno z Twoich aut korzystało już z darmowych miesięcy');
      await extendAccess(c, user.id, k.months, now);
    }
    await c.query('UPDATE coupons SET uses = uses + 1 WHERE id=$1', [k.id]);
  });
}
