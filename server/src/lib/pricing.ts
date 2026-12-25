/**
 * Cennik Fleet API Tesli (developer.tesla.com, stan na 2026-12-24) i przypisanie zapytań oraz pól telemetrii
 * do rodzajów danych, które pokazuje Iskra. Służy do szacowania kosztów w panelu administratora.
 */

/**
 * Tesla rozlicza konto w złotych według własnego cennika (developer.tesla.com/pl_pl, 2026-11-22), a nie po bieżącym kursie:
 * za 1 zł jest 37 313,43 sygnału, 124,38 zapytania o dane, 248,76 komendy albo 12,44 wybudzenia.
 * To dokładnie cennik dolarowy po 4,02 zł za 1 USD.
 */
const TESLA_PLN_PER_USD = 4.02;

/** Cena jednostkowa w złotych: 4,02 zł za 150 000 sygnałów, 500 zapytań o dane, 1000 komend albo 50 wybudzeń. */
export const PRICE_PLN = {
  signal: TESLA_PLN_PER_USD / 150_000,
  data: TESLA_PLN_PER_USD / 500,
  command: TESLA_PLN_PER_USD / 1_000,
  wake: TESLA_PLN_PER_USD / 50,
  /** Specyfikacja auta ze stanem baterii (/api/1/vehicles/{vin}/specs): 0,10 USD za udany wynik; na rachunku 2 sztuki = 0,80 zł */
  specs: TESLA_PLN_PER_USD / 10,
} as const;

/** Zapytania o specyfikację liczone osobno (płatne tylko z kodem 200). */
export const SPECS_ENDPOINT_RE = /\/specs$/;

/** Miesięczna zniżka Tesli na konto deweloperskie. Rozliczenia firmowe Tesla prowadzi w złotych: równo 40 zł. */
export const MONTHLY_DISCOUNT_PLN = 40;

/** Tesla nalicza opłatę za każde zapytanie z kodem poniżej 500. */
export const billable = (status: number | null) => status !== null && status < 500;

/** Koszt jednego zapytania danego rodzaju (token i wywołania aplikacji nie są w cenniku Fleet API). */
export function requestPrice(kind: string, endpoint = '', status: number | null = 200): number {
  if (kind === 'data' && SPECS_ENDPOINT_RE.test(endpoint)) return status === 200 ? PRICE_PLN.specs : 0;
  return kind === 'data' ? PRICE_PLN.data : kind === 'command' ? PRICE_PLN.command : kind === 'wake' ? PRICE_PLN.wake : 0;
}

export interface DataGroup { key: string; label: string }

/** Rodzaje danych w Iskrze, w kolejności wyświetlania. */
export const GROUPS: DataGroup[] = [
  { key: 'drives', label: 'Jazdy i lokalizacja' },
  { key: 'battery', label: 'Bateria i zasięg' },
  { key: 'charging', label: 'Ładowanie' },
  { key: 'security', label: 'Zamki, Sentry i szyby' },
  { key: 'climate', label: 'Temperatury i klimatyzacja' },
  { key: 'tires', label: 'Opony' },
  { key: 'software', label: 'Oprogramowanie' },
  { key: 'car', label: 'Nazwa i model auta' },
  { key: 'look', label: 'Wygląd auta (kolor, felgi)' },
  { key: 'details', label: 'Szczegóły auta (gwarancja, serwis, specyfikacja)' },
  { key: 'setup', label: 'Klucz i konfiguracja telemetrii' },
  { key: 'vehicles', label: 'Lista aut z konta Tesli' },
  { key: 'commands', label: 'Komendy i wybudzenia' },
  { key: 'other', label: 'Pozostałe, bez podziału' },
];

const FIELD_GROUP: Record<string, string> = {};
const put = (group: string, fields: string[]) => { for (const f of fields) FIELD_GROUP[f] = group; };
put('drives', ['Location', 'VehicleSpeed', 'GpsHeading', 'Gear', 'Odometer']);
put('battery', ['BatteryLevel', 'Soc', 'EnergyRemaining', 'EstBatteryRange', 'RatedRange', 'IdealBatteryRange',
  'NominalFullPackEnergyKwh', 'LifetimeEnergyChargedKwh', 'LifetimeDcChargeEnergyKwh', 'LifetimeEnergyGainedRegen', 'LifetimeEnergyUsed',
  'BrickSocMinPercent', 'ModuleTempMin', 'ModuleTempMax', 'BrickVoltageMin', 'BrickVoltageMax', 'BatteryHeaterOn', 'BMSState',
  'PackVoltage', 'PackCurrent']);
put('charging', ['DetailedChargeState', 'ACChargingPower', 'DCChargingPower', 'ACChargingEnergyIn', 'DCChargingEnergyIn',
  'ChargeLimitSoc', 'FastChargerPresent', 'TimeToFullCharge', 'ChargerVoltage', 'ChargeAmps']);
put('security', ['Locked', 'SentryMode', 'FdWindow', 'FpWindow', 'RdWindow', 'RpWindow']);
put('climate', ['OutsideTemp', 'InsideTemp', 'HvacACEnabled']);
put('tires', ['TpmsPressureFl', 'TpmsPressureFr', 'TpmsPressureRl', 'TpmsPressureRr', 'TpmsSoftWarnings', 'TpmsHardWarnings']);
put('software', ['Version', 'SoftwareUpdateVersion', 'SoftwareUpdateDownloadPercentComplete',
  'SoftwareUpdateInstallationPercentComplete', 'SoftwareUpdateExpectedDurationMinutes']);
put('car', ['VehicleName', 'CarType']);

/** Rodzaj danych dla pola telemetrii. */
export const fieldGroup = (field: string) => FIELD_GROUP[field] ?? 'other';

/** Rodzaj danych dla zapytania Fleet API (adres już bez VIN-u). */
export function endpointGroup(kind: string, endpoint: string): string {
  if (kind === 'command' || kind === 'wake') return 'commands';
  if (/\/dx\/vehicles\/options$|\/vehicle_data$/.test(endpoint)) return 'look';
  if (/\/specs$|\/warranty\/details$|\/service_data$|\/service_history(\/[^/]+)?$|\/recent_alerts$|\/release_notes$|\/vehicle_data_cached$/.test(endpoint)) return 'details';
  if (/\/dx\/charging\//.test(endpoint)) return 'charging';
  if (/fleet_status$|fleet_telemetry_(config|errors)$/.test(endpoint)) return 'setup';
  if (/\/api\/1\/vehicles$/.test(endpoint)) return 'vehicles';
  return 'other';
}
