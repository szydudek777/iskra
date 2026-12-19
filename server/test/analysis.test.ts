import { describe, it, expect } from 'vitest';
import { computeDriveStats, segmentProfile, type PositionPoint } from '../src/lib/analysis.js';
import { routeKey, haversineKm, downsample } from '../src/lib/geo.js';

const pt = (min: number, lat: number, o: Partial<PositionPoint> = {}): PositionPoint => ({
  ts: new Date(Date.UTC(2026, 0, 1, 8, min)), lat, lon: 21, speed_kmh: 60, odometer_km: null, soc: null, energy_kwh: null, outside_temp: 10, ...o,
});

describe('computeDriveStats', () => {
  it('liczy dystans z licznika i energię z EnergyRemaining', () => {
    const s = computeDriveStats([pt(0, 52.0, { odometer_km: 100, energy_kwh: 60 }), pt(20, 52.2, { odometer_km: 120, energy_kwh: 57 })], 75);
    expect(s.distance_km).toBe(20);
    expect(s.energy_kwh).toBe(3);
    expect(s.wh_per_km).toBe(150);
    expect(s.avg_speed_kmh).toBe(60);
    expect(s.duration_min).toBe(20);
  });

  it('bez licznika używa GPS, bez EnergyRemaining używa SoC × pojemność', () => {
    const s = computeDriveStats([pt(0, 52.0, { soc: 80 }), pt(10, 52.1, { soc: 78 })], 75);
    expect(s.distance_km).toBeCloseTo(haversineKm(52.0, 21, 52.1, 21), 6);
    expect(s.energy_kwh).toBeCloseTo(1.5, 6);
  });

  it('profil odcinków dzieli trasę na ~1 km', () => {
    const pts = Array.from({ length: 31 }, (_, i) => pt(i, 52 + i * 0.001, { energy_kwh: 60 - i * 0.02 }));
    const segs = segmentProfile(pts, 1);
    expect(segs.length).toBeGreaterThanOrEqual(3);
    expect(segs[0].wh_per_km).toBeGreaterThan(0);
  });
});

describe('routeKey', () => {
  it('używa nazwanych miejsc, a poza nimi siatki ~1 km', () => {
    const places = [{ id: 1, name: 'Dom', lat: 52.0, lon: 21.0, radius_m: 200, price_per_kwh: 0.9 }];
    expect(routeKey(places, { lat: 52.0005, lon: 21.0 }, { lat: 52.3, lon: 21.2 })).toBe('place:1>grid:5230:2120');
  });
  it('downsample zachowuje końce', () => {
    const xs = Array.from({ length: 100 }, (_, i) => i);
    const d = downsample(xs, 10);
    expect(d).toHaveLength(10);
    expect(d[0]).toBe(0);
    expect(d[9]).toBe(99);
  });
});

describe('średnia prędkość', () => {
  it('ukrywa wynik bez sensu', async () => {
    const { plausibleAvgSpeed } = await import('../src/lib/analysis.js');
    expect(plausibleAvgSpeed(30, 0.5)).toBe(60);
    // 7,7 km zapisane z czasem 0 min (przypadek z 14 grudnia) i krócej niż minuta
    expect(plausibleAvgSpeed(7.7, 0)).toBeNull();
    expect(plausibleAvgSpeed(7.7, 0.9 / 3600 * 60)).toBeNull();
    expect(plausibleAvgSpeed(300, 1)).toBeNull();
    expect(plausibleAvgSpeed(null, 1)).toBeNull();
  });
});
