const R = 6371; // km

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export interface Place { id: number; name: string; lat: number; lon: number; radius_m: number; price_per_kwh: number | null }

export function findPlace(places: Place[], lat: number, lon: number): Place | undefined {
  let best: Place | undefined;
  let bestD = Infinity;
  for (const p of places) {
    const d = haversineKm(lat, lon, p.lat, p.lon) * 1000;
    if (d <= p.radius_m && d < bestD) { best = p; bestD = d; }
  }
  return best;
}

/** Klucz lokalizacji: nazwane miejsce albo siatka ~1 km. */
export function locationKey(places: Place[], lat: number, lon: number): string {
  const p = findPlace(places, lat, lon);
  if (p) return `place:${p.id}`;
  const step = 0.01;
  return `grid:${Math.round(lat / step)}:${Math.round(lon / step)}`;
}

export function routeKey(places: Place[], start: { lat: number; lon: number }, end: { lat: number; lon: number }): string {
  return `${locationKey(places, start.lat, start.lon)}>${locationKey(places, end.lat, end.lon)}`;
}

/** Upraszcza listę punktów do maks. n elementów (równomierne próbkowanie, zachowuje końce). */
export function downsample<T>(points: T[], n: number): T[] {
  if (points.length <= n) return points;
  const out: T[] = [];
  const step = (points.length - 1) / (n - 1);
  for (let i = 0; i < n; i++) out.push(points[Math.round(i * step)]);
  return out;
}
