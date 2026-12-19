import { haversineKm, downsample } from './geo.js';

/** Najwyższa wiarygodna średnia prędkość jazdy, km/h */
export const MAX_AVG_SPEED_KMH = 250;

/**
 * Średnia prędkość z dystansu i czasu albo null, gdy wynik nie ma sensu:
 * jazda krótsza niż minuta (np. zapisana z czasem 0 min) albo wynik powyżej 250 km/h.
 */
export function plausibleAvgSpeed(distanceKm: number | null | undefined, hours: number | null | undefined): number | null {
  if (distanceKm === null || distanceKm === undefined || hours === null || hours === undefined) return null;
  if (!(hours >= 1 / 60) || !(distanceKm >= 0)) return null;
  const v = distanceKm / hours;
  return v <= MAX_AVG_SPEED_KMH ? v : null;
}

export interface PositionPoint {
  ts: Date;
  lat: number;
  lon: number;
  speed_kmh: number | null;
  odometer_km: number | null;
  soc: number | null;
  energy_kwh: number | null;
  outside_temp: number | null;
}

export interface DriveStats {
  distance_km: number | null;
  energy_kwh: number | null;
  wh_per_km: number | null;
  avg_speed_kmh: number | null;
  max_speed_kmh: number | null;
  avg_outside_temp: number | null;
  duration_min: number;
}

const first = <T>(arr: T[], f: (x: T) => number | null) => { for (const x of arr) { const v = f(x); if (v !== null) return v; } return null; };
const last = <T>(arr: T[], f: (x: T) => number | null) => first([...arr].reverse(), f);

/**
 * Statystyki jazdy z punktów GPS.
 * Dystans: z licznika (dokładniejszy), a gdy go brak, z sumy odcinków GPS.
 * Energia: spadek EnergyRemaining, a gdy go brak, spadek SoC × pojemność baterii.
 */
export function computeDriveStats(points: PositionPoint[], batteryKwh: number | null): DriveStats {
  const sorted = [...points].sort((a, b) => a.ts.getTime() - b.ts.getTime());
  const duration_min = sorted.length > 1 ? (sorted[sorted.length - 1].ts.getTime() - sorted[0].ts.getTime()) / 60_000 : 0;

  let distance: number | null = null;
  const o1 = first(sorted, (p) => p.odometer_km);
  const o2 = last(sorted, (p) => p.odometer_km);
  if (o1 !== null && o2 !== null && o2 >= o1) distance = o2 - o1;
  if (distance === null || distance === 0) {
    let gps = 0;
    for (let i = 1; i < sorted.length; i++) gps += haversineKm(sorted[i - 1].lat, sorted[i - 1].lon, sorted[i].lat, sorted[i].lon);
    distance = sorted.length > 1 ? gps : null;
  }

  let energy: number | null = null;
  const e1 = first(sorted, (p) => p.energy_kwh);
  const e2 = last(sorted, (p) => p.energy_kwh);
  if (e1 !== null && e2 !== null) energy = e1 - e2;
  else if (batteryKwh) {
    const s1 = first(sorted, (p) => p.soc);
    const s2 = last(sorted, (p) => p.soc);
    if (s1 !== null && s2 !== null) energy = ((s1 - s2) / 100) * batteryKwh;
  }

  const speeds = sorted.map((p) => p.speed_kmh).filter((v): v is number => v !== null);
  const temps = sorted.map((p) => p.outside_temp).filter((v): v is number => v !== null);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

  return {
    distance_km: distance,
    energy_kwh: energy,
    wh_per_km: distance && distance > 0.5 && energy !== null ? (energy * 1000) / distance : null,
    avg_speed_kmh: distance !== null && duration_min > 0 ? plausibleAvgSpeed(distance, duration_min / 60) : avg(speeds),
    max_speed_kmh: speeds.length ? Math.max(...speeds) : null,
    avg_outside_temp: avg(temps),
    duration_min,
  };
}

/**
 * Profil zużycia wzdłuż trasy: dla kolejnych odcinków (domyślnie ~1 km)
 * liczy średnią prędkość i Wh/km. Służy do kolorowania trasy na mapie
 * i wykresu "gdzie trasa zjadała najwięcej energii".
 */
export function segmentProfile(points: PositionPoint[], segmentKm = 1) {
  const sorted = [...points].sort((a, b) => a.ts.getTime() - b.ts.getTime());
  const segments: { from_km: number; to_km: number; avg_speed_kmh: number | null; wh_per_km: number | null; path: [number, number][] }[] = [];
  let acc = 0, start = 0, segStartIdx = 0;
  for (let i = 1; i < sorted.length; i++) {
    acc += haversineKm(sorted[i - 1].lat, sorted[i - 1].lon, sorted[i].lat, sorted[i].lon);
    if (acc - start >= segmentKm || i === sorted.length - 1) {
      const seg = sorted.slice(segStartIdx, i + 1);
      const s = computeDriveStats(seg, null);
      const d = acc - start;
      const e = s.energy_kwh;
      segments.push({
        from_km: start, to_km: acc,
        avg_speed_kmh: s.duration_min > 0 && d / (s.duration_min / 60) <= MAX_AVG_SPEED_KMH ? d / (s.duration_min / 60) : null,
        wh_per_km: e !== null && d > 0.2 ? (e * 1000) / d : null,
        path: downsample(seg, 40).map((p) => [p.lat, p.lon] as [number, number]),
      });
      start = acc; segStartIdx = i;
    }
  }
  return segments;
}
