import { fetch } from 'undici';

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
