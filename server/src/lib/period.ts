import { query } from '../db.js';

/** Okresy kalendarzowe (czas polski) dostępne w filtrach podsumowań. */
export const CALENDAR_PERIODS = ['this_month', 'last_month', 'last_quarter', 'this_year'] as const;
export type CalendarPeriod = (typeof CALENDAR_PERIODS)[number];

/** Poprawna nazwa okresu: jeden z okresów kalendarzowych albo konkretny miesiąc RRRR-MM. */
export const isPeriod = (p: unknown): p is string =>
  typeof p === 'string' && ((CALENDAR_PERIODS as readonly string[]).includes(p) || /^\d{4}-(0[1-9]|1[0-2])$/.test(p));

export interface Range { from: Date; to: Date; days: number; period: string | null }

/** Początek okresu w czasie polskim jako wyrażenie SQL na lokalnym czasie `l`. */
function localStart(p: string): { start: string; len: string } {
  switch (p) {
    case 'this_month': return { start: `date_trunc('month', l)`, len: '1 month' };
    case 'last_month': return { start: `date_trunc('month', l) - interval '1 month'`, len: '1 month' };
    case 'last_quarter': return { start: `date_trunc('quarter', l) - interval '3 months'`, len: '3 months' };
    case 'this_year': return { start: `date_trunc('year', l)`, len: '1 year' };
    default: return { start: `to_timestamp($1 || '-01', 'YYYY-MM-DD')::timestamp`, len: '1 month' };
  }
}

/**
 * Zamienia filtr okresu na przedział [from, to).
 * Okres kalendarzowy (np. „poprzedni miesiąc”) liczymy w czasie polskim, a „ostatnie N dni” od teraz.
 * `days` w wyniku to długość przedziału w dniach (dla bieżącego okresu: do teraz).
 */
export async function resolvePeriod(period: string | undefined | null, days: number): Promise<Range> {
  if (!isPeriod(period)) {
    const to = new Date();
    return { from: new Date(to.getTime() - days * 86_400_000), to, days, period: null };
  }
  const { start, len } = localStart(period);
  const r = (await query<{ from: Date; to: Date }>(
    `WITH n AS (SELECT now() AT TIME ZONE 'Europe/Warsaw' AS l, $1::text AS p),
          s AS (SELECT ${start} AS a FROM n)
     SELECT (a AT TIME ZONE 'Europe/Warsaw') AS "from", ((a + interval '${len}') AT TIME ZONE 'Europe/Warsaw') AS "to" FROM s`,
    [period])).rows[0];
  const end = Math.min(r.to.getTime(), Date.now());
  return { from: r.from, to: r.to, days: Math.max(1, Math.ceil((end - r.from.getTime()) / 86_400_000)), period };
}
