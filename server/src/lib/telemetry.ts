/**
 * Normalizacja wartości z Fleet Telemetry (dispatcher MQTT, JSON).
 * Typy pól mogą się zmieniać między wersjami oprogramowania auta
 * (np. liczba jako 12.3 albo "12.3"), więc wszystko parsujemy ostrożnie.
 */
export type VehicleState = Record<string, unknown>;

export function num(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v);
  return null;
}

export function bool(v: unknown): boolean | null {
  if (typeof v === 'boolean') return v;
  if (v === 'true') return true;
  if (v === 'false') return false;
  return null;
}

export function location(v: unknown): { lat: number; lon: number } | null {
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const lat = num(o.latitude);
    const lon = num(o.longitude);
    if (lat !== null && lon !== null && !(lat === 0 && lon === 0)) return { lat, lon };
  }
  return null;
}

/** "ShiftStateD" -> "D"; null/nieznane -> null */
export function gear(v: unknown): 'P' | 'R' | 'N' | 'D' | null {
  if (typeof v !== 'string') return null;
  const s = v.replace(/^ShiftState/, '');
  return s === 'P' || s === 'R' || s === 'N' || s === 'D' ? s : null;
}

export type ChargeStatus = 'charging' | 'complete' | 'stopped' | 'disconnected' | 'nopower' | 'starting' | null;

export function chargeStatus(v: unknown): ChargeStatus {
  if (typeof v !== 'string') return null;
  const s = v.replace(/^DetailedChargeState/, '').toLowerCase();
  return (['charging', 'complete', 'stopped', 'disconnected', 'nopower', 'starting'] as const).find((x) => x === s) ?? null;
}

const MI_TO_KM = 1.609344;

/** Wybrane, znormalizowane wartości z pełnego stanu auta. Telemetria podaje prędkość w mph, przebieg i zasięg w milach. */
export function snapshot(state: VehicleState) {
  const speedMph = num(state.VehicleSpeed);
  const odoMi = num(state.Odometer);
  const rangeMi = num(state.EstBatteryRange) ?? num(state.RatedRange);
  return {
    location: location(state.Location),
    speedKmh: speedMph === null ? null : speedMph * MI_TO_KM,
    heading: num(state.GpsHeading),
    odometerKm: odoMi === null ? null : odoMi * MI_TO_KM,
    soc: num(state.BatteryLevel) ?? num(state.Soc),
    rangeKm: rangeMi === null ? null : rangeMi * MI_TO_KM,
    energyKwh: num(state.EnergyRemaining),
    outsideTemp: num(state.OutsideTemp),
    insideTemp: num(state.InsideTemp),
    gear: gear(state.Gear),
    charge: chargeStatus(state.DetailedChargeState),
    chargeEnergyKwh: Math.max(num(state.ACChargingEnergyIn) ?? 0, num(state.DCChargingEnergyIn) ?? 0) || null,
    chargePowerKw: Math.max(num(state.ACChargingPower) ?? 0, num(state.DCChargingPower) ?? 0),
    fastCharger: bool(state.FastChargerPresent),
    locked: bool(state.Locked),
  };
}
export type Snapshot = ReturnType<typeof snapshot>;

export function parseTopic(topic: string, base: string): { vin: string; kind: 'v' | 'connectivity'; field?: string } | null {
  const parts = topic.split('/');
  const baseParts = base.split('/');
  if (parts.slice(0, baseParts.length).join('/') !== base) return null;
  const [vin, kind, field] = parts.slice(baseParts.length);
  if (!vin) return null;
  if (kind === 'v' && field) return { vin, kind, field };
  if (kind === 'connectivity') return { vin, kind };
  return null;
}
