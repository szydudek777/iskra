import { locale } from './i18n';

/** Filtry okresu na stronie Ładowania: ostatnie N dni albo okres kalendarzowy (czas polski, liczony na serwerze). */
export const PERIODS = [
  { key: '30', l: '30 dni' }, { key: '90', l: '90 dni' }, { key: '365', l: 'Rok' },
  { key: 'this_month', l: 'Ten miesiąc' }, { key: 'last_month', l: 'Poprzedni miesiąc' },
  { key: 'last_quarter', l: 'Poprzedni kwartał' }, { key: 'this_year', l: 'Ten rok' },
];

export const isMonthKey = (k: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(k);
export const isPeriodKey = (k: string | null): k is string => !!k && (PERIODS.some((p) => p.key === k) || isMonthKey(k));

/** Parametr zapytania do /api/charges i /api/charges/summary. */
export const periodQuery = (k: string) => (/^\d+$/.test(k) ? `days=${k}` : `period=${k}`);

/** Ostatnie `n` miesięcy jako „RRRR-MM”, od najnowszego. */
export function lastMonths(n: number): string[] {
  const d = new Date();
  return Array.from({ length: n }, (_, i) => {
    const x = new Date(d.getFullYear(), d.getMonth() - i, 1);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`;
  });
}

/** Zakres dat okresu do pokazania pod filtrami, np. „1 lis – 30 lis 2026”. */
export function rangeLabel(from: string, to: string): string {
  const a = new Date(from);
  const b = new Date(Math.min(new Date(to).getTime() - 1, Date.now()));
  // Granice okresów liczy serwer w czasie polskim, więc i daty pokazujemy w tej strefie
  const f = (d: Date, year: boolean) => d.toLocaleDateString(locale(), { day: 'numeric', month: 'short', timeZone: 'Europe/Warsaw', ...(year ? { year: 'numeric' } : {}) });
  return `${f(a, a.getFullYear() !== b.getFullYear())} – ${f(b, true)}`;
}
