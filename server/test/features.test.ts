import { describe, expect, it } from 'vitest';
import { chargeEfficiency, chargeGridEnergy, fuelCost, kmFromEnergy } from '../src/lib/costs.js';
import { stretchesBetweenCharges } from '../src/lib/records.js';
import { batteryForecast } from '../src/lib/forecast.js';
import { evaluateRules } from '../src/lib/notify.js';
import { chargeCounter, cleanVersion, snapshot, windowOpen } from '../src/lib/telemetry.js';
import { NOTIFY_DEFAULTS } from '../src/lib/settings.js';

const t = (s: string) => new Date(s);

describe('koszty', () => {
  it('liczy koszt paliwa', () => {
    expect(fuelCost(100, { pricePerL: 6, lPer100km: 7 })).toBeCloseTo(42);
    expect(fuelCost(null, { pricePerL: 6, lPer100km: 7 })).toBeNull();
    expect(fuelCost(100, { pricePerL: 0, lPer100km: 7 })).toBeNull();
  });
  it('sprawność ładowania odrzuca nierealne wyniki', () => {
    expect(chargeEfficiency(10, 9)).toBeCloseTo(90);
    expect(chargeEfficiency(10, 11)).toBeNull();
    expect(chargeEfficiency(10, 2)).toBeNull();
    expect(chargeEfficiency(0.2, 0.2)).toBeNull();
    expect(chargeEfficiency(null, 5)).toBeNull();
  });
  it('energia z sieci: nieaktualny licznik z poprzedniej sesji nie liczy się', () => {
    // 30 s wpięcia: licznik nie zdążył się zmienić (29,2 z poprzedniego ładowania), bateria bez zmian
    expect(chargeGridEnergy(29.2, 29.2, 0.05)).toBeCloseTo(0.05);
    expect(chargeGridEnergy(29.2, 29.2, -0.1)).toBe(0);
    expect(chargeGridEnergy(29.2, 29.2, null)).toBeNull();
    // licznik wyzerował się na nowej sesji i urósł
    expect(chargeGridEnergy(29.2, 10, 8.1)).toBe(10);
    expect(chargeGridEnergy(0, 10, 8.1)).toBe(10);
    // brak licznika na starcie (starsze ładowania / restart)
    expect(chargeGridEnergy(null, 10, 8.1)).toBe(10);
  });
  it('licznik ładowania zgodny z rodzajem ładowarki', () => {
    expect(chargeCounter({ ACChargingEnergyIn: 10, DCChargingEnergyIn: 29.2, FastChargerPresent: false })).toBe(10);
    expect(chargeCounter({ ACChargingEnergyIn: 10, DCChargingEnergyIn: 29.2, FastChargerPresent: true })).toBe(29.2);
    expect(chargeCounter({ ACChargingEnergyIn: 10, DCChargingEnergyIn: 29.2 })).toBe(29.2);
    expect(chargeCounter({})).toBeNull();
  });
  it('przelicza energię na km', () => {
    expect(kmFromEnergy(15, 150)).toBeCloseTo(100);
    expect(kmFromEnergy(15, null)).toBeNull();
  });
});

describe('rekordy', () => {
  const d = (id: number, start: string, end: string, km: number) => ({ id, started_at: t(start), ended_at: t(end), distance_km: km, start_soc: 90, end_soc: 50 });
  it('sumuje jazdy między ładowaniami', () => {
    const s = stretchesBetweenCharges(
      [d(1, '2026-12-01T08:00Z', '2026-12-01T10:00Z', 200), d(2, '2026-12-01T11:00Z', '2026-12-01T12:00Z', 120), d(3, '2026-12-02T08:00Z', '2026-12-02T09:00Z', 50)],
      [{ started_at: t('2026-12-01T20:00Z') }],
    );
    expect(s[0].distanceKm).toBe(320);
    expect(s[0].drives).toBe(2);
    expect(s[0].driveIds).toEqual([1, 2]);
    expect(s[1].distanceKm).toBe(50);
  });
  it('bez ładowań wszystko to jeden odcinek', () => {
    const s = stretchesBetweenCharges([d(2, '2026-12-01T11:00Z', '2026-12-01T12:00Z', 10), d(1, '2026-12-01T08:00Z', '2026-12-01T10:00Z', 5)], []);
    expect(s).toHaveLength(1);
    expect(s[0].distanceKm).toBe(15);
  });
});

