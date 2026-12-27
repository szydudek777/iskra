import { query } from '../db.js';
import { HttpError } from './access.js';
import { findPlace, type Place } from './geo.js';
import type { Cell } from './xlsx.js';
import { vehicleIdle } from './vehicleIdle.js';
import { periodBounds, resolvePeriod, warsawToday, type Range } from './period.js';
import { batterySnapshot, cleanVersion, snapshot, type VehicleState } from './telemetry.js';
import { getSetting, setSetting } from './settings.js';
import type { User } from './users.js';
import { teslaImageUrls, type OptionCode, type VehicleConfig } from './carImage.js';
import { batteryWarranty } from './batteryDoc.js';
import { basicWarranty, carWarranties, type WarrantyItem } from './details.js';

/** Panel floty: auta konta wybrane do floty obok siebie, suma, poprzedni okres i lista „Do sprawdzenia”. Bez lokalizacji i bez kierowców. */

/** Od ilu dni bez danych zgłaszamy auto. Zaparkowane auto śpi i milczy, więc weekend to nie powód do alarmu. */
export const NO_DATA_DAYS = 7;
/** Zużycie wyższe od pozostałych aut o tyle procent trafia na listę, gdy auto i pozostałe przejechały choć MIN_KM. */
export const HIGH_USE_PCT = 20;
export const MIN_KM = 100;
/** Ubytek baterii na postoju (procent na dobę), od którego auto trafia na listę; sprawdzamy ostatnie 30 dni okresu. */
export const IDLE_PCT_PER_DAY = 3;
const IDLE_DAYS = 30, IDLE_MIN_HOURS = 24;
const DAY = 86_400_000;

export interface FleetSums {
  drives: number; distance_km: number; energy_kwh: number; wh_per_km: number | null;
  charges: number; charged_kwh: number; cost_pln: number;
  /** Zakończone ładowania bez kosztu: suma kosztów ich nie obejmuje */
  charges_without_cost: number;
  cost_per_100km_pln: number | null;
}
export type AttentionCode = 'no_data' | 'tires' | 'high_consumption' | 'idle_loss';
export interface Attention { vin: string; name: string | null; code: AttentionCode; value: number | null }
export interface FleetVehicle extends FleetSums {
  vin: string; name: string | null; online: boolean; updated_at: Date | null;
  soc_pct: number | null; odometer_km: number | null; software: string | null;
  /** Pojemność przy 100% i jej procent względem „jak nowa” (jak na ekranie Bateria) */
  full_kwh: number | null; capacity_pct: number | null;
}
export interface FleetReport {
  days: number; period: string | null; from: Date; to: Date;
  totals: FleetSums; previous: (FleetSums & { from: Date; to: Date }) | null;
  vehicles: FleetVehicle[]; attention: Attention[];
}

/** Przełącznik całej wersji dla firm (Ustawienia → Administracja). Domyślnie wyłączony: nie widzi jej nikt. */
export interface FleetSettings { enabled: boolean; /** Użytkownicy sami włączają flotę w Ustawieniach; bez tego włącza ją administrator */ self_service: boolean }
export const getFleetSettings = () => getSetting<FleetSettings>('fleet', { enabled: false, self_service: false });
export const setFleetSettings = (v: FleetSettings) => setSetting('fleet', v);

type FleetUser = Pick<User, 'fleet' | 'is_admin'>;
/** Po włączeniu przełącznika flotę widzi administrator i konta, którym ją włączył. Zwykłe konta nigdy. */
export async function fleetVisible(user: FleetUser): Promise<boolean> {
  return (user.is_admin || user.fleet) && (await getFleetSettings()).enabled;
}

/** Czy konto może samo włączyć i wyłączyć flotę. Administrator ma ją z przełącznika, a osoba z firmy ogląda cudzą. */
export async function fleetSelfService(user: Pick<User, 'is_admin' | 'fleet_owner_id'>): Promise<boolean> {
  if (user.is_admin || user.fleet_owner_id) return false;
  const s = await getFleetSettings();
  return s.enabled && s.self_service;
}
/** Czy przy rejestracji można wybrać konto dla firmy: ta sama zgoda administratora, co na samodzielne włączenie floty. */
export async function fleetSignup(): Promise<boolean> {
  const s = await getFleetSettings();
  return s.enabled && s.self_service;
}
export async function setOwnFleet(user: User, on: boolean): Promise<void> {
  if (!await fleetSelfService(user)) throw new HttpError(404, 'Panel floty jest dostępny w wersji dla firm');
  await query('UPDATE users SET fleet=$2 WHERE id=$1', [user.id, on]);
}

