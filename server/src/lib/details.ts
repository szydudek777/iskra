/**
 * Szczegóły auta („Pokaż szczegóły”): wszystko, co wiemy o aucie, w jednym obiekcie.
 *
 * Źródła:
 *  - VIN i kody opcji (już zapisane, bez zapytań do Tesli),
 *  - telemetria i historia jazd/ładowań z naszej bazy,
 *  - Fleet API: gwarancja, serwis, alerty, notatki z wydania, zapisany u Tesli stan auta (bez budzenia)
 *    oraz specyfikacja ze stanem baterii (endpoint `specs`, $0,10 za wynik, token partnera).
 *
 * Odpowiedzi Tesli trzymamy w vehicle_details_cache i pobieramy ponownie dopiero, gdy się zestarzeją,
 * więc otwieranie widoku prawie nic nie kosztuje. Tesla słabo opisuje kształt tych odpowiedzi,
 * dlatego parsery czytają kilka wariantów nazw pól.
 */
import { query } from '../db.js';
import { isPaused } from './pause.js';
import { config } from '../config.js';
import { fleet, partnerToken, SPECS_SCOPE } from './tesla.js';
import { isSold, realVin } from './soldVin.js';
import { decodeVin, type VinInfo } from './vin.js';
import { batterySnapshot, cleanVersion, num, type VehicleState } from './telemetry.js';
import type { OptionCode, VehicleConfig } from './carImage.js';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const MI_TO_KM = 1.609344;

/** Zapytania do Tesli, z których składamy szczegóły. ttl = jak długo odpowiedź jest aktualna. */
export const SOURCES = {
  warranty: { label: 'Gwarancja', ttl: 7 * DAY, costUsd: 0.002 },
  specs: { label: 'Specyfikacja i stan baterii według Tesli', ttl: 30 * DAY, costUsd: 0.1 },
  service: { label: 'Status serwisu', ttl: DAY, costUsd: 0.002 },
  service_history: { label: 'Historia serwisu', ttl: 7 * DAY, costUsd: 0.002 },
  alerts: { label: 'Ostatnie alerty auta', ttl: DAY, costUsd: 0.002 },
  release_notes: { label: 'Notatki z wydania oprogramowania', ttl: 30 * DAY, costUsd: 0.002 },
  cached_data: { label: 'Wyposażenie i ustawienia (ostatni stan u Tesli)', ttl: DAY, costUsd: 0.002 },
} as const;
export type SourceKey = keyof typeof SOURCES;
const SOURCE_KEYS = Object.keys(SOURCES) as SourceKey[];

/** Po błędzie próbujemy ponownie po 6 godzinach, a gdy Tesla mówi, że danych nie ma (403/404/412) – po tygodniu. */
const retryAfter = (error: string | null) => (/-> (403|404|412)\b/.test(error ?? '') ? 7 * DAY : 6 * HOUR);
/** Ręczne odświeżenie: nie częściej niż co 10 minut, a specyfikacji (płatnej 0,10 USD) nie częściej niż raz na dobę. */
const minForcedAge = (s: SourceKey) => (s === 'specs' ? DAY : 10 * 60_000);
/** Szczegóły najwyżej 10 najnowszych wizyt serwisowych (każda to osobne zapytanie). */
const MAX_VISITS = 10;

interface CacheRow { source: string; data: unknown; ok: boolean; error: string | null; key: string | null; fetched_at: Date }

// --- Pomocnicze czytanie odpowiedzi o nieznanym kształcie ---

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const unwrap = (v: unknown): unknown => (isObj(v) && 'response' in v ? v.response : v);
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : null);
/** Pierwsze pole, którego nazwa pasuje do wzorca (bez rozróżniania _ i wielkości liter). */
function pick(o: Obj, ...names: (string | RegExp)[]): unknown {
  const keys = Object.keys(o);
  for (const n of names) {
    const k = typeof n === 'string'
      ? keys.find((x) => x.replace(/_/g, '').toLowerCase() === n.replace(/_/g, '').toLowerCase())
      : keys.find((x) => n.test(x));
    if (k !== undefined && o[k] !== null && o[k] !== undefined && o[k] !== '') return o[k];
  }
  return null;
}
const isoDate = (v: unknown): string | null => {
  if (typeof v === 'number' && v > 1e9) return new Date(v > 1e12 ? v : v * 1000).toISOString();
  const s = str(v);
  if (!s) return null;
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
};
/** Pierwsza tablica obiektów w odpowiedzi (np. response.service_visits albo response). */
function firstArray(v: unknown, prefer: RegExp): Obj[] {
  const u = unwrap(v);
  if (Array.isArray(u)) return u.filter(isObj);
  if (!isObj(u)) return [];
  const keys = Object.keys(u);
  const k = keys.find((x) => prefer.test(x) && Array.isArray(u[x])) ?? keys.find((x) => Array.isArray(u[x]));
  return k ? (u[k] as unknown[]).filter(isObj) : [];
}
const humanize = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();

