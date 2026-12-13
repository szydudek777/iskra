import { describe, it, expect } from 'vitest';
import { TripDetector } from '../src/lib/detector.js';
import { snapshot, parseTopic } from '../src/lib/telemetry.js';

const t = (min: number) => new Date(Date.UTC(2026, 0, 1, 8, min));

describe('TripDetector', () => {
  it('wykrywa jazdę od biegu D do P', () => {
    const d = new TripDetector();
    expect(d.update(t(0), snapshot({ Gear: 'ShiftStateP' }))).toEqual([]);
    expect(d.update(t(1), snapshot({ Gear: 'ShiftStateD' })).map((e) => e.type)).toEqual(['drive_start']);
    expect(d.update(t(5), snapshot({ Gear: 'ShiftStateR' }))).toEqual([]);
    expect(d.update(t(9), snapshot({ Gear: 'ShiftStateP' })).map((e) => e.type)).toEqual(['drive_end']);
  });

  it('bez biegu korzysta z prędkości', () => {
    const d = new TripDetector();
    expect(d.update(t(0), snapshot({ VehicleSpeed: 30 })).map((e) => e.type)).toEqual(['drive_start']);
  });

  it('zamyka jazdę po braku danych', () => {
    const d = new TripDetector({ timeoutMs: 10 * 60_000 });
    d.update(t(0), snapshot({ Gear: 'ShiftStateD' }));
    const ev = d.tick(t(11));
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ type: 'drive_end', reason: 'timeout', ts: t(0) });
  });

  it('wykrywa sesję ładowania', () => {
    const d = new TripDetector();
    expect(d.update(t(0), snapshot({ DetailedChargeState: 'DetailedChargeStateCharging' })).map((e) => e.type)).toEqual(['charge_start']);
    expect(d.update(t(60), snapshot({ DetailedChargeState: 'DetailedChargeStateComplete' })).map((e) => e.type)).toEqual(['charge_end']);
  });
});

describe('snapshot', () => {
  it('przelicza mile na km i czyta wartości jako tekst', () => {
    const s = snapshot({ VehicleSpeed: '62.137', Odometer: 1000, Location: { latitude: 52.2, longitude: 21.0 }, Gear: 'ShiftStateD' });
    expect(s.speedKmh).toBeCloseTo(100, 1);
    expect(s.odometerKm).toBeCloseTo(1609.344, 2);
    expect(s.location).toEqual({ lat: 52.2, lon: 21.0 });
    expect(s.gear).toBe('D');
  });
});

describe('parseTopic', () => {
  it('rozpoznaje tematy MQTT z fleet-telemetry', () => {
    expect(parseTopic('telemetry/VIN1/v/Soc', 'telemetry')).toEqual({ vin: 'VIN1', kind: 'v', field: 'Soc' });
    expect(parseTopic('telemetry/VIN1/connectivity', 'telemetry')).toEqual({ vin: 'VIN1', kind: 'connectivity' });
    expect(parseTopic('telemetry/VIN1/alerts/x/current', 'telemetry')).toBeNull();
    expect(parseTopic('other/VIN1/v/Soc', 'telemetry')).toBeNull();
  });
});

import { batterySnapshot } from '../src/lib/telemetry.js';
describe('batterySnapshot', () => {
  it('liczy rozrzut ogniw, moc pakietu i odczytuje stan BMS', () => {
    const b = batterySnapshot({
      BrickVoltageMin: 3.912, BrickVoltageMax: '3.927', PackVoltage: 390, PackCurrent: -25.5,
      BMSState: 'BMSStateDrive', BatteryHeaterOn: false, IdealBatteryRange: 200, NominalFullPackEnergyKwh: 72.4,
    });
    expect(b.imbalanceMv).toBeCloseTo(15, 6);
    expect(b.packPowerKw).toBeCloseTo(-9.945, 6);
    expect(b.bmsState).toBe('Drive');
    expect(b.heaterOn).toBe(false);
    expect(b.idealRangeKm).toBeCloseTo(321.87, 1);
    expect(b.nominalFullKwh).toBe(72.4);
  });
});