/** Auta konta wybrane do floty. Nowe auto należy do niej, dopóki właściciel go nie odznaczy. */
export const fleetVins = async (userId: number): Promise<string[]> =>
  (await query<{ vin: string }>('SELECT vin FROM vehicles WHERE user_id=$1 AND in_fleet ORDER BY created_at', [userId])).rows.map((r) => r.vin);
export const setInFleet = (vin: string, on: boolean) => query('UPDATE vehicles SET in_fleet=$2 WHERE vin=$1', [vin, on]);

/** Konto bez wersji dla firm dostaje 404, tak jak przy trasie, której nie ma. */
export async function requireFleet(user: FleetUser) {
  if (!await fleetVisible(user)) throw new HttpError(404, 'Panel floty jest dostępny w wersji dla firm');
}

const withRates = (s: Omit<FleetSums, 'wh_per_km' | 'cost_per_100km_pln'> & { measured_km: number }): FleetSums => {
  const { measured_km, ...rest } = s;
  return {
    ...rest,
    wh_per_km: measured_km > 0 ? (s.energy_kwh * 1000) / measured_km : null,
    cost_per_100km_pln: s.distance_km > 0 && s.charges > 0 && s.charges_without_cost < s.charges ? (s.cost_pln / s.distance_km) * 100 : null,
  };
};
type Raw = Parameters<typeof withRates>[0];
const EMPTY: Raw = { drives: 0, distance_km: 0, measured_km: 0, energy_kwh: 0, charges: 0, charged_kwh: 0, cost_pln: 0, charges_without_cost: 0 };
const add = (rows: Raw[]): Raw => rows.reduce((a, r) => Object.fromEntries(Object.keys(EMPTY).map((k) => [k, a[k as keyof Raw] + r[k as keyof Raw]])) as Raw, EMPTY);

async function sums(vins: string[], from: Date, to: Date): Promise<Map<string, Raw>> {
  const rows = (await query<Raw & { vin: string }>(
    `SELECT v.vin, coalesce(d.drives,0)::int AS drives, coalesce(d.km,0)::float8 AS distance_km, coalesce(d.measured,0)::float8 AS measured_km,
            coalesce(d.kwh,0)::float8 AS energy_kwh, coalesce(c.charges,0)::int AS charges, coalesce(c.kwh,0)::float8 AS charged_kwh,
            coalesce(c.cost,0)::float8 AS cost_pln, coalesce(c.no_cost,0)::int AS charges_without_cost
     FROM unnest($1::text[]) AS v(vin)
     LEFT JOIN (SELECT vin, count(*) AS drives, sum(distance_km) AS km, sum(distance_km) FILTER (WHERE energy_kwh IS NOT NULL) AS measured, sum(energy_kwh) AS kwh
                FROM drives WHERE vin = ANY($1::text[]) AND ended_at IS NOT NULL AND started_at >= $2 AND started_at < $3 GROUP BY vin) d USING (vin)
     LEFT JOIN (SELECT vin, count(*) AS charges, sum(energy_added_kwh) AS kwh, sum(cost_pln) AS cost, count(*) FILTER (WHERE cost_pln IS NULL) AS no_cost
                FROM charges WHERE vin = ANY($1::text[]) AND ended_at IS NOT NULL AND started_at >= $2 AND started_at < $3 GROUP BY vin) c USING (vin)`,
    [vins, from, to])).rows;
  return new Map(rows.map(({ vin, ...r }) => [vin, r]));
}

/**
 * Poprzedni okres do porównania. Trwający okres porównujemy z taką samą częścią poprzedniego (27 dni grudnia z 27 dniami listopada),
 * inaczej w połowie miesiąca flota zawsze wyglądałaby na tańszą. Okres, który się jeszcze nie zaczął, nie ma porównania.
 */
export async function previousRange(range: Range, now = new Date()): Promise<{ from: Date; to: Date } | null> {
  const elapsed = Math.min(now.getTime(), range.to.getTime()) - range.from.getTime();
  if (elapsed <= 0) return null;
  const b = range.period ? periodBounds(range.period, warsawToday(now)) : null;
  if (!b) return { from: new Date(range.from.getTime() - (range.to.getTime() - range.from.getTime())), to: range.from };
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const [sy, sm, sd] = b.start.split('-').map(Number), [ey, em, ed] = b.end.split('-').map(Number);
  // Pełne miesiące cofamy o miesiące, inne zakresy o liczbę dni
  const start = sd === 1 && ed === 1
    ? iso(Date.UTC(sy, sm - 1 - ((ey - sy) * 12 + em - sm), 1))
    : iso(Date.parse(b.start) - (Date.parse(b.end) - Date.parse(b.start)));
  const p = await resolvePeriod(`${start}..${iso(Date.parse(b.start) - DAY)}`, 1);
  const ongoing = now < range.to;
  return { from: p.from, to: ongoing ? new Date(Math.min(p.to.getTime(), p.from.getTime() + elapsed)) : p.to };
}

