import { query } from '../db.js';
import { analyzeIdle } from './idle.js';
import { snapshot, type VehicleState } from './telemetry.js';

/** Postoje jednego auta w przedziale [from, to]: sen i ubytek baterii; null, gdy auta nie ma. */
export async function vehicleIdle(vin: string | null, from: Date, to: Date) {
  const v = (await query<{ vin: string; battery_kwh: number | null; state: Record<string, unknown> | null }>(
    `SELECT v.vin, v.battery_kwh, s.state FROM vehicles v LEFT JOIN vehicle_state s USING (vin)
     WHERE v.vin = $1 LIMIT 1`, [vin])).rows[0];
  if (!v) return null;
  // Aktywności z marginesem, żeby znać koniec jazdy sprzed początku okna
  const acts = (await query<{ start: Date; end: Date; soc_start: number | null; soc_end: number | null }>(
    `SELECT started_at AS start, coalesce(ended_at, now()) AS end, start_soc AS soc_start, end_soc AS soc_end
       FROM drives WHERE vin=$1 AND coalesce(ended_at, now()) > $2::timestamptz - interval '14 days'
     UNION ALL
     SELECT started_at, coalesce(ended_at, now()), start_soc, end_soc
       FROM charges WHERE vin=$1 AND coalesce(ended_at, now()) > $2::timestamptz - interval '14 days'`,
    [v.vin, from])).rows;
  const events = (await query<{ ts: Date; online: boolean }>(
    `(SELECT ts, online FROM connectivity_events WHERE vin=$1 AND ts < $2 ORDER BY ts DESC LIMIT 1)
     UNION ALL SELECT ts, online FROM connectivity_events WHERE vin=$1 AND ts >= $2`, [v.vin, from])).rows;
  const eff = (await query<{ wh: number | null }>(
    `SELECT sum(energy_kwh)*1000/nullif(sum(distance_km),0) AS wh FROM drives
     WHERE vin=$1 AND ended_at > now() - interval '90 days' AND energy_kwh > 0`, [v.vin])).rows[0]?.wh ?? null;
  const current = v.state ? snapshot(v.state as VehicleState) : null;
  const r = analyzeIdle({
    activities: acts.map((a) => ({ start: a.start, end: a.end, socStart: a.soc_start, socEnd: a.soc_end })),
    events, from, to, currentSoc: current?.soc ?? null, batteryKwh: v.battery_kwh, whPerKm: eff,
  });
  return { vin: v.vin, whPerKm: eff, ...r };
}
