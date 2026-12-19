import { describe, expect, it } from 'vitest';
import { analyzeIdle } from '../src/lib/idle.js';

const t = (s: string) => new Date(s);

describe('analyzeIdle', () => {
  const base = {
    from: t('2026-12-01T00:00:00Z'), to: t('2026-12-03T00:00:00Z'),
    batteryKwh: 75, whPerKm: 150, currentSoc: 60,
  };

  it('liczy postój między jazdami, sen i ubytek baterii', () => {
    const r = analyzeIdle({
      ...base,
      activities: [
        { start: t('2026-12-01T07:00:00Z'), end: t('2026-12-01T08:00:00Z'), socStart: 80, socEnd: 75 },
        { start: t('2026-12-02T08:00:00Z'), end: t('2026-12-02T09:00:00Z'), socStart: 74, socEnd: 70 },
      ],
      events: [
        { ts: t('2026-12-01T06:55:00Z'), online: true },
        { ts: t('2026-12-01T09:00:00Z'), online: false },
        { ts: t('2026-12-02T07:55:00Z'), online: true },
      ],
    });
    const night = r.periods.find((p) => !p.ongoing)!;
    expect(night.hours).toBe(24);
    expect(night.lossPct).toBe(1);
    expect(night.awakeHours).toBeCloseTo(1 + 5 / 60, 5);
    expect(night.asleepHours).toBeCloseTo(23 - 5 / 60, 5);
    expect(night.lossKwh).toBeCloseTo(0.75);
    expect(night.lossKm).toBeCloseTo(5);
    // Trwający postój: od 09:00 do końca okna, SoC 70 → 60
    const now = r.periods.find((p) => p.ongoing)!;
    expect(now.hours).toBe(15);
    expect(now.lossPct).toBe(10);
    expect(r.summary.pctPerDay).toBeCloseTo((11 / 39) * 24, 5);
  });

  it('pomija ubytek przy krótkim postoju i przy niezarejestrowanym ładowaniu', () => {
    const r = analyzeIdle({
      ...base, currentSoc: 90, events: [],
      activities: [
        { start: t('2026-12-01T07:00:00Z'), end: t('2026-12-01T08:00:00Z'), socStart: 80, socEnd: 75 },
        { start: t('2026-12-01T09:00:00Z'), end: t('2026-12-01T10:00:00Z'), socStart: 75, socEnd: 70 },
      ],
    });
    expect(r.periods.every((p) => p.lossPct === null)).toBe(true);
    expect(r.summary.pctPerDay).toBeNull();
    expect(r.summary.unknownHours).toBeCloseTo(1 + 38);
  });

  it('dzieli postój na dni w strefie Europe/Warsaw', () => {
    const r = analyzeIdle({
      ...base, events: [{ ts: t('2026-11-30T00:00:00Z'), online: false }],
      activities: [
        { start: t('2026-12-01T20:00:00Z'), end: t('2026-12-01T21:00:00Z'), socStart: 50, socEnd: 48 },
        { start: t('2026-12-02T21:00:00Z'), end: t('2026-12-02T22:00:00Z'), socStart: 46, socEnd: 44 },
      ],
    });
    // 21:00Z = 22:00 w Warszawie: 2 h 1 grudnia, 22 h 2 grudnia
    const d1 = r.days.find((d) => d.day === '2026-12-01')!;
    const d2 = r.days.find((d) => d.day === '2026-12-02')!;
    expect(d1.asleepHours).toBeCloseTo(2);
    expect(d2.asleepHours).toBeCloseTo(22 + 1); // plus trwający postój od 22:00Z do 24:00Z = 23:00–01:00 w Warszawie (1 h tego dnia)
    expect(d1.lossPct! + d2.lossPct!).toBeGreaterThan(1.9);
  });
});

describe('postoje miesiąc po miesiącu', () => {
  it('sumuje dni w miesiące', async () => {
    const { groupIdleByMonth } = await import('../src/lib/idle.js');
    const d = (day: string, lossPct: number | null) => ({ day, asleepHours: 10, awakeHours: 2, unknownHours: 0, lossPct, lossKm: lossPct });
    expect(groupIdleByMonth([d('2026-11-30', 1), d('2026-12-01', 0.5), d('2026-12-02', null)])).toEqual([
      { day: '2026-11', asleepHours: 10, awakeHours: 2, unknownHours: 0, lossPct: 1, lossKm: 1 },
      { day: '2026-12', asleepHours: 20, awakeHours: 4, unknownHours: 0, lossPct: 0.5, lossKm: 0.5 },
    ]);
  });
});