// --- Gwarancja ---

export interface WarrantyItem {
  name: string; status: 'active' | 'upcoming' | 'expired';
  expires_on: string | null; expires_km: number | null; remaining_days: number | null; remaining_km: number | null;
}

/** Odpowiedź /api/1/dx/warranty/details → lista gwarancji (aktywne, przyszłe, wygasłe). */
export function parseWarranty(data: unknown, odometerKm: number | null, now = Date.now()): WarrantyItem[] {
  const u = unwrap(data);
  const groups: [unknown, WarrantyItem['status'] | null][] = [];
  if (Array.isArray(u)) groups.push([u, null]);
  else if (isObj(u)) {
    for (const [k, v] of Object.entries(u)) {
      if (!Array.isArray(v)) continue;
      groups.push([v, /expired/i.test(k) ? 'expired' : /upcoming|future/i.test(k) ? 'upcoming' : /active|current/i.test(k) ? 'active' : null]);
    }
  }
  const out: WarrantyItem[] = [];
  for (const [list, status] of groups) {
    for (const it of (list as unknown[]).filter(isObj)) {
      const name = str(pick(it, 'warrantyDisplayName', 'displayName', 'display_name', 'name', 'title', 'warrantyType', 'type'));
      if (!name) continue;
      const expires = isoDate(pick(it, 'expirationDate', 'expiration_date', 'warrantyExpiredOn', /expir.*date/i, /end.*date/i));
      let km = num(pick(it, 'expirationOdometer', 'expiration_odometer', /expir.*(odometer|mileage|distance)/i, /odometer|mileage/i));
      const unit = String(pick(it, 'odometerUnit', 'odometer_unit', /unit/i) ?? '').toLowerCase();
      if (km !== null && /mi/.test(unit)) km = Math.round(km * MI_TO_KM);
      const remainingDays = expires ? Math.floor((Date.parse(expires) - now) / DAY) : null;
      const remainingKm = km !== null && odometerKm !== null ? Math.round(km - odometerKm) : null;
      const expired = (remainingDays !== null && remainingDays < 0) || (remainingKm !== null && remainingKm < 0);
      out.push({
        name: humanize(name),
        status: status ?? (expired ? 'expired' : 'active'),
        expires_on: expires, expires_km: km, remaining_days: remainingDays, remaining_km: remainingKm,
      });
    }
  }
  const order = { active: 0, upcoming: 1, expired: 2 };
  return out.sort((a, b) => order[a.status] - order[b.status]);
}

/** Podstawowa gwarancja na całe auto. Gdy Tesla nazwie ją inaczej, bierzemy pierwszą z datą, która nie dotyczy jednej części auta. */
export function basicWarranty(list: WarrantyItem[]): WarrantyItem | null {
  return list.find((w) => /basic/i.test(w.name))
    ?? list.find((w) => w.expires_on && !/batter|drive|rust|corros|perforat|restraint|\bsrs\b|emission|roadside|tyre|tire|part|extended|service/i.test(w.name)) ?? null;
}

// --- Specyfikacja ze stanem baterii ---

export interface SpecsInfo {
  battery_capacity_kwh: number | null; battery_soh_pct: number | null; battery_soh_at: string | null;
  /** Pozostałe pola specyfikacji z dnia sprzedaży, jako pary nazwa–wartość */
  items: { label: string; value: string }[];
}

/** Liczba podana też jako tekst z jednostką: Tesla przysyła tu "99.3%" i "81.7kWh". */
const numWithUnit = (v: unknown): number | null => {
  if (typeof v !== 'string') return num(v);
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(?:%|kwh)?\s*$/i.exec(v);
  return m ? Number(m[1]!.replace(',', '.')) : null;
};

export function parseSpecs(data: unknown): SpecsInfo | null {
  const u = unwrap(data);
  if (!isObj(u)) return null;
  const rawSoh = pick(u, 'batterySoH', 'battery_soh');
  let soh = numWithUnit(rawSoh);
  // Tesla może podać stan baterii jako ułamek (0,93) albo procent (93, "93%")
  if (soh !== null && soh <= 1.5 && !(typeof rawSoh === 'string' && rawSoh.includes('%'))) soh = soh * 100;
  const items: SpecsInfo['items'] = [];
  const walk = (o: Obj, prefix: string, depth: number) => {
    for (const [k, v] of Object.entries(o)) {
      if (/^battery(CapacityKwh|SoH|SoHTimestamp)$/i.test(k.replace(/_/g, '')) || /^vin$/i.test(k)) continue;
      const raw = humanize(prefix ? `${prefix} ${k}` : k);
      const label = raw.charAt(0).toUpperCase() + raw.slice(1);
      if (isObj(v) && depth < 2) walk(v, label, depth + 1);
      else if (Array.isArray(v)) { const s = v.map(str).filter(Boolean).join(', '); if (s) items.push({ label, value: s }); }
      else if (typeof v === 'boolean') items.push({ label, value: v ? 'tak' : 'nie' });
      else { const s = str(v); if (s) items.push({ label, value: s }); }
    }
  };
  walk(u, '', 0);
  return {
    battery_capacity_kwh: numWithUnit(pick(u, 'batteryCapacityKwh', 'battery_capacity_kwh')),
    battery_soh_pct: soh,
    battery_soh_at: isoDate(pick(u, 'batterySoHTimestamp', 'battery_soh_timestamp')),
    items: items.slice(0, 60),
  };
}

