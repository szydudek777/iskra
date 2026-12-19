import { fetch } from 'undici';
import { query } from '../db.js';
import { getFuel, getSetting, setSetting, type FuelSettings } from './settings.js';
import { excelDate, readSheet, type Cell } from './xlsx.js';

/**
 * Średnie ceny benzyny 95 i diesla w krajach UE do porównania z autem spalinowym.
 *
 * Źródło: Weekly Oil Bulletin Komisji Europejskiej (ceny detaliczne z podatkami, notowania z każdego poniedziałku,
 * w euro; plik historii zawiera też tygodniowy kurs złotego). Plik pobieramy raz w miesiącu, gdy poprzedni miesiąc
 * ma już komplet notowań. Cena miesiąca = średnia notowań tygodniowych z tego miesiąca. Zakończony miesiąc
 * zapisujemy raz i nigdy go nie nadpisujemy, więc historia liczy się po cenach z tamtego czasu.
 * Bieżący miesiąc (zanim się skończy) liczymy po cenie z ostatniego zapisanego miesiąca.
 */

export const FUEL_SOURCE = 'Komisja Europejska, Weekly Oil Bulletin';
const DEFAULT_URL = 'https://energy.ec.europa.eu/document/download/906e60ca-8b6a-44e7-8589-652854d2fd3f_en';
const SHEET = 'Prices with taxes';
/** Od tego miesiąca zapisujemy historię (starsze dane i tak nie są potrzebne). */
const FIRST_MONTH = '2015-01';

/** Kraje z biuletynu (kody jak w pliku KE; EU = średnia ważona UE). */
export const FUEL_COUNTRIES = [
  'PL', 'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT',
  'LV', 'LT', 'LU', 'MT', 'NL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'EU',
] as const;
export type FuelType = 'petrol' | 'diesel';
export const FUEL_TYPES: FuelType[] = ['petrol', 'diesel'];
const COLUMN: Record<FuelType, string> = { petrol: 'euro95', diesel: 'diesel' };

export interface WeeklyPrice { date: string; country: string; fuel: FuelType; eurPerL: number; plnPerL: number; eurPln: number }
export interface MonthlyPrice { country: string; month: string; fuel: FuelType; eurPerL: number; plnPerL: number; eurPln: number; weeks: number }

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** Miesiąc (YYYY-MM) w czasie polskim. */
export function monthKey(ts: Date | string | number): string {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit' }).formatToParts(new Date(ts));
  return `${p.find((x) => x.type === 'year')!.value}-${p.find((x) => x.type === 'month')!.value}`;
}

const shiftMonth = (m: string, delta: number) => {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
};

/** Ostatni poniedziałek miesiąca (YYYY-MM-DD): notowanie z tego dnia zamyka miesiąc. */
export function lastMonday(month: string): string {
  const [y, mo] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, mo, 0)); // ostatni dzień miesiąca
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return isoDay(d);
}

/** Notowania tygodniowe z arkusza „Prices with taxes” pliku historii biuletynu. */
export function parseBulletin(rows: Cell[][]): WeeklyPrice[] {
  const header = rows[0] ?? [];
  const col = (name: string) => header.indexOf(name);
  const plRate = col('PL_exchange_rate');
  if (plRate < 0) throw new Error('biuletyn: brak kursu złotego (PL_exchange_rate)');
  const cols: { country: string; fuel: FuelType; i: number; rate: number }[] = [];
  for (const country of FUEL_COUNTRIES) {
    for (const fuel of FUEL_TYPES) {
      const i = col(`${country}_price_with_tax_${COLUMN[fuel]}`);
      if (i >= 0) cols.push({ country, fuel, i, rate: col(`${country}_exchange_rate`) });
    }
  }
  if (!cols.some((c) => c.country === 'PL')) throw new Error('biuletyn: brak cen dla Polski');
  const out: WeeklyPrice[] = [];
  for (const row of rows.slice(1)) {
    const serial = row?.[0];
    if (typeof serial !== 'number' || serial < 30_000 || serial > 80_000) continue; // tylko wiersze z datą
    const date = isoDay(excelDate(serial));
    const eurPerPln = Number(row[plRate]); // kurs w pliku: ile euro za 1 zł
    if (!(eurPerPln > 0.1 && eurPerPln < 0.5)) continue;
    for (const c of cols) {
      const v = row[c.i];
      // Ceny w euro za 1000 litrów; odrzucamy puste i nierealne wartości
      if (typeof v !== 'number' || !(v > 200 && v < 5000)) continue;
      const eurPerL = v / 1000;
      out.push({ date, country: c.country, fuel: c.fuel, eurPerL, plnPerL: eurPerL / eurPerPln, eurPln: 1 / eurPerPln });
    }
  }
  return out;
}

