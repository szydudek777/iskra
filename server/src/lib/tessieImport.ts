import type pg from 'pg';
import { config } from '../config.js';
import { pool, query } from '../db.js';
import { HttpError } from './access.js';
import { plausibleAvgSpeed } from './analysis.js';
import { parseCsv, type Csv } from './csv.js';
import { findPlace, routeKey, type Place } from './geo.js';
import { locationAllowed } from './privacy.js';

/**
 * Import historii z Tessie: pliki CSV z jazdami i ładowaniami (jeden plik = jeden rodzaj).
 * Kolumny według szablonów z pomocy Tessie (help.tessie.com, „Import Data”), w kilometrach albo milach.
 * Plik nie zawiera numeru VIN ani strefy czasowej, więc podaje je użytkownik.
 */
export const MAX_ROWS = 50_000;
export const MAX_BYTES = 20 * 1024 * 1024;
/** Szablony Tessie mają kilkanaście kolumn z krótkimi nazwami; dłuższy nagłówek to nie jest ich plik. */
const MAX_COLUMNS = 200;
const MAX_COLUMN_NAME = 200;
const MI = 1.609344;
const MAX_DURATION_MS = 30 * 86_400_000;

export type Kind = 'drives' | 'charges';
export interface ImportedDrive {
  line: number; start: Date; end: Date; tag: string | null;
  start_address: string | null; start_lat: number | null; start_lon: number | null;
  end_address: string | null; end_lat: number | null; end_lon: number | null;
  start_odometer: number | null; end_odometer: number | null; start_soc: number | null; end_soc: number | null;
  distance_km: number; energy_kwh: number | null; wh_per_km: number | null;
  avg_speed_kmh: number | null; max_speed_kmh: number | null; avg_outside_temp: number | null;
}
export interface ImportedCharge {
  line: number; start: Date; end: Date; address: string | null; lat: number | null; lon: number | null;
  start_soc: number | null; end_soc: number | null; energy_added_kwh: number | null; fast_charger: boolean;
  /** Koszt z pliku (Tessie nie podaje waluty); null = pole puste */
  cost: number | null;
}
export interface RowError { line: number; reason: string }
export type Parsed = { unit: 'km' | 'mi'; errors: RowError[] } & ({ kind: 'drives'; rows: ImportedDrive[] } | { kind: 'charges'; rows: ImportedCharge[] });

// --- Czas lokalny z pliku -> UTC ---

const formats = new Map<string, Intl.DateTimeFormat>();
/** Przesunięcie strefy względem UTC w danej chwili, ms. */
function offsetMs(ts: number, tz: string): number {
  let f = formats.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
    if (formats.size > 50) formats.clear();
    formats.set(tz, f);
  }
  const p: Record<string, number> = {};
  for (const { type, value } of f.formatToParts(ts)) p[type] = Number(value);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ts / 1000) * 1000;
}

export function validTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || !tz || tz.length > 64) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}

/** „2026-01-01 09:42” (także z sekundami, literą T, strefą albo zapisane przez polskiego Excela jako 01.01.2026 09:42). */
export function parseTime(s: string, tz: string): Date | null {
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/.exec(s);
  let p: number[];
  if (m) p = [m[1], m[2], m[3], m[4], m[5], m[6] ?? 0].map(Number);
  else if ((m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s))) p = [m[3], m[2], m[1], m[4], m[5], m[6] ?? 0].map(Number);
  else return null;
  const [y, mo, d, h, mi, sec] = p;
  const utc = Date.UTC(y, mo - 1, d, h, mi, sec);
  const check = new Date(utc);
  if (check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d || h > 23 || mi > 59 || sec > 59) return null;
  const zone = m[7];
  if (zone && s.includes(zone)) {
    if (zone === 'Z') return check;
    const [, sign, zh, zm] = /^([+-])(\d{2}):?(\d{2})$/.exec(zone)!;
    return new Date(utc - (sign === '-' ? -1 : 1) * (Number(zh) * 60 + Number(zm)) * 60_000);
  }
  const guess = utc - offsetMs(utc, tz);
  return new Date(utc - offsetMs(guess, tz));
}

// --- Kolumny i liczby ---