// --- Serwis ---

export interface ServiceStatus { in_service: boolean | null; status: string | null; estimated_completion: string | null; visit_number: string | null }
export function parseServiceData(data: unknown): ServiceStatus | null {
  const u = unwrap(data);
  if (!isObj(u)) return null;
  const status = str(pick(u, 'service_status', 'status'));
  return {
    in_service: status ? /^in[_ ]?service$/i.test(status) : null,
    status: status ? humanize(status) : null,
    estimated_completion: isoDate(pick(u, 'service_etc', 'estimated_completion', /etc$/i)),
    visit_number: str(pick(u, 'service_visit_number', 'visit_number')),
  };
}

export interface ServiceVisit {
  id: string | null; date: string | null; title: string | null; status: string | null; odometer_km: number | null;
  cost: number | null; currency: string | null; items: string[];
}

function parseVisit(it: Obj): ServiceVisit {
  const items = firstArray({ response: it }, /item|work|correction|line|job/i)
    .map((w) => str(pick(w, 'title', 'description', 'name', 'displayName', 'customer_description', 'concern')))
    .filter((x): x is string => !!x);
  let odo = num(pick(it, 'odometer_km', 'odometer', 'mileage', /odometer|mileage/i));
  const unit = String(pick(it, 'odometer_unit', 'odometerUnit') ?? '').toLowerCase();
  if (odo !== null && /mi/.test(unit)) odo = Math.round(odo * MI_TO_KM);
  const costRaw = pick(it, 'total_cost', 'totalCost', 'cost', 'amount', /cost|total|amount|price/i);
  const cost = isObj(costRaw) ? num(pick(costRaw, 'amount', 'value', 'total')) : num(costRaw);
  const currency = str(pick(it, 'currency', 'currency_code', 'currencyCode')) ?? (isObj(costRaw) ? str(pick(costRaw, 'currency', 'currency_code', 'currencyCode')) : null);
  return {
    id: str(pick(it, 'service_visit_id', 'serviceVisitId', 'id', 'visit_id')),
    date: isoDate(pick(it, 'completed_at', 'finished_at', 'closed_at', 'end_date', 'date', 'appointment_date', 'start_date', 'created_at', /date|_at$/i)),
    title: str(pick(it, 'title', 'description', 'summary', 'customer_concern', 'concern', 'name', 'type')),
    status: (() => { const s = str(pick(it, 'status', 'state')); return s ? humanize(s) : null; })(),
    odometer_km: odo, cost, currency, items: [...new Set(items)].slice(0, 30),
  };
}

export function parseServiceHistory(data: unknown): ServiceVisit[] {
  return firstArray(data, /visit|history|service|data/i).map(parseVisit);
}
/** Szczegóły jednej wizyty: lista prac i koszt dopisane do wpisu z historii. */
export function mergeVisit(base: ServiceVisit, detail: unknown): ServiceVisit {
  const u = unwrap(detail);
  if (!isObj(u)) return base;
  const inner = isObj(u.service_visit) ? u.service_visit as Obj : isObj(u.visit) ? u.visit as Obj : u;
  const d = parseVisit(inner);
  return {
    ...base,
    title: base.title ?? d.title, date: base.date ?? d.date, status: base.status ?? d.status,
    odometer_km: base.odometer_km ?? d.odometer_km, cost: d.cost ?? base.cost, currency: d.currency ?? base.currency,
    items: d.items.length ? d.items : base.items,
  };
}

export interface AlertItem { name: string; text: string | null; time: string | null }
export function parseAlerts(data: unknown): AlertItem[] {
  return firstArray(data, /alert/i).map((a) => ({
    name: humanize(String(pick(a, 'name', 'title', 'code') ?? 'Alert')),
    text: str(pick(a, 'user_text', 'userText', 'description', 'text')),
    time: isoDate(pick(a, 'time', 'timestamp', 'created_at')),
  })).slice(0, 20);
}

export interface ReleaseNote { title: string; subtitle: string | null; description: string | null }
export function parseReleaseNotes(data: unknown): ReleaseNote[] {
  return firstArray(data, /release|notes/i).map((n) => ({
    title: str(pick(n, 'title', 'name')) ?? '',
    subtitle: str(pick(n, 'subtitle')),
    description: str(pick(n, 'description', 'body', 'text')),
  })).filter((n) => n.title || n.description).slice(0, 40);
}

