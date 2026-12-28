/**
 * Raport baterii dla kupującego auto: dane do PDF i API v1.
 * Bez lokalizacji, nazwy auta i pełnego VIN, bo dokument trafia do obcych osób.
 *
 * W raporcie są wyłącznie wartości podane przez auto albo Teslę. Pojemności nowej baterii wpisanej w Ustawieniach
 * celowo tu nie ma: sprzedający mógłby ją dobrać tak, żeby utrata pojemności wyszła zerowa.
 */
import { realVin } from './soldVin.js';
import { query } from '../db.js';
import { HttpError } from './access.js';
import { batteryReport } from './batteryReport.js';
import { getVehicleDetails, type WarrantyItem } from './details.js';

/** Najkrótsza historia, z której porównujemy pierwszy i ostatni tydzień, oraz z której liczymy tempo na miesiąc. */
export const MIN_TREND_DAYS = 28;
const MIN_RATE_DAYS = 90;
const MONTH = 30.44;

export interface DayReading { day: string; full_kwh: number | null; range_at_100_km: number | null }

export interface BatteryDoc {
  generated_at: string;
  vehicle: {
    model: string | null; year: number | null; drive_unit: string | null; battery_type: 'nmc' | 'lfp' | null; battery_label: string | null;
    vin_last6: string; odometer_km: number | null;
  };
  battery: {
    full_kwh: number | null; full_kwh_estimated: boolean; range_at_100_km: number | null; cycles: number | null; imbalance_mv: number | null;
    tesla_soh_pct: number | null; tesla_soh_at: string | null; tesla_capacity_kwh: number | null;
  };
  trend: {
    from: string | null; to: string | null; days: number;
    start_full_kwh: number | null; end_full_kwh: number | null; change_kwh: number | null; change_pct: number | null;
    start_range_km: number | null; end_range_km: number | null; kwh_per_month: number | null;
  };
  lifetime: { charged_kwh: number | null; dc_share_pct: number | null; used_kwh: number | null; regen_kwh: number | null; wh_per_km: number | null };
  charging: {
    days: number; charges: number; dc_charges: number; energy_added_kwh: number | null;
    avg_start_soc_pct: number | null; avg_end_soc_pct: number | null; full_charges: number;
  };
  warranty: WarrantyItem | null;
  months: { month: string; full_kwh: number | null; range_at_100_km: number | null; charged_kwh: number | null; dc_share_pct: number | null }[];
  history: DayReading[];
}

const n = (v: unknown): number | null => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));

export function median(xs: (number | null)[]): number | null {
  const a = xs.filter((x): x is number => x !== null).sort((p, q) => p - q);
  if (!a.length) return null;
  const m = a.length >> 1;
  return a.length % 2 ? a[m]! : (a[m - 1]! + a[m]!) / 2;
}

const dayNo = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;

/** Zmiana pojemności: mediana pierwszego tygodnia danych wobec mediany ostatniego (pojedyncze odczyty się wahają). */
export function capacityTrend(history: DayReading[]): BatteryDoc['trend'] {
  const h = history.filter((x) => x.full_kwh !== null);
  const from = h[0]?.day ?? null, to = h[h.length - 1]?.day ?? null;
  const days = from && to ? dayNo(to) - dayNo(from) + 1 : 0;
  const none = { from, to, days, start_full_kwh: null, end_full_kwh: null, change_kwh: null, change_pct: null, start_range_km: null, end_range_km: null, kwh_per_month: null };
  if (!from || !to || days < MIN_TREND_DAYS) return none;
  const first = history.filter((x) => dayNo(x.day) >= dayNo(from) && dayNo(x.day) < dayNo(from) + 7);
  const last = history.filter((x) => dayNo(x.day) > dayNo(to) - 7 && dayNo(x.day) <= dayNo(to));
  const a = median(first.map((x) => x.full_kwh))!, b = median(last.map((x) => x.full_kwh))!;
  // Tempo: prosta najmniejszych kwadratów przez wszystkie dni
  let rate: number | null = null;
  if (days >= MIN_RATE_DAYS && h.length >= 20) {
    const xs = h.map((x) => dayNo(x.day)), ys = h.map((x) => x.full_kwh!);
    const mx = xs.reduce((s, x) => s + x, 0) / xs.length, my = ys.reduce((s, y) => s + y, 0) / ys.length;
    const den = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
    if (den > 0) rate = (xs.reduce((s, x, i) => s + (x - mx) * (ys[i]! - my), 0) / den) * MONTH;
  }
  return {
    from, to, days, start_full_kwh: a, end_full_kwh: b, change_kwh: b - a, change_pct: (b / a - 1) * 100,
    start_range_km: median(first.map((x) => x.range_at_100_km)), end_range_km: median(last.map((x) => x.range_at_100_km)), kwh_per_month: rate,
  };
}

/** Gwarancja obejmująca baterię; gdy jest kilka, najpierw aktywna (lista jest już tak posortowana). */
export const batteryWarranty = (list: WarrantyItem[]): WarrantyItem | null => list.find((w) => /batter|bateri/i.test(w.name)) ?? null;

