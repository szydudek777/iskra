import { describe, expect, it } from 'vitest';

// period.ts korzysta z bazy tylko w resolvePeriod; same granice liczymy bez bazy
process.env.DATABASE_URL ??= 'postgres://nikt@127.0.0.1:1/brak';
process.env.SESSION_SECRET ??= 'test';
const { periodBounds, warsawToday } = await import('../src/lib/period.js');

describe('okresy raportów', () => {
  const today = '2026-12-19';
  it('bieżące okresy', () => {
    expect(periodBounds('this_month', today)).toEqual({ start: '2026-12-01', end: '2027-01-01' });
    expect(periodBounds('this_quarter', today)).toEqual({ start: '2026-10-01', end: '2027-01-01' });
    expect(periodBounds('this_half', today)).toEqual({ start: '2026-07-01', end: '2027-01-01' });
    expect(periodBounds('this_half', '2026-03-05')).toEqual({ start: '2026-01-01', end: '2026-07-01' });
    expect(periodBounds('this_year', today)).toEqual({ start: '2026-01-01', end: '2027-01-01' });
  });
  it('poprzednie okresy przechodzą przez granicę roku', () => {
    expect(periodBounds('last_month', '2026-01-10')).toEqual({ start: '2025-12-01', end: '2026-01-01' });
    expect(periodBounds('last_quarter', '2026-02-10')).toEqual({ start: '2025-10-01', end: '2026-01-01' });
  });
  it('konkretny miesiąc, kwartał, półrocze i rok', () => {
    expect(periodBounds('2026-02', today)).toEqual({ start: '2026-02-01', end: '2026-03-01' });
    expect(periodBounds('2026-Q4', today)).toEqual({ start: '2026-10-01', end: '2027-01-01' });
    expect(periodBounds('2025-H1', today)).toEqual({ start: '2025-01-01', end: '2025-07-01' });
    expect(periodBounds('2025', today)).toEqual({ start: '2025-01-01', end: '2026-01-01' });
  });
  it('dowolny zakres dni: oba dni włącznie', () => {
    expect(periodBounds('2026-01-05..2026-02-10', today)).toEqual({ start: '2026-01-05', end: '2026-02-11' });
    expect(periodBounds('2026-12-31..2026-12-31', today)).toEqual({ start: '2026-12-31', end: '2027-01-01' });
  });
  it('odrzuca błędne okresy', () => {
    for (const p of ['wczoraj', '2026-13', '2026-Q5', '2026-H3', '2026-02-30..2026-03-01', '2026-03-01..2026-02-01', '2000-01-01..2026-01-01', '']) {
      expect(periodBounds(p, today), p).toBeNull();
    }
  });
  it('dzisiejsza data w czasie polskim', () => {
    expect(warsawToday(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01');
    expect(warsawToday(new Date('2026-07-01T21:59:00Z'))).toBe('2026-07-01');
  });
});
