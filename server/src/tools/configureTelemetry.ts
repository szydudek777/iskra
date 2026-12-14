/**
 * Wysyła do auta konfigurację Fleet Telemetry: dokąd i co ile sekund ma
 * wysyłać które pola. Idzie przez vehicle-command proxy, które podpisuje
 * konfigurację kluczem prywatnym aplikacji. Auto musi mieć dodany wirtualny klucz.
 *
 * Użycie: npm run configure-telemetry [VIN ...]   (bez VIN = wszystkie auta z bazy)
 */
import { readFileSync } from 'node:fs';
import { config } from '../config.js';
import { pool, query } from '../db.js';
import { fleet } from '../lib/tesla.js';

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

const vins = process.argv.slice(2).length
  ? process.argv.slice(2)
  : (await query<{ vin: string }>('SELECT vin FROM vehicles')).rows.map((r) => r.vin);
if (!vins.length) throw new Error('Brak aut. Najpierw połącz konto Tesli w aplikacji.');
if (!config.telemetry.hostname || !config.telemetry.caFile) throw new Error('Ustaw TELEMETRY_HOSTNAME i TELEMETRY_CA_FILE');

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
const res = await fleet('/api/1/vehicles/fleet_telemetry_config', { method: 'POST', body, via: 'proxy' });
console.log(JSON.stringify(res, null, 2));
for (const vin of vins) {
  const err = await fleet(`/api/1/vehicles/${vin}/fleet_telemetry_errors`).catch((e) => String(e));
  console.log(vin, 'błędy telemetrii:', JSON.stringify(err));
}
await pool.end();