// --- Wyposażenie z zapisanego u Tesli stanu auta (vehicle_data_cached) ---

export interface Equipment {
  items: { group: string; label: string; value: string }[];
  recommended_tire_bar: { front: number | null; rear: number | null };
  max_ac_amps: number | null; charger_phases: number | null; driver_assist: string | null; data_at: string | null;
}

const yes = (v: unknown) => (v === true ? 'tak' : v === false ? 'nie' : null);
export function parseEquipment(data: unknown): Equipment | null {
  const u = unwrap(data);
  if (!isObj(u)) return null;
  const cfg = (isObj(u.vehicle_config) ? u.vehicle_config : {}) as Obj;
  const cs = (isObj(u.charge_state) ? u.charge_state : {}) as Obj;
  const vs = (isObj(u.vehicle_state) ? u.vehicle_state : {}) as Obj;
  const cl = (isObj(u.climate_state) ? u.climate_state : {}) as Obj;
  const gui = (isObj(u.gui_settings) ? u.gui_settings : {}) as Obj;
  const items: Equipment['items'] = [];
  const add = (group: string, label: string, v: string | null | undefined) => { if (v) items.push({ group, label, value: v }); };
  const s = (v: unknown) => (typeof v === 'string' && v.trim() ? humanize(v.trim()) : typeof v === 'number' ? String(v) : null);

  const assist = typeof cfg.driver_assist === 'string' ? cfg.driver_assist : null;
  const hw = assist && /(\d)/.exec(assist)?.[1];
  add('Auto', 'Wersja (oznaczenie)', s(cfg.trim_badging)?.toUpperCase());
  add('Auto', 'Lakier', s(cfg.exterior_color));
  add('Auto', 'Wykończenie nadwozia', s(cfg.exterior_trim));
  add('Auto', 'Dach', s(typeof cfg.roof_color === 'string' ? cfg.roof_color.replace(/^RoofColor/i, '') : null));
  add('Auto', 'Felgi', s(cfg.wheel_type));
  add('Auto', 'Spojler', s(cfg.spoiler_type));
  add('Auto', 'Komputer Autopilota', assist ? (hw ? `HW${hw}` : s(assist)) : null);
  add('Auto', 'Reflektory', s(cfg.headlamp_type));
  add('Auto', 'Elektryczna klapa bagażnika', yes(cfg.plg));
  add('Auto', 'Głośnik ostrzegający pieszych', yes(cfg.pws));
  add('Auto', 'Zawieszenie pneumatyczne', yes(cfg.has_air_suspension));
  add('Auto', 'Kamera w kabinie', yes(cfg.webcam_supported ?? vs.webcam_available));
  add('Wnętrze', 'Wnętrze', s(cfg.interior_trim_type));
  add('Wnętrze', 'Podgrzewane tylne fotele', typeof cfg.rear_seat_heaters === 'number' ? (cfg.rear_seat_heaters > 0 ? 'tak' : 'nie') : yes(cfg.rear_seat_heaters));
  add('Wnętrze', 'Wentylowane fotele', yes(cfg.has_seat_cooling));
  add('Wnętrze', 'Trzeci rząd foteli', typeof cfg.third_row_seats === 'string' && cfg.third_row_seats !== 'None' ? s(cfg.third_row_seats) : cfg.third_row_seats === 'None' ? 'nie' : null);
  add('Wnętrze', 'Podgrzewana kierownica', 'steering_wheel_heater' in cl ? 'tak' : null);
  add('Wnętrze', 'Ochrona przed przegrzaniem kabiny', s(cl.cabin_overheat_protection));
  add('Ładowanie', 'Typ gniazda ładowania', s(cfg.charge_port_type));
  add('Ładowanie', 'Maks. prąd ładowania AC', num(cs.charge_current_request_max) ? `${num(cs.charge_current_request_max)} A` : null);
  add('Ładowanie', 'Fazy przy ostatnim ładowaniu AC', num(cs.charger_phases) ? String(num(cs.charger_phases)) : null);
  add('Ładowanie', 'Ostatni kabel ładowania', s(cs.conn_charge_cable)?.replace(/^<invalid>$/i, '') || null);
  add('Ładowanie', 'Zmotoryzowana klapka gniazda', yes(cfg.motorized_charge_port));
  add('Ładowanie', 'Tryb zimowy gniazda', s(cs.charge_port_cold_weather_mode === true ? 'włączony' : cs.charge_port_cold_weather_mode === false ? 'wyłączony' : null));
  add('Bezpieczeństwo', 'Tryb Sentry dostępny', yes(vs.sentry_mode_available));
  add('Bezpieczeństwo', 'Urządzenia HomeLink', num(vs.homelink_device_count) !== null ? String(num(vs.homelink_device_count)) : null);
  add('Bezpieczeństwo', 'Rejestrator jazdy', s(vs.dashcam_state));
  add('Bezpieczeństwo', 'Limit prędkości (Speed Limit Mode)', yes(isObj(vs.speed_limit_mode) ? (vs.speed_limit_mode as Obj).active : null));
  add('Ustawienia', 'Jednostki odległości', s(gui.gui_distance_units));
  add('Ustawienia', 'Jednostki temperatury', s(gui.gui_temperature_units));
  add('Ustawienia', 'Zasięg pokazywany jako', s(gui.gui_range_display));
  add('Ustawienia', 'Zegar 24-godzinny', yes(gui.gui_24_hour_time));

  const ts = num(vs.timestamp) ?? num(cs.timestamp) ?? num(u.timestamp);
  return {
    items,
    recommended_tire_bar: { front: num(vs.tpms_rcp_front_value), rear: num(vs.tpms_rcp_rear_value) },
    max_ac_amps: num(cs.charge_current_request_max),
    charger_phases: num(cs.charger_phases),
    driver_assist: assist ? (hw ? `HW${hw}` : assist) : null,
    data_at: ts ? isoDate(ts) : null,
  };
}

