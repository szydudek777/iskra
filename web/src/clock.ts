import { locale } from './i18n';

const MIN = 60_000;
const STEPS = [5, 10, 15, 30, 60, 120, 180, 360, 720, 1440];

/** Równe godziny zegarowe (np. 23:00, 00:00, 01:00) w podanym przedziale, najwyżej `max` podziałek. */
export function clockTicks(from: number, to: number, max = 8): number[] {
  const step = (STEPS.find((s) => (to - from) / (s * MIN) <= max) ?? Math.ceil((to - from) / (max * 1440 * MIN)) * 1440) * MIN;
  // Podziałki liczymy w czasie lokalnym, żeby co 2 lub 3 godziny wypadały na 00:00, a nie na 01:00
  const off = new Date(from).getTimezoneOffset() * MIN;
  const out: number[] = [];
  for (let x = Math.ceil((from - off) / step) * step + off; x <= to; x += step) out.push(x);
  return out;
}

export const fmtClock = (ts: number) => new Date(ts).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