/** Raport dla auta należącego do użytkownika. Dane Tesli (SoH, gwarancja) z tej samej pamięci podręcznej co „Szczegóły auta”. */
export async function buildBatteryDoc(userId: number, vin: string): Promise<BatteryDoc> {
  const [r, details] = await Promise.all([batteryReport(vin), getVehicleDetails(userId, vin)]);
  if (!r) throw new HttpError(404, 'Nie znaleziono auta');
  const c = r.current;
  const daily = (await query<{ day: string; nominal: number | null; est: number | null; range: number | null; imbalance: number | null; charged: number | null; dc: number | null }>(
    `SELECT to_char(ts AT TIME ZONE 'Europe/Warsaw', 'YYYY-MM-DD') AS day,
            percentile_cont(0.5) WITHIN GROUP (ORDER BY nominal_full_kwh::float8) AS nominal,
            percentile_cont(0.5) WITHIN GROUP (ORDER BY CASE WHEN soc > 50 THEN energy_kwh::float8 / (soc / 100) END) AS est,
            percentile_cont(0.5) WITHIN GROUP (ORDER BY CASE WHEN soc > 50 THEN ideal_range_km::float8 / (soc / 100) END) AS range,
            avg((brick_v_max - brick_v_min) * 1000)::float8 AS imbalance,
            max(lifetime_charged_kwh) AS charged, max(lifetime_dc_kwh) AS dc
     FROM battery_samples WHERE vin=$1 GROUP BY 1 ORDER BY 1`, [vin])).rows;
  // Odczyt BMS i szacunek z energii różnią się o kilka procent, więc w jednym raporcie nigdy ich nie mieszamy
  const estimated = !daily.some((d) => d.nominal !== null);
  const history: DayReading[] = daily
    .map((d) => ({ day: d.day, full_kwh: n(estimated ? d.est : d.nominal), range_at_100_km: n(d.range) }))
    .filter((d) => d.full_kwh !== null || d.range_at_100_km !== null);

  const months: BatteryDoc['months'] = [];
  const prev: { charged: number | null; dc: number | null } = { charged: null, dc: null };
  for (const month of [...new Set(daily.map((d) => d.day.slice(0, 7)))]) {
    const rows = daily.filter((d) => d.day.startsWith(month));
    const hist = history.filter((d) => d.day.startsWith(month));
    const maxOf = (k: 'charged' | 'dc') => rows.reduce<number | null>((m, x) => (x[k] === null ? m : Math.max(m ?? 0, Number(x[k]))), null);
    const firstOf = (k: 'charged' | 'dc') => n(rows.find((x) => x[k] !== null)?.[k]);
    const end = { charged: maxOf('charged'), dc: maxOf('dc') };
    // Licznik z końca miesiąca minus z końca poprzedniego (w pierwszym miesiącu: od pierwszego dnia danych)
    const diff = (k: 'charged' | 'dc') => {
      const start: number | null = prev[k] ?? firstOf(k);
      return end[k] === null || start === null || end[k]! < start ? null : end[k]! - start;
    };
    const charged = diff('charged'), dc = diff('dc');
    months.push({
      month, full_kwh: median(hist.map((x) => x.full_kwh)), range_at_100_km: median(hist.map((x) => x.range_at_100_km)),
      charged_kwh: charged, dc_share_pct: charged && dc !== null ? Math.min(100, (dc / charged) * 100) : null,
    });
    prev.charged = end.charged ?? prev.charged;
    prev.dc = end.dc ?? prev.dc;
  }

  // Tylko ładowania zapisane przez Milevę: plik CSV z importu właściciel mógłby zmienić
  const HABIT_DAYS = 90;
  const ch = (await query<{ charges: number; dc: number; energy: number | null; s0: number | null; s1: number | null; full: number }>(
    `SELECT count(*)::int AS charges, (count(*) FILTER (WHERE fast_charger))::int AS dc, sum(energy_added_kwh)::float8 AS energy,
            avg(start_soc)::float8 AS s0, avg(end_soc)::float8 AS s1, (count(*) FILTER (WHERE end_soc >= 99))::int AS full
     FROM charges WHERE vin=$1 AND import_id IS NULL AND ended_at IS NOT NULL AND started_at > now() - make_interval(days => $2)`, [vin, HABIT_DAYS])).rows[0]!;

  // Bieżąca pojemność i zasięg: mediana ostatnich 7 dni z danymi, żeby nie zależały od jednego odczytu
  const recent = history.slice(-7);
  const full = median(recent.map((x) => x.full_kwh));
  const peak = history.reduce<number | null>((m, x) => (x.full_kwh === null ? m : Math.max(m ?? 0, x.full_kwh)), null);
  const id = details.identity;
  return {
    generated_at: new Date().toISOString(),
    vehicle: {
      model: id.model, year: id.year, drive_unit: id.drive_unit, battery_type: id.battery_type, battery_label: id.battery_label,
      vin_last6: realVin(vin).slice(-6), odometer_km: c.odometerKm,
    },
    battery: {
      full_kwh: full, full_kwh_estimated: estimated && full !== null, range_at_100_km: median(recent.map((x) => x.range_at_100_km)),
      cycles: peak && c.lifetimeChargedKwh ? c.lifetimeChargedKwh / peak : null,
      imbalance_mv: median(daily.slice(-30).map((d) => n(d.imbalance))),
      tesla_soh_pct: details.battery.tesla_soh_pct, tesla_soh_at: details.battery.tesla_soh_at, tesla_capacity_kwh: details.battery.tesla_capacity_kwh,
    },
    trend: capacityTrend(history),
    lifetime: {
      charged_kwh: c.lifetimeChargedKwh, dc_share_pct: r.derived.dcSharePct, used_kwh: c.lifetimeUsedKwh, regen_kwh: c.lifetimeRegenKwh,
      wh_per_km: details.lifetime.lifetime_wh_per_km,
    },
    charging: {
      days: HABIT_DAYS, charges: ch.charges, dc_charges: ch.dc, energy_added_kwh: n(ch.energy), avg_start_soc_pct: n(ch.s0), avg_end_soc_pct: n(ch.s1), full_charges: ch.full,
    },
    warranty: batteryWarranty(details.warranty),
    months: months.slice(-12),
    history,
  };
}
