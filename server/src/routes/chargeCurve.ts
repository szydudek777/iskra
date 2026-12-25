import type { FastifyInstance } from 'fastify';
import { query } from '../db.js';
import { oneVin } from '../lib/access.js';
import { downsample, findPlace, type Place } from '../lib/geo.js';
import { sessionsOfCharge } from '../lib/superchargers.js';
import { compareToTypical, curveBins, curveInsights, curveStats, typicalCurve, type CurveSample } from '../lib/chargeCurve.js';

interface SampleRow {
  charge_id: number; ts: Date; soc: number | null; power_kw: number | null;
  charger_voltage: number | null; charger_amps: number | null; module_temp_min: number | null; module_temp_max: number | null;
}

const toSample = (r: SampleRow): CurveSample => ({
  ts: new Date(r.ts), soc: r.soc, powerKw: r.power_kw, chargerVoltage: r.charger_voltage, chargerAmps: r.charger_amps,
  moduleTempMin: r.module_temp_min, moduleTempMax: r.module_temp_max,
});

/** Ile ostatnich ładowań tego samego rodzaju bierzemy do typowej krzywej */
const TYPICAL_SESSIONS = 30;

/** Próbki ostatnich zakończonych ładowań auta danego rodzaju (DC albo AC), pogrupowane według ładowania. */
async function recentSessions(vin: string, fast: boolean, excludeId: number | null) {
  const ids = (await query<{ id: number }>(
    `SELECT c.id FROM charges c WHERE c.vin=$1 AND coalesce(c.fast_charger,false)=$2 AND c.ended_at IS NOT NULL AND c.id <> $3
       AND c.started_at > now() - interval '365 days' AND EXISTS (SELECT 1 FROM charge_samples s WHERE s.charge_id=c.id)
     ORDER BY c.started_at DESC LIMIT $4`, [vin, fast, excludeId ?? -1, TYPICAL_SESSIONS])).rows.map((r) => r.id);
  if (!ids.length) return [];
  const rows = (await query<SampleRow>(
    `SELECT charge_id, ts, soc, power_kw, charger_voltage, charger_amps, module_temp_min, module_temp_max
     FROM charge_samples WHERE charge_id = ANY($1::bigint[]) ORDER BY charge_id, ts`, [ids])).rows;
  const by = new Map<number, CurveSample[]>();
  for (const r of rows) {
    const l = by.get(Number(r.charge_id)) ?? [];
    l.push(toSample(r));
    by.set(Number(r.charge_id), l);
  }
  return ids.map((id) => ({ id, samples: by.get(id) ?? [] })).filter((s) => s.samples.length >= 3);
}

export async function chargeCurveRoutes(app: FastifyInstance) {
  // Krzywa jednego ładowania: moc względem poziomu baterii i w czasie, statystyki, porównanie z typowym ładowaniem
  app.get<{ Params: { id: string } }>('/api/charges/:id/curve', async (req, reply) => {
    const id = Number(req.params.id);
    const ch = Number.isInteger(id) ? (await query('SELECT * FROM charges WHERE id=$1', [id])).rows[0] : undefined;
    if (!ch || !req.vins.includes(ch.vin)) return reply.code(404).send({ error: 'Nie ma takiego ładowania' });

    let source: 'detailed' | 'battery' | 'none' = 'detailed';
    let samples = (await query<SampleRow>(
      `SELECT charge_id, ts, soc, power_kw, charger_voltage, charger_amps, module_temp_min, module_temp_max
       FROM charge_samples WHERE charge_id=$1 ORDER BY ts`, [id])).rows.map(toSample);
    if (samples.length < 3) {
      // Ładowania sprzed 0.14.0: przybliżona krzywa z próbek baterii (co ok. 10 minut, moc z napięcia i prądu pakietu)
      const rows = (await query<{ ts: Date; soc: number | null; pack_voltage: number | null; pack_current: number | null; module_temp_min: number | null; module_temp_max: number | null }>(
        `SELECT ts, soc, pack_voltage, pack_current, module_temp_min, module_temp_max FROM battery_samples
         WHERE vin=$1 AND ts BETWEEN $2 AND coalesce($3, now()) ORDER BY ts`, [ch.vin, ch.started_at, ch.ended_at])).rows;
      samples = rows.map((r) => ({
        ts: new Date(r.ts), soc: r.soc,
        powerKw: r.pack_voltage !== null && r.pack_current !== null ? Math.abs(r.pack_voltage * r.pack_current) / 1000 : null,
        moduleTempMin: r.module_temp_min, moduleTempMax: r.module_temp_max,
      }));
      source = samples.length >= 2 ? 'battery' : 'none';
    }

    const fast = !!ch.fast_charger;
    const stats = curveStats(samples);
    const others = await recentSessions(ch.vin, fast, id);
    const typical = typicalCurve(others.map((o) => o.samples));
    const cmp = source === 'detailed' && others.length >= 2 ? compareToTypical(samples, typical) : null;
    const places = (await query<Place>('SELECT p.* FROM places p JOIN vehicles v ON v.user_id=p.user_id WHERE v.vin=$1', [ch.vin])).rows;
    const t0 = samples[0]?.ts.getTime() ?? 0;
    return {
      charge: { ...ch, place: ch.lat != null && ch.lon != null ? findPlace(places, ch.lat, ch.lon)?.name ?? null : null },
      superchargers: await sessionsOfCharge(id),
      source,
      points: downsample(samples, 600).map((s) => ({
        ts: s.ts, min: Math.round(((s.ts.getTime() - t0) / 60_000) * 10) / 10, soc: s.soc, power_kw: s.powerKw, temp: s.moduleTempMax ?? s.moduleTempMin ?? null,
      })),
      bins: curveBins(samples),
      stats,
      typical: { sessions: others.length, bins: typical },
      comparison: cmp,
      insights: source === 'none' ? [] : curveInsights(stats, fast, cmp),
    };
  });

  // Typowa krzywa ładowania DC i średnia moc AC jednego auta (na stronę Ładowania)
  app.get<{ Querystring: { vin?: string } }>('/api/charges/curves', async (req) => {
    const vin = oneVin(req, req.query.vin);
    if (!vin) return { vin: null, dc: null, ac: null };
    const [dc, ac] = await Promise.all([recentSessions(vin, true, null), recentSessions(vin, false, null)]);
    const dcStats = dc.map((s) => ({ id: s.id, started_at: s.samples[0].ts, ...curveStats(s.samples) }));
    const best = dcStats.filter((s) => s.peak_kw !== null).sort((a, b) => b.peak_kw! - a.peak_kw!)[0] ?? null;
    const acAvg = ac.map((s) => curveStats(s.samples).avg_kw).filter((v): v is number => v !== null);
    const med = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
    return {
      vin,
      dc: dc.length ? {
        sessions: dc.length,
        bins: typicalCurve(dc.map((s) => s.samples)),
        best: best && { id: best.id, started_at: best.started_at, peak_kw: best.peak_kw, peak_soc: best.peak_soc },
        median_10_80: med(dcStats.map((s) => s.minutes_10_80).filter((v): v is number => v !== null)),
        median_20_80: med(dcStats.map((s) => s.minutes_20_80).filter((v): v is number => v !== null)),
        median_taper_soc: med(dcStats.map((s) => s.taper_soc).filter((v): v is number => v !== null)),
      } : null,
      ac: ac.length ? { sessions: ac.length, median_kw: med(acAvg) } : null,
    };
  });
}
