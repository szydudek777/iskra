/**
 * Analiza krzywej ładowania: jak moc zmienia się wraz z naładowaniem baterii.
 * Czysta logika (bez bazy), żeby łatwo ją testować.
 */

export interface CurveSample {
  ts: Date;
  soc: number | null;
  powerKw: number | null;
  moduleTempMin?: number | null;
  moduleTempMax?: number | null;
  chargerVoltage?: number | null;
  chargerAmps?: number | null;
}

export interface CurveBin { soc: number; power_kw: number; n: number }

export interface CurveStats {
  peak_kw: number | null;
  peak_soc: number | null;
  /** Średnia moc ważona czasem, tylko gdy auto faktycznie ładowało (moc > 0) */
  avg_kw: number | null;
  /** Poziom baterii, od którego moc spadła trwale poniżej połowy szczytu */
  taper_soc: number | null;
  soc_start: number | null;
  soc_end: number | null;
  minutes: number | null;
  /** Średnie tempo w punktach procentowych na minutę */
  soc_per_min: number | null;
  /** Czas między pierwszym osiągnięciem a i b procent, np. 10→80 */
  minutes_10_80: number | null;
  minutes_20_80: number | null;
  temp_start: number | null;
  temp_max: number | null;
  /** Energia policzona z mocy (całka), kWh */
  energy_kwh: number | null;
  /** Typowe dla AC: napięcie i prąd w połowie sesji */
  voltage: number | null;
  amps: number | null;
}

const MIN = 60_000;
/** Przerwa w danych dłuższa niż to nie liczy się do średniej mocy ani energii */
const MAX_GAP_MS = 5 * MIN;

const valid = (v: number | null | undefined): v is number => v !== null && v !== undefined && Number.isFinite(v);
const round = (v: number, d = 1) => Math.round(v * 10 ** d) / 10 ** d;
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Średnia moc dla każdego pełnego procenta baterii. */
export function curveBins(samples: CurveSample[], width = 1): CurveBin[] {
  const acc = new Map<number, { sum: number; n: number }>();
  for (const s of samples) {
    if (!valid(s.soc) || !valid(s.powerKw) || s.powerKw <= 0) continue;
    const k = Math.min(100, Math.floor(s.soc / width) * width);
    const a = acc.get(k) ?? { sum: 0, n: 0 };
    a.sum += s.powerKw; a.n += 1;
    acc.set(k, a);
  }
  return [...acc.entries()].sort((a, b) => a[0] - b[0]).map(([soc, a]) => ({ soc, power_kw: round(a.sum / a.n), n: a.n }));
}

/** Chwila, w której bateria pierwszy raz osiągnęła dany poziom (z interpolacją między odczytami). */
function timeAtSoc(samples: CurveSample[], target: number): number | null {
  const pts = samples.filter((s) => valid(s.soc));
  if (!pts.length || pts[0].soc! > target) return null;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    if (b.soc! >= target && a.soc! < target) {
      const f = (target - a.soc!) / (b.soc! - a.soc!);
      return a.ts.getTime() + f * (b.ts.getTime() - a.ts.getTime());
    }
    if (a.soc! >= target) return a.ts.getTime();
  }
  return pts[pts.length - 1].soc! >= target ? pts[pts.length - 1].ts.getTime() : null;
}

function span(samples: CurveSample[], from: number, to: number): number | null {
  const a = timeAtSoc(samples, from), b = timeAtSoc(samples, to);
  return a !== null && b !== null && b >= a ? round((b - a) / MIN) : null;
}

export function curveStats(samplesIn: CurveSample[]): CurveStats {
  const samples = [...samplesIn].sort((a, b) => a.ts.getTime() - b.ts.getTime());
  const socs = samples.map((s) => s.soc).filter(valid);
  const powered = samples.filter((s) => valid(s.powerKw) && s.powerKw > 0);

  // Szczyt: najwyższa moc (pojedynczy odczyt), poziom baterii z tego odczytu albo najbliższego wcześniejszego
  let peak: CurveSample | null = null;
  for (const s of powered) if (!peak || s.powerKw! > peak.powerKw!) peak = s;
  let peakSoc: number | null = null;
  if (peak) {
    const before = samples.filter((s) => s.ts <= peak!.ts && valid(s.soc));
    peakSoc = before.length ? before[before.length - 1].soc! : socs[0] ?? null;
  }

  // Średnia moc i energia: całka mocy po czasie (metoda trapezów), bez długich przerw w danych
  let energyH = 0, chargingMs = 0;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i];
    const dt = b.ts.getTime() - a.ts.getTime();
    if (dt <= 0 || dt > MAX_GAP_MS || !valid(a.powerKw) || !valid(b.powerKw)) continue;
    if (a.powerKw <= 0 && b.powerKw <= 0) continue;
    energyH += ((a.powerKw + b.powerKw) / 2) * (dt / 3_600_000);
    chargingMs += dt;
  }

  // Spadek mocy: pierwszy procent po szczycie, od którego mediana mocy w kolejnych procentach jest < 50% szczytu
  let taper: number | null = null;
  const bins = curveBins(samples);
  if (peak && peakSoc !== null && bins.length >= 3) {
    const after = bins.filter((b) => b.soc > peakSoc!);
    for (let i = 0; i < after.length; i++) {
      const rest = after.slice(i, i + 3).map((b) => b.power_kw);
      if (rest.length >= 2 && median(rest)! < peak.powerKw! * 0.5) { taper = after[i].soc; break; }
    }
  }

  const t0 = samples[0]?.ts.getTime(), t1 = samples[samples.length - 1]?.ts.getTime();
  const minutes = samples.length >= 2 ? round((t1 - t0) / MIN) : null;
  const socStart = socs.length ? socs[0] : null;
  const socEnd = socs.length ? socs[socs.length - 1] : null;
  const temps = samples.map((s) => s.moduleTempMax ?? s.moduleTempMin).filter(valid);
  const mid = powered[Math.floor(powered.length / 2)];

  return {
    peak_kw: peak ? round(peak.powerKw!) : null,
    peak_soc: peakSoc,
    avg_kw: chargingMs > 0 ? round(energyH / (chargingMs / 3_600_000)) : null,
    taper_soc: taper,
    soc_start: socStart,
    soc_end: socEnd,
    minutes,
    soc_per_min: minutes && socStart !== null && socEnd !== null && minutes > 0 ? round((socEnd - socStart) / minutes, 2) : null,
    minutes_10_80: span(samples, 10, 80),
    minutes_20_80: span(samples, 20, 80),
    temp_start: temps.length ? temps[0] : null,
    temp_max: temps.length ? Math.max(...temps) : null,
    energy_kwh: chargingMs > 0 ? round(energyH, 2) : null,
    voltage: mid && valid(mid.chargerVoltage) ? round(mid.chargerVoltage, 0) : null,
    amps: mid && valid(mid.chargerAmps) ? round(mid.chargerAmps, 0) : null,
  };
}

