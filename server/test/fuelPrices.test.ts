import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { colIndex, readSheet } from '../src/lib/xlsx.js';
import { lastMonday, makePricer, monthKey, monthlyAverages, parseBulletin } from '../src/lib/fuelPrices.js';
import { FUEL_DEFAULTS } from '../src/lib/settings.js';

// Wycinek prawdziwego pliku historii Biuletynu Naftowego KE (PL, DE, średnia UE; 2026-10-05 … 2026-12-14)
const fixture = readFileSync(new URL('./fixtures/oil-bulletin-mini.xlsx', import.meta.url));

describe('czytnik XLSX', () => {
  it('numer kolumny z adresu', () => {
    expect(colIndex('A1')).toBe(0);
    expect(colIndex('Z9')).toBe(25);
    expect(colIndex('AA3')).toBe(26);
    expect(colIndex('FR1')).toBe(173);
  });
  it('czyta arkusz po nazwie', () => {
    const rows = readSheet(fixture, 'Prices with taxes');
    expect(rows[0]).toContain('PL_price_with_tax_euro95');
    expect(typeof rows[3][0]).toBe('number');
    expect(() => readSheet(fixture, 'Nie ma')).toThrow();
  });
});

describe('ceny paliw z biuletynu', () => {
  const weeks = parseBulletin(readSheet(fixture, 'Prices with taxes'));

  it('notowania tygodniowe w euro i złotych', () => {
    const w = weeks.find((x) => x.country === 'PL' && x.fuel === 'petrol' && x.date === '2026-12-14')!;
    expect(w.eurPerL).toBeCloseTo(1.3032, 3);
    expect(w.eurPln).toBeCloseTo(4.466, 2);
    expect(w.plnPerL).toBeCloseTo(5.82, 2);
    expect(weeks.some((x) => x.country === 'DE' && x.fuel === 'diesel')).toBe(true);
    expect(weeks.some((x) => x.country === 'EU')).toBe(true);
  });

  it('miesiąc liczy się dopiero z notowaniem z ostatniego poniedziałku', () => {
    expect(lastMonday('2026-11')).toBe('2026-11-30');
    expect(lastMonday('2026-12')).toBe('2026-12-28');
    const months = monthlyAverages(weeks);
    const pl = months.filter((m) => m.country === 'PL' && m.fuel === 'petrol');
    expect(pl.map((m) => m.month)).toEqual(['2026-10', '2026-11']); // grudzień jeszcze trwa
    const nov = pl.find((m) => m.month === '2026-11')!;
    expect(nov.weeks).toBe(5);
    expect(nov.plnPerL).toBeCloseTo(5.9988, 3);
  });

  it('miesiąc w czasie polskim', () => {
    expect(monthKey('2026-11-30T23:30:00Z')).toBe('2026-12');
    expect(monthKey('2026-06-30T21:30:00Z')).toBe('2026-06');
  });
});

describe('koszt paliwa wg miesiąca', () => {
  const history = [{ month: '2026-10', plnPerL: 6.2 }, { month: '2026-11', plnPerL: 6.0 }];
  const auto = makePricer({ ...FUEL_DEFAULTS }, history);

  it('domyślnie 8 l/100 km i ceny z Polski', () => {
    expect(FUEL_DEFAULTS).toMatchObject({ source: 'auto', country: 'PL', fuelType: 'petrol', lPer100km: 8 });
  });
  it('każdy miesiąc po swojej cenie, historia się nie zmienia', () => {
    expect(auto.cost(100, '2026-10-15T10:00:00Z')).toBeCloseTo(49.6);
    expect(auto.cost(100, '2026-11-15T10:00:00Z')).toBeCloseTo(48);
    expect(auto.at('2026-10').priceKind).toBe('auto');
  });
  it('bieżący miesiąc po ostatniej znanej średniej, starsze daty po najstarszej', () => {
    const dec = auto.at('2026-12-10T10:00:00Z');
    expect(dec.pricePerL).toBe(6.0);
    expect(dec.priceMonth).toBe('2026-11');
    expect(dec.priceKind).toBe('estimate');
    expect(auto.at('2020-01').pricePerL).toBe(6.2);
  });
  it('suma po miesiącach', () => {
    expect(auto.costByMonth([{ month: '2026-10', km: 100 }, { month: '2026-11', km: 50 }])).toBeCloseTo(49.6 + 24);
    expect(auto.costByMonth([])).toBe(0);
  });
  it('cena ręczna albo brak danych z kraju: cena z Ustawień', () => {
    const manual = makePricer({ ...FUEL_DEFAULTS, source: 'manual', pricePerL: 7, lPer100km: 6 }, history);
    expect(manual.cost(100, '2026-10-15')).toBeCloseTo(42);
    expect(manual.at('2026-10').priceKind).toBe('manual');
    const empty = makePricer({ ...FUEL_DEFAULTS, pricePerL: 6.5 }, []);
    expect(empty.cost(100, '2026-10-15')).toBeCloseTo(52);
  });
});
