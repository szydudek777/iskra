import { tServer } from './i18n';

/** Błąd z serwera; komunikat jest już w języku interfejsu, oryginał (po polsku) zostaje w raw. */
export class ApiError extends Error {
  constructor(public status: number, message: string, public raw = message, public data: Record<string, unknown> = {}) { super(message); }
}

/** fetch, który brak połączenia zgłasza czytelnym komunikatem (przeglądarka podaje własny, np. „Failed to fetch”). */
const request = (path: string, init: RequestInit) => fetch(path, init).catch(() => {
  const raw = 'Brak połączenia z serwerem. Sprawdź internet i spróbuj ponownie.';
  throw new ApiError(0, tServer(raw), raw);
});
/** Komunikat z odpowiedzi z błędem; bez niego (np. trwa restart serwera i odpowiada pośrednik) piszemy, co zrobić. */
const errorText = (res: Response, data: { error?: string }) =>
  data.error ?? (res.status >= 500 ? 'Serwer chwilowo nie odpowiada. Spróbuj ponownie za chwilę.' : res.statusText);

export async function api<T = any>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await request(path, {
    method: init.method ?? 'GET',
    headers: init.body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    credentials: 'same-origin',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, tServer(errorText(res, data)), errorText(res, data), data);
  return data as T;
}

/** Pobiera plik z API i zapisuje go pod nazwą podaną przez serwer. */
export async function downloadFile(path: string): Promise<void> {
  const res = await request(path, { credentials: 'same-origin' });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(res.status, tServer(errorText(res, data)), errorText(res, data), data);
  }
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? 'mileva';
  document.body.append(a);
  a.click();
  a.remove();
  // Safari zaczyna zapis chwilę po kliknięciu, więc adres zwalniamy później
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export interface Me {
  loggedIn: boolean; teslaConfigured: boolean; teslaConnected?: boolean; /** Połączone przez poprzednią aplikację Tesli */ teslaReconnect?: boolean; keyUrl?: string;
  user?: { id: number; email: string; name: string | null; isAdmin: boolean; mustChangePassword: boolean; twoFactor?: boolean;
    /** Zgoda na zapis lokalizacji: null = jeszcze nie zapytano */
    locationConsent?: boolean | null;
    /** Wersja dla firm: panel floty */
    fleet?: boolean;
    /** Konto może samo włączyć i wyłączyć flotę; tiers = cennik dla firm (netto za auto) */
    fleetSelf?: { tiers: { from: number; grosz: number }[] } | null;
    /** Osoba z firmy: jej rola i nazwa konta firmy (null = firma nie ma już dostępu) */
    company?: { role: 'manager' | 'viewer'; name: string | null } | null };
  /** Okres próbny; paused = nowe dane z aut się nie zapisują */
  trial?: { status: 'none' | 'waiting' | 'active' | 'ended'; lastDay: string | null; daysLeft: number | null; paused: boolean };
  /** Abonament: available = ekran abonamentu jest dostępny dla tego konta */
  subscription?: { available: boolean; status: 'none' | 'active' | 'expired'; paidUntil: string | null; daysLeft: number | null; /** Zapas na dojście przelewu */ graceUntil: string | null };
}

export interface Summary {
  location: { lat: number; lon: number } | null;
  speedKmh: number | null; heading: number | null; odometerKm: number | null;
  soc: number | null; rangeKm: number | null; energyKwh: number | null;
  outsideTemp: number | null; insideTemp: number | null;
  gear: 'P' | 'R' | 'N' | 'D' | null;
  charge: string | null; chargeEnergyKwh: number | null; chargePowerKw: number;
  fastCharger: boolean | null; locked: boolean | null;
  tires: { fl: number | null; fr: number | null; rl: number | null; rr: number | null; hardWarning: boolean; softWarning: boolean };
  windowsOpen: boolean | null;
  software: { version: string | null; updateVersion: string | null; downloadPct: number | null; installPct: number | null; expectedMinutes: number | null };
}

export interface Vehicle {
  vin: string; name: string | null; battery_kwh: number | null; look: string | null;
  online: boolean; /** null = auto nie wysłało jeszcze żadnych danych */ updated_at: string | null; state: Record<string, unknown>; summary: Summary;
  /** Adresy wizualizacji z konfiguratora Tesli, do wypróbowania po kolei (pusta lista = zdjęcie z Wikimedii) */
  /** Czy auto należy do floty (wersja dla firm) */
  in_fleet: boolean;
  /** Sprzedane: zostaje historia, bez nowych danych */ sold_at?: string | null;
  /** Od kiedy Tesla nie pokazuje auta na koncie (nie zapisujemy jego danych) */ missing_since?: string | null;
  tesla_images?: string[]; paint_name?: string | null; tesla_image?: boolean;
}

