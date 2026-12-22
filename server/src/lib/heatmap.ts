import { query } from '../db.js';
import type { Range } from './period.js';

/** Punkt trasy: [szerokość, długość] */
export type LatLon = [number, number];

/** Dłuższa przerwa między punktami GPS to utrata sygnału: linię przerywamy, żeby nie rysować prostej przez pola. */
const MAX_GAP_M = 2000;
/** Kolejne dokładności upraszczania tras (m); mniej dokładną bierzemy dopiero, gdy punktów jest za dużo. */
const TOLERANCES_M = [6, 15, 40, 100];
const MAX_POINTS = 60_000;
/** Bok kratki, w której liczymy przejazdy tą samą drogą (m) */
const CELL_M = 150;
/** Po tyle jazd naraz czytamy punkty z bazy, żeby długi okres nie zajmował całej pamięci */
const BATCH = 100;

const M_PER_DEG = 111_320;
const lonScale = (lat: number) => M_PER_DEG * Math.cos((lat * Math.PI) / 180);
const distM = (a: LatLon, b: LatLon) => Math.hypot((b[0] - a[0]) * M_PER_DEG, (b[1] - a[1]) * lonScale(a[0]));

/** Dzieli ślad w miejscach utraty sygnału GPS; pomija brak pozycji (0, 0) i pojedyncze punkty. */
export function splitTrack(points: LatLon[], maxGapM = MAX_GAP_M): LatLon[][] {
  const out: LatLon[][] = [];
  let cur: LatLon[] = [];
  for (const p of points) {
    if (Math.abs(p[0]) < 0.01 && Math.abs(p[1]) < 0.01) continue;
    if (cur.length && distM(cur[cur.length - 1], p) > maxGapM) { out.push(cur); cur = []; }
    cur.push(p);
  }
  out.push(cur);
  return out.filter((l) => l.length > 1);
}

/** Upraszczanie linii (Douglas–Peucker): zostają punkty odchylające trasę o więcej niż toleranceM. */
export function simplifyLine(line: LatLon[], toleranceM: number): LatLon[] {
  if (line.length < 3) return line;
  const kx = lonScale(line[0][0]);
  const keep = new Uint8Array(line.length);
  keep[0] = keep[line.length - 1] = 1;
  const stack: [number, number][] = [[0, line.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const ay = line[a][0], ax = line[a][1];
    const dx = (line[b][1] - ax) * kx, dy = (line[b][0] - ay) * M_PER_DEG;
    const len2 = dx * dx + dy * dy;
    let far = -1, max = toleranceM;
    for (let i = a + 1; i < b; i++) {
      const px = (line[i][1] - ax) * kx, py = (line[i][0] - ay) * M_PER_DEG;
      const f = len2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / len2)) : 0;
      const d = Math.hypot(px - f * dx, py - f * dy);
      if (d > max) { max = d; far = i; }
    }
    if (far > 0) { keep[far] = 1; stack.push([a, far], [far, b]); }
  }
  return line.filter((_, i) => keep[i]);
}

/** Ile różnych jazd przeszło przez najczęściej odwiedzaną kratkę ~150 m (każda jazda liczy się w kratce raz). */
export function maxPasses(tracks: LatLon[][][]): number {
  const cells = new Map<string, number>();
  let max = 0;
  for (const lines of tracks) {
    const seen = new Set<string>();
    for (const line of lines) {
      for (let i = 1; i < line.length; i++) {
        const [a, b] = [line[i - 1], line[i]];
        const steps = Math.max(1, Math.ceil(distM(a, b) / (CELL_M / 2)));
        for (let s = 0; s <= steps; s++) {
          const lat = a[0] + ((b[0] - a[0]) * s) / steps, lon = a[1] + ((b[1] - a[1]) * s) / steps;
          // Szerokość kratki liczona z zaokrąglonej szerokości geograficznej, więc jest wspólna dla wszystkich jazd
          seen.add(`${Math.round((lat * M_PER_DEG) / CELL_M)}:${Math.round((lon * lonScale(Math.round(lat))) / CELL_M)}`);
        }
      }
    }
    for (const c of seen) {
      const n = (cells.get(c) ?? 0) + 1;
      cells.set(c, n);
      if (n > max) max = n;
    }
  }
  return max;
}

interface Track { drive_id: number; started_at: Date; lines: LatLon[][] }

/** Ślady GPS wszystkich zakończonych jazd z okresu, uproszczone do narysowania na jednej mapie („gdzie jeździsz”). */
export async function driveHeatmap(vins: string[], range: Range) {
  const drives = (await query<{ id: string; started_at: Date; ended_at: Date }>(
    `SELECT id, started_at, ended_at FROM drives
     WHERE vin = ANY($1::text[]) AND ended_at IS NOT NULL AND started_at >= $2 AND started_at < $3 ORDER BY started_at`,
    [vins, range.from, range.to])).rows;

  let tracks: Track[] = [];
  for (let i = 0; i < drives.length; i += BATCH) {
    const part = drives.slice(i, i + BATCH);
    const until = new Date(Math.max(...part.map((d) => d.ended_at.getTime())));
    // Stałe granice czasu pozwalają TimescaleDB czytać tylko potrzebne fragmenty tabeli
    const pts = (await query<{ id: string; lat: number; lon: number }>(
      `SELECT d.id, p.lat, p.lon FROM drives d
       JOIN positions p ON p.vin = d.vin AND p.ts BETWEEN d.started_at AND d.ended_at
       WHERE d.id = ANY($1::bigint[]) AND p.ts BETWEEN $2 AND $3 AND p.lat IS NOT NULL AND p.lon IS NOT NULL
       ORDER BY d.id, p.ts`, [part.map((d) => d.id), part[0].started_at, until])).rows;
    const byDrive = new Map<string, LatLon[]>();
    for (const p of pts) {
      const list = byDrive.get(String(p.id));
      if (list) list.push([Number(p.lat), Number(p.lon)]); else byDrive.set(String(p.id), [[Number(p.lat), Number(p.lon)]]);
    }
    for (const d of part) {
      const lines = splitTrack(byDrive.get(String(d.id)) ?? []).map((l) => simplifyLine(l, TOLERANCES_M[0]));
      if (lines.length) tracks.push({ drive_id: Number(d.id), started_at: d.started_at, lines });
    }
  }

  const max_passes = maxPasses(tracks.map((x) => x.lines));
  const size = () => tracks.reduce((a, x) => a + x.lines.reduce((b, l) => b + l.length, 0), 0);
  let accuracy_m = TOLERANCES_M[0];
  for (const tol of TOLERANCES_M.slice(1)) {
    if (size() <= MAX_POINTS) break;
    accuracy_m = tol;
    tracks = tracks.map((x) => ({ ...x, lines: x.lines.map((l) => simplifyLine(l, tol)) }));
  }
  const r5 = (v: number) => Math.round(v * 1e5) / 1e5;
  return {
    period: range.period, from: range.from, to: range.to,
    drives: drives.length, max_passes, accuracy_m,
    tracks: tracks.map((x) => ({ ...x, lines: x.lines.map((l) => l.map(([lat, lon]): LatLon => [r5(lat), r5(lon)])) })),
  };
}
