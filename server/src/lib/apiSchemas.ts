/**
 * Schematy JSON publicznego API v1. Służą jednocześnie do:
 * - sprawdzania parametrów zapytań,
 * - serializacji odpowiedzi (pola spoza schematu nie wychodzą na zewnątrz, więc kontrakt v1 jest stały),
 * - generowania dokumentacji OpenAPI i strony /api/docs.
 */
import { PERIOD_PATTERN } from './period.js';

type S = Record<string, unknown>;

export const num = (description: string): S => ({ type: ['number', 'null'], description });
export const int = (description: string): S => ({ type: ['integer', 'null'], description });
export const str = (description: string): S => ({ type: ['string', 'null'], description });
export const bool = (description: string): S => ({ type: ['boolean', 'null'], description });
export const time = (description: string): S => ({ type: ['string', 'null'], format: 'date-time', description });
export const obj = (properties: Record<string, S>, description?: string, nullable = false): S => ({
  type: nullable ? ['object', 'null'] : 'object', ...(description ? { description } : {}), properties, required: Object.keys(properties),
});

const arr = (items: S, description: string): S => ({ type: 'array', items, description });

export const LatLon = obj({
  lat: { type: 'number', description: 'Szerokość geograficzna (WGS84)' },
  lon: { type: 'number', description: 'Długość geograficzna (WGS84)' },
}, 'Położenie (wymaga zakresu location:read, inaczej null)', true);

export const Endpoint = obj({
  lat: { type: 'number', description: 'Szerokość geograficzna' },
  lon: { type: 'number', description: 'Długość geograficzna' },
  place: str('Nazwa zapisanego miejsca (np. Dom), jeśli punkt leży w jego promieniu'),
  address: str('Adres z zaimportowanej historii (np. z Tessie), inaczej null'),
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
  vin: { type: 'string', description: 'Numer VIN. Po oznaczeniu auta jako sprzedane zmienia się na „VIN~xxxxxx” i tak trzeba je dalej wskazywać w zapytaniach' },
  name: str('Nazwa auta'),
  model: str('Model'),
  battery_capacity_kwh: num('Pojemność baterii wpisana w Ustawieniach, kWh'),
  paint: str('Kolor lakieru'),
  created_at: time('Kiedy auto dodano do Iskry'),
  sold_at: time('Kiedy auto oznaczono jako sprzedane: historia zostaje, nowych danych nie zapisujemy (null = nie sprzedano)'),
  missing_since: time('Od kiedy Tesla nie pokazuje auta na koncie właściciela i nie zapisujemy jego danych (null = auto jest na koncie)'),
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
  fuel_cost_pln: num('Ile kosztowałby ten dystans autem spalinowym, zł (spalanie z Ustawień, cena paliwa z miesiąca jazdy)'),
  fuel_price_pln_per_l: num('Cena paliwa użyta do porównania, zł/l (średnia z miesiąca jazdy w wybranym kraju albo cena wpisana w Ustawieniach)'),
  tag: str('Etykieta jazdy z zaimportowanej historii (np. Work), inaczej null'),
  import_id: int('Import, z którego pochodzi jazda (lista w /imports); null = jazda zapisana przez Milevę'),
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
  cost_manual: { type: 'boolean', description: 'Czy koszt wpisano ręcznie albo pochodzi z importu' },
  import_id: int('Import, z którego pochodzi ładowanie (lista w /imports); null = ładowanie zapisane przez Milevę'),
  cost_source: str('Skąd jest koszt: tesla (rachunek z Superchargera), manual (wpisany ręcznie albo z importu), estimate (energia × cena za kWh)'),
});

export const Supercharger = obj({
  id: { type: 'integer', description: 'Identyfikator sesji w Milevie' },
  vin: { type: 'string', description: 'VIN auta' },
  charge_id: int('Ładowanie w Milevie połączone z tą sesją (null, gdy Mileva go nie zapisała, np. sprzed dodania auta)'),
  started_at: time('Początek ładowania'),
  ended_at: time('Koniec ładowania'),
  site: str('Nazwa Superchargera (wymaga zakresu location:read, inaczej null)'),
  country: str('Kod kraju, np. PL (wymaga zakresu location:read, inaczej null)'),
  energy_kwh: num('Energia z rachunku, kWh'),
  currency: str('Waluta rachunku, np. PLN albo EUR'),
  charging_cost: num('Opłata za energię, w walucie rachunku'),
  other_cost: num('Pozostałe opłaty (np. za postój po naładowaniu), w walucie rachunku'),
  total_cost: num('Razem do zapłaty, w walucie rachunku'),
  price_per_kwh: num('Cena energii za kWh, w walucie rachunku'),
  cost_pln: num('Razem, zł (dla innych walut średni kurs NBP z dnia ładowania)'),
  invoices: {
    type: 'array', description: 'Faktury do tej sesji',
    items: obj({ id: { type: 'string', description: 'Identyfikator faktury do pobrania PDF' }, file_name: str('Nazwa pliku w Tesli') }),
  },
});

