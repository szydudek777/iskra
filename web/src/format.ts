const nf = (d: number) => new Intl.NumberFormat('pl-PL', { maximumFractionDigits: d, minimumFractionDigits: d });

export const fmt = (v: number | null | undefined, digits = 0, unit = '') =>
  v === null || v === undefined || Number.isNaN(Number(v)) ? '–' : `${nf(digits).format(Number(v))}${unit ? ' ' + unit : ''}`;

export const fmtDate = (s: string | null | undefined) =>
  s ? new Date(s).toLocaleString('pl-PL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–';

export const fmtDuration = (min: number | null | undefined) => {
  if (min === null || min === undefined) return '–';
  const m = Math.round(Number(min));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
};

export const place = (name: string | null | undefined, lat: number | null, lon: number | null) =>
  name ?? (lat !== null && lon !== null ? `${lat.toFixed(3)}, ${lon.toFixed(3)}` : '–');

/** Kolor dla zużycia Wh/km: zielony (oszczędnie) → czerwony (dużo) */
export function effColor(wh: number | null | undefined): string {
  if (wh === null || wh === undefined) return '#7f8c8d';
  const t = Math.max(0, Math.min(1, (wh - 120) / 160));
  const hue = 130 - t * 130;
  return `hsl(${hue}, 75%, 50%)`;
}

export const GEAR: Record<string, string> = { P: 'Parking', D: 'Jazda', R: 'Wsteczny', N: 'Luz' };
export const CHARGE: Record<string, string> = {
  charging: 'Ładuje się', starting: 'Rozpoczyna ładowanie', complete: 'Naładowano', stopped: 'Ładowanie zatrzymane',
  disconnected: 'Niepodłączona', nopower: 'Brak zasilania',
};

/** Kwota w złotych; drobne kwoty z większą dokładnością, żeby nie znikały jako 0,00 zł. */
export const zl = (v: number) => {
  if (!v) return '0 zł';
  const d = v >= 1 ? 2 : v >= 0.01 ? 3 : 4;
  return `${v.toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: d })} zł`;
};
