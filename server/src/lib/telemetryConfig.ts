/**
 * Konfiguracja Fleet Telemetry: dokąd i co ile sekund auto ma wysyłać które pola.
 * Idzie przez vehicle-command proxy, które podpisuje konfigurację kluczem prywatnym aplikacji.
 * Auto musi mieć dodany wirtualny klucz. Wywołujemy ją tokenem właściciela auta.
 */
import { readFileSync } from 'node:fs';
import { config } from '../config.js';
import { fleet } from './tesla.js';

// Interwały w sekundach. Mniej pól i rzadsze odczyty = niższy koszt.
export const FIELDS: Record<string, number> = {
  Location: 5, VehicleSpeed: 5, GpsHeading: 10, Gear: 1, Odometer: 30,
  BatteryLevel: 60, Soc: 60, EnergyRemaining: 30, EstBatteryRange: 60, RatedRange: 300,
  OutsideTemp: 300, InsideTemp: 300,
  DetailedChargeState: 1, ACChargingPower: 30, DCChargingPower: 10, ACChargingEnergyIn: 60, DCChargingEnergyIn: 60,
  ChargeLimitSoc: 300, FastChargerPresent: 30, TimeToFullCharge: 60, ChargerVoltage: 60, ChargeAmps: 60,
  Locked: 1, SentryMode: 1, HvacACEnabled: 10, VehicleName: 3600, Version: 3600,
  // Model auta – do wyboru zdjęcia na Panelu
  CarType: 3600,
  // Bateria – rzadkie interwały, bo te wartości zmieniają się powoli
  NominalFullPackEnergyKwh: 3600, LifetimeEnergyChargedKwh: 600, LifetimeDcChargeEnergyKwh: 600,
  LifetimeEnergyGainedRegen: 600, LifetimeEnergyUsed: 600, IdealBatteryRange: 300, BrickSocMinPercent: 300,
  ModuleTempMin: 60, ModuleTempMax: 60, BrickVoltageMin: 60, BrickVoltageMax: 60,
  BatteryHeaterOn: 10, BMSState: 10, PackVoltage: 30, PackCurrent: 30,
  // 0.8.0: opony, szyby (powiadomienie o deszczu) i aktualizacje oprogramowania
  TpmsPressureFl: 600, TpmsPressureFr: 600, TpmsPressureRl: 600, TpmsPressureRr: 600,
  TpmsSoftWarnings: 600, TpmsHardWarnings: 600,
  FdWindow: 10, FpWindow: 10, RdWindow: 10, RpWindow: 10,
  SoftwareUpdateVersion: 600, SoftwareUpdateDownloadPercentComplete: 600,
  SoftwareUpdateInstallationPercentComplete: 60, SoftwareUpdateExpectedDurationMinutes: 600,
};

export function telemetryReady(): boolean {
  return !!config.telemetry.hostname && !!config.telemetry.caFile;
}

export async function configureTelemetry(userId: number, vins: string[]) {
  if (!vins.length) throw new Error('Brak aut do skonfigurowania');
  if (!telemetryReady()) throw new Error('Na serwerze brak TELEMETRY_HOSTNAME lub TELEMETRY_CA_FILE');
  const body = {
    vins,
    config: {
      hostname: config.telemetry.hostname,
      port: config.telemetry.port,
      ca: readFileSync(config.telemetry.caFile, 'utf8'),
      fields: Object.fromEntries(Object.entries(FIELDS).map(([k, s]) => [k, { interval_seconds: s }])),
      alert_types: ['service'],
      exp: Math.floor(Date.now() / 1000) + 360 * 24 * 3600, // ważna ok. rok
    },
  };
  return fleet<{ response?: { updated_vehicles?: number; skipped_vehicles?: Record<string, string[]> } }>(
    '/api/1/vehicles/fleet_telemetry_config', { method: 'POST', body, via: 'proxy', userId });
}

/** Stan konfiguracji telemetrii w aucie (synced = auto pobrało konfigurację). */
export async function telemetryStatus(userId: number, vin: string) {
  const [cfg, errors] = await Promise.all([
    fleet<{ response?: { synced?: boolean; config?: { exp?: number; hostname?: string } | null; key_paired?: boolean } }>(
      `/api/1/vehicles/${encodeURIComponent(vin)}/fleet_telemetry_config`, { userId }),
    fleet<{ response?: { fleet_telemetry_errors?: { name?: string; error?: string }[] } }>(
      `/api/1/vehicles/${encodeURIComponent(vin)}/fleet_telemetry_errors`, { userId }).catch(() => null),
  ]);
  const c = cfg.response;
  return {
    configured: !!c?.config && c.config.hostname === config.telemetry.hostname,
    synced: c?.synced ?? null,
    keyPaired: c?.key_paired ?? null,
    expiresAt: c?.config?.exp ? new Date(c.config.exp * 1000).toISOString() : null,
    errors: (errors?.response?.fleet_telemetry_errors ?? []).map((e) => [e.name, e.error].filter(Boolean).join(': ')).slice(0, 5),
  };
}

/**
 * Wyłącza wysyłanie telemetrii przez auta (przy usuwaniu konta lub odłączaniu Tesli): auto przestaje wysyłać dane
 * na nasz serwer, a my przestajemy płacić za nie Tesli. Błędy (np. wygasły token) nie przerywają usuwania.
 */
export async function removeTelemetry(userId: number, vins: string[]): Promise<{ removed: number; failed: number }> {
  let removed = 0, failed = 0;
  for (const vin of vins) {
    try {
      await fleet(`/api/1/vehicles/${encodeURIComponent(vin)}/fleet_telemetry_config`, { method: 'DELETE', userId });
      removed++;
    } catch (e) {
      failed++;
      console.error('wyłączanie telemetrii', vin, (e as Error).message);
    }
  }
  return { removed, failed };
}