/** Nazwa kolumny bez jednostki w nawiasie, małymi literami. */
const colName = (h: string) => h.replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const colUnit = (h: string) => /\(([^)]*)\)/.exec(h)?.[1].trim().toLowerCase() ?? '';

function reader(csv: Csv) {
  const cols = new Map<string, { i: number; unit: string }>();
  csv.header.forEach((h, i) => { if (!cols.has(colName(h))) cols.set(colName(h), { i, unit: colUnit(h) }); });
  const text = (r: string[], name: string) => { const c = cols.get(name); return (c && r[c.i]) || null; };
  const number = (r: string[], name: string): number | null => {
    let s = text(r, name)?.replace(/[^\d.,+-]/g, '');
    if (!s) return null;
    if (csv.delimiter !== ',' && s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,(?=\d{3}(\D|$))/g, '');
    const v = Number(s);
    return Number.isFinite(v) ? v : null;
  };
  const unit = (name: string) => cols.get(name)?.unit ?? '';
  return {
    has: (name: string) => cols.has(name), text, number, unit,
    /** Dystans, przebieg i prędkość w kilometrach */
    km: (r: string[], name: string) => { const v = number(r, name); return v === null ? null : /^(mi|miles|mph)$/.test(unit(name)) ? v * MI : v; },
    celsius: (r: string[], name: string) => { const v = number(r, name); return v === null ? null : unit(name).includes('f') ? ((v - 32) * 5) / 9 : v; },
    within: (r: string[], name: string, min: number, max: number) => { const v = number(r, name); return v !== null && v >= min && v <= max ? v : null; },
    bool: (r: string[], name: string) => /^(true|1|yes|prawda)$/i.test(text(r, name) ?? ''),
  };
}

