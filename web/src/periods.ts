import { locale, t } from './i18n';
import { monthName } from './format';

/**
 * Okresy w filtrach raportów. Granice liczy serwer w czasie polskim (server/src/lib/period.ts).
 * Szybkie wybory: bieżący miesiąc, kwartał, półrocze i rok. Konkretny okres: miesiąc RRRR-MM,
 * kwartał RRRR-Q1…Q4, rok RRRR albo dowolny zakres dni RRRR-MM-DD..RRRR-MM-DD.
 */
export const QUICK_PERIODS = [
  { key: 'this_month', l: 'Ten miesiąc' }, { key: 'this_quarter', l: 'Ten kwartał' },
  { key: 'this_half', l: 'To półrocze' }, { key: 'this_year', l: 'Ten rok' },
];
/** Domyślny okres w każdym raporcie */
export const DEFAULT_PERIOD = 'this_month';

const OLD = ['last_month', 'last_quarter'];
const RE = /^(\d{4}(-(0[1-9]|1[0-2])|-Q[1-4]|-H[12])?|\d{4}-\d{2}-\d{2}\.\.\d{4}-\d{2}-\d{2})$/;
export const isMonthKey = (k: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(k);
export const isRangeKey = (k: string) => /^\d{4}-\d{2}-\d{2}\.\.\d{4}-\d{2}-\d{2}$/.test(k);
export const isQuickKey = (k: string) => QUICK_PERIODS.some((p) => p.key === k);
export const isPeriodKey = (k: string | null): k is string => !!k && (isQuickKey(k) || OLD.includes(k) || RE.test(k));

/** Parametr zapytania do raportów z okresem. */
export const periodQuery = (k: string) => `period=${encodeURIComponent(k)}`;

const ROMAN = ['I', 'II', 'III', 'IV'];
const pad = (n: number) => String(n).padStart(2, '0');
const day = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });

/** Nazwa okresu do pokazania w filtrze, np. „Listopad 2026”, „IV kwartał 2026”, „2025”. */
export function periodLabel(k: string): string {
  const quick = QUICK_PERIODS.find((p) => p.key === k);
  if (quick) return t(quick.l);
  if (k === 'last_month') return t('Poprzedni miesiąc');
  if (k === 'last_quarter') return t('Poprzedni kwartał');
  if (isMonthKey(k)) return monthName(k, true);
  let m = /^(\d{4})-Q([1-4])$/.exec(k);
  if (m) return t('{r} kwartał {y}', { r: ROMAN[Number(m[2]) - 1], n: m[2], y: m[1] });
  m = /^(\d{4})-H([12])$/.exec(k);
  if (m) return t('{r} półrocze {y}', { r: ROMAN[Number(m[2]) - 1], n: m[2], y: m[1] });
  if (isRangeKey(k)) { const [a, b] = k.split('..'); return a === b ? day(a) : `${day(a)} – ${day(b)}`; }
  return k;
}

/** Ostatnie `n` miesięcy jako „RRRR-MM”, od najnowszego. */
export function lastMonths(n: number): string[] {
  const d = new Date();
  return Array.from({ length: n }, (_, i) => {
    const x = new Date(d.getFullYear(), d.getMonth() - i, 1);
    return `${x.getFullYear()}-${pad(x.getMonth() + 1)}`;
  });
}

/** Ostatnie `n` kwartałów jako „RRRR-Qn”, od najnowszego. */
export function lastQuarters(n: number): string[] {
  const d = new Date();
  let y = d.getFullYear(), q = Math.floor(d.getMonth() / 3) + 1;
  return Array.from({ length: n }, () => { const k = `${y}-Q${q}`; if (--q === 0) { q = 4; y--; } return k; });
}

/** Ostatnie `n` lat, od bieżącego. */
export const lastYears = (n: number) => Array.from({ length: n }, (_, i) => String(new Date().getFullYear() - i));

/** Dzisiejsza data RRRR-MM-DD (czas urządzenia) dla pól wyboru daty. */
export const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

/** Zakres dat okresu do pokazania pod filtrami, np. „1 lis – 30 lis 2026”. */
export function rangeLabel(from: string, to: string): string {
  const a = new Date(from);
  const b = new Date(Math.min(new Date(to).getTime() - 1, Date.now()));
  // Granice okresów liczy serwer w czasie polskim, więc i daty pokazujemy w tej strefie
  const f = (d: Date, year: boolean) => d.toLocaleDateString(locale(), { day: 'numeric', month: 'short', timeZone: 'Europe/Warsaw', ...(year ? { year: 'numeric' } : {}) });
  return `${f(a, a.getFullYear() !== b.getFullYear())} – ${f(b, true)}`;
}
