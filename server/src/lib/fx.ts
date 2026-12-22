import { fetch } from 'undici';

/**
 * Kurs dolara w złotych do przeliczania kosztów Fleet API (Tesla rozlicza w USD).
 * Średni kurs NBP (tabela A), pobierany raz na 6 godzin. Gdy NBP nie odpowiada, zostaje ostatni znany kurs.
 * Zmienna USD_PLN_RATE ustawia stały kurs (bez pobierania z NBP).
 */

export interface UsdPln { rate: number; date: string; source: 'nbp' | 'stały' | 'zapasowy' }

const NBP_URL = 'https://api.nbp.pl/api/exchangerates/rates/a/usd/?format=json';
/** Kurs zapasowy: średni kurs NBP z 2026-12-16 (tabela 244/A/NBP/2026). */
const FALLBACK: UsdPln = { rate: 4.167, date: '2026-12-16', source: 'zapasowy' };
const TTL_MS = 6 * 3600_000;
const RETRY_MS = 10 * 60_000;

let cached: UsdPln | null = null;
let fetchedAt = 0;
let pending: Promise<UsdPln> | null = null;

export async function usdPln(): Promise<UsdPln> {
  const fixed = Number(process.env.USD_PLN_RATE);
  if (fixed > 0) return { rate: fixed, date: '', source: 'stały' };
  const age = Date.now() - fetchedAt;
  if (cached && age < (cached.source === 'nbp' ? TTL_MS : RETRY_MS)) return cached;
  pending ??= (async () => {
    try {
      const res = await fetch(NBP_URL, { signal: AbortSignal.timeout(5_000), headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error(`NBP ${res.status}`);
      const j = (await res.json()) as { rates?: { mid?: number; effectiveDate?: string }[] };
      const r = j.rates?.[0];
      if (!r?.mid || !(r.mid > 1 && r.mid < 20)) throw new Error('NBP: brak kursu');
      cached = { rate: r.mid, date: r.effectiveDate ?? '', source: 'nbp' };
    } catch (e) {
      console.warn('kurs USD/PLN z NBP', (e as Error).message);
      // Ostatni dobry kurs z NBP zostaje; bez niego kurs zapasowy
      if (!cached || cached.source !== 'nbp') cached = FALLBACK;
    }
    fetchedAt = Date.now();
    return cached!;
  })().finally(() => { pending = null; });
  return pending;
}

const daily = new Map<string, number>();

/**
 * Średni kurs NBP (tabela A) waluty w złotych z danego dnia, a w weekend i święto z ostatniego dnia roboczego przed nim.
 * null = brak kursu (nieznana waluta albo NBP nie odpowiada); wtedy spróbujemy przy następnym pobraniu historii.
 */
export async function plnRate(currency: string, at: Date): Promise<number | null> {
  const code = currency.toUpperCase();
  if (code === 'PLN') return 1;
  if (!/^[A-Z]{3}$/.test(code)) return null;
  const iso = (d: Date) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });
  const day = iso(at), key = `${code}|${day}`;
  const hit = daily.get(key);
  if (hit) return hit;
  try {
    const url = `https://api.nbp.pl/api/exchangerates/rates/a/${code}/${iso(new Date(at.getTime() - 10 * 86_400_000))}/${day}/?format=json`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5_000), headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`NBP ${res.status}`);
    const mid = ((await res.json()) as { rates?: { mid?: number }[] }).rates?.at(-1)?.mid;
    if (!mid || !(mid > 0)) throw new Error('NBP: brak kursu');
    // Dzisiejszy kurs może się jeszcze pojawić w ciągu dnia, więc zapamiętujemy tylko zakończone dni
    if (day < iso(new Date())) daily.set(key, mid);
    return mid;
  } catch (e) {
    console.warn(`kurs ${code}/PLN z NBP`, (e as Error).message);
    return null;
  }
}
