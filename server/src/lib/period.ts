import { query } from '../db.js';

/**
 * Okresy w filtrach raportów (czas polski).
 * - względne: this_month, this_quarter, this_half, this_year oraz last_month, last_quarter (zostają dla zgodności API),
 * - konkretne: miesiąc RRRR-MM, kwartał RRRR-Q1…Q4, półrocze RRRR-H1/H2, rok RRRR,
 * - dowolny zakres dni: RRRR-MM-DD..RRRR-MM-DD (oba dni włącznie).
 */
export const RELATIVE_PERIODS = ['this_month', 'this_quarter', 'this_half', 'this_year', 'last_month', 'last_quarter'] as const;
export const PERIOD_PATTERN =
  '^(this_month|this_quarter|this_half|this_year|last_month|last_quarter|[0-9]{4}(-(0[1-9]|1[0-2])|-Q[1-4]|-H[12])?|[0-9]{4}-[0-9]{2}-[0-9]{2}\\.\\.[0-9]{4}-[0-9]{2}-[0-9]{2})$';
/** Najdłuższy dowolny zakres dni */
export const MAX_RANGE_DAYS = 3660;

export interface Range { from: Date; to: Date; days: number; period: string | null }
/** Granice okresu jako daty lokalne (czas polski): start włącznie, end bez tego dnia. */
export interface LocalBounds { start: string; end: string }

const pad = (n: number) => String(n).padStart(2, '0');
/** Data RRRR-MM-DD z roku, miesiąca (1–12, może wyjść poza zakres) i dnia. */
const ymd = (y: number, m: number, d = 1) => {
  const x = new Date(Date.UTC(y, m - 1, d));
  return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`;
};
const validDay = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return m >= 1 && m <= 12 && d >= 1 && ymd(y, m, d) === s;
};

/** Dzisiejsza data w Polsce, RRRR-MM-DD. */
export const warsawToday = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

/** Granice okresu w datach lokalnych albo null, gdy nazwa okresu jest niepoprawna. */
export function periodBounds(period: string, today: string): LocalBounds | null {
  if (!new RegExp(PERIOD_PATTERN).test(period)) return null;
  const [ty, tm] = today.split('-').map(Number);
  const tq = Math.floor((tm - 1) / 3) * 3 + 1;
  const th = tm <= 6 ? 1 : 7;
  switch (period) {
    case 'this_month': return { start: ymd(ty, tm), end: ymd(ty, tm + 1) };
    case 'last_month': return { start: ymd(ty, tm - 1), end: ymd(ty, tm) };
    case 'this_quarter': return { start: ymd(ty, tq), end: ymd(ty, tq + 3) };
    case 'last_quarter': return { start: ymd(ty, tq - 3), end: ymd(ty, tq) };
    case 'this_half': return { start: ymd(ty, th), end: ymd(ty, th + 6) };
    case 'this_year': return { start: ymd(ty, 1), end: ymd(ty + 1, 1) };
  }
  let m: RegExpExecArray | null;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})\.\.(\d{4}-\d{2}-\d{2})$/.exec(period))) {
    const a = `${m[1]}-${m[2]}-${m[3]}`, b = m[4];
    if (!validDay(a) || !validDay(b) || a > b) return null;
    const [by, bm, bd] = b.split('-').map(Number);
    const end = ymd(by, bm, bd + 1);
    if ((Date.parse(end) - Date.parse(a)) / 86_400_000 > MAX_RANGE_DAYS) return null;
    return { start: a, end };
  }
  const y = Number(period.slice(0, 4));
  if ((m = /^\d{4}-Q([1-4])$/.exec(period))) { const s = (Number(m[1]) - 1) * 3 + 1; return { start: ymd(y, s), end: ymd(y, s + 3) }; }
  if ((m = /^\d{4}-H([12])$/.exec(period))) { const s = m[1] === '1' ? 1 : 7; return { start: ymd(y, s), end: ymd(y, s + 6) }; }
  if ((m = /^\d{4}-(\d{2})$/.exec(period))) { const mm = Number(m[1]); return { start: ymd(y, mm), end: ymd(y, mm + 1) }; }
  return { start: ymd(y, 1), end: ymd(y + 1, 1) };
}

export const isPeriod = (p: unknown): p is string => typeof p === 'string' && periodBounds(p, warsawToday()) !== null;

/**
 * Zamienia filtr okresu na przedział [from, to).
 * Okres kalendarzowy liczymy w czasie polskim (także przy zmianie czasu), a „ostatnie N dni” od teraz.
 * `days` w wyniku to długość przedziału w dniach (dla bieżącego okresu: do teraz).
 */
export async function resolvePeriod(period: string | undefined | null, days: number): Promise<Range> {
  const b = typeof period === 'string' ? periodBounds(period, warsawToday()) : null;
  if (!b) {
    const to = new Date();
    return { from: new Date(to.getTime() - days * 86_400_000), to, days, period: null };
  }
  const r = (await query<{ from: Date; to: Date }>(
    `SELECT $1::timestamp AT TIME ZONE 'Europe/Warsaw' AS "from", $2::timestamp AT TIME ZONE 'Europe/Warsaw' AS "to"`, [b.start, b.end])).rows[0];
  const end = Math.max(r.from.getTime(), Math.min(r.to.getTime(), Date.now()));
  return { from: r.from, to: r.to, days: Math.max(1, Math.ceil((end - r.from.getTime()) / 86_400_000)), period: period! };
}