/**
 * Średnie miesięczne z notowań tygodniowych. Zwraca tylko miesiące zamknięte: takie, dla których plik ma już
 * notowanie z ostatniego poniedziałku miesiąca albo późniejsze.
 */
export function monthlyAverages(weeks: WeeklyPrice[]): MonthlyPrice[] {
  if (!weeks.length) return [];
  const newest = weeks.reduce((m, w) => (w.date > m ? w.date : m), '');
  const groups = new Map<string, WeeklyPrice[]>();
  for (const w of weeks) {
    const key = `${w.country}|${w.fuel}|${w.date.slice(0, 7)}`;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(w);
  }
  const out: MonthlyPrice[] = [];
  for (const [key, list] of groups) {
    const [country, fuel, month] = key.split('|');
    if (month < FIRST_MONTH || newest < lastMonday(month)) continue;
    const avg = (f: (w: WeeklyPrice) => number) => list.reduce((s, w) => s + f(w), 0) / list.length;
    out.push({ country, fuel: fuel as FuelType, month, eurPerL: avg((w) => w.eurPerL), plnPerL: avg((w) => w.plnPerL), eurPln: avg((w) => w.eurPln), weeks: list.length });
  }
  return out.sort((a, b) => a.month.localeCompare(b.month) || a.country.localeCompare(b.country) || a.fuel.localeCompare(b.fuel));
}

/** Zapisuje nowe miesiące; już zapisanych nie zmienia. Zwraca liczbę dopisanych wierszy. */
export async function storeMonthly(rows: MonthlyPrice[]): Promise<number> {
  let added = 0;
  for (let i = 0; i < rows.length; i += 500) {
    const part = rows.slice(i, i + 500);
    const r = await query(
      `INSERT INTO fuel_prices (country, month, fuel, price_eur_per_l, price_pln_per_l, eur_pln, weeks)
       SELECT * FROM unnest($1::text[], $2::text[], $3::text[], $4::float8[], $5::float8[], $6::float8[], $7::int[])
       ON CONFLICT DO NOTHING`,
      [part.map((x) => x.country), part.map((x) => x.month), part.map((x) => x.fuel), part.map((x) => x.eurPerL),
        part.map((x) => x.plnPerL), part.map((x) => x.eurPln), part.map((x) => x.weeks)],
    );
    added += r.rowCount ?? 0;
  }
  return added;
}

export interface FetchStatus { at: string | null; ok: boolean; error: string | null; newest_week: string | null; added: number }
const STATUS_KEY = 'fuel_prices_status';
export const fetchStatus = () => getSetting<FetchStatus>(STATUS_KEY, { at: null, ok: false, error: null, newest_week: null, added: 0 });

/** Pobiera plik biuletynu i dopisuje nowe zamknięte miesiące. */
export async function refreshFuelPrices(url = process.env.FUEL_PRICES_URL || DEFAULT_URL): Promise<FetchStatus> {
  const at = new Date().toISOString();
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(120_000), headers: { 'user-agent': 'Mileva (porównanie kosztów paliwa)' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    const weeks = parseBulletin(readSheet(buf, SHEET));
    const added = await storeMonthly(monthlyAverages(weeks));
    const status: FetchStatus = { at, ok: true, error: null, newest_week: weeks.reduce((m, w) => (w.date > m ? w.date : m), '') || null, added };
    await setSetting(STATUS_KEY, status);
    if (added) console.log(`ceny paliw: dopisano ${added} średnich miesięcznych (notowania do ${status.newest_week})`);
    return status;
  } catch (e) {
    const status: FetchStatus = { ...(await fetchStatus()), at, ok: false, error: (e as Error).message };
    await setSetting(STATUS_KEY, status);
    console.warn('ceny paliw: nie udało się pobrać biuletynu', (e as Error).message);
    return status;
  }
}

/** Czy brakuje ceny za poprzedni miesiąc (wtedy trzeba pobrać biuletyn). */
export async function needsRefresh(now = new Date()): Promise<boolean> {
  const r = await query<{ m: string | null }>(`SELECT max(month) AS m FROM fuel_prices WHERE country='PL'`);
  const latest = r.rows[0]?.m ?? null;
  return !latest || latest < shiftMonth(monthKey(now), -1);
}

/**
 * Raz na dobę sprawdza, czy jest już cena za poprzedni miesiąc; jeśli nie, pobiera biuletyn.
 * W praktyce plik pobierany jest na początku miesiąca (biuletyn z ostatniego poniedziałku ukazuje się kilka dni później).
 * FUEL_PRICES=off wyłącza pobieranie.
 */
export function startFuelPriceRefresh(): () => void {
  if (process.env.FUEL_PRICES === 'off') return () => {};
  const run = () => {
    needsRefresh().then((need) => (need ? refreshFuelPrices() : null)).catch((e) => console.error('ceny paliw', e));
  };
  const first = setTimeout(run, 30_000);
  const timer = setInterval(run, 24 * 3600_000);
  first.unref(); timer.unref();
  return () => { clearTimeout(first); clearInterval(timer); };
}

