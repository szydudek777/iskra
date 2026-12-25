import { query } from '../db.js';
import { batterySnapshot } from './telemetry.js';
import { batteryForecast } from './forecast.js';

/** Stan baterii auta ze wskaźnikami pochodnymi (degradacja, cykle, prognoza); null, gdy auta nie ma. */
export async function batteryReport(vin: string | null) {
  const v = (await query(
    `SELECT v.vin, v.name, v.battery_kwh, s.state, s.updated_at FROM vehicles v LEFT JOIN vehicle_state s USING (vin)
     WHERE v.vin = $1 LIMIT 1`, [vin])).rows[0];
  if (!v) return null;
  const b = batterySnapshot(v.state ?? {});

  // Pojemność "jak nowa": wpisana w ustawieniach, a gdy jej brak – najwyższa zaobserwowana
  const peak = (await query<{ max: number | null; first_ts: Date | null }>(
    'SELECT max(nominal_full_kwh) AS max, min(ts) AS first_ts FROM battery_samples WHERE vin=$1', [v.vin])).rows[0];
  const referenceKwh: number | null = v.battery_kwh ?? peak.max ?? null;
  // Gdy auto nie podaje NominalFullPackEnergy, szacujemy z energii i SoC (tylko przy SoC > 50%, żeby błąd był mały)
  const estFullKwh = b.nominalFullKwh ?? (b.energyKwh !== null && b.soc !== null && b.soc > 50 ? b.energyKwh / (b.soc / 100) : null);
  const degradationPct = referenceKwh && estFullKwh ? Math.max(0, (1 - estFullKwh / referenceKwh) * 100) : null;

  // Tempo zużywania cykli i kilometrów: z liczników baterii (min. 14 dni historii), a gdy ich brak – z ładowań z 90 dni
  const span = (await query<{ days: number | null; charged: number | null; km: number | null }>(
    `SELECT EXTRACT(EPOCH FROM (max(ts) - min(ts)))/86400 AS days,
            max(lifetime_charged_kwh) - min(lifetime_charged_kwh) AS charged,
            max(odometer_km) - min(odometer_km) AS km
     FROM battery_samples WHERE vin=$1 AND ts > now() - interval '365 days'`, [v.vin])).rows[0];
  // Okno do 90 dni, ale liczone od pierwszych danych auta: przy świeżo podłączonym aucie
  // dzielenie kilku dni danych przez 90 dni zaniżało tempo i dawało prognozę na tysiące lat.
  // Historia z importu (np. z Tessie) nie wpływa na prognozę: może obejmować same jazdy albo same ładowania.
  const recent = (await query<{ kwh: number | null; km: number | null; days: number | null }>(
    `SELECT (SELECT sum(energy_added_kwh) FROM charges WHERE vin=$1 AND import_id IS NULL AND started_at > now() - interval '90 days') AS kwh,
            (SELECT sum(distance_km) FROM drives WHERE vin=$1 AND import_id IS NULL AND started_at > now() - interval '90 days') AS km,
            EXTRACT(EPOCH FROM (now() - GREATEST(now() - interval '90 days', LEAST(
              (SELECT min(started_at) FROM charges WHERE vin=$1 AND import_id IS NULL),
              (SELECT min(started_at) FROM drives WHERE vin=$1 AND import_id IS NULL),
              (SELECT min(ts) FROM battery_samples WHERE vin=$1)))))/86400 AS days`, [v.vin])).rows[0];
  const MONTH = 30.44, MIN_DAYS = 14;
  let cyclesPerMonth: number | null = null, kmPerMonth: number | null = null, rateSource: 'battery' | 'charges' | null = null;
  const recentDays = recent.days !== null ? Number(recent.days) : 0;
  if (referenceKwh && span.days && span.days >= MIN_DAYS && span.charged !== null && span.charged > 0) {
    cyclesPerMonth = (Number(span.charged) / referenceKwh) * (MONTH / Number(span.days));
    kmPerMonth = span.km !== null ? Number(span.km) * (MONTH / Number(span.days)) : null;
    rateSource = 'battery';
  } else if (referenceKwh && recent.kwh && recentDays >= MIN_DAYS) {
    cyclesPerMonth = (Number(recent.kwh) / referenceKwh) * (MONTH / recentDays);
    kmPerMonth = recent.km !== null ? Number(recent.km) * (MONTH / recentDays) : null;
    rateSource = 'charges';
  }
  const historyDays = Math.max(recentDays, span.days ? Number(span.days) : 0);
  const cycles = referenceKwh && b.lifetimeChargedKwh ? b.lifetimeChargedKwh / referenceKwh : null;
  const forecast = { ...batteryForecast({ cycles, cyclesPerMonth, kmPerMonth, odometerKm: b.odometerKm }), cyclesPerMonth, kmPerMonth, rateSource,
    historyDays, minHistoryDays: MIN_DAYS };

  return {
    vin: v.vin,
    updated_at: v.updated_at,
    forecast,
    current: b,
    derived: {
      referenceKwh,
      referenceSource: v.battery_kwh ? 'settings' : peak.max ? 'observed_max' : null,
      fullKwh: estFullKwh,
      fullKwhEstimated: b.nominalFullKwh === null && estFullKwh !== null,
      degradationPct,
      rangeAt100Km: b.idealRangeKm !== null && b.soc ? b.idealRangeKm / (b.soc / 100) : null,
      dcSharePct: b.lifetimeChargedKwh && b.lifetimeDcKwh !== null ? (b.lifetimeDcKwh / b.lifetimeChargedKwh) * 100 : null,
      regenSharePct: b.lifetimeUsedKwh && b.lifetimeRegenKwh !== null ? (b.lifetimeRegenKwh / b.lifetimeUsedKwh) * 100 : null,
      cycles,
      trackingSince: peak.first_ts,
    },
  };
}