// --- Konfiguracja z kodów opcji ---

const CATEGORIES: [RegExp, string][] = [
  [/^\$MT/, 'Wersja'], [/^\$MDL/, 'Model'], [/^\$P[PMB][A-Z]{2}$|^\$P[NRXBW]\d{2}$/, 'Lakier'], [/^\$W(?!W|T|R)/, 'Felgi'],
  [/^\$I[A-Z0-9]/, 'Wnętrze'], [/^\$AP|^\$FSD|^\$DA/, 'Autopilot'], [/^\$SC/, 'Supercharging'], [/^\$TW|^\$HT/, 'Hak'],
  [/^\$BT|^\$BP|^\$BR/, 'Bateria'], [/^\$DV|^\$DU/, 'Napęd'], [/^\$ST/, 'Kierownica'], [/^\$RF/, 'Dach'], [/^\$SP|^\$SLR/, 'Spojler'],
  [/^\$CP|^\$CH/, 'Ładowanie'], [/^\$PI|^\$PK|^\$PRM/, 'Pakiet'], [/^\$ACL|^\$AU|^\$SU/, 'Audio'],
];
export function optionCategory(code: string): string {
  return CATEGORIES.find(([re]) => re.test(code))?.[1] ?? 'Inne';
}

export interface Configuration {
  trim: string | null; paint: string | null; wheels: string | null; interior: string | null; autopilot: string | null;
  options: { code: string; name: string | null; category: string }[];
}
export function configuration(codes: OptionCode[] | null, cfg: VehicleConfig | null): Configuration {
  const options = (codes ?? []).map((o) => ({ code: o.code.replace(/^\$/, ''), name: o.name, category: optionCategory(o.code) }));
  const first = (cat: string) => { const o = options.find((x) => x.category === cat); return o ? o.name ?? o.code : null; };
  const c = (k: string) => (typeof cfg?.[k] === 'string' && (cfg[k] as string).trim() ? humanize(cfg[k] as string) : null);
  return {
    trim: first('Wersja') ?? c('trim_badging')?.toUpperCase() ?? null,
    paint: first('Lakier') ?? c('exterior_color'),
    wheels: first('Felgi') ?? c('wheel_type'),
    interior: first('Wnętrze') ?? c('interior_trim_type'),
    autopilot: options.filter((x) => x.category === 'Autopilot').map((x) => x.name ?? x.code).join(', ') || null,
    options: options.sort((a, b) => a.category.localeCompare(b.category, 'pl')),
  };
}

// --- Pobieranie z Tesli z pamięcią podręczną ---

let partner: { token: string; until: number } | null = null;
async function partnerTokenCached(): Promise<string> {
  if (partner && partner.until > Date.now()) return partner.token;
  const token = await partnerToken(SPECS_SCOPE);
  partner = { token, until: Date.now() + 6 * HOUR };
  return token;
}

const path = (s: SourceKey, vin: string): string => {
  const v = encodeURIComponent(vin);
  switch (s) {
    case 'warranty': return `/api/1/dx/warranty/details?vin=${v}`;
    case 'specs': return `/api/1/vehicles/${v}/specs`;
    case 'service': return `/api/1/vehicles/${v}/service_data`;
    case 'service_history': return `/api/1/vehicles/${v}/service_history?per_page=20`;
    case 'alerts': return `/api/1/vehicles/${v}/recent_alerts`;
    case 'release_notes': return `/api/1/vehicles/${v}/release_notes`;
    case 'cached_data': return `/api/1/vehicles/${v}/vehicle_data_cached`;
  }
};

