import type { FastifyInstance, FastifyReply, FastifyRequest, RouteOptions } from 'fastify';
import { query } from '../db.js';
import { watchLive } from '../ingest.js';
import { HttpError, userVins } from '../lib/access.js';
import { authenticateKey, bearer, type Scope } from '../lib/apiKeys.js';
import * as S from '../lib/apiSchemas.js';
import { batteryReport } from '../lib/batteryReport.js';
import { buildBatteryDoc } from '../lib/batteryDoc.js';
import { getVehicleDetails } from '../lib/details.js';
import { paintName } from '../lib/carImage.js';
import { chargeEfficiency } from '../lib/costs.js';
import { downsample, findPlace, type Place } from '../lib/geo.js';
import { monthlyStats } from '../lib/monthly.js';
import { chargeSummary } from '../lib/chargeSummary.js';
import { chargeSeries } from '../lib/chargeSeries.js';
import { COST_SOURCE_SQL, listSuperchargers, superchargerAccess, superchargerInvoice } from '../lib/superchargers.js';
import { driveSeries } from '../lib/driveSeries.js';
import { fleetPositions, fleetReport, fleetVins, fleetVisible, fleetWarranties, requireFleet } from '../lib/fleet.js';
import { driveHeatmap } from '../lib/heatmap.js';
import { efficiencyReport } from '../lib/efficiency.js';
import { isPeriod, resolvePeriod } from '../lib/period.js';
import { ipKey, RateLimiter } from '../lib/rateLimit.js';
import { currentUser } from '../lib/session.js';
import type { User } from '../lib/users.js';
import { FUEL_COUNTRIES, FUEL_TYPES, fuelPricer, fuelSettingsView, listFuelPrices, type FuelPricer, type FuelType } from '../lib/fuelPrices.js';
import { listImports } from '../lib/tessieImport.js';
import { listNotifications } from '../lib/mailAlerts.js';
import { getAccess, type Access } from '../lib/subscription.js';
import { getTrial, type Trial } from '../lib/trial.js';
import { avgPricePerKwh } from '../lib/stats.js';
import { snapshot, type VehicleState } from '../lib/telemetry.js';
import { buildOpenApi, type DocRoute } from '../lib/openapi.js';
import { renderDocs } from '../lib/apiDocs.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** Klucz API, którym uwierzytelniono zapytanie do /api/v1 */
    apiKey: { id: number; name: string; scopes: Scope[]; expires_at: Date | null } | null;
  }
  /** Opis trasy do dokumentacji (OpenAPI i /api/docs) */
  interface FastifySchema {
    summary?: string; description?: string; tags?: string[]; produces?: string[];
  }
  interface FastifyContextConfig {
    /** Zakres klucza wymagany przez trasę /api/v1 */
    scope?: Scope;
  }
}

/** Limity: zapytania na klucz na minutę, równoczesne strumienie na klucz, nieudane logowania kluczem na IP na minutę. */
export const LIMITS = { perMinute: 60, streams: 3, failedPerMinute: 20 };

export const PREFIX = '/api/v1';
const OPENAPI_URL = `${PREFIX}/openapi.json`;

/** Dokumentację widzą tylko zalogowani w aplikacji (z własnym hasłem, nie startowym). */
async function docsReader(req: FastifyRequest) {
  const user = await currentUser(req);
  return user && !user.must_change_password ? user : null;
}

/** Wszystkie trasy API v1 jednej instancji aplikacji: do OpenAPI, strony /api/docs i testu dokumentacji. */
export type V1Route = { method: string; url: string; schema?: DocRoute['schema']; scope?: Scope };
export const documented = (routes: V1Route[]) => routes.filter((r): r is DocRoute => !!r.schema?.summary);
/** Opis dla czytającego: trasy wersji dla firm widzi tylko ten, kto ma do niej dostęp. */
async function docsFor(routes: V1Route[], req: FastifyRequest, user: User | null) {
  const fleet = !!user && await fleetVisible(user);
  return buildOpenApi(documented(routes).filter((r) => fleet || r.url !== `${PREFIX}/fleet`), baseUrl(req));
}

function fail(reply: FastifyReply, status: number, code: string, message: string) {
  return reply.code(status).send({ error: { code, message } });
}

/** Okres z zapytania; zakres dat poprawny co do wzorca, ale niemożliwy (np. odwrócony) daje 400. */
const periodOf = (q: { period?: string; days: number }) => {
  if (q.period !== undefined && !isPeriod(q.period)) throw new HttpError(400, 'Nieprawidłowy okres: zakres dat musi mieć poprawne dni, początek nie później niż koniec i najwyżej 10 lat');
  return resolvePeriod(q.period, q.days);
};

const CODES: Record<number, string> = { 400: 'bad_request', 401: 'unauthorized', 403: 'insufficient_scope', 404: 'not_found', 429: 'rate_limited' };

// --- Mapowanie danych z bazy na stały format v1 ---

const n = (v: unknown): number | null => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

function vehicleState(row: { state?: VehicleState | null; online?: boolean | null; updated_at?: Date | null }, withLocation: boolean) {
  const s = snapshot(row.state ?? {});
  return {
    updated_at: row.updated_at ?? null,
    online: !!row.online,
    soc: s.soc, range_km: s.rangeKm, energy_kwh: s.energyKwh, odometer_km: s.odometerKm, speed_kmh: s.speedKmh, gear: s.gear,
    location: withLocation ? s.location : null,
    heading: withLocation ? s.heading : null,
    outside_temp_c: s.outsideTemp, inside_temp_c: s.insideTemp, locked: s.locked, windows_open: s.windowsOpen,
    charging: { status: s.charge, power_kw: s.chargePowerKw, energy_added_kwh: s.chargeEnergyKwh, fast_charger: s.fastCharger },
    tires_bar: { fl: s.tires.fl, fr: s.tires.fr, rl: s.tires.rl, rr: s.tires.rr, hard_warning: !!s.tires.hardWarning, soft_warning: !!s.tires.softWarning },
    software: { version: s.software.version, update_version: s.software.updateVersion, download_pct: s.software.downloadPct, install_pct: s.software.installPct },
  };
}

const point = (lat: unknown, lon: unknown, places: Place[], address: string | null) => {
  const la = n(lat), lo = n(lon);
  return la === null || lo === null ? null : { lat: la, lon: lo, place: findPlace(places, la, lo)?.name ?? null, address };
};

