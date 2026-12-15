/**
 * Prognoza żywotności baterii na podstawie tempa zużywania cykli.
 * Cykl = ładowanie całej pojemności (np. 2 × 20→70% to jeden cykl).
 */
export interface ForecastInput {
  cycles: number | null;          // dotychczas zużyte pełne cykle
  cyclesPerMonth: number | null;  // tempo z obserwacji
  kmPerMonth: number | null;
  odometerKm: number | null;
  ratedCycles?: number;           // ile cykli powinna wytrzymać bateria (domyślnie 1500)
}

export interface Forecast {
  ratedCycles: number;
  cyclesLeft: number | null;
  yearsLeft: number | null;
  kmAtEnd: number | null;
  kmPerCycle: number | null;
}

export function batteryForecast(i: ForecastInput): Forecast {
  const rated = i.ratedCycles ?? 1500;
  const cyclesLeft = i.cycles !== null ? Math.max(0, rated - i.cycles) : null;
  const yearsLeft = cyclesLeft !== null && i.cyclesPerMonth && i.cyclesPerMonth > 0 ? cyclesLeft / i.cyclesPerMonth / 12 : null;
  // Km na cykl najpewniej z całego życia auta (przebieg / zużyte cykle), a dopiero gdy go brak – z bieżącego tempa
  const lifetimeKmPerCycle = i.odometerKm && i.cycles && i.cycles >= 5 ? i.odometerKm / i.cycles : null;
  const kmPerCycle = lifetimeKmPerCycle
    ?? (i.kmPerMonth && i.cyclesPerMonth && i.cyclesPerMonth > 0 ? i.kmPerMonth / i.cyclesPerMonth : null);
  const kmAtEnd = kmPerCycle !== null && cyclesLeft !== null ? (i.odometerKm ?? 0) + cyclesLeft * kmPerCycle : null;
  return { ratedCycles: rated, cyclesLeft, yearsLeft, kmAtEnd, kmPerCycle };
}
