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
  const rangeMi = num(state.EstBatteryRange) ?? num(state.RatedRange) ?? num(state.IdealBatteryRange);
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
    chargeEnergyKwh: chargeCounter(state),
    chargePowerKw: Math.max(num(state.ACChargingPower) ?? 0, num(state.DCChargingPower) ?? 0),
    fastCharger: bool(state.FastChargerPresent),
    locked: bool(state.Locked),
    tires: tires(state),
    windowsOpen: windowsOpen(state),
    software: software(state),
  };
}

/**
 * Licznik energii pobranej z ładowarki w bieżącej sesji (kWh), mierzony przez auto na wejściu ładowarki.
 * Auto trzyma osobne liczniki AC i DC, a każdy zachowuje wartość z ostatniej sesji swojego typu,
 * więc bierzemy licznik zgodny z rodzajem ładowarki (FastChargerPresent), a nie większy z dwóch.
 */
export function chargeCounter(state: VehicleState): number | null {
  const ac = num(state.ACChargingEnergyIn), dc = num(state.DCChargingEnergyIn);
  const fast = bool(state.FastChargerPresent);
  if (fast === true) return dc ?? ac;
  if (fast === false) return ac ?? dc;
  return Math.max(ac ?? 0, dc ?? 0) || null;
}

/** Stan szyby: true = otwarta (także uchylona), false = zamknięta, null = nieznany. */
export function windowOpen(v: unknown): boolean | null {
  if (typeof v !== 'string') return null;
  if (/closed/i.test(v)) return false;
  if (/open/i.test(v)) return true;
  return null;
}

/** Czy któraś z czterech szyb jest otwarta; null, gdy auto nie podało żadnej. */
export function windowsOpen(state: VehicleState): boolean | null {
  const w = ['FdWindow', 'FpWindow', 'RdWindow', 'RpWindow'].map((k) => windowOpen(state[k]));
  if (w.every((x) => x === null)) return null;
  return w.some((x) => x === true);
}

/** Ciśnienie w oponach w barach (przód/tył, lewa/prawa) i ostrzeżenia TPMS. */
export function tires(state: VehicleState) {
  const fl = num(state.TpmsPressureFl), fr = num(state.TpmsPressureFr), rl = num(state.TpmsPressureRl), rr = num(state.TpmsPressureRr);
  const warn = (v: unknown) => (v === null || v === undefined || v === '' || v === 0 || v === '0' || v === false ? false : true);
  return {
    fl, fr, rl, rr,
    hardWarning: warn(state.TpmsHardWarnings),
    softWarning: warn(state.TpmsSoftWarnings),
  };
}

/** Wersja oprogramowania auta („2024.26.3 abc123” → „2024.26.3”) i ewentualna oczekująca aktualizacja. */
export function cleanVersion(v: unknown): string | null {
  if (typeof v !== 'string' || !v.trim()) return null;
  return v.trim().split(/\s+/)[0];
}

export function software(state: VehicleState) {
  const current = cleanVersion(state.Version);
  const pending = cleanVersion(state.SoftwareUpdateVersion);
  return {
    version: current,
    updateVersion: pending && pending !== current ? pending : null,
    downloadPct: num(state.SoftwareUpdateDownloadPercentComplete),
    installPct: num(state.SoftwareUpdateInstallationPercentComplete),
    expectedMinutes: num(state.SoftwareUpdateExpectedDurationMinutes),
  };
}
export type Snapshot = ReturnType<typeof snapshot>;

/** Pola telemetrii opisujące baterię (do sekcji Bateria i historii). */
export const BATTERY_FIELDS = new Set([
  'NominalFullPackEnergyKwh', 'LifetimeEnergyChargedKwh', 'LifetimeDcChargeEnergyKwh', 'LifetimeEnergyGainedRegen',
  'LifetimeEnergyUsed', 'ModuleTempMin', 'ModuleTempMax', 'BrickVoltageMin', 'BrickVoltageMax', 'BatteryHeaterOn',
  'PackVoltage', 'PackCurrent', 'IdealBatteryRange', 'BMSState', 'BrickSocMinPercent', 'EnergyRemaining', 'BatteryLevel',
]);

export function batterySnapshot(state: VehicleState) {
  const s = snapshot(state);
  const idealMi = num(state.IdealBatteryRange);
  const vMin = num(state.BrickVoltageMin);
  const vMax = num(state.BrickVoltageMax);
  const packV = num(state.PackVoltage);
  const packA = num(state.PackCurrent);
  const bms = typeof state.BMSState === 'string' ? state.BMSState.replace(/^BMSState/, '') : null;
  return {
    soc: s.soc,
    energyKwh: s.energyKwh,
    nominalFullKwh: num(state.NominalFullPackEnergyKwh),
    idealRangeKm: idealMi === null ? null : idealMi * MI_TO_KM,
    moduleTempMin: num(state.ModuleTempMin),
    moduleTempMax: num(state.ModuleTempMax),
    brickVMin: vMin,
    brickVMax: vMax,
    /** Rozrzut napięć ogniw w mV – miara zbalansowania pakietu */
    imbalanceMv: vMin !== null && vMax !== null ? (vMax - vMin) * 1000 : null,
    brickSocMin: num(state.BrickSocMinPercent),
    packVoltage: packV,
    packCurrent: packA,
    /** Moc chwilowa pakietu w kW (dodatnia = pobór, ujemna = ładowanie/rekuperacja, zależnie od konwencji auta) */
    packPowerKw: packV !== null && packA !== null ? (packV * packA) / 1000 : null,
    heaterOn: bool(state.BatteryHeaterOn),
    bmsState: bms,
    lifetimeChargedKwh: num(state.LifetimeEnergyChargedKwh),
    lifetimeDcKwh: num(state.LifetimeDcChargeEnergyKwh),
    lifetimeRegenKwh: num(state.LifetimeEnergyGainedRegen),
    lifetimeUsedKwh: num(state.LifetimeEnergyUsed),
    odometerKm: s.odometerKm,
    outsideTemp: s.outsideTemp,
  };
}
export type BatterySnapshot = ReturnType<typeof batterySnapshot>;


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
