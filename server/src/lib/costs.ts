import type { FuelSettings } from './settings.js';

/** Koszt przejechania dystansu autem spalinowym (zł). */
export function fuelCost(distanceKm: number | null | undefined, fuel: Pick<FuelSettings, 'pricePerL' | 'lPer100km'>): number | null {
  if (distanceKm === null || distanceKm === undefined || !Number.isFinite(Number(distanceKm))) return null;
  if (!(fuel.pricePerL > 0) || !(fuel.lPer100km > 0)) return null;
  return (Number(distanceKm) * fuel.lPer100km * fuel.pricePerL) / 100;
}

/**
 * Sprawność ładowania: ile energii pobranej z sieci trafiło do baterii.
 * Zwraca null, gdy dane są niepełne albo wynik jest nierealny (błąd pomiaru).
 */
export function chargeEfficiency(gridKwh: number | null | undefined, batteryKwh: number | null | undefined): number | null {
  if (gridKwh === null || gridKwh === undefined || batteryKwh === null || batteryKwh === undefined) return null;
  const g = Number(gridKwh), b = Number(batteryKwh);
  if (!(g > 0.5) || !(b > 0)) return null;
  const pct = (b / g) * 100;
  return pct > 40 && pct <= 100 ? pct : null;
}

/**
 * Energia pobrana z sieci w jednej sesji ładowania.
 * Licznik z auta wysyłany jest tylko przy zmianie (najczęściej co minutę), więc przy bardzo krótkiej sesji
 * może w ogóle nie zdążyć przyjść nowa wartość i w stanie zostaje licznik z poprzedniego ładowania.
 * Jeśli licznik na końcu jest taki sam jak na starcie, uznajemy go za nieaktualny i bierzemy przyrost
 * energii w baterii (dolne oszacowanie; zwykle ok. 0 przy krótkim wpięciu).
 */
export function chargeGridEnergy(
  startCounter: number | null | undefined, endCounter: number | null | undefined,
  batteryAddedKwh: number | null | undefined,
): number | null {
  const fallback = batteryAddedKwh === null || batteryAddedKwh === undefined ? null : Math.max(0, Number(batteryAddedKwh));
  if (endCounter === null || endCounter === undefined) return fallback;
  const end = Number(endCounter);
  if (startCounter !== null && startCounter !== undefined && Math.abs(Number(startCounter) - end) < 0.001) return fallback;
  return end;
}

/** Ile kilometrów da się przejechać na danej energii przy średnim zużyciu (Wh/km). */
export function kmFromEnergy(kwh: number | null | undefined, whPerKm: number | null | undefined): number | null {
  if (kwh === null || kwh === undefined || !whPerKm || !(Number(whPerKm) > 0)) return null;
  return (Number(kwh) * 1000) / Number(whPerKm);
}
