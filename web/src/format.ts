import { locale, t } from './i18n';
const nf = (d: number) => new Intl.NumberFormat(locale(), { maximumFractionDigits: d, minimumFractionDigits: d });

export const fmt = (v: number | null | undefined, digits = 0, unit = '') =>
  v === null || v === undefined || Number.isNaN(Number(v)) ? '–' : `${nf(digits).format(Number(v))}${unit ? (unit.startsWith('zł') ? '\u00a0' : ' ') + unit : ''}`;

export const fmtDate = (s: string | null | undefined) =>
  s ? new Date(s).toLocaleString(locale(), {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
    // Rok tylko przy starszych datach (np. historia zaimportowana z Tessie)
    ...(new Date(s).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' as const } : {}),
  }) : '–';

/** Nazwa miesiąca z „RRRR-MM”: krótka (Lis 26) albo pełna (Listopad 2026). */
export const monthName = (m: string, long = false) => {
  const [y, mm] = m.split('-').map(Number);
  const s = new Date(y, mm - 1, 1).toLocaleDateString(locale(), long ? { month: 'long', year: 'numeric' } : { month: 'short', year: '2-digit' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export const fmtDuration = (min: number | null | undefined) => {
  if (min === null || min === undefined) return '–';
  const m = Math.round(Number(min));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; // jednostki takie same po polsku i angielsku
};

/** Adres z importu skrócony do ulicy i miasta: „123 Main Street, San Francisco”. */
const shortAddress = (a: string) => a.split(',').slice(0, 2).map((x) => x.trim()).join(', ');

export const place = (name: string | null | undefined, lat: number | null, lon: number | null, address?: string | null) =>
  name ?? (address ? shortAddress(address) : null) ?? (lat !== null && lon !== null ? `${lat.toFixed(3)}, ${lon.toFixed(3)}` : '–');

/** Kolor dla zużycia Wh/km: zielony (oszczędnie) → czerwony (dużo) */
export function effColor(wh: number | null | undefined): string {
  if (wh === null || wh === undefined) return '#7f8c8d';
  const t = Math.max(0, Math.min(1, (wh - 120) / 160));
  const hue = 130 - t * 130;
  return `hsl(${hue}, 75%, 50%)`;
}

const GEAR_PL: Record<string, string> = { P: 'Parking', D: 'Jazda', R: 'Wsteczny', N: 'Luz' };
const CHARGE_PL: Record<string, string> = {
  charging: 'Ładuje się', starting: 'Rozpoczyna ładowanie', complete: 'Naładowano', stopped: 'Ładowanie zatrzymane',
  disconnected: 'Niepodłączona', nopower: 'Brak zasilania',
};
/** Bieg i stan ładowania w bieżącym języku. */
export const gearLabel = (g: string) => (GEAR_PL[g] ? t(GEAR_PL[g]) : g);
export const chargeStateLabel = (c: string) => (CHARGE_PL[c] ? t(CHARGE_PL[c]) : c);

/** Kwota zaokrąglona do groszy, czyli dokładnie ta, którą widać na ekranie. */
export const gr = (v: number | null | undefined): number => Math.round(Number(v ?? 0) * 100) / 100;
/** Oszczędność jako różnica kwot widocznych na ekranie, żeby paliwo − prąd zawsze się zgadzało; null bez ceny paliwa. */
export const saving = (fuel: number | null | undefined, cost: number | null | undefined): number | null =>
  fuel === null || fuel === undefined ? null : gr(gr(fuel) - gr(cost));

/** Kwota w złotych; drobne kwoty z większą dokładnością, żeby nie znikały jako 0,00 zł. */
export const zl = (v: number) => {
  if (!v) return '0 zł';
  const d = v >= 1 ? 2 : v >= 0.01 ? 3 : 4;
  return `${v.toLocaleString(locale(), { minimumFractionDigits: 2, maximumFractionDigits: d })} zł`;
};
