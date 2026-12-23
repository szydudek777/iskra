/** Oś czasu odtwarzania przejazdu: gdzie jest auto w danym momencie. Bez Leafleta i Reacta. */

export interface TrackPoint { ts: string; lat: number; lon: number; speed_kmh?: number | null; soc?: number | null }

export interface Track {
  points: TrackPoint[];
  /** Moment każdego punktu na osi odtwarzania, 0–1 (długie postoje są skrócone) */
  at: number[];
  /** Droga od startu do każdego punktu (m) */
  dist: number[];
  /** Czas odtwarzania w tempie 1× (s) */
  seconds: number;
}

export interface Frame { lat: number; lon: number; heading: number; ts: number; speed: number | null; soc: number | null }

const RAD = Math.PI / 180;
/** Dłuższy postój (korek, przerwa) trwa w odtwarzaniu tyle, co postój tej długości (s) */
const MAX_STOP_S = 20;
/** Poniżej tej odległości między punktami uznajemy, że auto stoi (m) */
const STOP_M = 30;
/** Kierunek liczymy z odcinka drogi wokół auta, żeby drgania GPS nie obracały ikony (m) */
const HEADING_M = 20;

/** Odległość w metrach (przybliżenie płaskie, wystarcza między sąsiednimi punktami trasy) */
function meters(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const x = (b.lon - a.lon) * Math.cos(((a.lat + b.lat) / 2) * RAD);
  return Math.hypot(x, b.lat - a.lat) * 111_320;
}

export function buildTrack(points: TrackPoint[]): Track | null {
  if (points.length < 2) return null;
  const time = [0], dist = [0];
  for (let i = 1; i < points.length; i++) {
    const m = meters(points[i - 1], points[i]);
    const s = Math.max(0, (Date.parse(points[i].ts) - Date.parse(points[i - 1].ts)) / 1000);
    time.push(time[i - 1] + (m < STOP_M ? Math.min(s, MAX_STOP_S) : s));
    dist.push(dist[i - 1] + m);
  }
  const total = time[time.length - 1], length = dist[dist.length - 1];
  if (!(total > 0) || length < STOP_M) return null;
  return { points, at: time.map((s) => s / total), dist, seconds: Math.min(75, 15 + (length / 1000) * 0.6) };
}

/** Indeks odcinka, w którym leży wartość (tablica rosnąca): a[i] <= v <= a[i+1] */
function segmentAt(a: number[], v: number) {
  let lo = 0, hi = a.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (a[mid] <= v) lo = mid; else hi = mid;
  }
  return lo;
}

function between({ points }: Track, a: number[], v: number) {
  const i = segmentAt(a, v);
  const span = a[i + 1] - a[i];
  const f = span > 0 ? Math.max(0, Math.min(1, (v - a[i]) / span)) : 0;
  const p = points[i], q = points[i + 1];
  return { i, f, lat: p.lat + (q.lat - p.lat) * f, lon: p.lon + (q.lon - p.lon) * f };
}

/** Położenie, kierunek (stopnie od północy) i odczyty auta w momencie t (0–1). */
export function frameAt(track: Track, t: number): Frame {
  const { points, dist } = track;
  const { i, f, lat, lon } = between(track, track.at, t);
  const d = dist[i] + (dist[i + 1] - dist[i]) * f;
  const length = dist[dist.length - 1];
  const back = between(track, dist, Math.max(0, d - HEADING_M)), ahead = between(track, dist, Math.min(length, d + HEADING_M));
  const heading = Math.atan2((ahead.lon - back.lon) * Math.cos(lat * RAD), ahead.lat - back.lat) / RAD;
  const near = f < 0.5 ? points[i] : points[i + 1];
  const t0 = Date.parse(points[i].ts), t1 = Date.parse(points[i + 1].ts);
  return { lat, lon, heading, ts: t0 + (t1 - t0) * f, speed: near.speed_kmh ?? null, soc: near.soc ?? null };
}
