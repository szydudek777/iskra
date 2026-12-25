/**
 * Ceny do poradnika „Ile kosztuje ładowanie Tesli”. Odśwież raz w miesiącu razem z datami i źródłami,
 * a potem zmień `updated` w guides.ts. Tabela, wykres i kalkulator liczą się z tych wartości.
 */
export interface Tariff { key: string; name: string; pln: number; note: string; }
export const TARIFFS: Tariff[] = [
  { key: 'g12n', name: 'Dom, taryfa nocna G12', pln: 0.63, note: 'Tauron, stawki na 2027 r.' },
  { key: 'g11', name: 'Dom, taryfa G11', pln: 0.96, note: 'Tauron, stawki na 2027 r.' },
  { key: 'ac', name: 'Publiczna ładowarka AC', pln: 1.95, note: 'Orlen Charge bez promocji, listopad 2026' },
  { key: 'sc', name: 'Supercharger, auto Tesla', pln: 1.97, note: 'średnia w godzinach szczytu, listopad 2026' },
  { key: 'dc', name: 'Publiczna ładowarka DC', pln: 2.99, note: 'GreenWay, plan Standard, listopad 2026' },
];
/** Średnia cena benzyny 95 w Polsce, listopad 2026 (Weekly Oil Bulletin). */
export const PETROL_PLN = 6.0;
export const PETROL_L = 7;
/** Założenia przykładu: zużycie z ekranu auta i straty ładowania. */
export const USE_KWH = 17;
export const LOSS_PCT = 10;
export const BATTERY_KWH = 75;
export const KM_MONTH = 1500;

/** Zużycie WLTP ze strony Tesli (kWh/100 km), grudzień 2026. WLTP liczy energię z gniazdka, więc obejmuje straty. */
export const WLTP: [string, number][] = [
  ['Model 3 RWD', 12.2], ['Model 3 Premium Long Range RWD', 13.6], ['Model 3 Premium Long Range AWD', 14.3], ['Model 3 Performance', 15.8],
  ['Model Y RWD', 14.0], ['Model Y Premium Long Range RWD', 14.0], ['Model Y Premium Long Range AWD', 15.6], ['Model Y Performance', 16.2],
];
export const per100 = (pln: number, kwh = USE_KWH, loss = LOSS_PCT) => kwh * (1 + loss / 100) * pln;
export const zl = (v: number, d = 2) => `${v.toLocaleString('pl-PL', { minimumFractionDigits: d, maximumFractionDigits: d })} zł`;