/** Rozpoznaje plik i zamienia wiersze na jazdy albo ładowania. Rzuca HttpError 400, gdy to nie jest plik z Tessie. */
export function parseTessie(text: string, tz: string, now = new Date()): Parsed {
  const csv = parseCsv(text);
  if (csv.header.length > MAX_COLUMNS || csv.header.some((h) => h.length > MAX_COLUMN_NAME)) {
    throw new HttpError(400, 'Nie rozpoznaję tego pliku. Wybierz plik CSV z jazdami (Drives) albo ładowaniami (Charges) z Tessie.');
  }
  const c = reader(csv);
  const times = c.has('started at') && c.has('ended at');
  const kind: Kind | null = !times ? null : c.has('starting odometer') || c.has('distance') ? 'drives' : c.has('energy added') ? 'charges' : null;
  if (!kind) {
    if (times && c.has('total energy used')) throw new HttpError(400, 'To plik z postojami (Idles). Importujemy tylko jazdy (Drives) i ładowania (Charges).');
    throw new HttpError(400, 'Nie rozpoznaję tego pliku. Wybierz plik CSV z jazdami (Drives) albo ładowaniami (Charges) z Tessie.');
  }
  if (!csv.rows.length) throw new HttpError(400, 'Plik nie ma żadnych wierszy z danymi');
  if (csv.rows.length > MAX_ROWS) throw new HttpError(400, `Plik ma za dużo wierszy (limit ${MAX_ROWS}). Podziel go na części.`);

  const errors: RowError[] = [];
  const period = (r: string[]): { start: Date; end: Date } | string => {
    let start = parseTime(c.text(r, 'started at') ?? '', tz);
    const end = parseTime(c.text(r, 'ended at') ?? '', tz);
    if (!start || !end) return 'nieczytelna data';
    // Jesienna zmiana czasu: ta sama godzina wypada dwa razy, start bierzemy wtedy z pierwszej
    if (end < start) {
      const earlier = new Date(start.getTime() - 3_600_000);
      if (offsetMs(earlier.getTime(), tz) - offsetMs(start.getTime(), tz) === 3_600_000) start = earlier;
    }
    if (end < start) return 'koniec wcześniej niż początek';
    if (end.getTime() - start.getTime() > MAX_DURATION_MS) return 'trwa dłużej niż 30 dni';
    if (end.getTime() > now.getTime() + 86_400_000) return 'data z przyszłości';
    if (start.getUTCFullYear() < 2008) return 'nieczytelna data';
    return { start, end };
  };
  const coords = (r: string[], lat: string, lon: string): [number | null, number | null] => {
    const la = c.within(r, lat, -90, 90), lo = c.within(r, lon, -180, 180);
    return la === null || lo === null || (la === 0 && lo === 0) ? [null, null] : [la, lo];
  };
  const address = (r: string[], name: string) => c.text(r, name)?.slice(0, 300) ?? null;

  if (kind === 'drives') {
    const rows: ImportedDrive[] = [];
    for (const { line, cells: r } of csv.rows) {
      const p = period(r);
      if (typeof p === 'string') { errors.push({ line, reason: p }); continue; }
      const o1 = c.km(r, 'starting odometer'), o2 = c.km(r, 'ending odometer');
      const distance = c.km(r, 'distance') ?? (o1 !== null && o2 !== null ? o2 - o1 : null);
      if (distance === null || !(distance > 0) || distance > 10_000) { errors.push({ line, reason: 'brak dystansu' }); continue; }
      const energy = c.number(r, 'total energy used');
      const [start_lat, start_lon] = coords(r, 'starting latitude', 'starting longitude');
      const [end_lat, end_lon] = coords(r, 'ending latitude', 'ending longitude');
      rows.push({
        line, ...p, tag: c.text(r, 'tag')?.slice(0, 60) ?? null,
        start_address: address(r, 'starting location'), start_lat, start_lon,
        end_address: address(r, 'ending location'), end_lat, end_lon,
        start_odometer: o1, end_odometer: o2,
        start_soc: c.within(r, 'starting battery', 0, 100), end_soc: c.within(r, 'ending battery', 0, 100),
        distance_km: distance, energy_kwh: energy, wh_per_km: energy !== null && distance > 0.5 ? (energy * 1000) / distance : null,
        // Jak w jazdach Milevy: dystans / czas. Średnia z Tessie tylko, gdy jazda jest krótsza niż minuta
        avg_speed_kmh: plausibleAvgSpeed(distance, (p.end.getTime() - p.start.getTime()) / 3_600_000) ?? c.km(r, 'average speed'),
        max_speed_kmh: c.km(r, 'max speed'), avg_outside_temp: c.celsius(r, 'average outside temperature'),
      });
    }
    const unit = c.unit(c.has('distance') ? 'distance' : 'starting odometer').startsWith('mi') ? 'mi' : 'km';
    return { kind, unit, errors, rows };
  }
  const rows: ImportedCharge[] = [];
  for (const { line, cells: r } of csv.rows) {
    const p = period(r);
    if (typeof p === 'string') { errors.push({ line, reason: p }); continue; }
    // Mileva liczy energię pobraną z ładowarki („Energy Used”); „Energy Added” to energia, która trafiła do baterii
    const added = c.within(r, 'energy added', 0, 1000), used = c.within(r, 'energy used', 0, 1000);
    if (added === null && used === null) { errors.push({ line, reason: 'brak energii' }); continue; }
    const [lat, lon] = coords(r, 'latitude', 'longitude');
    rows.push({
      line, ...p, address: address(r, 'location'), lat, lon,
      start_soc: c.within(r, 'starting battery', 0, 100), end_soc: c.within(r, 'ending battery', 0, 100),
      energy_added_kwh: Math.max(added ?? 0, used ?? 0),
      fast_charger: c.bool(r, 'fast charger') || c.bool(r, 'supercharger'), cost: c.within(r, 'cost', 0, 100_000),
    });
  }
  return { kind, unit: c.unit('odometer').startsWith('mi') ? 'mi' : 'km', errors, rows };
}

// --- Duplikaty ---

interface Span { start: Date; end: Date }
/** Ten sam przejazd albo ładowanie: pokrywa się co najmniej w połowie krótszego z nich (czasy w pliku są co do minuty). */
function same(a: Span, b: Span): boolean {
  if (Math.abs(+a.start - +b.start) < 60_000) return true;
  const overlap = Math.min(+a.end, +b.end) - Math.max(+a.start, +b.start);
  return overlap > 0 && overlap >= 0.5 * Math.min(+a.end - +a.start, +b.end - +b.start);
}