async function store(vin: string, source: string, data: unknown, error: string | null, key: string | null) {
  await query(
    `INSERT INTO vehicle_details_cache (vin, source, data, ok, error, key, fetched_at) VALUES ($1,$2,$3::jsonb,$4,$5,$6,now())
     ON CONFLICT (vin, source) DO UPDATE SET
       data = CASE WHEN EXCLUDED.ok THEN EXCLUDED.data ELSE vehicle_details_cache.data END,
       ok = EXCLUDED.ok OR (vehicle_details_cache.ok AND vehicle_details_cache.data IS NOT NULL),
       error = EXCLUDED.error, key = COALESCE(EXCLUDED.key, vehicle_details_cache.key), fetched_at = now()`,
    [vin, source, error ? null : JSON.stringify(data ?? null), !error, error, key],
  );
}

/** Krótki opis błędu Tesli dla użytkownika (bez treści odpowiedzi). */
function errorText(e: unknown): string {
  const m = String((e as Error)?.message ?? e);
  const code = / -> (\d{3})/.exec(m)?.[1];
  const label = code === '404' ? 'Tesla nie ma tych danych dla tego auta albo regionu'
    : code === '403' ? 'Brak uprawnień do tych danych'
      : code === '412' ? 'Tesla nie udostępnia tych danych dla tego auta'
        : code === '408' ? 'Auto nie odpowiedziało' : code === '429' ? 'Za dużo zapytań do Tesli' : 'Nie udało się pobrać danych';
  return code ? `${label} -> ${code}` : label;
}

/** Specyfikację (endpoint `specs`) Tesla udostępnia tylko aplikacjom z zakresem `vehicle_specs`; reszcie odpowiada 403. */
const SPECS_FORBIDDEN = 'Tesla nie udostępnia tych danych naszej aplikacji';

/** Komunikat błędu źródła dla użytkownika (bez kodu HTTP). Liczony przy odczycie, więc działa też dla starszych wpisów w cache. */
export function sourceError(source: string, error: string | null): string {
  const e = error ?? '';
  if (source === 'specs' && /-> 403\b/.test(e)) return SPECS_FORBIDDEN;
  return e.replace(/ -> \d{3}$/, '');
}

/** Które źródła trzeba pobrać ponownie. appId = obecna aplikacja Tesli: odmowa specyfikacji dla poprzedniej nie blokuje nowej. */
export function dueSources(rows: Map<string, CacheRow>, version: string | null, force: boolean, now = Date.now(), appId: string | null = null): SourceKey[] {
  return SOURCE_KEYS.filter((s) => {
    const r = rows.get(s);
    if (!r) return true;
    const age = now - r.fetched_at.getTime();
    if (s === 'release_notes' && version && r.key !== version) return true;
    if (s === 'specs' && appId && r.error && r.key !== appId) return true;
    if (force) return age >= minForcedAge(s);
    if (!r.ok) return age >= retryAfter(r.error);
    return age >= SOURCES[s].ttl;
  });
}

const inflight = new Map<string, Promise<void>>();

/** Pobiera z Tesli nieaktualne źródła dla auta (równoległe wywołania dla tego samego auta czekają na jedno). only: tylko jedno źródło. */
export function refreshDetails(userId: number, vin: string, opts: { force?: boolean; only?: SourceKey } = {}): Promise<void> {
  const job = opts.only ? `${vin}:${opts.only}` : vin;
  const running = inflight.get(job);
  if (running) return running;
  const p = (async () => {
    // Konto wstrzymane po okresie próbnym i auto sprzedane: zostaje to, co już pobraliśmy
    if (isSold(vin) || await isPaused(userId)) return;
    const rows = await cacheRows(vin);
    const state = (await query<{ state: VehicleState | null }>('SELECT state FROM vehicle_state WHERE vin=$1', [vin])).rows[0]?.state ?? {};
    const version = cleanVersion(state.Version);
    const due = dueSources(rows, version, !!opts.force, Date.now(), config.tesla.clientId || null).filter((s) => !opts.only || s === opts.only);
    const keyOf = (s: SourceKey) => (s === 'release_notes' ? version : s === 'specs' ? config.tesla.clientId || null : null);
    await Promise.all(due.map(async (s) => {
      try {
        const token = s === 'specs' ? await partnerTokenCached() : undefined;
        const data = await fleet(path(s, vin), { userId, token });
        await store(vin, s, data, null, keyOf(s));
      } catch (e) {
        await store(vin, s, null, errorText(e), keyOf(s));
      }
    }));
    if (opts.only) return;
    // Szczegóły wizyt serwisowych: każdą pobieramy raz (zakończona wizyta się nie zmienia)
    const hist = (await cacheRows(vin)).get('service_history');
    if (hist?.ok) {
      const visits = parseServiceHistory(hist.data).filter((v) => v.id).slice(0, MAX_VISITS);
      const have = await cacheRows(vin, 'visit:%');
      await Promise.all(visits.filter((v) => !have.has(`visit:${v.id}`)).map(async (v) => {
        try {
          const d = await fleet(`/api/1/vehicles/${encodeURIComponent(vin)}/service_history/${encodeURIComponent(v.id!)}`, { userId });
          await store(vin, `visit:${v.id}`, d, null, null);
        } catch (e) { await store(vin, `visit:${v.id}`, null, errorText(e), null); }
      }));
    }
  })().finally(() => inflight.delete(job));
  inflight.set(job, p);
  return p;
}

