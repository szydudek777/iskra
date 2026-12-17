/**
 * Schematy JSON publicznego API v1. Służą jednocześnie do:
 * - sprawdzania parametrów zapytań,
 * - serializacji odpowiedzi (pola spoza schematu nie wychodzą na zewnątrz, więc kontrakt v1 jest stały),
 * - generowania dokumentacji OpenAPI i strony /api/docs.
 */
type S = Record<string, unknown>;

export const num = (description: string): S => ({ type: ['number', 'null'], description });
export const int = (description: string): S => ({ type: ['integer', 'null'], description });
export const str = (description: string): S => ({ type: ['string', 'null'], description });
export const bool = (description: string): S => ({ type: ['boolean', 'null'], description });
export const time = (description: string): S => ({ type: ['string', 'null'], format: 'date-time', description });
export const obj = (properties: Record<string, S>, description?: string, nullable = false): S => ({
  type: nullable ? ['object', 'null'] : 'object', ...(description ? { description } : {}), properties, required: Object.keys(properties),
});

export const LatLon = obj({
  lat: { type: 'number', description: 'Szerokość geograficzna (WGS84)' },
  lon: { type: 'number', description: 'Długość geograficzna (WGS84)' },
}, 'Położenie (wymaga zakresu location:read, inaczej null)', true);

export const Endpoint = obj({
  lat: { type: 'number', description: 'Szerokość geograficzna' },
  lon: { type: 'number', description: 'Długość geograficzna' },
  place: str('Nazwa zapisanego miejsca (np. Dom), jeśli punkt leży w jego promieniu'),
}, 'Położenie (wymaga zakresu location:read, inaczej null)', true);

export const VehicleState = obj({
  updated_at: time('Czas ostatniej danej z auta'),
  online: { type: 'boolean', description: 'Czy auto jest teraz połączone z siecią' },
  soc: num('Poziom naładowania baterii, %'),
  range_km: num('Szacowany zasięg, km'),
  energy_kwh: num('Energia w baterii, kWh'),
  odometer_km: num('Przebieg, km'),
  speed_kmh: num('Prędkość, km/h'),
  gear: str('Bieg: P, R, N albo D'),
  location: LatLon,
  heading: num('Kierunek jazdy, stopnie (wymaga location:read)'),
  outside_temp_c: num('Temperatura na zewnątrz, °C'),
  inside_temp_c: num('Temperatura w kabinie, °C'),
  locked: bool('Czy auto jest zamknięte'),
  windows_open: bool('Czy któraś szyba jest otwarta'),
  charging: obj({
    status: str('charging, complete, stopped, disconnected, nopower, starting albo null'),
    power_kw: num('Moc ładowania, kW'),
    energy_added_kwh: num('Energia pobrana w bieżącej sesji, kWh'),
    fast_charger: bool('Czy to szybka ładowarka DC'),
  }, 'Ładowanie'),
  tires_bar: obj({
    fl: num('Lewa przednia, bar'), fr: num('Prawa przednia, bar'), rl: num('Lewa tylna, bar'), rr: num('Prawa tylna, bar'),
    hard_warning: { type: 'boolean', description: 'Ostrzeżenie TPMS: poważny spadek ciśnienia' },
    soft_warning: { type: 'boolean', description: 'Ostrzeżenie TPMS: niewielki spadek ciśnienia' },
  }, 'Ciśnienie w oponach'),
  software: obj({
    version: str('Zainstalowana wersja oprogramowania'),
    update_version: str('Wersja aktualizacji czekającej na instalację'),
    download_pct: num('Postęp pobierania aktualizacji, %'),
    install_pct: num('Postęp instalacji aktualizacji, %'),
  }, 'Oprogramowanie'),
}, 'Bieżący stan auta z telemetrii');

export const Vehicle = obj({
  vin: { type: 'string', description: 'Numer VIN' },
  name: str('Nazwa auta'),
  model: str('Model'),
  battery_capacity_kwh: num('Pojemność baterii wpisana w Ustawieniach, kWh'),
  paint: str('Kolor lakieru'),
  created_at: time('Kiedy auto dodano do Iskry'),
  state: VehicleState,
});