/** Dzieli wiersze na nowe i takie, które już są w historii auta albo powtarzają się w pliku. */
export function splitDuplicates<T extends Span>(rows: T[], existing: Span[]): { fresh: T[]; duplicates: number } {
  // Historia w grupach o podobnym czasie trwania: jedna bardzo długa pozycja nie każe wtedy
  // przeglądać dla każdego wiersza całych tygodni krótkich (przy dużym pliku trwało to minutami)
  const groups = new Map<number, Span[]>();
  for (const x of existing) {
    const g = Math.ceil(Math.log2(Math.max(+x.end - +x.start, 60_000)));
    const list = groups.get(g);
    if (list) list.push(x); else groups.set(g, [x]);
  }
  for (const list of groups.values()) list.sort((a, b) => +a.start - +b.start);
  const inHistory = (r: Span) => [...groups].some(([g, list]) => inGroup(r, list, 2 ** g));
  const inGroup = (r: Span, known: Span[], longest: number) => {
    const from = +r.start - longest;
    let lo = 0, hi = known.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (+known[mid].start < from) lo = mid + 1; else hi = mid; }
    for (let i = lo; i < known.length && +known[i].start <= +r.end + 60_000; i++) if (same(r, known[i])) return true;
    return false;
  };
  const fresh: T[] = [];
  for (const r of [...rows].sort((a, b) => +a.start - +b.start)) {
    const prev = fresh.at(-1);
    if ((prev && same(r, prev)) || inHistory(r)) continue;
    fresh.push(r);
  }
  return { fresh, duplicates: rows.length - fresh.length };
}

async function existingSpans(db: Pick<pg.PoolClient, 'query'>, vin: string, kind: Kind): Promise<Span[]> {
  return (await db.query(`SELECT started_at AS start, coalesce(ended_at, now()) AS "end" FROM ${kind} WHERE vin=$1`, [vin])).rows;
}

// --- Podgląd i zapis ---

export interface ImportInput { vin: string; csv: string; tz: string }

export async function previewImport({ vin, csv, tz }: ImportInput) {
  const p = parseTessie(csv, tz);
  const { fresh, duplicates } = splitDuplicates<ImportedDrive | ImportedCharge>(p.rows, await existingSpans(pool, vin, p.kind));
  const sum = (f: (r: never) => number | null) => fresh.reduce((a, r) => a + (f(r as never) ?? 0), 0);
  return {
    kind: p.kind, unit: p.unit, total: p.rows.length + p.errors.length, ready: fresh.length, duplicates,
    error_count: p.errors.length, errors: p.errors.slice(0, 20),
    first_at: fresh[0]?.start ?? null, last_at: fresh.at(-1)?.start ?? null,
    distance_km: p.kind === 'drives' ? sum((r: ImportedDrive) => r.distance_km) : null,
    energy_kwh: sum((r: ImportedDrive | ImportedCharge) => ('distance_km' in r ? r.energy_kwh : r.energy_added_kwh)),
    file_cost: p.kind === 'charges' ? sum((r: ImportedCharge) => r.cost) : null,
    /** Bez zgody na lokalizację adresy i współrzędne z pliku pomijamy */
    location: await locationAllowed(vin),
    sample: fresh.slice(-3).reverse().map((r) => ('distance_km' in r
      ? { started_at: r.start, ended_at: r.end, from: r.start_address, to: r.end_address, distance_km: r.distance_km, energy_kwh: r.energy_kwh, cost: null }
      : { started_at: r.start, ended_at: r.end, from: r.address, to: null, distance_km: null, energy_kwh: r.energy_added_kwh, cost: r.cost })),
  };
}

const DRIVE_FIELDS = `started_at timestamptz, ended_at timestamptz, start_lat float8, start_lon float8, end_lat float8, end_lon float8,
  start_odometer float8, end_odometer float8, start_soc real, end_soc real, distance_km real, energy_kwh real, wh_per_km real,
  avg_speed_kmh real, max_speed_kmh real, avg_outside_temp real, route_key text, start_address text, end_address text, tag text`;
const CHARGE_FIELDS = `started_at timestamptz, ended_at timestamptz, lat float8, lon float8, start_soc real, end_soc real,
  energy_added_kwh real, fast_charger boolean, cost_pln real, cost_manual boolean, address text`;