describe('prognoza baterii', () => {
  it('liczy lata i kilometry do 1500 cykli', () => {
    const f = batteryForecast({ cycles: 44, cyclesPerMonth: 7.5, kmPerMonth: 5000, odometerKm: 30000 });
    expect(f.cyclesLeft).toBe(1456);
    expect(f.yearsLeft).toBeCloseTo(1456 / 7.5 / 12);
    expect(f.kmPerCycle).toBeCloseTo(30000 / 44);
    expect(f.kmAtEnd).toBeCloseTo(30000 + 1456 * (30000 / 44));
  });
  it('km na cykl z bieżącego tempa, gdy brak przebiegu', () => {
    const f = batteryForecast({ cycles: 44, cyclesPerMonth: 7.5, kmPerMonth: 5000, odometerKm: null });
    expect(f.kmPerCycle).toBeCloseTo(5000 / 7.5);
  });
  it('bez tempa nie zgaduje', () => {
    expect(batteryForecast({ cycles: 10, cyclesPerMonth: null, kmPerMonth: null, odometerKm: null }).yearsLeft).toBeNull();
  });
});

describe('telemetria', () => {
  it('rozpoznaje stan szyb i wersję', () => {
    expect(windowOpen('WindowStateOpened')).toBe(true);
    expect(windowOpen('WindowStatePartiallyOpen')).toBe(true);
    expect(windowOpen('WindowStateClosed')).toBe(false);
    expect(windowOpen(undefined)).toBeNull();
    expect(cleanVersion('2024.26.3 abc123')).toBe('2024.26.3');
  });
  it('podaje ciśnienie opon i oczekującą aktualizację', () => {
    const s = snapshot({ TpmsPressureFl: 2.9, TpmsPressureFr: '2.8', Version: '2024.26.3 x', SoftwareUpdateVersion: '2024.32.1' });
    expect(s.tires.fl).toBe(2.9);
    expect(s.tires.fr).toBe(2.8);
    expect(s.software.updateVersion).toBe('2024.32.1');
    expect(snapshot({ Version: '2024.26.3 x', SoftwareUpdateVersion: '2024.26.3' }).software.updateVersion).toBeNull();
  });
});

describe('powiadomienia', () => {
  const now = t('2026-12-14T20:00:00Z');
  const base = { now, driving: false, name: 'Iskra', settings: NOTIFY_DEFAULTS, raining: null };
  it('auto otwarte dłużej niż limit', () => {
    const a = evaluateRules({ ...base, state: { Locked: false, Gear: 'ShiftStateP', _LockedChangedAt: '2026-12-14T19:45:00Z' } });
    expect(a.map((x) => x.kind)).toEqual(['unlocked']);
    expect(a[0].ref).toBe('2026-12-14T19:45:00.000Z');
  });
  it('nie alarmuje przed czasem ani w trakcie jazdy', () => {
    expect(evaluateRules({ ...base, state: { Locked: false, _LockedChangedAt: '2026-12-14T19:55:00Z' } })).toEqual([]);
    expect(evaluateRules({ ...base, driving: true, state: { Locked: false, _LockedChangedAt: '2026-12-14T19:00:00Z' } })).toEqual([]);
  });
  it('deszcz przy otwartych szybach', () => {
    const state = { FdWindow: 'WindowStateOpened', RpWindow: 'WindowStateClosed', Locked: true };
    expect(evaluateRules({ ...base, raining: true, state }).map((x) => x.kind)).toEqual(['rain']);
    expect(evaluateRules({ ...base, raining: false, state })).toEqual([]);
  });
  it('nowa aktualizacja i wyłączone powiadomienia', () => {
    const state = { Version: '2024.26.3', SoftwareUpdateVersion: '2024.32.1' };
    expect(evaluateRules({ ...base, state })[0].ref).toBe('2024.32.1');
    expect(evaluateRules({ ...base, settings: { ...NOTIFY_DEFAULTS, update: false }, state })).toEqual([]);
  });
});
