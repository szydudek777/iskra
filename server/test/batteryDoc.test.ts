/** Raport baterii dla kupującego: liczenie zmiany pojemności, PDF i dostęp. Część z bazą tylko z TEST_DATABASE_URL (czyści tę bazę!). */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

process.env.DATABASE_URL ??= process.env.TEST_DATABASE_URL ?? 'postgres://nikt@127.0.0.1:1/brak';
process.env.SESSION_SECRET ??= 'test';
const { batteryWarranty, capacityTrend, median } = await import('../src/lib/batteryDoc.js');
const { renderBatteryPdf } = await import('../src/lib/batteryPdf.js');
type Doc = Parameters<typeof renderBatteryPdf>[0];

const days = (n: number, f: (i: number) => number) => Array.from({ length: n }, (_, i) => ({
  day: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), full_kwh: f(i), range_at_100_km: f(i) * 6,
}));

describe('raport baterii: obliczenia', () => {
  it('mediana pomija braki', () => {
    expect(median([3, null, 1, 2])).toBe(2);
    expect(median([1, 2])).toBe(1.5);
    expect(median([null])).toBeNull();
  });

  it('poniżej 28 dni nie podaje zmiany', () => {
    expect(capacityTrend([]).days).toBe(0);
    const t = capacityTrend(days(27, () => 75));
    expect(t.days).toBe(27);
    expect(t.change_kwh).toBeNull();
  });

  it('porównuje pierwszy tydzień z ostatnim, a pojedynczy odczyt nie zmienia wyniku', () => {
    const h = days(60, (i) => (i < 30 ? 80 : 76));
    h[2]!.full_kwh = 60;
    const t = capacityTrend(h);
    expect(t.start_full_kwh).toBe(80);
    expect(t.end_full_kwh).toBe(76);
    expect(t.change_pct).toBeCloseTo(-5);
    expect(t.kwh_per_month).toBeNull();
  });

  it('tempo na miesiąc od 90 dni', () => {
    expect(capacityTrend(days(120, (i) => 80 - i * 0.01)).kwh_per_month).toBeCloseTo(-0.3044, 3);
  });

  it('wybiera gwarancję na baterię', () => {
    const w = (name: string) => ({ name, status: 'active' as const, expires_on: null, expires_km: null, remaining_days: null, remaining_km: null });
    expect(batteryWarranty([w('Basic Vehicle Limited Warranty'), w('Battery & Drive Unit Limited Warranty')])?.name).toMatch(/^Battery/);
    expect(batteryWarranty([w('Basic Vehicle Limited Warranty')])).toBeNull();
  });

  it('PDF ma dwie strony także bez żadnych danych', async () => {
    const empty: Doc = {
      generated_at: '2026-12-25T08:00:00Z',
      vehicle: { model: null, year: null, drive_unit: null, battery_type: null, battery_label: null, vin_last6: '000001', odometer_km: null },
      battery: { full_kwh: null, full_kwh_estimated: false, range_at_100_km: null, cycles: null, imbalance_mv: null, tesla_soh_pct: null, tesla_soh_at: null, tesla_capacity_kwh: null },
      trend: capacityTrend([]),
      lifetime: { charged_kwh: null, dc_share_pct: null, used_kwh: null, regen_kwh: null, wh_per_km: null },
      charging: { days: 90, charges: 0, dc_charges: 0, energy_added_kwh: null, avg_start_soc_pct: null, avg_end_soc_pct: null, full_charges: 0 },
      warranty: null, months: [], history: [],
    };
    for (const lang of ['pl', 'en'] as const) {
      const pdf = (await renderBatteryPdf(empty, lang)).toString('latin1');
      expect(pdf.startsWith('%PDF-')).toBe(true);
      expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(2);
    }
  });
});

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('raport baterii: dostęp i treść', () => {
  let app: Awaited<ReturnType<typeof import('../src/app.js')['buildApp']>>;
  let pool: typeof import('../src/db.js')['pool'];
  let ala = '', ola = '';
  const VIN = 'LRW3E7FS2RC000301';

  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: url, APP_PASSWORD: '' });
    const db = await import('../src/db.js');
    pool = db.pool;
    await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    await (await import('../src/migrate.js')).migrate();
    const { createUser } = await import('../src/lib/users.js');
    const a = await createUser({ email: 'ala@example.com', name: 'Ala', password: 'haslo-ali-123' });
    await createUser({ email: 'ola@example.com', name: 'Ola', password: 'haslo-oli-123' });
    await db.query(`INSERT INTO vehicles (vin, name, user_id, battery_kwh) VALUES ($1, 'Auto Ali', $2, 40)`, [VIN, a.id]);
    await db.query(`INSERT INTO vehicle_state (vin, state) VALUES ($1, $2)`, [VIN, { Location: { latitude: 52.2, longitude: 21 }, LifetimeEnergyChargedKwh: 6000 }]);
    for (const [ago, kwh] of [[40, 60], [39, 60], [1, 58], [0, 58]]) {
      await db.query(`INSERT INTO battery_samples (vin, ts, soc, nominal_full_kwh, ideal_range_km) VALUES ($1, now() - make_interval(days => $2), 80, $3, 320)`, [VIN, ago, kwh]);
    }
    // Jedno ładowanie zapisane przez Milevę i jedno z importu, które nie może wejść do raportu
    const imp = (await db.query(`INSERT INTO imports (user_id, vin, source, kind, rows) VALUES ($1, $2, 'tessie', 'charges', 1) RETURNING id`, [a.id, VIN])).rows[0].id;
    await db.query(`INSERT INTO charges (vin, started_at, ended_at, start_soc, end_soc, energy_added_kwh, import_id) VALUES
      ($1, now() - interval '2 days', now() - interval '47 hours', 40, 80, 24, NULL), ($1, now() - interval '5 days', now() - interval '119 hours', 10, 100, 54, $2)`, [VIN, imp]);
    app = await (await import('../src/app.js')).buildApp({ logger: false });
    const login = async (email: string, password: string) => {
      const h = (await app.inject({ method: 'POST', url: '/api/login', payload: { email, password } })).headers['set-cookie'];
      return String(Array.isArray(h) ? h.find((c) => c.startsWith('iskra_session=')) : h).split(';')[0]!;
    };
    ala = await login('ala@example.com', 'haslo-ali-123');
    ola = await login('ola@example.com', 'haslo-oli-123');
  });
  afterAll(async () => { await app?.close(); await pool?.end(); });

  it('właściciel pobiera PDF, inni nie', async () => {
    const r = await app.inject({ url: `/api/battery/report.pdf?vin=${VIN}&lang=en`, headers: { cookie: ala } });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toBe('application/pdf');
    expect(r.headers['content-disposition']).toMatch(/battery-report-000301-\d{4}-\d\d-\d\d\.pdf/);
    // Pełny VIN tylko na wyraźne życzenie; treść stron jest skompresowana, ale ten sam numer jest w polu „Temat” dokumentu
    const full = await app.inject({ url: `/api/battery/report.pdf?vin=${VIN}&lang=en&full_vin=1`, headers: { cookie: ala } });
    expect(full.statusCode).toBe(200);
    expect(r.rawPayload.toString('latin1')).not.toContain(VIN);
    expect(full.rawPayload.toString('latin1')).toContain(`VIN ${VIN}`);
    expect((await app.inject({ url: `/api/battery/report.pdf?vin=${VIN}` })).statusCode).toBe(401);
    expect((await app.inject({ url: `/api/battery/report.pdf?vin=${VIN}`, headers: { cookie: ola } })).statusCode).toBe(404);
  });

  it('API v1: dane bez pełnego VIN, nazwy auta, lokalizacji i pojemności z Ustawień', async () => {
    const key = (await app.inject({ method: 'POST', url: '/api/account/api-keys', headers: { cookie: ala }, payload: { name: 'T', scopes: ['vehicles:read'], current: 'haslo-ali-123' } })).json().key;
    const r = await app.inject({ url: `/api/v1/vehicles/${VIN}/battery/report`, headers: { authorization: `Bearer ${key}` } });
    expect(r.statusCode).toBe(200);
    const d = r.json();
    expect(d.vehicle.vin_last6).toBe('000301');
    expect(d.trend).toMatchObject({ days: 41, start_full_kwh: 60, end_full_kwh: 58, change_kwh: -2 });
    expect(d.battery.cycles).toBe(100);
    expect(d.charging).toMatchObject({ charges: 1, energy_added_kwh: 24, full_charges: 0 });
    expect(d.history).toHaveLength(4);
    for (const secret of [VIN, 'Auto Ali', 'atitude', '52.2']) expect(r.body).not.toContain(secret);
  });
});