const names = (fields: string) => fields.split(',').map((f) => f.trim().split(' ')[0]).join(', ');

/**
 * Zapisuje nowe pozycje z pliku w jednej transakcji. Duplikaty sprawdzamy jeszcze raz pod blokadą auta,
 * więc podwójne kliknięcie niczego nie dubluje.
 * costs: 'file' = kwoty z pliku są w złotych, 'mileva' = liczymy z cen miejsc i cen domyślnych.
 */
export async function runImport(userId: number, { vin, csv, tz, fileName, costs }: ImportInput & { fileName: string | null; costs: 'file' | 'mileva' }) {
  const p = parseTessie(csv, tz);
  const withLocation = await locationAllowed(vin);
  const places = (await query<Place>('SELECT * FROM places WHERE user_id=$1', [userId])).rows;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('import:' || $1))`, [vin]);
    const { fresh, duplicates } = splitDuplicates<ImportedDrive | ImportedCharge>(p.rows, await existingSpans(client, vin, p.kind));
    if (!fresh.length) throw new HttpError(409, 'Wszystkie pozycje z tego pliku są już w Milevie');
    const id = (await client.query<{ id: number }>(
      `INSERT INTO imports (user_id, vin, source, kind, file_name, rows, first_at, last_at) VALUES ($1,$2,'tessie',$3,$4,$5,$6,$7) RETURNING id`,
      [userId, vin, p.kind, fileName, fresh.length, fresh[0].start, fresh.at(-1)!.start])).rows[0].id;
    const records = fresh.map((r) => {
      const base = { ...r, started_at: r.start, ended_at: r.end };
      if ('distance_km' in r) {
        if (!withLocation) return { ...base, start_lat: null, start_lon: null, end_lat: null, end_lon: null, start_address: null, end_address: null };
        const known = r.start_lat !== null && r.start_lon !== null && r.end_lat !== null && r.end_lon !== null;
        return { ...base, route_key: known ? routeKey(places, { lat: r.start_lat!, lon: r.start_lon! }, { lat: r.end_lat!, lon: r.end_lon! }) : null };
      }
      const place = withLocation && r.lat !== null && r.lon !== null ? findPlace(places, r.lat, r.lon) : undefined;
      const price = place?.price_per_kwh ?? (r.fast_charger ? config.defaultFastPricePerKwh : config.defaultPricePerKwh);
      const fromFile = costs === 'file' && r.cost !== null;
      return {
        ...base, ...(withLocation ? {} : { lat: null, lon: null, address: null }),
        cost_pln: fromFile ? r.cost : r.energy_added_kwh !== null ? r.energy_added_kwh * price : null, cost_manual: fromFile,
      };
    });
    const fields = p.kind === 'drives' ? DRIVE_FIELDS : CHARGE_FIELDS;
    for (let i = 0; i < records.length; i += 2000) {
      await client.query(
        `INSERT INTO ${p.kind} (vin, import_id, ${names(fields)}) SELECT $1, $2, ${names(fields)} FROM jsonb_to_recordset($3::jsonb) AS x(${fields})`,
        [vin, id, JSON.stringify(records.slice(i, i + 2000))]);
    }
    await client.query('COMMIT');
    return { id, kind: p.kind, imported: fresh.length, duplicates, error_count: p.errors.length };
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

export interface ImportRow { id: number; vin: string; source: string; kind: Kind; file_name: string | null; rows: number; first_at: Date | null; last_at: Date | null; created_at: Date }

/** Wykonane importy dla podanych aut, od najnowszego. */
export async function listImports(vins: string[]): Promise<ImportRow[]> {
  return (await query<ImportRow>(
    `SELECT id, vin, source, kind, file_name, rows, first_at, last_at, created_at FROM imports WHERE vin = ANY($1::text[]) ORDER BY created_at DESC, id DESC`, [vins])).rows;
}

/** Cofa import: usuwa wszystkie jazdy albo ładowania, które dodał. */
export async function undoImport(vins: string[], id: number): Promise<boolean> {
  return !!(await query('DELETE FROM imports WHERE id=$1 AND vin = ANY($2::text[])', [id, vins])).rowCount;
}