export async function fleetReport(vins: string[], range: Range, now = new Date()): Promise<FleetReport> {
  const prev = await previousRange(range, now);
  const idleTo = new Date(Math.min(range.to.getTime(), now.getTime()));
  const idleFrom = new Date(Math.max(range.from.getTime(), idleTo.getTime() - IDLE_DAYS * DAY));
  const [cur, before, cars] = await Promise.all([
    sums(vins, range.from, range.to),
    prev ? sums(vins, prev.from, prev.to) : null,
    query<{ vin: string; name: string | null; battery_kwh: number | null; state: VehicleState | null; online: boolean | null; updated_at: Date | null; peak: number | null }>(
      `SELECT v.vin, v.name, v.battery_kwh, s.state, s.online, s.updated_at,
              (SELECT max(b.nominal_full_kwh) FROM battery_samples b WHERE b.vin = v.vin) AS peak
       FROM vehicles v LEFT JOIN vehicle_state s USING (vin) WHERE v.vin = ANY($1::text[]) ORDER BY v.created_at, v.vin`, [vins]),
  ]);
  const attention: Attention[] = [];
  const vehicles: FleetVehicle[] = [];
  for (const c of cars.rows) {
    const raw = cur.get(c.vin) ?? EMPTY;
    const s = snapshot(c.state ?? {}), b = batterySnapshot(c.state ?? {});
    const full = b.nominalFullKwh ?? (b.energyKwh !== null && b.soc !== null && b.soc > 50 ? b.energyKwh / (b.soc / 100) : null);
    const reference = c.battery_kwh ?? c.peak;
    const own = withRates(raw);
    vehicles.push({
      vin: c.vin, name: c.name, online: !!c.online, updated_at: c.updated_at, soc_pct: s.soc, odometer_km: s.odometerKm, software: cleanVersion(s.software.version),
      full_kwh: full, capacity_pct: full && reference ? Math.min(100, (full / reference) * 100) : null, ...own,
    });
    const flag = (code: AttentionCode, value: number | null) => attention.push({ vin: c.vin, name: c.name, code, value });

    const silent = c.updated_at ? Math.floor((now.getTime() - c.updated_at.getTime()) / DAY) : null;
    if (silent === null || silent >= NO_DATA_DAYS) flag('no_data', silent);
    if (s.tires.hardWarning || s.tires.softWarning) flag('tires', null);
    // Porównujemy z pozostałymi autami, a nie ze średnią, którą to auto samo zawyża
    const others = add([...cur].filter(([vin]) => vin !== c.vin).map(([, r]) => r));
    const ref = withRates(others).wh_per_km;
    if (own.wh_per_km && ref && raw.measured_km >= MIN_KM && others.measured_km >= MIN_KM) {
      const over = (own.wh_per_km / ref - 1) * 100;
      if (over >= HIGH_USE_PCT) flag('high_consumption', over);
    }
    if (idleTo > idleFrom) {
      const idle = await vehicleIdle(c.vin, idleFrom, idleTo);
      if (idle && idle.summary.parkedHours >= IDLE_MIN_HOURS && (idle.summary.pctPerDay ?? 0) >= IDLE_PCT_PER_DAY) flag('idle_loss', idle.summary.pctPerDay);
    }
  }
  return {
    days: range.days, period: range.period, from: range.from, to: range.to,
    totals: withRates(add([...cur.values()])), previous: prev && before ? { ...withRates(add([...before.values()])), ...prev } : null,
    vehicles, attention,
  };
}

export interface FleetPosition { vin: string; /** Auto jest w trasie */ moving: boolean; /** Tylko na postoju; null także bez zgody na zapis lokalizacji */ location: { lat: number; lon: number; place: string | null } | null }

/** Gdzie stoją auta. W trasie położenia nie podajemy: panel floty nie śledzi jadących osób. Osobno od raportu, bo ten nie ma lokalizacji. */
export async function fleetPositions(userId: number, vins: string[]): Promise<FleetPosition[]> {
  const [cars, places] = await Promise.all([
    query<{ vin: string; state: VehicleState | null; online: boolean | null; driving: boolean }>(
      `SELECT v.vin, s.state, s.online, EXISTS (SELECT 1 FROM drives d WHERE d.vin = v.vin AND d.ended_at IS NULL) AS driving
       FROM vehicles v LEFT JOIN vehicle_state s USING (vin) WHERE v.vin = ANY($1::text[]) ORDER BY v.created_at, v.vin`, [vins]),
    query<Place>('SELECT * FROM places WHERE user_id=$1', [userId]),
  ]);
  return cars.rows.map((c) => {
    const s = snapshot(c.state ?? {});
    // Bez łączności ostatni bieg mógł zostać na D, choć auto dawno stoi
    const moving = c.driving || (!!c.online && !!s.gear && s.gear !== 'P');
    return { vin: c.vin, moving, location: moving || !s.location ? null : { ...s.location, place: findPlace(places.rows, s.location.lat, s.location.lon)?.name ?? null } };
  });
}

