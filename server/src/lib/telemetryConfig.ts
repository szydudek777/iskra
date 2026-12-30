/**
 * Konfiguracja Fleet Telemetry: dokąd i co ile sekund auto ma wysyłać które pola.
 * Idzie przez vehicle-command proxy, które podpisuje konfigurację kluczem prywatnym aplikacji.
 * Auto musi mieć dodany wirtualny klucz. Wywołujemy ją tokenem właściciela auta.
 */
import { readFileSync } from 'node:fs';
import { config } from '../config.js';
import { query } from '../db.js';
import { isSold } from './soldVin.js';
import { accessToken, fleet, needsReconnect, partnerToken } from './tesla.js';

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
  // 0.8.0: opony, szyby i aktualizacje oprogramowania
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
  // Proxy podpisuje kluczem obecnej aplikacji Tesli, więc token poprzedniej by nie zadziałał
  if (await needsReconnect(userId)) throw new Error('Najpierw połącz ponownie konto Tesli w Ustawieniach');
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
  const res = await fleet<{ response?: { updated_vehicles?: number; skipped_vehicles?: Record<string, string[]> } }>(
    '/api/1/vehicles/fleet_telemetry_config', { method: 'POST', body, via: 'proxy', userId });
  // Nowa konfiguracja przyjęta: poprzednia aplikacja Tesli nie musi już odbierać danych z tych aut
  const skipped = new Set(Object.values(res.response?.skipped_vehicles ?? {}).flat());
  if ((res.response?.updated_vehicles ?? 0) > 0) await removePreviousTelemetry(userId, vins.filter((v) => !skipped.has(v)));
  return res;
}

const deleteConfig = (vin: string, auth: { userId: number; token?: string }) =>
  fleet(`/api/1/vehicles/${encodeURIComponent(vin)}/fleet_telemetry_config`, { method: 'DELETE', allowPaused: true, ...auth });

/**
 * Po zmianie aplikacji w Tesla Developer: wyłącza w autach telemetrię poprzedniej aplikacji (auto wysyłałoby dane
 * podwójnie). Gdy wszystkie auta użytkownika są gotowe, usuwa stare tokeny. Nieudane próby wrócą przy następnej synchronizacji.
 */
export async function removePreviousTelemetry(userId: number, vins: string[]): Promise<void> {
  const prev = await query<{ vins_done: string[] }>('SELECT vins_done FROM tesla_accounts_previous WHERE user_id=$1', [userId]);
  if (!prev.rows[0]) return;
  for (const vin of vins.filter((v) => !prev.rows[0].vins_done.includes(v))) {
    try {
      await deleteConfig(vin, { userId, token: await accessToken(userId, 'tesla_accounts_previous') });
      await query('UPDATE tesla_accounts_previous SET vins_done = array_append(vins_done, $2) WHERE user_id=$1', [userId, vin]);
    } catch (e) {
      console.error('wyłączanie telemetrii poprzedniej aplikacji', vin, (e as Error).message);
    }
  }
  await query(
    `DELETE FROM tesla_accounts_previous p WHERE p.user_id=$1
       AND NOT EXISTS (SELECT 1 FROM vehicles v WHERE v.user_id=$1 AND v.sold_at IS NULL AND v.vin <> ALL (p.vins_done))`, [userId]);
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
    // Auta jeszcze na poprzedniej aplikacji Tesli wysyłają dane na poprzedni adres (OLD_HOST) i to też działa
    configured: !!c?.config?.hostname && [config.telemetry.hostname, config.oldHost].includes(c.config.hostname),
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
  const own = vins.filter((v) => !isSold(v));
  await removePreviousTelemetry(userId, own);
  let removed = 0, failed = 0;
  for (const vin of own) {
    try {
      // Po sprzedaży auta token sprzedającego już nie wystarcza, a token partnera wyłącza telemetrię w każdym aucie
      try { await deleteConfig(vin, { userId }); } catch { await deleteConfig(vin, { userId, token: await partnerToken() }); }
      removed++;
    } catch (e) {
      failed++;
      console.error('wyłączanie telemetrii', vin, (e as Error).message);
    }
  }
  return { removed, failed };
}
