/**
 * Szczegóły auta: rozkodowanie VIN, parsery odpowiedzi Tesli i pamięć podręczna zapytań.
 * Część z bazą uruchamia się tylko z TEST_DATABASE_URL (czyści tę bazę!).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => { process.env.DATABASE_URL ??= process.env.TEST_DATABASE_URL ?? 'postgres://test@localhost/test'; process.env.SESSION_SECRET ??= 'test'; });

const calls: string[] = [];
vi.mock('../src/lib/tesla.js', () => ({
  SPECS_SCOPE: 'openid vehicle_specs',
  partnerToken: vi.fn(async () => 'partner-token'),
  fleet: vi.fn(async (path: string, init: { token?: string }) => {
    calls.push(`${path}${init.token ? ' [partner]' : ''}`);
    if (path.includes('/warranty/details')) return { response: {
      activeWarranty: [{ warrantyType: 'NEW_MFG_BASIC_LIMITED_WARRANTY', warrantyDisplayName: 'Basic Vehicle Limited Warranty', expirationDate: '2028-03-01T00:00:00Z', expirationOdometer: 80000, odometerUnit: 'KM' }],
      upcomingWarranty: [],
      expiredWarranty: [{ warrantyDisplayName: 'Tyre Warranty', expirationDate: '2024-01-01T00:00:00Z' }],
    } };
    if (path.endsWith('/specs')) return { response: { batteryCapacityKwh: 78.1, batterySoH: 0.94, batterySoHTimestamp: '2026-12-01T00:00:00Z', model: 'Model Y', trim: 'Long Range AWD', vin: 'X' } };
    if (path.endsWith('/service_data')) return { response: { service_status: 'not_in_service', service_etc: null, service_visit_number: null } };
    if (path.includes('/service_history/')) return { response: { service_visit: { id: 'SV1', work_items: [{ title: 'Wymiana filtra kabinowego' }, { title: 'Rotacja opon' }], total_cost: { amount: 450, currency: 'PLN' } } } };
    if (path.includes('/service_history')) return { response: { service_visits: [{ id: 'SV1', completed_at: '2026-06-10T10:00:00Z', title: 'Przegląd', odometer: 30000 }] } };
    if (path.endsWith('/recent_alerts')) return { response: { recent_alerts: [{ name: 'VCFRONT_a180_lowVoltage', time: '2026-12-01T10:00:00Z', user_text: '12V battery low' }] } };
    if (path.endsWith('/release_notes')) return { response: { release_notes: [{ title: 'Dashcam Viewer', subtitle: 'Improvements', description: 'You can now…' }] } };
    if (path.endsWith('/vehicle_data_cached')) return { response: {
      vehicle_config: { trim_badging: '74d', exterior_color: 'StealthGrey', wheel_type: 'Gemini19', driver_assist: 'TeslaAP4', plg: true, has_seat_cooling: false, rear_seat_heaters: 1 },
      charge_state: { charge_current_request_max: 16, charger_phases: 3, conn_charge_cable: 'IEC' },
      vehicle_state: { tpms_rcp_front_value: 2.9, tpms_rcp_rear_value: 2.9, sentry_mode_available: true, timestamp: 1765900000000 },
      climate_state: { steering_wheel_heater: false }, gui_settings: { gui_distance_units: 'km/hr' },
    } };
    throw new Error(`Fleet API GET ${path} -> 404: not found`);
  }),
}));

import { decodeVin } from '../src/lib/vin.js';
import { configuration, dueSources, sourceError, parseAlerts, parseEquipment, parseServiceHistory, parseSpecs, parseWarranty } from '../src/lib/details.js';
import { endpointGroup, requestPrice } from '../src/lib/pricing.js';

describe('rozkodowanie VIN', () => {
  it('Model Y z Berlina, dwa silniki, NMC', () => {
    const v = decodeVin('XP7YGCEK0SB000123');
    expect(v).toMatchObject({ model: 'Model Y', plant: 'Berlin-Brandenburgia', plant_country: 'Niemcy', steering: 'left', battery_type: 'nmc', motors: 2, performance: false, year: 2025, year_kind: 'production', serial: '000123' });
  });
  it('Model 3 z Szanghaju, LFP, jeden silnik', () => {
    const v = decodeVin('LRW3E7FA0RC000001');
    expect(v).toMatchObject({ model: 'Model 3', manufacturer: 'Tesla, Szanghaj (Chiny)', body: '4-drzwiowy sedan', battery_type: 'lfp', motors: 1, year: 2024, plant: 'Szanghaj' });
  });
  it('Performance i nieznane znaki', () => {
    expect(decodeVin('5YJ3E1ET0PF000001')).toMatchObject({ performance: true, motors: 2, year: 2023, plant: 'Fremont, Kalifornia' });
    expect(decodeVin('ABC')).toMatchObject({ model: null, year: null, serial: null });
  });
});

describe('parsery odpowiedzi Tesli', () => {
  it('gwarancja: status, km i dni do końca, mile na km', () => {
    const w = parseWarranty({ response: {
      activeWarranty: [{ warrantyDisplayName: 'Battery and Drive Unit', expirationDate: '2032-01-01T00:00:00Z', expirationOdometer: 120000, odometerUnit: 'MI' }],
      expiredWarranty: [{ warrantyDisplayName: 'Old', expirationDate: '2020-01-01' }],
    } }, 50_000, Date.parse('2026-12-17T00:00:00Z'));
    expect(w[0]).toMatchObject({ name: 'Battery and Drive Unit', status: 'active', expires_km: 193121, remaining_km: 143121 });
    expect(w[0].remaining_days).toBeGreaterThan(1800);
    expect(w[1].status).toBe('expired');
    expect(parseWarranty(null, null)).toEqual([]);
  });
  it('specyfikacja: SoH jako ułamek lub procent, reszta pól jako lista', () => {
    expect(parseSpecs({ response: { batteryCapacityKwh: 75, batterySoH: 0.9, model: 'Model 3' } })).toMatchObject({ battery_capacity_kwh: 75, battery_soh_pct: 90, items: [{ label: 'Model', value: 'Model 3' }] });
    expect(parseSpecs({ batterySoH: 92.5 })?.battery_soh_pct).toBe(92.5);
    expect(parseSpecs({ response: { batterySoH: null } })?.battery_soh_pct).toBeNull();
  });
  it('specyfikacja: liczby jako tekst z jednostką', () => {
    expect(parseSpecs({ response: { batteryCapacityKwh: '81.7kWh', batterySoH: '99.3%' } })).toMatchObject({ battery_capacity_kwh: 81.7, battery_soh_pct: 99.3 });
    expect(parseSpecs({ batteryCapacityKwh: '75,5 kWh', batterySoH: '0.93' })).toMatchObject({ battery_capacity_kwh: 75.5, battery_soh_pct: 93 });
    expect(parseSpecs({ batteryCapacityKwh: 'N/A', batterySoH: '' })).toMatchObject({ battery_capacity_kwh: null, battery_soh_pct: null });
  });
  it('komunikat błędu: specyfikacja z 403 ma własny opis, reszta bez kodu HTTP', () => {
    expect(sourceError('specs', 'Brak uprawnień do tych danych -> 403')).toBe('Tesla nie udostępnia tych danych naszej aplikacji');
    expect(sourceError('warranty', 'Brak uprawnień do tych danych -> 403')).toBe('Brak uprawnień do tych danych');
    expect(sourceError('specs', 'Tesla nie ma tych danych dla tego auta albo regionu -> 404')).toBe('Tesla nie ma tych danych dla tego auta albo regionu');
  });
  it('historia serwisu i alerty', () => {
    expect(parseServiceHistory({ response: [{ service_visit_id: 7, date: '2025-01-01', description: 'Wymiana szyby', mileage: 1000, odometer_unit: 'mi' }] }))
      .toEqual([expect.objectContaining({ id: '7', title: 'Wymiana szyby', odometer_km: 1609 })]);
    expect(parseAlerts({ response: { recent_alerts: [{ name: 'Charging_Fault', user_text: 'x' }] } })[0]).toMatchObject({ name: 'Charging Fault', text: 'x' });
  });
  it('wyposażenie z zapisanego stanu auta', () => {
    const e = parseEquipment({ response: { vehicle_config: { driver_assist: 'TeslaAP3', plg: false }, charge_state: { charge_current_request_max: 32 }, vehicle_state: { tpms_rcp_front_value: 2.9 } } });
    expect(e).toMatchObject({ driver_assist: 'HW3', max_ac_amps: 32, recommended_tire_bar: { front: 2.9, rear: null } });
    expect(e?.items).toContainEqual({ group: 'Auto', label: 'Elektryczna klapa bagażnika', value: 'nie' });
  });
  it('konfiguracja z kodów opcji', () => {
    const c = configuration([{ code: '$MTY90', name: 'Model Y Long Range AWD' }, { code: '$PN01', name: 'Stealth Grey' }, { code: '$APBS', name: null }], null);
    expect(c).toMatchObject({ trim: 'Model Y Long Range AWD', paint: 'Stealth Grey', autopilot: 'APBS' });
  });
  it('kiedy pobierać ponownie', () => {
    const now = Date.parse('2026-12-17T12:00:00Z');
    const row = (source: string, hoursAgo: number, ok = true, error: string | null = null, key: string | null = null) =>
      [source, { source, data: ok ? {} : null, ok, error, key, fetched_at: new Date(now - hoursAgo * 3_600_000) }] as const;
    const rows = new Map([row('warranty', 24), row('specs', 24 * 31), row('service', 2), row('service_history', 1), row('alerts', 30),
      row('release_notes', 1, true, null, '2026.38.1'), row('cached_data', 7, false, 'Brak -> 404')]);
    expect(dueSources(new Map(rows), '2026.38.1', false, now).sort()).toEqual(['alerts', 'specs']);
    // Nowa wersja oprogramowania = nowe notatki
    expect(dueSources(new Map(rows), '2026.44.2', false, now)).toContain('release_notes');
    // „Odśwież”: wszystko starsze niż 10 minut, ale specyfikacja najwyżej raz na dobę
    rows.set('specs', row('specs', 2)[1]);
    expect(dueSources(new Map(rows), '2026.38.1', true, now)).not.toContain('specs');
  });
  it('odmowa specyfikacji dla poprzedniej aplikacji Tesli nie blokuje nowej', () => {
    const now = Date.now();
    const odmowa = (key: string | null) => new Map([['specs', { source: 'specs', data: null, ok: false, error: 'Brak uprawnień do tych danych -> 403', key, fetched_at: new Date(now - 3_600_000) }]]);
    expect(dueSources(odmowa(null), null, false, now, 'nowa')).toContain('specs');
    expect(dueSources(odmowa('stara'), null, false, now, 'nowa')).toContain('specs');
    expect(dueSources(odmowa('nowa'), null, false, now, 'nowa')).not.toContain('specs');
  });
  it('koszt: specyfikacja 0,10 USD tylko za udany wynik, grupa „Szczegóły auta”', () => {
    expect(requestPrice('data', '/api/1/vehicles/{vin}/specs', 200)).toBeCloseTo(0.402, 6);
    expect(requestPrice('data', '/api/1/vehicles/{vin}/specs', 404)).toBe(0);
    expect(endpointGroup('data', '/api/1/dx/warranty/details')).toBe('details');
    expect(endpointGroup('data', '/api/1/vehicles/{vin}/service_history/SV1')).toBe('details');
    expect(endpointGroup('data', '/api/1/vehicles/{vin}/vehicle_data_cached')).toBe('details');
    expect(endpointGroup('data', '/api/1/vehicles/{vin}/vehicle_data')).toBe('look');
  });
});

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)('szczegóły auta z bazą', () => {
  const VIN = 'XP7YGCEK0SB000123';
  let q: typeof import('../src/db.js')['query'];
  let pool: typeof import('../src/db.js')['pool'];
  let userId = 0;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    const db = await import('../src/db.js');
    q = db.query; pool = db.pool;
    await q('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    await (await import('../src/migrate.js')).migrate();
    userId = (await q(`INSERT INTO users (email, password_hash, is_admin) VALUES ('a@b.pl', 'x', true) RETURNING id`)).rows[0].id;
    await q(`INSERT INTO vehicles (vin, name, user_id, option_codes) VALUES ($1, 'Igła', $2, $3)`, [VIN, userId, JSON.stringify([{ code: '$MTY90', name: 'Long Range' }, { code: '$PN01', name: 'Stealth Grey' }])]);
    await q(`INSERT INTO vehicle_state (vin, state) VALUES ($1, $2)`, [VIN, JSON.stringify({ Version: '2026.38.1 abc', Odometer: 18641.1, LifetimeEnergyChargedKwh: 5000, LifetimeDcChargeEnergyKwh: 1000, LifetimeEnergyUsed: 4500 })]);
    await q(`INSERT INTO drives (vin, started_at, ended_at, distance_km) VALUES ($1, now() - interval '2 hours', now() - interval '1 hour', 50)`, [VIN]);
    await q(`INSERT INTO charges (vin, started_at, energy_added_kwh, fast_charger, cost_pln) VALUES ($1, now(), 40, true, 80)`, [VIN]);
  });
  afterAll(async () => { await pool?.end(); });

  it('pobiera z Tesli raz i składa całość', async () => {
    const { getVehicleDetails } = await import('../src/lib/details.js');
    const d = await getVehicleDetails(userId, VIN);
    expect(calls.filter((c) => c.endsWith('/specs [partner]'))).toHaveLength(1);
    expect(calls.filter((c) => c.includes('/service_history/SV1'))).toHaveLength(1);
    expect(d.identity.model).toBe('Model Y');
    expect(d.configuration.paint).toBe('Stealth Grey');
    expect(d.battery).toMatchObject({ tesla_capacity_kwh: 78.1, tesla_soh_pct: 94, chemistry: 'nmc', recommended_daily_limit_pct: 80 });
    expect(d.warranty[0]).toMatchObject({ name: 'Basic Vehicle Limited Warranty', status: 'active', expires_km: 80000 });
    expect(d.warranty[0].remaining_km).toBeCloseTo(80000 - 30000, -1);
    expect(d.service.visits[0]).toMatchObject({ id: 'SV1', title: 'Przegląd', cost: 450, currency: 'PLN', items: ['Wymiana filtra kabinowego', 'Rotacja opon'] });
    expect(d.service.status?.in_service).toBe(false);
    expect(d.service.alerts[0].text).toBe('12V battery low');
    expect(d.software).toMatchObject({ version: '2026.38.1', notes_version: '2026.38.1' });
    expect(d.equipment?.driver_assist).toBe('HW4');
    expect(d.lifetime).toMatchObject({ drives: 1, charges: 1, fast_charges: 1, dc_share_pct: 20, charging_cost_pln: 80 });
    expect(d.sources.every((s) => s.ok)).toBe(true);

    // Drugie otwarcie: nic nie idzie do Tesli
    const before = calls.length;
    await getVehicleDetails(userId, VIN);
    expect(calls.length).toBe(before);

    // „Odśwież” od razu po pobraniu: też nic (limit 10 minut)
    await getVehicleDetails(userId, VIN, { force: true });
    expect(calls.length).toBe(before);
  });

  it('publiczne API v1 zwraca te same szczegóły (zakres vehicles:read)', async () => {
    const { createKey } = await import('../src/lib/apiKeys.js');
    const app = await (await import('../src/app.js')).buildApp({ logger: false });
    try {
      const read = await createKey(userId, { name: 'test', scopes: ['vehicles:read'], expiresDays: null });
      const r = await app.inject({ method: 'GET', url: `/api/v1/vehicles/${VIN}/details`, headers: { authorization: `Bearer ${read.key}` } });
      expect(r.statusCode).toBe(200);
      const d = r.json();
      expect(d.identity.plant).toBe('Berlin-Brandenburgia');
      expect(d.battery.tesla_soh_pct).toBe(94);
      expect(d.warranty[0].expires_km).toBe(80000);
      expect(d.service.visits[0].items).toHaveLength(2);
      expect(d.sources).toHaveLength(7);
      const other = await app.inject({ method: 'GET', url: '/api/v1/vehicles/LRW3E7FA0RC000001/details', headers: { authorization: `Bearer ${read.key}` } });
      expect(other.statusCode).toBe(404);
      const hist = await createKey(userId, { name: 'bez aut', scopes: ['history:read'], expiresDays: null });
      expect((await app.inject({ method: 'GET', url: `/api/v1/vehicles/${VIN}/details`, headers: { authorization: `Bearer ${hist.key}` } })).statusCode).toBe(403);
    } finally { await app.close(); }
  });

  it('błąd Tesli nie psuje reszty, a stare dane zostają', async () => {
    const { getVehicleDetails } = await import('../src/lib/details.js');
    await q(`UPDATE vehicle_details_cache SET fetched_at = now() - interval '2 days' WHERE source='alerts'`);
    const { fleet } = await import('../src/lib/tesla.js');
    vi.mocked(fleet).mockImplementationOnce(async () => { throw new Error('Fleet API GET x -> 500: oops'); });
    const d = await getVehicleDetails(userId, VIN);
    expect(d.service.alerts).toHaveLength(1);
  });
});