export const Import = obj({
  id: { type: 'integer', description: 'Identyfikator importu' },
  vin: { type: 'string', description: 'VIN auta' },
  source: { type: 'string', description: 'Aplikacja, z której pochodzi plik: tessie' },
  kind: { type: 'string', enum: ['drives', 'charges'], description: 'Co zaimportowano: drives (jazdy) albo charges (ładowania)' },
  file_name: str('Nazwa wczytanego pliku'),
  rows: { type: 'integer', description: 'Ile pozycji zapisano' },
  first_at: time('Początek najstarszej pozycji'),
  last_at: time('Początek najnowszej pozycji'),
  created_at: time('Kiedy wykonano import'),
});

export const Trial = obj({
  status: { type: 'string', enum: ['none', 'waiting', 'active', 'ended'], description: 'none (konto bez limitu), waiting (ruszy po połączeniu konta Tesli), active (trwa), ended (zakończony)' },
  last_day: { type: ['string', 'null'], format: 'date', description: 'Ostatni dzień okresu próbnego (czas polski)' },
  days_left: int('Ile dni zostało; 0 = dziś jest ostatni dzień'),
  data_paused: { type: 'boolean', description: 'Czy zbieranie nowych danych jest wstrzymane. Historia jest wtedy nadal dostępna' },
}, 'Okres próbny konta');

export const Subscription = obj({
  status: { type: 'string', enum: ['none', 'active', 'expired'], description: 'none (nic nie opłacono), active (dostęp opłacony), expired (opłacony okres minął)' },
  paid_until: { type: ['string', 'null'], format: 'date', description: 'Ostatni dzień opłaconego dostępu (czas polski), także z darmowych miesięcy z kuponu' },
  days_left: int('Ile dni opłaconego dostępu zostało; 0 = dziś jest ostatni dzień'),
  grace_until: { type: ['string', 'null'], format: 'date', description: 'Po zamówieniu z przelewem: do kiedy zapisujemy dane mimo braku wpłaty (null = zapas nie działa)' },
}, 'Opłacony dostęp konta');