async function cacheRows(vin: string, like?: string): Promise<Map<string, CacheRow>> {
  const r = await query<CacheRow>(
    `SELECT source, data, ok, error, key, fetched_at FROM vehicle_details_cache WHERE vin=$1 AND ${like ? 'source LIKE $2' : "source NOT LIKE 'visit:%'"}`,
    like ? [vin, like] : [vin]);
  return new Map(r.rows.map((x) => [x.source, x]));
}

/**
 * Gwarancje wielu aut naraz (panel floty). Pyta Teslę tylko o gwarancję i tylko, gdy zapisana odpowiedź się zestarzała.
 * Gdy to trwa dłużej, oddaje to, co już jest, a reszta dojdzie przy następnym otwarciu.
 */
export async function carWarranties(userId: number, cars: { vin: string; odometer_km: number | null }[], waitMs = 4000): Promise<Map<string, WarrantyItem[]>> {
  const job = (async () => {
    for (let i = 0; i < cars.length; i += 5) await Promise.all(cars.slice(i, i + 5).map((c) => refreshDetails(userId, c.vin, { only: 'warranty' })));
  })().catch((e) => console.warn('gwarancje floty', (e as Error).message));
  let timer: NodeJS.Timeout | undefined;
  await Promise.race([job, new Promise((r) => { timer = setTimeout(r, waitMs); })]);
  clearTimeout(timer);
  const rows = (await query<{ vin: string; data: unknown }>(
    `SELECT vin, data FROM vehicle_details_cache WHERE source='warranty' AND data IS NOT NULL AND vin = ANY($1::text[])`, [cars.map((c) => c.vin)])).rows;
  const data = new Map(rows.map((r) => [r.vin, r.data]));
  return new Map(cars.map((c) => [c.vin, parseWarranty(data.get(c.vin), c.odometer_km)]));
}

// --- Statystyki z całego życia auta ---

export interface Lifetime {
  odometer_km: number | null; drives: number; distance_km: number | null; driving_hours: number | null;
  charges: number; energy_added_kwh: number | null; fast_charges: number; charging_cost_pln: number | null;
  lifetime_charged_kwh: number | null; lifetime_dc_kwh: number | null; dc_share_pct: number | null;
  lifetime_used_kwh: number | null; lifetime_regen_kwh: number | null; lifetime_wh_per_km: number | null;
  tracked_since: string | null;
}

/** „Od dodania do Milevy”: bez historii zaimportowanej z innych aplikacji. */
async function lifetime(vin: string, state: VehicleState): Promise<Lifetime> {
  const b = batterySnapshot(state);
  const r = (await query<{ drives: number; distance: number | null; hours: number | null; charges: number; energy: number | null; fast: number; cost: number | null; since: Date | null }>(
    `SELECT (SELECT count(*)::int FROM drives WHERE vin=$1 AND import_id IS NULL) AS drives,
            (SELECT sum(distance_km)::float8 FROM drives WHERE vin=$1 AND import_id IS NULL) AS distance,
            (SELECT (sum(EXTRACT(EPOCH FROM (ended_at - started_at)))/3600)::float8 FROM drives WHERE vin=$1 AND import_id IS NULL AND ended_at IS NOT NULL) AS hours,
            (SELECT count(*)::int FROM charges WHERE vin=$1 AND import_id IS NULL) AS charges,
            (SELECT sum(energy_added_kwh)::float8 FROM charges WHERE vin=$1 AND import_id IS NULL) AS energy,
            (SELECT count(*)::int FROM charges WHERE vin=$1 AND import_id IS NULL AND fast_charger) AS fast,
            (SELECT sum(cost_pln)::float8 FROM charges WHERE vin=$1 AND import_id IS NULL) AS cost,
            (SELECT created_at FROM vehicles WHERE vin=$1) AS since`, [vin])).rows[0];
  const odo = b.odometerKm;
  const used = b.lifetimeUsedKwh;
  return {
    odometer_km: odo,
    drives: r.drives, distance_km: r.distance, driving_hours: r.hours,
    charges: r.charges, energy_added_kwh: r.energy, fast_charges: r.fast, charging_cost_pln: r.cost,
    lifetime_charged_kwh: b.lifetimeChargedKwh, lifetime_dc_kwh: b.lifetimeDcKwh,
    dc_share_pct: b.lifetimeChargedKwh && b.lifetimeDcKwh !== null ? (b.lifetimeDcKwh / b.lifetimeChargedKwh) * 100 : null,
    lifetime_used_kwh: used, lifetime_regen_kwh: b.lifetimeRegenKwh,
    lifetime_wh_per_km: used && odo && odo > 100 ? (used * 1000) / odo : null,
    tracked_since: r.since ? r.since.toISOString() : null,
  };
}

// --- Całość ---

