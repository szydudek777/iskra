import { describe, expect, it } from 'vitest';
import { compareToTypical, curveBins, curveInsights, curveStats, typicalCurve, type CurveSample } from '../src/lib/chargeCurve.js';

const t0 = Date.parse('2026-12-10T12:00:00Z');

/** Sztuczne ładowanie DC: 10→80% w 28 min, szczyt 200 kW do 30%, potem liniowy spadek do 50 kW przy 80%. */
function dcSession(scale = 1, temp = 30): CurveSample[] {
  const out: CurveSample[] = [];
  for (let i = 0; i <= 28 * 3; i++) {          // próbka co 20 s
    const min = i / 3;
    const soc = 10 + (70 * min) / 28;
    const kw = soc <= 30 ? 200 : 200 - ((soc - 30) / 50) * 150;
    out.push({ ts: new Date(t0 + min * 60_000), soc: Math.round(soc), powerKw: kw * scale, moduleTempMax: temp + min / 4 });
  }
  return out;
}

describe('krzywa ładowania', () => {
  it('liczy szczyt, średnią moc, czas 10→80 i spadek mocy', () => {
    const s = curveStats(dcSession());
    expect(s.peak_kw).toBe(200);
    expect(s.peak_soc).toBeLessThanOrEqual(12);
    expect(s.minutes_10_80).toBeCloseTo(28, 0);
    expect(s.minutes_20_80).toBeLessThan(28);
    expect(s.soc_start).toBe(10);
    expect(s.soc_end).toBe(80);
    expect(s.avg_kw!).toBeGreaterThan(120);
    expect(s.avg_kw!).toBeLessThan(200);
    // moc < 100 kW od ok. 63% (200 - (soc-30)/50*150 < 100 → soc > 63,3)
    expect(s.taper_soc).toBeGreaterThanOrEqual(62);
    expect(s.taper_soc).toBeLessThanOrEqual(66);
    expect(s.energy_kwh!).toBeCloseTo((s.avg_kw! * 28) / 60, 0);
    expect(s.temp_start).toBe(30);
  });

  it('pomija długie przerwy w danych przy średniej mocy', () => {
    const a: CurveSample[] = [
      { ts: new Date(t0), soc: 50, powerKw: 11 },
      { ts: new Date(t0 + 60_000), soc: 50, powerKw: 11 },
      { ts: new Date(t0 + 3_600_000), soc: 60, powerKw: 11 },
    ];
    const s = curveStats(a);
    expect(s.avg_kw).toBe(11);
    expect(s.energy_kwh).toBeCloseTo(11 / 60, 2);
  });

  it('grupuje moc po procentach baterii i pomija zerową moc', () => {
    const bins = curveBins([
      { ts: new Date(t0), soc: 20.4, powerKw: 100 },
      { ts: new Date(t0 + 1), soc: 20.9, powerKw: 120 },
      { ts: new Date(t0 + 2), soc: 21, powerKw: 0 },
    ]);
    expect(bins).toEqual([{ soc: 20, power_kw: 110, n: 2 }]);
  });

  it('typowa krzywa to mediana sesji, a porównanie pokazuje wolniejsze ładowanie', () => {
    const typical = typicalCurve([dcSession(1), dcSession(1.1), dcSession(0.9)]);
    expect(typical.find((b) => b.soc === 15)?.power_kw).toBe(200);
    expect(typical[0].sessions).toBe(3);
    const cmp = compareToTypical(dcSession(0.6), typical)!;
    expect(cmp.diff_pct).toBe(-40);
    expect(cmp.overlap[0]).toBe(10);
  });

  it('wnioski: zimna bateria przy wolnym DC, płaska krzywa AC z fazami', () => {
    const cold = curveStats(dcSession(0.6, 8));
    const msg = curveInsights(cold, true, { diff_pct: -40 });
    expect(msg.some((m) => m.includes('Zimna bateria'))).toBe(true);
    const ac = curveStats(Array.from({ length: 20 }, (_, i) => ({ ts: new Date(t0 + i * 60_000), soc: 50 + i / 4, powerKw: 11, chargerVoltage: 230, chargerAmps: 16 })));
    const acMsg = curveInsights(ac, false, null);
    expect(acMsg[0]).toContain('230 V, 16 A, 3 fazy');
  });

  it('bez danych zwraca puste statystyki', () => {
    const s = curveStats([]);
    expect(s.peak_kw).toBeNull();
    expect(s.minutes).toBeNull();
    expect(curveBins([])).toEqual([]);
  });
});