export const Drive = obj({
  id: { type: 'integer', description: 'Identyfikator jazdy' },
  vin: { type: 'string', description: 'VIN auta' },
  started_at: time('Początek jazdy'),
  ended_at: time('Koniec jazdy (null = jazda trwa)'),
  duration_min: num('Czas jazdy, minuty'),
  distance_km: num('Dystans, km'),
  energy_kwh: num('Zużyta energia, kWh'),
  wh_per_km: num('Zużycie, Wh/km'),
  avg_speed_kmh: num('Średnia prędkość, km/h'),
  max_speed_kmh: num('Prędkość maksymalna, km/h'),
  avg_outside_temp_c: num('Średnia temperatura na zewnątrz, °C'),
  start_soc: num('Bateria na starcie, %'),
  end_soc: num('Bateria na końcu, %'),
  start_odometer_km: num('Przebieg na starcie, km'),
  end_odometer_km: num('Przebieg na końcu, km'),
  start: Endpoint,
  end: Endpoint,
  cost_pln: num('Szacowany koszt prądu, zł (średnia cena z ładowań)'),
  fuel_cost_pln: num('Ile kosztowałby ten dystans autem spalinowym, zł (wg Ustawień)'),
});

export const DrivePoint = obj({
  ts: time('Czas próbki'),
  lat: num('Szerokość geograficzna (wymaga location:read)'),
  lon: num('Długość geograficzna (wymaga location:read)'),
  speed_kmh: num('Prędkość, km/h'),
  soc: num('Bateria, %'),
  energy_kwh: num('Energia w baterii, kWh'),
  odometer_km: num('Przebieg, km'),
  outside_temp_c: num('Temperatura na zewnątrz, °C'),
});

export const Charge = obj({
  id: { type: 'integer', description: 'Identyfikator ładowania' },
  vin: { type: 'string', description: 'VIN auta' },
  started_at: time('Początek ładowania'),
  ended_at: time('Koniec ładowania (null = trwa)'),
  duration_min: num('Czas ładowania, minuty'),
  location: Endpoint,
  start_soc: num('Bateria na starcie, %'),
  end_soc: num('Bateria na końcu, %'),
  start_range_km: num('Zasięg na starcie, km'),
  end_range_km: num('Zasięg na końcu, km'),
  energy_added_kwh: num('Energia pobrana z ładowarki, kWh'),
  battery_added_kwh: num('Energia, która trafiła do baterii, kWh'),
  efficiency_pct: num('Sprawność ładowania, %'),
  max_power_kw: num('Moc maksymalna, kW'),
  fast_charger: bool('Szybka ładowarka DC'),
  cost_pln: num('Koszt, zł'),
  cost_manual: { type: 'boolean', description: 'Czy koszt wpisano ręcznie' },
});

export const ChargeSample = obj({
  ts: time('Czas próbki'),
  soc: num('Bateria, %'),
  power_kw: num('Moc ładowania, kW'),
  charger_voltage: num('Napięcie ładowarki, V'),
  charger_amps: num('Prąd ładowarki, A'),
  module_temp_min_c: num('Najniższa temperatura modułów baterii, °C'),
  module_temp_max_c: num('Najwyższa temperatura modułów baterii, °C'),
});

export const Battery = obj({
  vin: { type: 'string', description: 'VIN auta' },
  updated_at: time('Czas ostatniej danej z auta'),
  soc: num('Poziom naładowania, %'),
  energy_kwh: num('Energia w baterii, kWh'),
  full_kwh: num('Pojemność pełnej baterii teraz, kWh'),
  full_kwh_estimated: { type: 'boolean', description: 'Czy pojemność oszacowano z energii i poziomu naładowania' },
  reference_kwh: num('Pojemność „jak nowa”, kWh (z Ustawień albo najwyższa zaobserwowana)'),
  degradation_pct: num('Utrata pojemności, %'),
  ideal_range_km: num('Zasięg idealny przy obecnym poziomie, km'),
  range_at_100_km: num('Zasięg idealny przy 100%, km'),
  cycles: num('Liczba pełnych cykli ładowania'),
  module_temp_min_c: num('Najniższa temperatura modułów, °C'),
  module_temp_max_c: num('Najwyższa temperatura modułów, °C'),
  imbalance_mv: num('Rozrzut napięć ogniw, mV'),
  heater_on: bool('Czy grzałka baterii pracuje'),
  lifetime_charged_kwh: num('Energia naładowana od nowości, kWh'),
  lifetime_dc_kwh: num('W tym z ładowarek DC, kWh'),
  dc_share_pct: num('Udział ładowania DC, %'),
  lifetime_regen_kwh: num('Energia odzyskana z rekuperacji, kWh'),
  lifetime_used_kwh: num('Energia zużyta od nowości, kWh'),
  regen_share_pct: num('Udział rekuperacji w zużyciu, %'),
  tracking_since: time('Od kiedy Iskra zbiera dane o baterii'),
});