/** Koniec gwarancji: data albo przebieg, cokolwiek nastąpi wcześniej. expired także po przekroczeniu przebiegu. */
export interface FleetWarranty { expires_on: string | null; expires_km: number | null; expired: boolean }
export interface FleetWarranties { /** Podstawowa, na całe auto */ warranty: FleetWarranty | null; /** Na baterię i napęd */ battery_warranty: FleetWarranty | null }

const warrantyEnd = (w: WarrantyItem | null): FleetWarranty | null => w && {
  expires_on: w.expires_on, expires_km: w.expires_km, expired: w.status === 'expired' || (w.remaining_days ?? 0) < 0 || (w.remaining_km ?? 0) < 0,
};
export async function fleetWarranties(userId: number, cars: Pick<FleetVehicle, 'vin' | 'odometer_km'>[]): Promise<Map<string, FleetWarranties>> {
  return new Map([...await carWarranties(userId, cars)].map(([vin, list]) => [vin, { warranty: warrantyEnd(basicWarranty(list)), battery_warranty: warrantyEnd(batteryWarranty(list)) }]));
}

/** Obrazki aut do miniaturek: te same co na Panelu, ale w małym rozmiarze (ok. 30 kB zamiast 300 kB). */
export async function fleetImages(vins: string[]): Promise<Map<string, string[]>> {
  const r = await query<{ vin: string; option_codes: OptionCode[] | null; vehicle_config: VehicleConfig | null }>(
    'SELECT vin, option_codes, vehicle_config FROM vehicles WHERE vin = ANY($1::text[])', [vins]);
  return new Map(r.rows.map((v) => [v.vin, teslaImageUrls(v, 400)]));
}

// --- CSV dla księgowości ---

const HEAD = {
  pl: ['Auto', 'VIN', 'Od', 'Do', 'Jazdy', 'Dystans (km)', 'Energia w jazdach (kWh)', 'Zużycie (Wh/km)', 'Ładowania', 'Naładowano (kWh)', 'Koszt ładowań (zł)', 'Ładowania bez kosztu', 'Koszt 100 km (zł)', 'Przebieg teraz (km)', 'Pojemność baterii (%)'],
  en: ['Car', 'VIN', 'From', 'To', 'Drives', 'Distance (km)', 'Energy in drives (kWh)', 'Consumption (Wh/km)', 'Charges', 'Charged (kWh)', 'Charging cost (PLN)', 'Charges without cost', 'Cost per 100 km (PLN)', 'Mileage now (km)', 'Battery capacity (%)'],
};

/** Arkusz kalkulacyjny wykonałby tekst zaczynający się od tych znaków jako formułę, a nazwę auta wpisuje użytkownik. */
const safe = (s: string) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);

/** Po polsku średnik i przecinek dziesiętny, bo tak otwiera pliki polski Excel. BOM, żeby rozpoznał polskie litery. */
export function fleetCsv(r: FleetReport, lang: 'pl' | 'en'): string {
  const sep = lang === 'pl' ? ';' : ',';
  const cell = (c: Cell) => {
    if (c === null) return '';
    if (typeof c === 'number') return lang === 'pl' ? String(c).replace('.', ',') : String(c);
    const s = safe(c);
    return /[";,\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const day = (d: Date) => warsawToday(d);
  const last = new Date(r.to.getTime() - 1);
  const n = (v: number | null, d = 2) => (v === null ? null : Number(v.toFixed(d)));
  const line = (name: string, vin: string, s: FleetSums, odo: number | null, cap: number | null): Cell[] => [
    name, vin, day(r.from), day(last), s.drives, n(s.distance_km, 1), n(s.energy_kwh), n(s.wh_per_km, 0), s.charges, n(s.charged_kwh), n(s.cost_pln),
    s.charges_without_cost, n(s.cost_per_100km_pln), n(odo, 0), n(cap, 1),
  ];
  const rows = [HEAD[lang], ...r.vehicles.map((v) => line(v.name ?? '', v.vin, v, v.odometer_km, v.capacity_pct)),
    line(lang === 'pl' ? 'Razem' : 'Total', '', r.totals, null, null)];
  return '\ufeff' + rows.map((x) => x.map(cell).join(sep)).join('\r\n') + '\r\n';
}