export interface Drive {
  id: number; vin: string; started_at: string; ended_at: string | null;
  start_lat: number | null; start_lon: number | null; end_lat: number | null; end_lon: number | null;
  distance_km: number | null; energy_kwh: number | null; wh_per_km: number | null;
  avg_speed_kmh: number | null; max_speed_kmh: number | null; avg_outside_temp: number | null;
  start_soc: number | null; end_soc: number | null; duration_min: number | null;
  route_key: string | null; start_place?: string | null; end_place?: string | null;
  cost_pln?: number | null; fuel_cost_pln?: number | null;
  /** Z importu historii (np. Tessie) */ import_id?: number | null; start_address?: string | null; end_address?: string | null; tag?: string | null;
}

export interface Charge {
  id: number; started_at: string; ended_at: string | null; lat: number | null; lon: number | null;
  start_soc: number | null; end_soc: number | null; energy_added_kwh: number | null;
  max_power_kw: number | null; fast_charger: boolean | null; cost_pln: number | null;
  duration_min: number | null; place: string | null; cost_manual?: boolean;
  /** tesla = kwota z rachunku Superchargera, manual = wpisana ręcznie, estimate = energia × cena za kWh */ cost_source?: 'tesla' | 'manual' | 'estimate' | null;
  battery_added_kwh?: number | null; efficiency_pct?: number | null; range_added_km?: number | null;
  km_equivalent?: number | null; fuel_cost_pln?: number | null;
  /** Z importu historii (np. Tessie) */ import_id?: number | null; address?: string | null;
}

export interface FuelSettings {
  source: 'auto' | 'manual'; country: string; fuelType: 'petrol' | 'diesel'; pricePerL: number; lPer100km: number;
  current?: { pricePerL: number; priceMonth: string | null; priceKind: 'auto' | 'estimate' | 'manual'; per100km: number };
  sourceName?: string; lastFetch?: { at: string; ok: boolean; newestWeek: string | null } | null;
}
export interface FuelPriceMonth { country: string; month: string; fuel: 'petrol' | 'diesel'; eurPerL: number; plnPerL: number; eurPln: number; weeks: number }
export interface MailAlertSettings {
  unlocked: boolean; unlockedMinutes: number; update: boolean; charged: boolean; lowBattery: boolean; lowBatteryPct: number; lang: 'pl' | 'en';
  /** Czy serwer ma podłączoną pocztę */
  available: boolean;
  /** Adres, na który idą maile (null: konto z loginem zamiast e-maila) */
  email: string | null;
}
export interface NotifySettings { unlocked: boolean; unlockedMinutes: number; update: boolean }

export interface Place { id: number; name: string; lat: number; lon: number; radius_m: number; price_per_kwh: number | null }

export interface CurveBin { soc: number; power_kw: number; n: number }
export interface CurveStats {
  peak_kw: number | null; peak_soc: number | null; avg_kw: number | null; taper_soc: number | null;
  soc_start: number | null; soc_end: number | null; minutes: number | null; soc_per_min: number | null;
  minutes_10_80: number | null; minutes_20_80: number | null; temp_start: number | null; temp_max: number | null;
  energy_kwh: number | null; voltage: number | null; amps: number | null;
}
export interface SuperchargerSession {
  id: number; vin: string; charge_id: number | null; started_at: string; ended_at: string | null; site: string | null; country: string | null;
  currency: string | null; energy_kwh: number | null; price_per_kwh: number | null;
  charging_cost: number | null; other_cost: number | null; total_cost: number | null; cost_pln: number | null;
  invoices: { id: string; file_name: string | null }[];
}
export interface SuperchargerHistory {
  access: { teslaConnected: boolean; granted: boolean; syncing: boolean; lastSyncAt: string | null; error: string | null };
  sessions: number; energy_kwh: number; cost_pln: number; other_cost_pln: number; data: SuperchargerSession[];
}

export interface ChargeCurve {
  /** Rachunki Tesli za to ładowanie (puste poza Superchargerami) */
  superchargers: SuperchargerSession[];
  charge: Charge;
  /** detailed = próbki co ok. 20 s; battery = przybliżenie z próbek baterii co 10 min; none = brak danych */
  source: 'detailed' | 'battery' | 'none';
  points: { ts: string; min: number; soc: number | null; power_kw: number | null; temp: number | null }[];
  bins: CurveBin[];
  stats: CurveStats;
  typical: { sessions: number; bins: CurveBin[] };
  comparison: { diff_pct: number; overlap: [number, number] } | null;
  insights: string[];
}
export interface ChargeCurves {
  vin: string | null;
  dc: { sessions: number; bins: CurveBin[]; best: { id: number; started_at: string; peak_kw: number; peak_soc: number | null } | null;
    median_10_80: number | null; median_20_80: number | null; median_taper_soc: number | null } | null;
  ac: { sessions: number; median_kw: number | null } | null;
}