/** Kursor stronicowania: czas rozpoczęcia i id ostatniej pozycji (base64url). */
const encodeCursor = (ts: Date, id: number | string) => Buffer.from(`${new Date(ts).toISOString()}|${id}`).toString('base64url');
function decodeCursor(c?: string): { ts: string; id: number } | null {
  if (!c) return null;
  const [ts, id] = Buffer.from(c, 'base64url').toString().split('|');
  if (!ts || Number.isNaN(Date.parse(ts)) || !Number.isInteger(Number(id))) throw new HttpError(400, 'Nieprawidłowy kursor');
  return { ts, id: Number(id) };
}

/** Rejestrować z { prefix: PREFIX, routes }: trasy poniżej są względne. */
export async function publicApiRoutes(app: FastifyInstance, opts: { routes: V1Route[] }) {
  const perKey = new RateLimiter(LIMITS.perMinute, 60_000);
  const failedByIp = new RateLimiter(LIMITS.failedPerMinute, 60_000);
  const streams = new Map<number, number>();

  app.decorateRequest('user', null as never);
  app.decorateRequest('vins', null as never);
  app.decorateRequest('apiKey', null);

  // Każda trasa v1 trafia do rejestru, z którego powstaje dokumentacja
  app.addHook('onRoute', (r: RouteOptions) => {
    if (r.method !== 'OPTIONS' && r.method !== 'HEAD') opts.routes.push({ method: String(r.method), url: r.url, schema: r.schema as never, scope: r.config?.scope });
  });

  // Klucz w nagłówku, a nie ciasteczko, więc API można bezpiecznie wywoływać z dowolnej strony (CORS)
  app.addHook('onRequest', async (req, reply) => {
    reply.header('access-control-allow-origin', '*');
    reply.header('access-control-expose-headers', 'RateLimit-Limit, RateLimit-Remaining, RateLimit-Reset, Retry-After');
    if (req.method === 'OPTIONS') return;
    // Opis OpenAPI (sam opis, bez danych aut) otwiera też zalogowana przeglądarka; Postman i generatory wysyłają klucz
    if (req.url.split('?')[0] === OPENAPI_URL && req.headers.authorization === undefined && await docsReader(req)) return;

    const ip = ipKey(req.ip);
    if (failedByIp.blocked(ip)) {
      reply.header('retry-after', 60);
      return fail(reply, 429, 'rate_limited', 'Za dużo nieudanych prób z tego adresu, spróbuj za minutę');
    }
    const raw = bearer(req.headers.authorization);
    if (raw === undefined) {
      reply.header('www-authenticate', 'Bearer');
      return fail(reply, 401, 'unauthorized', 'Brak klucza API. Wyślij nagłówek Authorization: Bearer <klucz>');
    }
    const auth = raw ? await authenticateKey(raw) : null;
    if (!auth) {
      failedByIp.hit(ip);
      reply.header('www-authenticate', 'Bearer error="invalid_token"');
      return fail(reply, 401, 'invalid_key', 'Klucz API jest nieprawidłowy, unieważniony albo wygasł');
    }
    const rl = perKey.hit(String(auth.key.id));
    const reset = Math.ceil(rl.resetMs / 1000);
    reply.header('ratelimit-limit', LIMITS.perMinute);
    reply.header('ratelimit-remaining', rl.remaining);
    reply.header('ratelimit-reset', reset);
    if (!rl.ok) {
      reply.header('retry-after', reset);
      return fail(reply, 429, 'rate_limited', `Limit ${LIMITS.perMinute} zapytań na minutę na klucz. Spróbuj za ${reset} s`);
    }
    const need = req.routeOptions.config?.scope;
    if (need && !auth.key.scopes.includes(need)) return fail(reply, 403, 'insufficient_scope', `Ten klucz nie ma zakresu ${need}`);
    req.user = auth.user;
    req.apiKey = auth.key;
    req.vins = await userVins(auth.user.id);
  });

  app.setErrorHandler((e, req, reply) => {
    const err = e as Error & { statusCode?: number; validation?: unknown; code?: unknown };
    if (err.validation) return fail(reply, 400, 'bad_request', err.message);
    if (e instanceof HttpError) return fail(reply, e.statusCode, CODES[e.statusCode] ?? 'error', e.message);
    const status = err.statusCode && err.statusCode < 500 ? err.statusCode : 500;
    if (status >= 500) {
      req.log.error(e);
      return fail(reply, 500, 'server_error', 'Błąd serwera');
    }
    return fail(reply, status, CODES[status] ?? 'error', err.message);
  });
  app.setNotFoundHandler((_req, reply) => fail(reply, 404, 'not_found', 'Nie ma takiego adresu w API v1. Lista: /api/docs'));

  app.options('/*', async (_req, reply) => {
    reply.header('access-control-allow-methods', 'GET, OPTIONS');
    reply.header('access-control-allow-headers', 'Authorization, Content-Type');
    reply.header('access-control-max-age', 86400);
    return reply.code(204).send();
  });

  const hasLoc = (req: FastifyRequest) => !!req.apiKey?.scopes.includes('location:read');
  const ownVin = (req: FastifyRequest, vin?: string) => {
    if (vin && !req.vins.includes(vin)) throw new HttpError(404, 'Nie znaleziono auta');
    return vin ? [vin] : req.vins;
  };
  const places = async (req: FastifyRequest) => (hasLoc(req) ? (await query<Place>('SELECT * FROM places WHERE user_id=$1', [req.user.id])).rows : []);
  const res = (schema: Record<string, unknown>) => ({ 200: schema, '4xx': S.ErrorBody });

  const trialView = (x: Trial) => ({ status: x.status, last_day: x.lastDay, days_left: x.daysLeft, data_paused: x.paused });
  const accessView = (x: Access) => ({ status: x.status, paid_until: x.paidUntil, days_left: x.daysLeft, grace_until: x.graceUntil });

  // --- Konto i klucz ---
  app.get(`/me`, {
    schema: {
      summary: 'Konto i klucz', tags: ['Konto'],
      description: 'Właściciel klucza i jego zakresy. Dobre do sprawdzenia, czy klucz działa.',
      response: res(S.obj({
        user: S.obj({ id: { type: 'integer', description: 'Identyfikator konta' }, name: S.str('Nazwa użytkownika') }),
        key: S.obj({
          name: { type: 'string', description: 'Nazwa klucza' },
          scopes: { type: 'array', items: { type: 'string' }, description: 'Zakresy klucza' },
          expires_at: S.time('Data ważności (null = bez daty)'),
        }),
        vehicles: { type: 'integer', description: 'Liczba aut na koncie' },
        trial: S.Trial,
        subscription: S.Subscription,
      })),
    },
  }, async (req) => ({
    user: { id: req.user.id, name: req.user.name },
    key: { name: req.apiKey!.name, scopes: req.apiKey!.scopes, expires_at: req.apiKey!.expires_at },
    vehicles: req.vins.length,
    trial: trialView(await getTrial(req.user.id)),
    subscription: accessView(await getAccess(req.user.id)),
  }));

  // --- Auta ---
  const vehicleRows = async (vins: string[]) => (await query(
    `SELECT v.vin, v.name, v.model, v.battery_kwh, v.created_at, v.sold_at, v.missing_since, v.option_codes, v.vehicle_config, s.state, s.online, s.updated_at
     FROM vehicles v LEFT JOIN vehicle_state s USING (vin) WHERE v.vin = ANY($1::text[]) ORDER BY v.sold_at IS NOT NULL, v.created_at`, [vins])).rows;
  const vehicle = (row: Record<string, any>, withLocation: boolean) => ({
    vin: row.vin, name: row.name, model: row.model, battery_capacity_kwh: n(row.battery_kwh),
    paint: paintName({ option_codes: row.option_codes, vehicle_config: row.vehicle_config }),
    created_at: row.created_at, sold_at: row.sold_at, missing_since: row.missing_since, state: vehicleState(row, withLocation),
  });

  app.get(`/vehicles`, {
    config: { scope: 'vehicles:read' },
    schema: { summary: 'Lista aut', tags: ['Auta'], description: 'Wszystkie auta na koncie z bieżącym stanem. Sprzedane auta (pole sold_at) są na końcu, a ich state to ostatni zapisany stan.', response: res(S.list(S.Vehicle, 'Auta')) },
  }, async (req) => ({ data: (await vehicleRows(req.vins)).map((r) => vehicle(r, hasLoc(req))) }));

  app.get<{ Params: { vin: string } }>(`/vehicles/:vin`, {
    config: { scope: 'vehicles:read' },
    schema: { summary: 'Jedno auto', tags: ['Auta'], description: 'Auto z bieżącym stanem (bateria, zasięg, ładowanie, temperatury, opony, zamki, oprogramowanie).', params: S.vinParam, response: res(S.Vehicle) },
  }, async (req) => vehicle((await vehicleRows(ownVin(req, req.params.vin)))[0], hasLoc(req)));

  app.get<{ Params: { vin: string } }>(`/vehicles/:vin/battery`, {
    config: { scope: 'vehicles:read' },
    schema: { summary: 'Stan baterii', tags: ['Auta'], description: 'Kondycja baterii: pojemność, utrata pojemności, cykle, temperatury, balans ogniw i liczniki energii.', params: S.vinParam, response: res(S.Battery) },
  }, async (req) => {
    const b = await batteryReport(ownVin(req, req.params.vin)[0]);
    if (!b) throw new HttpError(404, 'Nie znaleziono auta');
    const c = b.current, d = b.derived;
    return {
      vin: b.vin, updated_at: b.updated_at ?? null, soc: c.soc, energy_kwh: c.energyKwh, full_kwh: n(d.fullKwh), full_kwh_estimated: d.fullKwhEstimated,
      reference_kwh: n(d.referenceKwh), degradation_pct: d.degradationPct, ideal_range_km: c.idealRangeKm, range_at_100_km: d.rangeAt100Km,
      cycles: d.cycles, module_temp_min_c: c.moduleTempMin, module_temp_max_c: c.moduleTempMax, imbalance_mv: c.imbalanceMv, heater_on: c.heaterOn,
      lifetime_charged_kwh: c.lifetimeChargedKwh, lifetime_dc_kwh: c.lifetimeDcKwh, dc_share_pct: d.dcSharePct,
      lifetime_regen_kwh: c.lifetimeRegenKwh, lifetime_used_kwh: c.lifetimeUsedKwh, regen_share_pct: d.regenSharePct, tracking_since: d.trackingSince ?? null,
    };
  });

  app.get<{ Params: { vin: string } }>(`/vehicles/:vin/battery/report`, {
    config: { scope: 'vehicles:read' },
    schema: {
      summary: 'Raport baterii', tags: ['Auta'],
      description: 'Dane raportu dla kupującego auto, te same co w PDF z aplikacji: pojemność i zasięg, zmiana w okresie pomiarów, kondycja według Tesli, gwarancja, nawyki ładowania i historia. '
        + 'Tylko wartości podane przez auto albo Teslę, bez pojemności wpisanej w Ustawieniach. Zapytanie może trwać kilka sekund.',
      params: S.vinParam, response: res(S.BatteryDoc),
    },
  }, async (req) => buildBatteryDoc(req.user.id, ownVin(req, req.params.vin)[0]));

  app.get<{ Params: { vin: string } }>(`/vehicles/:vin/details`, {
    config: { scope: 'vehicles:read' },
    schema: {
      summary: 'Szczegóły auta', tags: ['Auta'],
      description: 'Wszystko, co wiemy o aucie: dane z numeru VIN, konfiguracja z kodów opcji, stan baterii według Tesli, gwarancje, serwis (status, historia wizyt, alerty), '
        + 'notatki z wydania, wyposażenie oraz statystyki z całego życia auta. Dane z Tesli są w pamięci podręcznej i pobierane ponownie dopiero, gdy się zestarzeją '
        + '(pole sources). Pierwsze zapytanie o auto może trwać kilka sekund.',
      params: S.vinParam, response: res(S.VehicleDetails),
    },
  }, async (req) => getVehicleDetails(req.user.id, ownVin(req, req.params.vin)[0]));

  const stillValid = async (req: FastifyRequest) => {
    const a = await authenticateKey(bearer(req.headers.authorization) || '');
    return !!a && a.key.scopes.includes('vehicles:read');
  };

  // Strumień stanu na żywo (Server-Sent Events)
  app.get<{ Querystring: { vin?: string } }>(`/stream`, {
    config: { scope: 'vehicles:read' },
    schema: {
      summary: 'Stan na żywo (strumień)', tags: ['Auta'],
      description: `Server-Sent Events: zdarzenie \`state\` przy każdej zmianie stanu auta (dane jak pole \`state\` w /vehicles, plus \`vin\`). Co 25 s komentarz \`: ping\`. Najwyżej ${LIMITS.streams} równoczesne strumienie na klucz.`,
      querystring: { type: 'object', properties: { vin: S.vinQuery } },
      produces: ['text/event-stream'],
    },
  }, async (req, reply) => {
    const vins = ownVin(req, req.query.vin);
    const keyId = req.apiKey!.id;
    if ((streams.get(keyId) ?? 0) >= LIMITS.streams) return fail(reply, 429, 'rate_limited', `Najwyżej ${LIMITS.streams} równoczesne strumienie na klucz`);
    streams.set(keyId, (streams.get(keyId) ?? 0) + 1);
    const withLoc = hasLoc(req);
    reply.hijack();
    reply.raw.writeHead(200, {
      'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive', 'x-accel-buffering': 'no',
      'access-control-allow-origin': '*',
    });
    const stop = watchLive(vins, (e: { vin: string; state: VehicleState }) => {
      reply.raw.write(`event: state\ndata: ${JSON.stringify({ vin: e.vin, ...vehicleState({ state: e.state, online: true, updated_at: new Date() }, withLoc) })}\n\n`);
    });
    // Przy każdym pingu sprawdzamy klucz jeszcze raz: unieważniony albo wygasły zamyka też otwarty strumień
    const ping = setInterval(() => {
      stillValid(req).then((ok) => { if (ok) reply.raw.write(': ping\n\n'); else reply.raw.end(); }).catch((e) => req.log.warn(e));
    }, 25_000);
    req.raw.on('close', () => {
      stop();
      clearInterval(ping);
      const left = (streams.get(keyId) ?? 1) - 1;
      if (left > 0) streams.set(keyId, left); else streams.delete(keyId);
    });
  });

  // --- Jazdy ---
  const DRIVE_COLS = `d.id, d.vin, d.started_at, d.ended_at, EXTRACT(EPOCH FROM (d.ended_at - d.started_at))/60 AS duration_min,
    d.distance_km, d.energy_kwh, d.wh_per_km, d.avg_speed_kmh, d.max_speed_kmh, d.avg_outside_temp, d.start_soc, d.end_soc,
    d.start_odometer, d.end_odometer, d.start_lat, d.start_lon, d.end_lat, d.end_lon,
    d.start_address, d.end_address, d.tag, d.import_id`;
  const drive = (d: Record<string, any>, pl: Place[], withLoc: boolean, price: number, fuel: FuelPricer) => ({
    id: Number(d.id), vin: d.vin, started_at: d.started_at, ended_at: d.ended_at, duration_min: n(d.duration_min),
    distance_km: n(d.distance_km), energy_kwh: n(d.energy_kwh), wh_per_km: n(d.wh_per_km), avg_speed_kmh: n(d.avg_speed_kmh),
    max_speed_kmh: n(d.max_speed_kmh), avg_outside_temp_c: n(d.avg_outside_temp), start_soc: n(d.start_soc), end_soc: n(d.end_soc),
    start_odometer_km: n(d.start_odometer), end_odometer_km: n(d.end_odometer),
    start: withLoc ? point(d.start_lat, d.start_lon, pl, d.start_address) : null,
    end: withLoc ? point(d.end_lat, d.end_lon, pl, d.end_address) : null,
    cost_pln: d.energy_kwh !== null ? Number(d.energy_kwh) * price : null,
    fuel_cost_pln: fuel.cost(d.distance_km, d.started_at),
    fuel_price_pln_per_l: fuel.at(d.started_at).pricePerL,
    tag: d.tag, import_id: n(d.import_id),
  });

  app.get<{ Querystring: { vin?: string; from?: string; to?: string; limit: number; cursor?: string } }>(`/drives`, {
    config: { scope: 'history:read' },
    schema: {
      summary: 'Lista jazd', tags: ['Historia'],
      description: 'Jazdy od najnowszej, stronicowane kursorem. Położenie startu i celu tylko z zakresem location:read.',
      querystring: { type: 'object', properties: S.pageQuery }, response: res(S.list(S.Drive, 'Jazdy', true)),
    },
  }, async (req) => {
    const vins = ownVin(req, req.query.vin);
    const c = decodeCursor(req.query.cursor);
    const r = (await query(
      `SELECT ${DRIVE_COLS} FROM drives d WHERE d.vin = ANY($1::text[])
         AND ($2::timestamptz IS NULL OR d.started_at >= $2) AND ($3::timestamptz IS NULL OR d.started_at < $3)
         AND ($4::timestamptz IS NULL OR (d.started_at, d.id) < ($4::timestamptz, $5::bigint))
       ORDER BY d.started_at DESC, d.id DESC LIMIT $6`,
      [vins, req.query.from ?? null, req.query.to ?? null, c?.ts ?? null, c?.id ?? null, req.query.limit + 1])).rows;
    const more = r.length > req.query.limit;
    const rows = r.slice(0, req.query.limit);
    const [pl, price, fuel] = await Promise.all([places(req), avgPricePerKwh(vins), fuelPricer(req.user.id)]);
    const last = rows.at(-1);
    return { data: rows.map((d) => drive(d, pl, hasLoc(req), price, fuel)), next_cursor: more && last ? encodeCursor(last.started_at, last.id) : null };
  });

  app.get<{ Params: { id: number }; Querystring: { points: boolean } }>(`/drives/:id`, {
    config: { scope: 'history:read' },
    schema: {
      summary: 'Jedna jazda', tags: ['Historia'],
      description: 'Jazda z przebiegiem w czasie (do 1500 punktów: prędkość, bateria, temperatura; współrzędne tylko z zakresem location:read).',
      params: S.idParam('jazdy'),
      querystring: { type: 'object', properties: { points: { type: 'boolean', default: true, description: 'Czy dołączyć punkty przejazdu' } } },
      response: res(S.obj({ drive: S.Drive, points: { type: 'array', items: S.DrivePoint, description: 'Punkty przejazdu (pusta lista przy points=false)' } })),
    },
  }, async (req) => {
    const d = (await query(`SELECT ${DRIVE_COLS} FROM drives d WHERE d.id=$1`, [req.params.id])).rows[0];
    if (!d || !req.vins.includes(d.vin)) throw new HttpError(404, 'Nie ma takiej jazdy');
    const withLoc = hasLoc(req);
    const [pl, price, fuel] = await Promise.all([places(req), avgPricePerKwh([d.vin]), fuelPricer(req.user.id)]);
    const pts = req.query.points ? (await query(
      `SELECT ts, lat, lon, speed_kmh, soc, energy_kwh, odometer_km, outside_temp FROM positions
       WHERE vin=$1 AND ts BETWEEN $2 AND COALESCE($3, now()) ORDER BY ts`, [d.vin, d.started_at, d.ended_at])).rows : [];
    return {
      drive: drive(d, pl, withLoc, price, fuel),
      points: downsample(pts, 1500).map((p) => ({
        ts: p.ts, lat: withLoc ? n(p.lat) : null, lon: withLoc ? n(p.lon) : null, speed_kmh: n(p.speed_kmh), soc: n(p.soc),
        energy_kwh: n(p.energy_kwh), odometer_km: n(p.odometer_km), outside_temp_c: n(p.outside_temp),
      })),
    };
  });

  // --- Ładowania ---
  const CHARGE_COLS = `c.id, c.vin, c.started_at, c.ended_at, EXTRACT(EPOCH FROM (c.ended_at - c.started_at))/60 AS duration_min,
    c.lat, c.lon, c.start_soc, c.end_soc, c.start_range_km, c.end_range_km, c.energy_added_kwh, c.max_power_kw, c.fast_charger,
    c.cost_pln, c.cost_manual, c.start_energy_kwh, c.end_energy_kwh, c.address, c.import_id, ${COST_SOURCE_SQL} AS cost_source`;
  const charge = (c: Record<string, any>, pl: Place[], withLoc: boolean) => {
    const battery = c.start_energy_kwh !== null && c.end_energy_kwh !== null && c.ended_at ? Number(c.end_energy_kwh) - Number(c.start_energy_kwh) : null;
    const eff = chargeEfficiency(c.energy_added_kwh, battery);
    return {
      id: Number(c.id), vin: c.vin, started_at: c.started_at, ended_at: c.ended_at, duration_min: n(c.duration_min),
      location: withLoc ? point(c.lat, c.lon, pl, c.address) : null,
      start_soc: n(c.start_soc), end_soc: n(c.end_soc), start_range_km: n(c.start_range_km), end_range_km: n(c.end_range_km),
      energy_added_kwh: n(c.energy_added_kwh), battery_added_kwh: eff !== null ? battery : null, efficiency_pct: eff,
      max_power_kw: n(c.max_power_kw), fast_charger: c.fast_charger, cost_pln: n(c.cost_pln), cost_manual: !!c.cost_manual, cost_source: c.cost_source,
      import_id: n(c.import_id),
    };
  };

  app.get<{ Querystring: { vin?: string; from?: string; to?: string; limit: number; cursor?: string } }>(`/charges`, {
    config: { scope: 'history:read' },
    schema: {
      summary: 'Lista ładowań', tags: ['Historia'],
      description: 'Ładowania od najnowszego, stronicowane kursorem. Położenie tylko z zakresem location:read.',
      querystring: { type: 'object', properties: S.pageQuery }, response: res(S.list(S.Charge, 'Ładowania', true)),
    },
  }, async (req) => {
    const vins = ownVin(req, req.query.vin);
    const cur = decodeCursor(req.query.cursor);
    const r = (await query(
      `SELECT ${CHARGE_COLS} FROM charges c WHERE c.vin = ANY($1::text[])
         AND ($2::timestamptz IS NULL OR c.started_at >= $2) AND ($3::timestamptz IS NULL OR c.started_at < $3)
         AND ($4::timestamptz IS NULL OR (c.started_at, c.id) < ($4::timestamptz, $5::bigint))
       ORDER BY c.started_at DESC, c.id DESC LIMIT $6`,
      [vins, req.query.from ?? null, req.query.to ?? null, cur?.ts ?? null, cur?.id ?? null, req.query.limit + 1])).rows;
    const more = r.length > req.query.limit;
    const rows = r.slice(0, req.query.limit);
    const pl = await places(req);
    const last = rows.at(-1);
    return { data: rows.map((c) => charge(c, pl, hasLoc(req))), next_cursor: more && last ? encodeCursor(last.started_at, last.id) : null };
  });

  app.get<{ Params: { id: number }; Querystring: { samples: boolean } }>(`/charges/:id`, {
    config: { scope: 'history:read' },
    schema: {
      summary: 'Jedno ładowanie', tags: ['Historia'],
      description: 'Ładowanie z krzywą ładowania (do 600 próbek: moc, poziom baterii, napięcie, prąd, temperatury). Próbki są dla ładowań od wersji 0.14.0.',
      params: S.idParam('ładowania'),
      querystring: { type: 'object', properties: { samples: { type: 'boolean', default: true, description: 'Czy dołączyć próbki krzywej ładowania' } } },
      response: res(S.obj({ charge: S.Charge, samples: { type: 'array', items: S.ChargeSample, description: 'Próbki krzywej ładowania' } })),
    },
  }, async (req) => {
    const c = (await query(`SELECT ${CHARGE_COLS} FROM charges c WHERE c.id=$1`, [req.params.id])).rows[0];
    if (!c || !req.vins.includes(c.vin)) throw new HttpError(404, 'Nie ma takiego ładowania');
    const samples = req.query.samples ? (await query(
      `SELECT ts, soc, power_kw, charger_voltage, charger_amps, module_temp_min, module_temp_max FROM charge_samples
       WHERE charge_id=$1 ORDER BY ts`, [c.id])).rows : [];
    return {
      charge: charge(c, await places(req), hasLoc(req)),
      samples: downsample(samples, 600).map((s) => ({
        ts: s.ts, soc: n(s.soc), power_kw: n(s.power_kw), charger_voltage: n(s.charger_voltage), charger_amps: n(s.charger_amps),
        module_temp_min_c: n(s.module_temp_min), module_temp_max_c: n(s.module_temp_max),
      })),
    };
  });

  app.get<{ Querystring: { vin?: string; days: number; period?: string } }>(`/superchargers`, {
    config: { scope: 'history:read' },
    schema: {
      summary: 'Historia Superchargerów', tags: ['Historia'],
      description: 'Ładowania na Superchargerach z konta Tesli: energia, opłaty i faktury z ostatnich N dni albo z okresu kalendarzowego (parametr period). '
        + 'Są tu też sesje sprzed dodania auta do Milevy. Lista jest pusta, dopóki właściciel nie połączy historii na stronie Ładowania. Nazwa miejsca tylko z zakresem location:read.',
      querystring: { type: 'object', properties: {
        vin: S.vinQuery, days: { type: 'integer', minimum: 1, maximum: 3650, default: 30, description: 'Okres w dniach (1–3650)' }, period: S.periodQuery,
      } },
      response: res(S.Superchargers),
    },
  }, async (req) => {
    const [access, l] = await Promise.all([superchargerAccess(req.user.id), listSuperchargers(ownVin(req, req.query.vin), await periodOf(req.query))]);
    return {
      ...l, access_granted: access.granted, last_sync_at: access.lastSyncAt,
      data: hasLoc(req) ? l.data : l.data.map((s) => ({ ...s, site: null, country: null })),
    };
  });

  // Na fakturze jest adres Superchargera, więc potrzebny jest zakres położenia
  app.get<{ Params: { id: number; invoice: string } }>(`/superchargers/:id/invoices/:invoice`, {
    config: { scope: 'location:read' },
    schema: {
      summary: 'Faktura za Supercharger (PDF)', tags: ['Historia'], produces: ['application/pdf'],
      description: 'Plik PDF pobierany z konta Tesli. Identyfikatory są w polach id oraz invoices[].id listy /superchargers. Najwyżej 40 faktur na godzinę na konto. '
        + 'Kod 502 oznacza, że Tesla nie wydała faktury.',
      params: { type: 'object', required: ['id', 'invoice'], properties: {
        id: { type: 'integer', description: 'Identyfikator sesji' }, invoice: { type: 'string', maxLength: 200, description: 'Identyfikator faktury' },
      } },
    },
  }, async (req, reply) => {
    const { pdf, fileName } = await superchargerInvoice(req.user.id, req.vins, req.params.id, req.params.invoice);
    return reply.header('content-type', 'application/pdf').header('content-disposition', `attachment; filename="${fileName}"`).send(pdf);
  });

  // --- Importy historii (np. z Tessie) ---
  app.get<{ Querystring: { vin?: string } }>(`/imports`, {
    config: { scope: 'history:read' },
    schema: {
      summary: 'Importy historii', tags: ['Historia'],
      description: 'Pliki z historią wczytane z innych aplikacji (np. Tessie), od najnowszego. Pole import_id w jazdach i ładowaniach wskazuje import, z którego pochodzą.',
      querystring: { type: 'object', properties: { vin: S.vinQuery } }, response: res(S.list(S.Import, 'Importy')),
    },
  }, async (req) => ({ data: await listImports(ownVin(req, req.query.vin)) }));

  // --- Powiadomienia ---
  app.get<{ Querystring: { vin?: string; limit: number } }>(`/notifications`, {
    config: { scope: 'history:read' },
    schema: {
      summary: 'Wysłane powiadomienia', tags: ['Historia'],
      description: 'Powiadomienia o autach wysłane do użytkownika, od najnowszego. Co ma być wysyłane, użytkownik wybiera w Ustawieniach.',
      querystring: { type: 'object', properties: {
        vin: S.vinQuery, limit: { type: 'integer', minimum: 1, maximum: 200, default: 50, description: 'Ile pozycji zwrócić (1–200)' },
      } },
      response: res(S.list(S.Notification, 'Powiadomienia')),
    },
  }, async (req) => ({ data: await listNotifications(ownVin(req, req.query.vin), req.query.limit) }));

  // --- Statystyki ---
  app.get<{ Querystring: { vin?: string; days: number; period?: string } }>(`/stats/summary`, {
    config: { scope: 'history:read' },
    schema: {
      summary: 'Podsumowanie okresu', tags: ['Statystyki'],
      description: 'Suma jazd i ładowań z ostatnich N dni albo z okresu kalendarzowego (parametr period): dystans, energia, zużycie, koszty i oszczędność względem auta spalinowego.',
      querystring: { type: 'object', properties: {
        vin: S.vinQuery, days: { type: 'integer', minimum: 1, maximum: 3650, default: 30, description: 'Okres w dniach (1–3650)' }, period: S.periodQuery,
      } },
      response: res(S.Summary),
    },
  }, async (req) => {
    const vins = ownVin(req, req.query.vin);
    const range = await periodOf(req.query);
    const d = (await query(
      `SELECT count(*)::int AS drives, coalesce(sum(distance_km),0) AS distance_km, coalesce(sum(energy_kwh),0) AS energy_kwh,
              sum(energy_kwh)*1000/nullif(sum(distance_km),0) AS wh_per_km,
              coalesce(sum(EXTRACT(EPOCH FROM (ended_at-started_at))/3600),0) AS hours
       FROM drives WHERE ended_at IS NOT NULL AND started_at >= $1 AND started_at < $2 AND vin = ANY($3::text[])`, [range.from, range.to, vins])).rows[0];
    const c = (await query(
      `SELECT count(*)::int AS charges, coalesce(sum(energy_added_kwh),0) AS energy_added_kwh, coalesce(sum(cost_pln),0) AS cost_pln
       FROM charges WHERE ended_at IS NOT NULL AND started_at >= $1 AND started_at < $2 AND vin = ANY($3::text[])`, [range.from, range.to, vins])).rows[0];
    const [fuel, byMonth] = await Promise.all([fuelPricer(req.user.id), query<{ month: string; km: number }>(
      `SELECT to_char(started_at AT TIME ZONE 'Europe/Warsaw', 'YYYY-MM') AS month, sum(distance_km) AS km
       FROM drives WHERE ended_at IS NOT NULL AND started_at >= $1 AND started_at < $2 AND vin = ANY($3::text[]) GROUP BY 1`, [range.from, range.to, vins])]);
    const km = Number(d.distance_km), cost = Number(c.cost_pln);
    const f = fuel.costByMonth(byMonth.rows);
    return {
      days: range.days, period: range.period, from: range.from, to: range.to,
      drives: d.drives, distance_km: km, driving_hours: Number(d.hours), energy_kwh: Number(d.energy_kwh), wh_per_km: n(d.wh_per_km),
      charges: c.charges, energy_added_kwh: Number(c.energy_added_kwh), cost_pln: cost,
      cost_per_100km_pln: km > 0 ? (cost / km) * 100 : null, fuel_cost_pln: f, saved_pln: f !== null ? f - cost : null,
    };
  });

  app.get<{ Querystring: { days: number; period?: string } }>(`/fleet`, {
    config: { scope: 'history:read' },
    schema: {
      summary: 'Raport floty', tags: ['Statystyki'],
      description: 'Wersja dla firm: auta wybrane do floty obok siebie, suma, poprzedni okres i lista aut do sprawdzenia. Bieżący stan aut (bateria, przebieg, oprogramowanie, gwarancja) tylko z zakresem vehicles:read, a miejsce postoju także z zakresem location:read. Konto bez wersji dla firm dostaje 404.',
      querystring: { type: 'object', properties: {
        days: { type: 'integer', minimum: 1, maximum: 3650, default: 30, description: 'Okres w dniach (1–3650)' }, period: S.periodQuery,
      } },
      response: res(S.Fleet),
    },
  }, async (req) => {
    await requireFleet(req.user);
    const r = await fleetReport(await fleetVins(req.user.id), await periodOf(req.query));
    const now = !!req.apiKey?.scopes.includes('vehicles:read');
    const pos = new Map(now ? (await fleetPositions(req.user.id, r.vehicles.map((v) => v.vin))).map((p) => [p.vin, p]) : []);
    const warranty = now ? await fleetWarranties(req.user.id, r.vehicles) : null;
    return {
      ...r,
      vehicles: r.vehicles.map((v) => ({
        ...v, updated_at: now ? v.updated_at : null, soc_pct: now ? v.soc_pct : null, odometer_km: now ? v.odometer_km : null,
        software_version: now ? v.software : null, capacity_kwh: now ? v.full_kwh : null, capacity_pct: now ? v.capacity_pct : null,
        warranty_expires_on: warranty?.get(v.vin)?.warranty?.expires_on ?? null, warranty_expires_km: warranty?.get(v.vin)?.warranty?.expires_km ?? null, warranty_expired: warranty?.get(v.vin)?.warranty?.expired ?? null,
        battery_warranty_expires_on: warranty?.get(v.vin)?.battery_warranty?.expires_on ?? null, battery_warranty_expires_km: warranty?.get(v.vin)?.battery_warranty?.expires_km ?? null, battery_warranty_expired: warranty?.get(v.vin)?.battery_warranty?.expired ?? null,
        moving: pos.get(v.vin)?.moving ?? null, parked_location: hasLoc(req) ? pos.get(v.vin)?.location ?? null : null,
      })),
      attention: r.attention.filter((a) => now || (a.code !== 'no_data' && a.code !== 'tires')).map((a) => ({
        vin: a.vin, code: a.code, days: a.code === 'no_data' ? a.value : null,
        over_pct: a.code === 'high_consumption' ? a.value : null, loss_pct_per_day: a.code === 'idle_loss' ? a.value : null,
      })),
    };
  });

  app.get<{ Querystring: { vin?: string; days: number; period?: string } }>(`/charges/summary`, {
    config: { scope: 'history:read' },
    schema: {
      summary: 'Podsumowanie ładowań', tags: ['Statystyki'],
      description: 'Ładowania z ostatnich N dni albo z okresu kalendarzowego (parametr period): energia, koszt, średnia cena, sprawność ładowania AC i porównanie z autem spalinowym. To samo co karty na stronie Ładowania.',
      querystring: { type: 'object', properties: {
        vin: S.vinQuery, days: { type: 'integer', minimum: 1, maximum: 3650, default: 30, description: 'Okres w dniach (1–3650)' }, period: S.periodQuery,
      } },
      response: res(S.ChargeSummary),
    },
  }, async (req) => {
    const s = await chargeSummary(req.user.id, ownVin(req, req.query.vin), await periodOf(req.query));
    return {
      days: s.days, period: s.period, from: s.from, to: s.to, charges: s.charges, energy_added_kwh: s.grid_kwh, dc_kwh: s.dc_kwh,
      charging_hours: s.hours, cost_pln: s.cost_pln, avg_price_per_kwh_pln: s.avg_price_per_kwh, efficiency_pct: s.efficiency_pct,
      loss_kwh: s.loss_kwh, wh_per_km: s.wh_per_km, km_equivalent: s.km_equivalent, fuel_cost_pln: s.fuel_cost_pln, saved_pln: s.saved_pln,
    };
  });

  app.get<{ Querystring: { vin?: string; days: number; period?: string } }>(`/stats/consumption`, {
    config: { scope: 'history:read' },
    schema: {
      summary: 'Zużycie energii w okresie', tags: ['Statystyki'],
      description: 'Średnie zużycie w wybranym okresie z porównaniem do ostatnich 12 miesięcy, najoszczędniejsza i najmniej oszczędna jazda, przebieg zużycia dzień po dniu (okres do 62 dni) albo miesiąc po miesiącu oraz zużycie według prędkości i temperatury. To samo co zakładka Analiza → Zużycie.',
      querystring: { type: 'object', properties: {
        vin: S.vinQuery, days: { type: 'integer', minimum: 1, maximum: 3650, default: 30, description: 'Okres w dniach (1–3650)' }, period: S.periodQuery,
      } },
      response: res(S.Consumption),
    },
  }, async (req) => efficiencyReport(ownVin(req, req.query.vin), await periodOf(req.query)));

  app.get<{ Querystring: { vin?: string; days: number; period?: string } }>(`/drives/series`, {
    config: { scope: 'history:read' },
    schema: {
      summary: 'Jazdy w okresie (wykres)', tags: ['Statystyki'],
      description: 'Przejechane kilometry, energia i koszt jazd w wybranym okresie: dzień po dniu, gdy okres ma do 62 dni, a dla dłuższego miesiąc po miesiącu (czas polski). Koszt prądu to energia × średnia cena kWh z ładowań, obok koszt tego dystansu autem spalinowym. To samo co wykres w Analiza → Trasy.',
      querystring: { type: 'object', properties: {
        vin: S.vinQuery, days: { type: 'integer', minimum: 1, maximum: 3650, default: 30, description: 'Okres w dniach (1–3650)' }, period: S.periodQuery,
      } },
      response: res(S.DriveSeries),
    },
  }, async (req) => driveSeries(req.user.id, ownVin(req, req.query.vin), await periodOf(req.query)));

  // Sama trasa to położenie, więc bez location:read nie ma czego oddać
  app.get<{ Querystring: { vin?: string; days: number; period?: string } }>(`/drives/heatmap`, {
    config: { scope: 'location:read' },
    schema: {
      summary: 'Mapa przejazdów (heatmapa)', tags: ['Statystyki'],
      description: 'Ślady GPS wszystkich zakończonych jazd z wybranego okresu, uproszczone do narysowania na jednej mapie. Im więcej śladów w jednym miejscu, tym częściej tamtędy jeździsz. '
        + 'Dla długich okresów trasy są bardziej uproszczone (pole accuracy_m). Dokładny przebieg jednej jazdy daje /drives/{id}. To samo co mapa w Analiza → Jazdy.',
      querystring: { type: 'object', properties: {
        vin: S.vinQuery, days: { type: 'integer', minimum: 1, maximum: 3650, default: 30, description: 'Okres w dniach (1–3650)' }, period: S.periodQuery,
      } },
      response: res(S.DriveHeatmap),
    },
  }, async (req) => driveHeatmap(ownVin(req, req.query.vin), await periodOf(req.query)));

  app.get<{ Querystring: { vin?: string; days: number; period?: string } }>(`/charges/series`, {
    config: { scope: 'history:read' },
    schema: {
      summary: 'Ładowania w okresie (wykres)', tags: ['Statystyki'],
      description: 'Energia, koszt i liczba ładowań w wybranym okresie: dzień po dniu, gdy okres ma do 62 dni, a dla dłuższego miesiąc po miesiącu (czas polski). To samo co wykres na stronie Ładowania.',
      querystring: { type: 'object', properties: {
        vin: S.vinQuery, days: { type: 'integer', minimum: 1, maximum: 3650, default: 30, description: 'Okres w dniach (1–3650)' }, period: S.periodQuery,
      } },
      response: res(S.ChargeSeries),
    },
  }, async (req) => chargeSeries(ownVin(req, req.query.vin), await periodOf(req.query)));

  app.get<{ Querystring: { vin?: string; months: number } }>(`/stats/monthly`, {
    config: { scope: 'history:read' },
    schema: {
      summary: 'Zestawienie miesięczne', tags: ['Statystyki'],
      description: 'Dane miesiąc po miesiącu (czas polski), od najnowszego miesiąca.',
      querystring: { type: 'object', properties: { vin: S.vinQuery, months: { type: 'integer', minimum: 1, maximum: 120, default: 12, description: 'Ile miesięcy wstecz (1–120)' } } },
      response: res(S.list(S.Month, 'Miesiące')),
    },
  }, async (req) => {
    const rows = await monthlyStats(req.user.id, ownVin(req, req.query.vin), req.query.months);
    return {
      data: rows.map((m: Record<string, any>) => ({
        month: m.month, drives: m.drives, distance_km: Number(m.distance_km), odometer_km: n(m.odometer_km), driving_days: m.driving_days,
        driving_hours: n(m.hours), energy_kwh: n(m.energy_kwh), wh_per_km: n(m.wh_per_km), avg_speed_kmh: n(m.avg_speed_kmh),
        longest_km: n(m.longest_km), max_speed_kmh: n(m.max_speed_kmh), avg_outside_temp_c: n(m.avg_outside_temp),
        charges: m.charges, energy_added_kwh: n(m.energy_added_kwh), dc_kwh: n(m.dc_kwh), cost_pln: n(m.cost_pln),
        cost_per_100km_pln: n(m.cost_per_100km_pln), fuel_cost_pln: n(m.fuel_cost_pln), saved_pln: n(m.saved_pln),
      })),
    };
  });

  // --- Ceny paliwa (porównanie z autem spalinowym) ---
  app.get<{ Querystring: { country?: string; fuel?: FuelType; months: number } }>(`/fuel-prices`, {
    config: { scope: 'history:read' },
    schema: {
      summary: 'Ceny paliwa do porównań', tags: ['Statystyki'],
      description: 'Ustawienia porównania z autem spalinowym i średnie miesięczne ceny benzyny 95 albo diesla w kraju (Biuletyn Naftowy Komisji Europejskiej, ceny z podatkami). '
        + 'Każdy miesiąc ma własną cenę, więc koszty paliwa w jazdach i zestawieniach liczone są po cenach z tamtego miesiąca.',
      querystring: { type: 'object', properties: {
        country: { type: 'string', enum: [...FUEL_COUNTRIES], description: 'Kod kraju (domyślnie kraj z Ustawień)' },
        fuel: { type: 'string', enum: FUEL_TYPES, description: 'petrol albo diesel (domyślnie paliwo z Ustawień)' },
        months: { type: 'integer', minimum: 1, maximum: 240, default: 24, description: 'Ile miesięcy wstecz (1–240)' },
      } },
      response: res(S.FuelPrices),
    },
  }, async (req) => {
    const v = await fuelSettingsView(req.user.id);
    const rows = await listFuelPrices(req.query.country ?? v.country, req.query.fuel ?? v.fuelType, req.query.months);
    return {
      source: v.source, country: v.country, fuel_type: v.fuelType, consumption_l_per_100km: v.lPer100km, manual_price_pln_per_l: v.pricePerL,
      current_price_pln_per_l: v.current.pricePerL, current_price_month: v.current.priceMonth, data_source: v.sourceName,
      data: rows.map((r) => ({ month: r.month, price_pln_per_l: r.plnPerL, price_eur_per_l: r.eurPerL, eur_pln: r.eurPln, weeks: r.weeks })),
    };
  });

  // --- Miejsca ---
  app.get(`/places`, {
    config: { scope: 'location:read' },
    schema: { summary: 'Zapisane miejsca', tags: ['Miejsca'], description: 'Miejsca z Ustawień (np. Dom, Praca) z promieniem i ceną prądu.', response: res(S.list(S.Place, 'Miejsca')) },
  }, async (req) => ({ data: (await query('SELECT id, name, lat, lon, radius_m, price_per_kwh FROM places WHERE user_id=$1 ORDER BY name', [req.user.id])).rows }));

  // --- Dokumentacja maszynowa (dowolny klucz albo sesja w aplikacji) ---
  app.get('/openapi.json', async (req, reply) => {
    reply.header('cache-control', 'private, no-store');
    return docsFor(opts.routes, req, req.user ?? await docsReader(req));
  });
}

const baseUrl = (req: FastifyRequest) => `${req.protocol}://${req.host}`;

/** Strona /api/docs dla zalogowanych, z tych samych schematów co OpenAPI. Niezalogowani trafiają na logowanie i po nim wracają tutaj. */
export async function apiDocsRoute(app: FastifyInstance, opts: { routes: V1Route[] }) {
  app.get('/api/docs', async (req, reply) => {
    reply.header('cache-control', 'private, no-store');
    const user = await docsReader(req);
    if (!user) return reply.redirect('/?next=/api/docs', 302);
    reply.type('text/html; charset=utf-8');
    return renderDocs(await docsFor(opts.routes, req, user), baseUrl(req), LIMITS);
  });
}