/**
 * Typowa krzywa z wielu ładowań: dla każdego przedziału baterii mediana średnich mocy z poszczególnych sesji
 * (każde ładowanie liczy się raz, niezależnie od liczby próbek).
 */
export function typicalCurve(sessions: CurveSample[][], width = 5): (CurveBin & { sessions: number })[] {
  const perBin = new Map<number, number[]>();
  for (const s of sessions) for (const b of curveBins(s, width)) {
    const l = perBin.get(b.soc) ?? [];
    l.push(b.power_kw);
    perBin.set(b.soc, l);
  }
  return [...perBin.entries()].sort((a, b) => a[0] - b[0])
    .map(([soc, l]) => ({ soc, power_kw: round(median(l)!), n: l.length, sessions: l.length }));
}

/** O ile procent ta sesja była szybsza (+) lub wolniejsza (−) od typowej, w przedziałach baterii wspólnych dla obu. */
export function compareToTypical(session: CurveSample[], typical: CurveBin[], width = 5): { diff_pct: number; overlap: [number, number] } | null {
  const mine = new Map(curveBins(session, width).map((b) => [b.soc, b.power_kw]));
  let sm = 0, st = 0, lo = Infinity, hi = -Infinity;
  for (const t of typical) {
    const m = mine.get(t.soc);
    if (m === undefined || t.power_kw <= 0) continue;
    sm += m; st += t.power_kw; lo = Math.min(lo, t.soc); hi = Math.max(hi, t.soc + width);
  }
  if (st <= 0 || !Number.isFinite(lo)) return null;
  return { diff_pct: round(((sm - st) / st) * 100, 0), overlap: [lo, Math.min(100, hi)] };
}

/** Krótkie wnioski po polsku do pokazania pod wykresem. */
export function curveInsights(stats: CurveStats, fast: boolean, cmp: { diff_pct: number } | null): string[] {
  const out: string[] = [];
  if (fast) {
    if (stats.temp_start !== null && stats.temp_start < 20 && cmp && cmp.diff_pct <= -15)
      out.push(`Bateria na starcie miała ok. ${Math.round(stats.temp_start)}°C. Zimna bateria przyjmuje mniejszą moc: przed Superchargerem warto ustawić go w nawigacji, żeby auto podgrzało baterię.`);
    else if (stats.temp_start !== null && stats.temp_start < 15)
      out.push(`Bateria na starcie miała ok. ${Math.round(stats.temp_start)}°C, co może ograniczać moc ładowania.`);
    if (stats.soc_start !== null && stats.soc_start > 50)
      out.push(`Ładowanie zaczęło się od ${Math.round(stats.soc_start)}%. Najwyższa moc DC jest przy niskim poziomie baterii, więc ładowanie od 10–30% jest zwykle szybsze.`);
    if (stats.taper_soc !== null)
      out.push(`Od ok. ${stats.taper_soc}% moc spadła poniżej połowy szczytu. Ładowanie powyżej tego poziomu trwa zauważalnie dłużej.`);
    if (cmp) {
      if (cmp.diff_pct <= -15) out.push(`To ładowanie było o ${Math.abs(cmp.diff_pct)}% wolniejsze niż Twoje typowe ładowanie DC w tym samym zakresie baterii (może dzielona ładowarka albo zimna bateria).`);
      else if (cmp.diff_pct >= 10) out.push(`To ładowanie było o ${cmp.diff_pct}% szybsze niż Twoje typowe ładowanie DC w tym samym zakresie baterii.`);
      else out.push('Moc była zbliżona do Twojego typowego ładowania DC w tym samym zakresie baterii.');
    }
  } else if (stats.avg_kw !== null) {
    const v = stats.voltage, a = stats.amps;
    const phases = v !== null && a !== null && stats.avg_kw > 0 ? Math.round((stats.avg_kw * 1000) / (v * a)) : null;
    const detail = v !== null && a !== null ? ` (${v} V, ${a} A${phases && phases >= 1 && phases <= 3 ? `, ${phases === 1 ? '1 faza' : `${phases} fazy`}` : ''})` : '';
    out.push(`Ładowanie AC ma płaską krzywą: moc ogranicza ładowarka lub gniazdko${detail}, a nie bateria.`);
  }
  return out;
}