export const Summary = obj({
  days: { type: 'integer', description: 'Okres w dniach' },
  drives: { type: 'integer', description: 'Liczba jazd' },
  distance_km: { type: 'number', description: 'Dystans, km' },
  driving_hours: { type: 'number', description: 'Czas jazdy, godziny' },
  energy_kwh: { type: 'number', description: 'Energia zużyta w jazdach, kWh' },
  wh_per_km: num('Średnie zużycie, Wh/km'),
  charges: { type: 'integer', description: 'Liczba ładowań' },
  energy_added_kwh: { type: 'number', description: 'Energia naładowana, kWh' },
  cost_pln: { type: 'number', description: 'Koszt ładowań, zł' },
  cost_per_100km_pln: num('Koszt na 100 km, zł'),
  fuel_cost_pln: num('Koszt tego dystansu autem spalinowym, zł'),
  saved_pln: num('Oszczędność względem auta spalinowego, zł'),
});

export const Month = obj({
  month: { type: 'string', description: 'Miesiąc RRRR-MM (czas polski)' },
  drives: { type: 'integer', description: 'Liczba jazd' },
  distance_km: { type: 'number', description: 'Dystans z jazd, km' },
  odometer_km: num('Przyrost przebiegu wg licznika, km'),
  driving_days: { type: 'integer', description: 'Dni z jazdą' },
  driving_hours: num('Czas jazdy, godziny'),
  energy_kwh: num('Energia zużyta w jazdach, kWh'),
  wh_per_km: num('Średnie zużycie, Wh/km'),
  avg_speed_kmh: num('Średnia prędkość, km/h'),
  longest_km: num('Najdłuższa jazda, km'),
  max_speed_kmh: num('Prędkość maksymalna, km/h'),
  avg_outside_temp_c: num('Średnia temperatura w jazdach, °C'),
  charges: { type: 'integer', description: 'Liczba ładowań' },
  energy_added_kwh: num('Energia naładowana, kWh'),
  dc_kwh: num('W tym z ładowarek DC, kWh'),
  cost_pln: num('Koszt ładowań, zł'),
  cost_per_100km_pln: num('Koszt na 100 km, zł'),
  fuel_cost_pln: num('Koszt auta spalinowego, zł'),
  saved_pln: num('Oszczędność, zł'),
});

export const Place = obj({
  id: { type: 'integer', description: 'Identyfikator miejsca' },
  name: { type: 'string', description: 'Nazwa' },
  lat: { type: 'number', description: 'Szerokość geograficzna' },
  lon: { type: 'number', description: 'Długość geograficzna' },
  radius_m: { type: 'number', description: 'Promień, m' },
  price_per_kwh: num('Cena prądu w tym miejscu, zł/kWh'),
});

export const list = (item: S, description: string, paged = false): S => obj({
  data: { type: 'array', items: item, description },
  ...(paged ? { next_cursor: str('Kursor następnej strony (null = to ostatnia strona)') } : {}),
});

export const ErrorBody = obj({
  error: obj({
    code: { type: 'string', description: 'Kod błędu: bad_request, unauthorized, invalid_key, insufficient_scope, not_found, rate_limited, server_error' },
    message: { type: 'string', description: 'Opis błędu po polsku' },
  }),
});

export const vinQuery = { type: 'string', description: 'VIN auta (bez parametru: wszystkie auta użytkownika)', minLength: 1, maxLength: 32 };
export const vinParam = { type: 'object', properties: { vin: { type: 'string', description: 'VIN auta', minLength: 1, maxLength: 32 } }, required: ['vin'] };
export const idParam = (what: string) => ({ type: 'object', properties: { id: { type: 'integer', minimum: 1, description: `Identyfikator ${what}` } }, required: ['id'] });
export const pageQuery = {
  vin: vinQuery,
  from: { type: 'string', format: 'date-time', description: 'Tylko rozpoczęte od tej chwili (ISO 8601)' },
  to: { type: 'string', format: 'date-time', description: 'Tylko rozpoczęte przed tą chwilą (ISO 8601)' },
  limit: { type: 'integer', minimum: 1, maximum: 200, default: 50, description: 'Ile pozycji na stronę (1–200)' },
  cursor: { type: 'string', maxLength: 200, description: 'Kursor z next_cursor poprzedniej strony' },
};
