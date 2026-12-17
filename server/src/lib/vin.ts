/**
 * Rozkodowanie numeru VIN Tesli (bez zapytań do Tesli). Tabele według instrukcji serwisowych Tesli
 * (Model 3 i Model Y, rozdział „Vehicle Identification Number”), uzupełnione o starsze kody.
 */

export interface VinInfo {
  vin: string;
  /** 3, Y, S, X, C (Cybertruck) */
  model_code: string | null;
  model: string | null;
  manufacturer_code: string;
  manufacturer: string | null;
  body: string | null;
  steering: 'left' | 'right' | null;
  battery_type: 'nmc' | 'lfp' | null;
  battery_label: string | null;
  motors: number | null;
  performance: boolean | null;
  drive_unit: string | null;
  /** Rok z 10. znaku. Fabryki w Szanghaju i Berlinie wpisują tu rok produkcji, amerykańskie rok modelowy */
  year: number | null;
  year_kind: 'model' | 'production' | null;
  plant: string | null;
  plant_country: string | null;
  serial: string | null;
}

const MODELS: Record<string, string> = { '3': 'Model 3', Y: 'Model Y', S: 'Model S', X: 'Model X', C: 'Cybertruck', R: 'Roadster', T: 'Semi' };
const WMI: Record<string, string> = {
  '5YJ': 'Tesla, Fremont (USA)', '7SA': 'Tesla (USA)', '7G2': 'Tesla (USA)', LRW: 'Tesla, Szanghaj (Chiny)', XP7: 'Tesla, Berlin (Niemcy)', SFZ: 'Tesla Roadster (Wielka Brytania)',
};
const PLANTS: Record<string, [string, string]> = {
  A: ['Austin, Teksas', 'USA'], B: ['Berlin-Brandenburgia', 'Niemcy'], C: ['Szanghaj', 'Chiny'], F: ['Fremont, Kalifornia', 'USA'],
  P: ['Palo Alto, Kalifornia', 'USA'], N: ['Reno, Nevada', 'USA'],
};
// 5. znak: nadwozie i strona kierownicy
const BODY: Record<string, [string, 'left' | 'right']> = {
  A: ['5-drzwiowy liftback', 'left'], B: ['5-drzwiowy liftback', 'right'], C: ['SUV', 'left'], D: ['SUV', 'right'],
  E: ['4-drzwiowy sedan', 'left'], F: ['4-drzwiowy sedan', 'right'], G: ['5-drzwiowy crossover', 'left'], H: ['5-drzwiowy crossover', 'right'],
};
// 8. znak: napęd
const SINGLE = new Set(['A', 'D', 'J', 'R', 'S', '1']);
const DUAL = new Set(['B', 'E', 'K', '2']);
const DUAL_PERF = new Set(['C', 'F', 'L', 'T', 'P', '4']);
// 10. znak: rok (cykl 30 lat bez I, O, Q, U, Z, 0)
const YEAR_CHARS = 'ABCDEFGHJKLMNPRSTVWXY123456789';

export function vinYear(c: string): number | null {
  const i = c.length === 1 ? YEAR_CHARS.indexOf(c) : -1;
  if (i < 0) return null;
  // A = 2010 (Tesla nie produkowała aut w poprzednim cyklu 1980–2009, poza Roadsterem z lat 2008–2009)
  return 2010 + i;
}

export function decodeVin(raw: string): VinInfo {
  const vin = raw.trim().toUpperCase();
  const wmi = vin.slice(0, 3);
  const c = (i: number) => vin.charAt(i - 1);
  const modelCode = MODELS[c(4)] ? c(4) : null;
  const body = BODY[c(5)];
  const bat = c(7);
  const du = c(8);
  const plant = PLANTS[c(11)];
  const motors = SINGLE.has(du) ? 1 : DUAL.has(du) || DUAL_PERF.has(du) ? 2 : null;
  const performance = DUAL_PERF.has(du) ? true : motors ? false : null;
  const plantCode = c(11);
  return {
    vin,
    model_code: modelCode,
    model: modelCode ? MODELS[modelCode] : null,
    manufacturer_code: wmi,
    manufacturer: WMI[wmi] ?? null,
    body: body?.[0] ?? null,
    steering: body?.[1] ?? null,
    battery_type: bat === 'F' ? 'lfp' : bat === 'E' ? 'nmc' : null,
    battery_label: bat === 'F' ? 'litowo-żelazowo-fosforanowa (LFP)' : bat === 'E' ? 'litowo-jonowa NMC/NCA' : null,
    motors,
    performance,
    drive_unit: motors === 1 ? 'jeden silnik, napęd na tył' : performance ? 'dwa silniki, Performance' : motors === 2 ? 'dwa silniki, napęd na cztery koła' : null,
    year: vinYear(c(10)),
    year_kind: c(10) ? (plantCode === 'C' || plantCode === 'B' ? 'production' : 'model') : null,
    plant: plant?.[0] ?? null,
    plant_country: plant?.[1] ?? null,
    serial: vin.length === 17 ? vin.slice(11) : null,
  };
}