export const Notification = obj({
  id: { type: 'integer', description: 'Identyfikator powiadomienia' },
  vin: { type: 'string', description: 'VIN auta' },
  kind: { type: 'string', description: 'Rodzaj: unlocked (auto stoi otwarte), charged (koniec ładowania), low_battery (niski poziom baterii), update (nowa aktualizacja). Mogą dojść nowe rodzaje' },
  channel: { type: 'string', enum: ['mail', 'push'], description: 'Sposób wysłania: mail albo push (starsze powiadomienia w przeglądarce)' },
  title: { type: 'string', description: 'Tytuł, w języku wybranym przez użytkownika' },
  body: { type: 'string', description: 'Treść, w języku wybranym przez użytkownika' },
  sent_at: time('Kiedy wysłano'),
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

/** Raport baterii dla kupującego (GET /vehicles/{vin}/battery/report): te same dane co w PDF. */
export const BatteryDoc = obj({
  generated_at: { type: 'string', format: 'date-time', description: 'Kiedy powstał raport' },
  vehicle: obj({
    model: str('Model'), year: int('Rok z numeru VIN'), drive_unit: str('Napęd opisowo'), battery_type: str('Rodzaj baterii: nmc albo lfp'),
    battery_label: str('Rodzaj baterii opisowo'), vin_last6: { type: 'string', description: 'Ostatnie 6 znaków VIN' }, odometer_km: num('Przebieg, km'),
  }, 'Auto'),
  battery: obj({
    full_kwh: num('Pojemność przy 100%, mediana ostatnich 7 dni z danymi, kWh'),
    full_kwh_estimated: { type: 'boolean', description: 'Czy pojemność oszacowano z energii i poziomu naładowania' },
    range_at_100_km: num('Zasięg idealny przy 100%, mediana ostatnich 7 dni z danymi, km'),
    cycles: num('Pełne cykle: energia naładowana od nowości podzielona przez najwyższą zmierzoną pojemność'),
    imbalance_mv: num('Rozrzut napięć ogniw, mediana ostatnich 30 dni z danymi, mV'),
    tesla_soh_pct: num('Kondycja baterii według Tesli, %'), tesla_soh_at: time('Kiedy Tesla wyliczyła kondycję'), tesla_capacity_kwh: num('Pojemność według Tesli, kWh'),
  }, 'Stan baterii'),
  trend: obj({
    from: str('Pierwszy dzień z pomiarem (RRRR-MM-DD)'), to: str('Ostatni dzień z pomiarem (RRRR-MM-DD)'), days: { type: 'integer', description: 'Długość historii w dniach' },
    start_full_kwh: num('Pojemność w pierwszym tygodniu danych, kWh (null przy historii krótszej niż 28 dni)'), end_full_kwh: num('Pojemność w ostatnim tygodniu danych, kWh'),
    change_kwh: num('Zmiana pojemności, kWh'), change_pct: num('Zmiana pojemności, %'),
    start_range_km: num('Zasięg przy 100% w pierwszym tygodniu, km'), end_range_km: num('Zasięg przy 100% w ostatnim tygodniu, km'),
    kwh_per_month: num('Średnie tempo zmian na miesiąc, kWh (od 90 dni historii)'),
  }, 'Zmiana w okresie pomiarów'),
  lifetime: obj({
    charged_kwh: num('Energia naładowana od nowości, kWh'), dc_share_pct: num('Udział ładowania DC, %'), used_kwh: num('Energia zużyta od nowości, kWh'),
    regen_kwh: num('Energia odzyskana z hamowania, kWh'), wh_per_km: num('Średnie zużycie od nowości, Wh/km'),
  }, 'Liczniki od nowości'),
  charging: obj({
    days: { type: 'integer', description: 'Z ilu ostatnich dni' }, charges: { type: 'integer', description: 'Liczba ładowań' }, dc_charges: { type: 'integer', description: 'W tym na szybkich ładowarkach' },
    energy_added_kwh: num('Energia z ładowań, kWh'), avg_start_soc_pct: num('Średni poziom na początku, %'), avg_end_soc_pct: num('Średni poziom na końcu, %'),
    full_charges: { type: 'integer', description: 'Ładowania do 100%' },
  }, 'Nawyki ładowania'),
  warranty: obj({
    name: { type: 'string', description: 'Nazwa gwarancji' }, status: { type: 'string', description: 'active, upcoming albo expired' }, expires_on: time('Koniec gwarancji (data)'),
    expires_km: num('Koniec gwarancji (przebieg), km'), remaining_days: int('Ile dni zostało'), remaining_km: num('Ile kilometrów zostało, km'),
  }, 'Gwarancja na baterię (null, gdy Tesla jej nie podała)', true),
  months: arr(obj({
    month: { type: 'string', description: 'Miesiąc RRRR-MM (czas polski)' }, full_kwh: num('Pojemność przy 100%, kWh'), range_at_100_km: num('Zasięg przy 100%, km'),
    charged_kwh: num('Energia naładowana, kWh'), dc_share_pct: num('Udział ładowania DC, %'),
  }), 'Najwyżej 12 ostatnich miesięcy'),
  history: arr(obj({ day: { type: 'string', description: 'Dzień RRRR-MM-DD (czas polski)' }, full_kwh: num('Pojemność przy 100%, kWh'), range_at_100_km: num('Zasięg przy 100%, km') }), 'Pomiary dzienne'),
});

/** Filtr okresu kalendarzowego (czas polski) dla podsumowań */
export const periodQuery: S = {
  type: 'string', pattern: PERIOD_PATTERN,
  description: 'Okres w czasie polskim zamiast ostatnich N dni. Bieżący: this_month, this_quarter, this_half (półrocze), this_year. '
    + 'Poprzedni: last_month, last_quarter. Konkretny: miesiąc RRRR-MM, kwartał RRRR-Q1…Q4, półrocze RRRR-H1/H2, rok RRRR. '
    + 'Dowolny zakres dni: RRRR-MM-DD..RRRR-MM-DD (oba dni włącznie, najwyżej 10 lat). Gdy podany, parametr days jest pomijany.',
};

const rangeFields = {
  period: str('Okres z zapytania (np. this_quarter, 2026-11, 2026-01-05..2026-02-10) albo null, gdy liczono ostatnie N dni'),
  from: { type: 'string', format: 'date-time', description: 'Początek okresu (włącznie)' },
  to: { type: 'string', format: 'date-time', description: 'Koniec okresu (bez tej chwili)' },
};

export const ChargeSummary = obj({
  days: { type: 'integer', description: 'Długość okresu w dniach (dla bieżącego okresu: do teraz)' },
  ...rangeFields,
  charges: { type: 'integer', description: 'Liczba zakończonych ładowań' },
  energy_added_kwh: { type: 'number', description: 'Energia pobrana z ładowarek, kWh' },
  dc_kwh: { type: 'number', description: 'W tym z ładowarek DC, kWh' },
  charging_hours: { type: 'number', description: 'Łączny czas ładowania, godziny' },
  cost_pln: { type: 'number', description: 'Koszt ładowań, zł' },
  avg_price_per_kwh_pln: num('Średnia cena energii, zł/kWh'),
  efficiency_pct: num('Sprawność ładowania AC (energia w baterii / energia z sieci), %'),
  loss_kwh: num('Straty przy ładowaniu AC, kWh'),
  wh_per_km: num('Średnie zużycie z jazd użyte do przeliczenia na kilometry, Wh/km'),
  km_equivalent: num('Ile km da naładowana energia przy średnim zużyciu, km'),
  fuel_cost_pln: num('Ile kosztowałoby tyle km autem spalinowym, zł'),
  saved_pln: num('Oszczędność względem auta spalinowego, zł'),
});

export const Superchargers = obj({
  ...rangeFields,
  access_granted: { type: 'boolean', description: 'Czy właściciel połączył historię Superchargerów z kontem Tesli (strona Ładowania)' },
  last_sync_at: time('Ostatnie udane pobranie historii z Tesli'),
  sessions: { type: 'integer', description: 'Liczba sesji w okresie' },
  energy_kwh: { type: 'number', description: 'Energia razem, kWh' },
  cost_pln: { type: 'number', description: 'Koszt razem, zł' },
  other_cost_pln: { type: 'number', description: 'W tym opłaty inne niż za energię, zł' },
  data: { type: 'array', items: Supercharger, description: 'Sesje od najnowszej' },
});

export const ChargeSeries = obj({
  ...rangeFields,
  bucket: { type: 'string', enum: ['day', 'month'], description: 'Podział: day (dzień po dniu, okres do 62 dni) albo month (miesiąc po miesiącu, dłuższy okres)' },
  data: {
    type: 'array', description: 'Każdy dzień albo miesiąc okresu, od najstarszego, także bez ładowań (z zerami)',
    items: obj({
      start: { type: 'string', description: 'Dzień RRRR-MM-DD albo miesiąc RRRR-MM (czas polski)' },
      charges: { type: 'integer', description: 'Liczba zakończonych ładowań' },
      energy_added_kwh: { type: 'number', description: 'Energia pobrana z ładowarek, kWh' },
      dc_kwh: { type: 'number', description: 'W tym z ładowarek DC, kWh' },
      cost_pln: { type: 'number', description: 'Koszt ładowań, zł' },
    }),
  },
});

export const DriveSeries = obj({
  ...rangeFields,
  bucket: { type: 'string', enum: ['day', 'month'], description: 'Podział: day (dzień po dniu, okres do 62 dni) albo month (miesiąc po miesiącu, dłuższy okres)' },
  price_per_kwh_pln: { type: 'number', description: 'Średnia cena prądu z ładowań z ostatniego roku użyta do kosztu jazd, zł/kWh' },
  data: {
    type: 'array', description: 'Każdy dzień albo miesiąc okresu, od najstarszego, także bez jazd (z zerami)',
    items: obj({
      start: { type: 'string', description: 'Dzień RRRR-MM-DD albo miesiąc RRRR-MM (czas polski)' },
      drives: { type: 'integer', description: 'Liczba zakończonych jazd' },
      distance_km: { type: 'number', description: 'Przejechany dystans, km' },
      energy_kwh: { type: 'number', description: 'Energia zużyta w jazdach, kWh' },
      wh_per_km: num('Średnie zużycie, Wh/km (null bez jazd)'),
      cost_pln: { type: 'number', description: 'Koszt prądu na te jazdy (energia × średnia cena), zł' },
      fuel_cost_pln: num('Ile kosztowałby ten dystans autem spalinowym, zł (null bez ustawień paliwa)'),
    }),
  },
});

export const DriveHeatmap = obj({
  ...rangeFields,
  drives: { type: 'integer', description: 'Liczba zakończonych jazd w okresie (także tych bez śladu GPS)' },
  max_passes: { type: 'integer', description: 'Ile jazd przeszło przez najczęściej odwiedzane miejsce (kratka ok. 150 m)' },
  accuracy_m: { type: 'integer', description: 'Dokładność uproszczenia tras, m' },
  tracks: {
    type: 'array', description: 'Ślady jazd, od najstarszej; jazdy bez zapisanego śladu są pominięte',
    items: obj({
      drive_id: { type: 'integer', description: 'Identyfikator jazdy (GET /api/v1/drives/{id})' },
      started_at: { type: 'string', format: 'date-time', description: 'Początek jazdy' },
      lines: {
        type: 'array', description: 'Odcinki śladu (kilka, gdy po drodze zginął sygnał GPS)',
        items: { type: 'array', description: 'Kolejne punkty odcinka', items: { type: 'array', description: 'Punkt: [szerokość, długość] (WGS84)', items: { type: 'number' } } },
      },
    }),
  },
});

const DriveRef = (d: string) => obj({
  id: { type: 'integer', description: 'Identyfikator jazdy (GET /api/v1/drives/{id})' },
  started_at: { type: 'string', format: 'date-time', description: 'Początek jazdy' },
  distance_km: { type: 'number', description: 'Dystans, km' },
  wh_per_km: { type: 'number', description: 'Zużycie, Wh/km' },
}, d, true);
const EffBucket = (d: string) => ({
  type: 'array', description: d,
  items: obj({
    bucket: { type: 'integer', description: 'Dolna granica przedziału (km/h albo °C)' },
    drives: { type: 'integer', description: 'Liczba jazd' },
    distance_km: { type: 'number', description: 'Dystans, km' },
    wh_per_km: num('Średnie zużycie, Wh/km'),
  }),
});

export const Consumption = obj({
  ...rangeFields,
  bucket: { type: 'string', enum: ['day', 'month'], description: 'Podział danych: day (okres do 62 dni) albo month (dłuższy okres)' },
  summary: obj({
    drives: { type: 'integer', description: 'Liczba zakończonych jazd' },
    distance_km: { type: 'number', description: 'Dystans, km' },
    energy_kwh: { type: 'number', description: 'Energia zużyta w jazdach, kWh' },
    wh_per_km: num('Średnie zużycie w okresie, Wh/km'),
    kwh_per_100km: num('Średnie zużycie w okresie, kWh/100 km'),
    avg_outside_temp_c: num('Średnia temperatura na zewnątrz w jazdach, °C'),
    reference_wh_per_km: num('Średnie zużycie z 12 miesięcy przed końcem okresu (punkt odniesienia), Wh/km'),
    vs_reference_pct: num('Różnica względem punktu odniesienia, % (dodatnia = większe zużycie)'),
  }, 'Liczniki okresu'),
  best_drive: DriveRef('Najoszczędniejsza jazda w okresie (jazdy od 5 km) albo null'),
  worst_drive: DriveRef('Najmniej oszczędna jazda w okresie (jazdy od 5 km) albo null'),
  data: {
    type: 'array', description: 'Każdy dzień albo miesiąc okresu, od najstarszego, także bez jazd',
    items: obj({
      start: { type: 'string', description: 'Dzień RRRR-MM-DD albo miesiąc RRRR-MM (czas polski)' },
      drives: { type: 'integer', description: 'Liczba jazd' },
      distance_km: { type: 'number', description: 'Dystans, km' },
      energy_kwh: { type: 'number', description: 'Energia zużyta w jazdach, kWh' },
      wh_per_km: num('Średnie zużycie, Wh/km (null bez jazd)'),
      avg_outside_temp_c: num('Średnia temperatura na zewnątrz w jazdach, °C'),
    }),
  },
  by_speed: EffBucket('Zużycie według średniej prędkości jazdy, przedziały co 10 km/h'),
  by_temp: EffBucket('Zużycie według temperatury na zewnątrz, przedziały co 5 °C'),
});

export const Summary = obj({
  days: { type: 'integer', description: 'Okres w dniach' },
  ...rangeFields,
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

const fleetSums = {
  drives: { type: 'integer', description: 'Liczba zakończonych jazd' },
  distance_km: { type: 'number', description: 'Dystans, km' },
  energy_kwh: { type: 'number', description: 'Energia zużyta w jazdach, kWh' },
  wh_per_km: num('Średnie zużycie, Wh/km'),
  charges: { type: 'integer', description: 'Liczba zakończonych ładowań' },
  charged_kwh: { type: 'number', description: 'Energia naładowana, kWh' },
  cost_pln: { type: 'number', description: 'Koszt ładowań, zł (bez ładowań, których kosztu nie znamy)' },
  charges_without_cost: { type: 'integer', description: 'Liczba ładowań bez kosztu, nieujętych w cost_pln' },
  cost_per_100km_pln: num('Koszt ładowań na 100 km, zł'),
};

export const Fleet = obj({
  days: { type: 'integer', description: 'Długość okresu w dniach (dla bieżącego okresu: do teraz)' },
  ...rangeFields,
  totals: obj(fleetSums, 'Suma wszystkich aut'),
  previous: obj({
    from: { type: 'string', format: 'date-time', description: 'Początek poprzedniego okresu (włącznie)' },
    to: { type: 'string', format: 'date-time', description: 'Koniec poprzedniego okresu (bez tej chwili)' },
    ...fleetSums,
  }, 'Suma z poprzedniego okresu. Trwający okres porównujemy z taką samą częścią poprzedniego. Null, gdy okres się jeszcze nie zaczął', true),
  vehicles: { type: 'array', description: 'Auta floty', items: obj({
    vin: { type: 'string', description: 'VIN auta' },
    name: str('Nazwa auta'),
    updated_at: time('Ostatnie dane z auta (wymaga zakresu vehicles:read, inaczej null)'),
    soc_pct: num('Poziom baterii teraz, % (wymaga zakresu vehicles:read, inaczej null)'),
    odometer_km: num('Przebieg teraz, km (wymaga zakresu vehicles:read, inaczej null)'),
    software_version: str('Wersja oprogramowania auta (wymaga zakresu vehicles:read, inaczej null)'),
    capacity_kwh: num('Pojemność baterii przy 100%, kWh (wymaga zakresu vehicles:read, inaczej null)'),
    capacity_pct: num('Pojemność baterii względem nowej, % (wymaga zakresu vehicles:read, inaczej null)'),
    warranty_expires_on: time('Koniec podstawowej gwarancji na auto: data (wymaga zakresu vehicles:read, inaczej null; null także, gdy Tesla jej nie podała)'),
    warranty_expires_km: num('Koniec podstawowej gwarancji na auto: przebieg, km. Decyduje to, co nastąpi wcześniej (wymaga zakresu vehicles:read, inaczej null)'),
    warranty_expired: { type: ['boolean', 'null'], description: 'Czy podstawowa gwarancja już się skończyła, z powodu daty albo przebiegu (wymaga zakresu vehicles:read, inaczej null)' },
    battery_warranty_expires_on: time('Koniec gwarancji na baterię i napęd: data (wymaga zakresu vehicles:read, inaczej null; null także, gdy Tesla jej nie podała)'),
    battery_warranty_expires_km: num('Koniec gwarancji na baterię i napęd: przebieg, km. Decyduje to, co nastąpi wcześniej (wymaga zakresu vehicles:read, inaczej null)'),
    battery_warranty_expired: { type: ['boolean', 'null'], description: 'Czy gwarancja na baterię i napęd już się skończyła, z powodu daty albo przebiegu (wymaga zakresu vehicles:read, inaczej null)' },
    moving: { type: ['boolean', 'null'], description: 'Czy auto jest w trasie (wymaga zakresu vehicles:read, inaczej null)' },
    parked_location: obj({
      lat: { type: 'number', description: 'Szerokość geograficzna' },
      lon: { type: 'number', description: 'Długość geograficzna' },
      place: str('Nazwa zapisanego miejsca, np. Biuro'),
    }, 'Gdzie auto stoi: ostatnie znane położenie na postoju (wymaga zakresów vehicles:read i location:read). Null także w trasie i bez zgody na zapis lokalizacji', true),
    ...fleetSums,
  }) },
  attention: { type: 'array', description: 'Auta do sprawdzenia', items: obj({
    vin: { type: 'string', description: 'VIN auta' },
    code: { type: 'string', enum: ['no_data', 'tires', 'high_consumption', 'idle_loss'], description: 'no_data: brak danych od co najmniej 7 dni; tires: ostrzeżenie o ciśnieniu w oponach; high_consumption: zużycie wyższe o co najmniej 20% od pozostałych aut; idle_loss: duży ubytek baterii na postoju. no_data i tires tylko z zakresem vehicles:read' },
    days: int('no_data: od ilu dni brak danych (null = auto nie wysłało jeszcze żadnych)'),
    over_pct: num('high_consumption: o ile zużycie jest wyższe, %'),
    loss_pct_per_day: num('idle_loss: ubytek baterii na postoju, % na dobę'),
  }) },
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

export const FuelPriceMonth = obj({
  month: { type: 'string', description: 'Miesiąc w formacie RRRR-MM' },
  price_pln_per_l: { type: 'number', description: 'Średnia cena litra w tym miesiącu, zł (przeliczona po kursie z biuletynu)' },
  price_eur_per_l: { type: 'number', description: 'Średnia cena litra w tym miesiącu, euro' },
  eur_pln: { type: 'number', description: 'Średni kurs euro w złotych z notowań tego miesiąca' },
  weeks: { type: 'integer', description: 'Z ilu notowań tygodniowych policzono średnią' },
});

export const FuelPrices = obj({
  source: { type: 'string', enum: ['auto', 'manual'], description: 'auto = średnie ceny z kraju (Biuletyn Naftowy KE), manual = cena wpisana w Ustawieniach' },
  country: { type: 'string', description: 'Kod kraju, z którego są ceny (PL, DE, ...; EU = średnia Unii)' },
  fuel_type: { type: 'string', enum: ['petrol', 'diesel'], description: 'Rodzaj paliwa: petrol = benzyna 95, diesel = olej napędowy' },
  consumption_l_per_100km: { type: 'number', description: 'Spalanie auta spalinowego do porównania, l/100 km' },
  manual_price_pln_per_l: { type: 'number', description: 'Cena wpisana w Ustawieniach, zł/l (używana przy source=manual i gdy brak danych z kraju)' },
  current_price_pln_per_l: num('Cena używana teraz, zł/l'),
  current_price_month: str('Miesiąc, z którego jest cena używana teraz (RRRR-MM); bieżący miesiąc liczony jest po ostatniej znanej średniej; null przy cenie wpisanej ręcznie'),
  data_source: { type: 'string', description: 'Źródło cen' },
  data: { type: 'array', items: FuelPriceMonth, description: 'Średnie miesięczne dla kraju i paliwa, od najnowszego miesiąca' },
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

const kvItem = obj({ label: { type: 'string', description: 'Nazwa' }, value: { type: 'string', description: 'Wartość' } });

/** Szczegóły auta (GET /vehicles/{vin}/details), ten sam obiekt co w widoku „Pokaż szczegóły”. */
export const VehicleDetails = obj({
  vin: { type: 'string', description: 'Numer VIN' },
  name: str('Nazwa auta'),
  identity: obj({
    vin: { type: 'string', description: 'Numer VIN' },
    model_code: str('Znak modelu z VIN: 3, Y, S, X, C'),
    model: str('Model'),
    manufacturer_code: { type: 'string', description: 'Kod producenta (pierwsze 3 znaki VIN, np. XP7)' },
    manufacturer: str('Producent i fabryka według kodu producenta'),
    body: str('Nadwozie'),
    steering: str('Strona kierownicy: left albo right'),
    battery_type: str('Rodzaj baterii: nmc albo lfp'),
    battery_label: str('Rodzaj baterii opisowo'),
    motors: int('Liczba silników'),
    performance: bool('Czy wersja Performance'),
    drive_unit: str('Napęd opisowo'),
    year: int('Rok z 10. znaku VIN'),
    year_kind: str('model (rok modelowy, fabryki w USA) albo production (rok produkcji, Szanghaj i Berlin)'),
    plant: str('Fabryka'),
    plant_country: str('Kraj fabryki'),
    serial: str('Numer seryjny (ostatnie 6 znaków VIN)'),
  }, 'Dane rozkodowane z numeru VIN (bez zapytań do Tesli)'),
  configuration: obj({
    trim: str('Wersja'), paint: str('Lakier'), wheels: str('Felgi'), interior: str('Wnętrze'), autopilot: str('Pakiety Autopilota'),
    options: arr(obj({ code: { type: 'string', description: 'Kod opcji Tesli (bez $)' }, name: str('Nazwa opcji według Tesli'), category: { type: 'string', description: 'Kategoria (np. Lakier, Felgi)' } }), 'Wszystkie kody opcji auta'),
  }, 'Konfiguracja fabryczna z kodów opcji'),
  battery: obj({
    tesla_capacity_kwh: num('Pojemność baterii według Tesli, kWh'),
    tesla_soh_pct: num('Stan baterii (SoH) według Tesli, %'),
    tesla_soh_at: time('Kiedy Tesla wyliczyła stan baterii'),
    nominal_full_kwh: num('Pojemność pełnej baterii z telemetrii, kWh'),
    reference_kwh: num('Pojemność nowej baterii (z Ustawień albo najwyższa zaobserwowana), kWh'),
    chemistry: str('Chemia ogniw: nmc albo lfp'),
    recommended_daily_limit_pct: num('Zalecany codzienny limit ładowania dla tej chemii, %'),
  }, 'Bateria według Tesli i telemetrii'),
  specs: arr(kvItem, 'Pozostałe pola specyfikacji z dnia sprzedaży (Tesla, endpoint specs)'),
  warranty: arr(obj({
    name: { type: 'string', description: 'Nazwa gwarancji' },
    status: { type: 'string', description: 'active, upcoming albo expired' },
    expires_on: time('Koniec gwarancji (data)'),
    expires_km: num('Koniec gwarancji (przebieg), km'),
    remaining_days: int('Ile dni zostało (ujemne = po terminie)'),
    remaining_km: num('Ile kilometrów zostało, km'),
  }), 'Gwarancje auta'),
  service: obj({
    status: obj({
      in_service: bool('Czy auto jest teraz w serwisie'), status: str('Status według Tesli'),
      estimated_completion: time('Planowany koniec wizyty'), visit_number: str('Numer wizyty'),
    }, 'Bieżący status serwisu', true),
    visits: arr(obj({
      id: str('Identyfikator wizyty'), date: time('Data wizyty'), title: str('Opis wizyty'), status: str('Status wizyty'),
      odometer_km: num('Przebieg przy wizycie, km'), cost: num('Koszt wizyty w walucie z pola currency'), currency: str('Waluta kosztu'),
      items: arr({ type: 'string' }, 'Wykonane prace'),
    }), 'Historia wizyt w serwisie (najnowsze najpierw)'),
    alerts: arr(obj({ name: { type: 'string', description: 'Kod alertu' }, text: str('Opis alertu'), time: time('Kiedy wystąpił') }), 'Ostatnie alerty auta'),
  }, 'Serwis'),
  software: obj({
    version: str('Zainstalowana wersja oprogramowania'),
    release_notes: arr(obj({ title: { type: 'string', description: 'Tytuł' }, subtitle: str('Podtytuł'), description: str('Opis') }), 'Notatki z wydania według Tesli'),
    notes_version: str('Wersja, której dotyczą notatki'),
  }, 'Oprogramowanie'),
  equipment: obj({
    items: arr(obj({ group: { type: 'string', description: 'Grupa (Auto, Wnętrze, Ładowanie…)' }, label: { type: 'string', description: 'Nazwa' }, value: { type: 'string', description: 'Wartość' } }), 'Wyposażenie i ustawienia'),
    recommended_tire_bar: obj({ front: num('Zalecane ciśnienie przód, bar'), rear: num('Zalecane ciśnienie tył, bar') }, 'Zalecane ciśnienie w oponach'),
    max_ac_amps: num('Maksymalny prąd ładowania AC, A'),
    charger_phases: int('Liczba faz przy ostatnim ładowaniu AC'),
    driver_assist: str('Komputer Autopilota (np. HW4)'),
    data_at: time('Kiedy Tesla zapisała ten stan auta'),
  }, 'Wyposażenie z ostatniego stanu zapisanego u Tesli (null, gdy brak)', true),
  lifetime: obj({
    odometer_km: num('Przebieg, km'),
    drives: { type: 'integer', description: 'Jazdy od dodania auta' },
    distance_km: num('Dystans od dodania auta, km'),
    driving_hours: num('Czas jazdy od dodania auta, h'),
    charges: { type: 'integer', description: 'Ładowania od dodania auta' },
    energy_added_kwh: num('Energia z ładowań od dodania auta, kWh'),
    fast_charges: { type: 'integer', description: 'Ładowania na szybkich ładowarkach od dodania auta' },
    charging_cost_pln: num('Koszt ładowań od dodania auta, zł'),
    lifetime_charged_kwh: num('Energia naładowana od nowości (licznik auta), kWh'),
    lifetime_dc_kwh: num('Energia z ładowarek DC od nowości, kWh'),
    dc_share_pct: num('Udział ładowarek DC w całej energii, %'),
    lifetime_used_kwh: num('Energia zużyta od nowości, kWh'),
    lifetime_regen_kwh: num('Energia odzyskana z rekuperacji od nowości, kWh'),
    lifetime_wh_per_km: num('Średnie zużycie od nowości, Wh/km'),
    tracked_since: time('Kiedy auto dodano do aplikacji'),
  }, 'Statystyki z całego życia auta'),
  sources: arr(obj({
    source: { type: 'string', description: 'Źródło: warranty, specs, service, service_history, alerts, release_notes, cached_data' },
    label: { type: 'string', description: 'Opis źródła' },
    fetched_at: time('Kiedy ostatnio pobrano z Tesli'),
    ok: { type: 'boolean', description: 'Czy są dane z tego źródła' },
    error: str('Błąd ostatniego pobrania'),
    cost_usd: { type: 'number', description: 'Koszt jednego pobrania według cennika Tesli, USD' },
  }), 'Skąd są dane i kiedy je pobrano'),
});