/** Średnie miesięczne dla kraju i paliwa, od najnowszej. */
export async function listFuelPrices(country: string, fuel: FuelType, months = 24): Promise<MonthlyPrice[]> {
  const r = await query(
    `SELECT country, month, fuel, price_eur_per_l, price_pln_per_l, eur_pln, weeks FROM fuel_prices
     WHERE country=$1 AND fuel=$2 ORDER BY month DESC LIMIT $3`, [country, fuel, months]);
  return r.rows.map((x) => ({ country: x.country, month: x.month, fuel: x.fuel, eurPerL: x.price_eur_per_l, plnPerL: x.price_pln_per_l, eurPln: x.eur_pln, weeks: x.weeks }));
}

/** Cena paliwa i spalanie użyte dla jednego miesiąca. */
export interface FuelForMonth extends FuelSettings {
  /** Miesiąc, z którego pochodzi cena (YYYY-MM) albo null przy cenie wpisanej ręcznie. */
  priceMonth: string | null;
  /** auto = średnia z tego miesiąca, estimate = ostatnia znana średnia (miesiąc jeszcze trwa), manual = cena z Ustawień */
  priceKind: 'auto' | 'estimate' | 'manual';
}

export interface FuelPricer {
  settings: FuelSettings;
  /** Cena i spalanie dla chwili (albo miesiąca YYYY-MM). */
  at(ts: Date | string | number): FuelForMonth;
  /** Koszt przejechania dystansu autem spalinowym w danym miesiącu (zł). */
  cost(km: number | string | null | undefined, ts: Date | string | number): number | null;
  /** Suma kosztów dla kilometrów rozbitych na miesiące. */
  costByMonth(rows: { month: string; km: number | string | null }[]): number | null;
}

/** Wyliczanie kosztu paliwa z ceną z miesiąca, w którym była jazda (albo z ceną z Ustawień). */
export function makePricer(settings: FuelSettings, history: { month: string; plnPerL: number }[]): FuelPricer {
  const sorted = [...history].sort((a, b) => a.month.localeCompare(b.month));
  const manual = (): FuelForMonth => ({ ...settings, priceMonth: null, priceKind: 'manual' });
  const at = (ts: Date | string | number): FuelForMonth => {
    if (settings.source !== 'auto' || !sorted.length) return manual();
    const m = typeof ts === 'string' && /^\d{4}-\d{2}$/.test(ts) ? ts : monthKey(ts);
    // Ostatni zapisany miesiąc nie późniejszy niż szukany; dla dat sprzed historii – najstarszy
    let hit = sorted[0];
    for (const h of sorted) { if (h.month <= m) hit = h; else break; }
    return { ...settings, pricePerL: hit.plnPerL, priceMonth: hit.month, priceKind: hit.month === m ? 'auto' : 'estimate' };
  };
  const cost = (km: number | string | null | undefined, ts: Date | string | number) => {
    if (km === null || km === undefined || !Number.isFinite(Number(km))) return null;
    const f = at(ts);
    if (!(f.pricePerL > 0) || !(f.lPer100km > 0)) return null;
    return (Number(km) * f.lPer100km * f.pricePerL) / 100;
  };
  const costByMonth = (rows: { month: string; km: number | string | null }[]) => {
    let sum = 0, any = false;
    for (const r of rows) {
      const c = cost(r.km, r.month);
      if (c !== null) { sum += c; any = true; }
    }
    return any ? sum : rows.length ? null : 0;
  };
  return { settings, at, cost, costByMonth };
}

/** Kalkulator kosztu paliwa dla użytkownika (jego kraj, rodzaj paliwa, spalanie). */
export async function fuelPricer(userId: number): Promise<FuelPricer> {
  const settings = await getFuel(userId);
  const history = settings.source === 'auto'
    ? (await query<{ month: string; p: number }>('SELECT month, price_pln_per_l AS p FROM fuel_prices WHERE country=$1 AND fuel=$2', [settings.country, settings.fuelType])).rows
      .map((r) => ({ month: r.month, plnPerL: Number(r.p) }))
    : [];
  return makePricer(settings, history);
}

/** Ustawienia porównania z paliwem razem z ceną na bieżący miesiąc (Ustawienia w aplikacji i API v1). */
export async function fuelSettingsView(userId: number) {
  const pricer = await fuelPricer(userId);
  const now = pricer.at(new Date());
  const status = await fetchStatus();
  return {
    ...pricer.settings,
    current: { pricePerL: now.pricePerL, priceMonth: now.priceMonth, priceKind: now.priceKind, per100km: now.pricePerL * now.lPer100km },
    sourceName: FUEL_SOURCE,
    lastFetch: status.at ? { at: status.at, ok: status.ok, newestWeek: status.newest_week } : null,
  };
}