export interface SourceStatus { source: SourceKey; label: string; fetched_at: string | null; ok: boolean; error: string | null; cost_usd: number }

export interface VehicleDetails {
  vin: string;
  name: string | null;
  identity: VinInfo;
  configuration: Configuration;
  battery: {
    tesla_capacity_kwh: number | null; tesla_soh_pct: number | null; tesla_soh_at: string | null;
    nominal_full_kwh: number | null; reference_kwh: number | null; chemistry: 'nmc' | 'lfp' | null;
    /** Zalecany codzienny limit ładowania według chemii ogniw */
    recommended_daily_limit_pct: number | null;
  };
  specs: { label: string; value: string }[];
  warranty: WarrantyItem[];
  service: { status: ServiceStatus | null; visits: ServiceVisit[]; alerts: AlertItem[] };
  software: { version: string | null; release_notes: ReleaseNote[]; notes_version: string | null };
  equipment: Equipment | null;
  lifetime: Lifetime;
  sources: SourceStatus[];
}

/** Szczegóły auta z pamięci podręcznej (refresh: najpierw pobierz nieaktualne źródła; force: przycisk „Odśwież”). */
export async function getVehicleDetails(userId: number, vin: string, opts: { refresh?: boolean; force?: boolean; waitMs?: number } = {}): Promise<VehicleDetails> {
  if (opts.refresh !== false) {
    const job = refreshDetails(userId, vin, { force: opts.force }).catch((e) => console.warn('szczegóły auta', vin, (e as Error).message));
    // Gdy Tesla odpowiada wolno, pokazujemy to, co mamy, a reszta dojdzie przy następnym otwarciu
    await Promise.race([job, new Promise((r) => setTimeout(r, opts.waitMs ?? 12_000))]);
  }
  const v = (await query<{ vin: string; name: string | null; battery_kwh: number | null; option_codes: OptionCode[] | null; vehicle_config: VehicleConfig | null; state: VehicleState | null }>(
    `SELECT v.vin, v.name, v.battery_kwh, v.option_codes, v.vehicle_config, s.state
     FROM vehicles v LEFT JOIN vehicle_state s USING (vin) WHERE v.vin=$1`, [vin])).rows[0];
  const state = v?.state ?? {};
  const rows = await cacheRows(vin);
  const visitRows = await cacheRows(vin, 'visit:%');
  const ok = (s: SourceKey) => { const r = rows.get(s); return r?.data !== null && r?.data !== undefined ? r.data : null; };

  const identity = decodeVin(realVin(vin));
  const odo = batterySnapshot(state).odometerKm;
  const specs = ok('specs') ? parseSpecs(ok('specs')) : null;
  const peak = (await query<{ max: number | null }>('SELECT max(nominal_full_kwh)::float8 AS max FROM battery_samples WHERE vin=$1', [vin])).rows[0];
  const chemistry = identity.battery_type;
  const visits = ok('service_history') ? parseServiceHistory(ok('service_history')).map((x) => {
    const d = x.id ? visitRows.get(`visit:${x.id}`) : undefined;
    return d?.data ? mergeVisit(x, d.data) : x;
  }) : [];

  return {
    vin,
    name: v?.name ?? (typeof state.VehicleName === 'string' ? state.VehicleName : null),
    identity,
    configuration: configuration(v?.option_codes ?? null, v?.vehicle_config ?? null),
    battery: {
      tesla_capacity_kwh: specs?.battery_capacity_kwh ?? null,
      tesla_soh_pct: specs?.battery_soh_pct ?? null,
      tesla_soh_at: specs?.battery_soh_at ?? null,
      nominal_full_kwh: num(state.NominalFullPackEnergyKwh),
      reference_kwh: v?.battery_kwh ?? peak?.max ?? null,
      chemistry,
      recommended_daily_limit_pct: chemistry === 'lfp' ? 100 : chemistry === 'nmc' ? 80 : null,
    },
    specs: specs?.items ?? [],
    warranty: ok('warranty') ? parseWarranty(ok('warranty'), odo) : [],
    service: {
      status: ok('service') ? parseServiceData(ok('service')) : null,
      visits,
      alerts: ok('alerts') ? parseAlerts(ok('alerts')) : [],
    },
    software: {
      version: cleanVersion(state.Version),
      release_notes: ok('release_notes') ? parseReleaseNotes(ok('release_notes')) : [],
      notes_version: rows.get('release_notes')?.key ?? null,
    },
    equipment: ok('cached_data') ? parseEquipment(ok('cached_data')) : null,
    lifetime: await lifetime(vin, state),
    sources: SOURCE_KEYS.map((s) => {
      const r = rows.get(s);
      return {
        source: s, label: SOURCES[s].label, fetched_at: r ? r.fetched_at.toISOString() : null,
        ok: !!r && r.data !== null && r.data !== undefined, error: r && !r.ok ? sourceError(s, r.error) : null,
        cost_usd: SOURCES[s].costUsd,
      };
    }),
  };
}
