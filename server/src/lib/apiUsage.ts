import { query } from '../db.js';
import { endpointGroup, fieldGroup, GROUPS, MONTHLY_DISCOUNT_PLN, PRICE_USD } from './pricing.js';
import { usdPln, type UsdPln } from './fx.js';

/**
 * Statystyki zapytań do Tesli dla panelu administratora:
 * każde wywołanie Fleet API (i odświeżenie tokenu) oraz liczba sygnałów telemetrii z aut.
 */

export type ApiKind = 'data' | 'command' | 'wake' | 'auth' | 'partner';

const VIN_RE = /^[A-Z0-9]{17}$/i;

/** Adres bez parametrów i bez VIN-u, żeby zapytania o różne auta liczyły się razem. */
export function normalizeEndpoint(path: string): string {
  const clean = path.split('?')[0].split('#')[0];
  return clean.split('/').map((seg) => {
    let s = seg;
    try { s = decodeURIComponent(seg); } catch { /* zostaje jak jest */ }
    return VIN_RE.test(s) ? '{vin}' : seg;
  }).join('/');
}

/** Rodzaj zapytania według cennika Tesli: dane, komenda, wybudzenie auta. */
export function classify(method: string, endpoint: string, opts: { partner?: boolean } = {}): ApiKind {
  if (opts.partner) return 'partner';
  if (/\/wake_up$/.test(endpoint)) return 'wake';
  if (/\/command\//.test(endpoint)) return 'command';
  return 'data';
}

export interface ApiCallRecord {
  userId: number | null; kind: ApiKind; method: string; endpoint: string; status: number | null; durationMs: number;
}

/** Zapis jednego wywołania. Błąd zapisu nie może zepsuć samego zapytania do Tesli. */
export async function recordApiCall(r: ApiCallRecord): Promise<void> {
  try {
    await query(
      'INSERT INTO api_calls (user_id, kind, method, endpoint, status, duration_ms) VALUES ($1,$2,$3,$4,$5,$6)',
      [r.userId, r.kind, r.method.toUpperCase(), r.endpoint.slice(0, 200), r.status, Math.round(r.durationMs)]);
  } catch (e) {
    console.error('statystyki API', (e as Error).message);
  }
}

// --- Telemetria: liczniki w pamięci, zapisywane do bazy co minutę ---

/**
 * Sygnały aut bez konta w Milevie (np. auto usuniętego użytkownika, w którym nie udało się wyłączyć telemetrii)
 * liczymy razem pod tym identyfikatorem: koszt u Tesli jest widoczny, a VIN nie zostaje w bazie.
 */
export const UNOWNED_VIN = 'bez-wlasciciela';

/** Liczniki: VIN -> pole -> liczba sygnałów */
const pending = new Map<string, Map<string, number>>();

/** Jeden sygnał telemetrii z auta (jedno pole w jednym komunikacie). */
export function countSignal(vin: string, field = '?', n = 1) {
  let m = pending.get(vin);
  if (!m) pending.set(vin, (m = new Map()));
  m.set(field, (m.get(field) ?? 0) + n);
}

export async function flushSignals(now = new Date()): Promise<void> {
  if (!pending.size) return;
  const batch = [...pending.entries()];
  pending.clear();
  for (const [vin, fields] of batch) {
    const names = [...fields.keys()];
    const counts = names.map((f) => fields.get(f)!);
    const total = counts.reduce((a, b) => a + b, 0);
    try {
      await query(
        `WITH o AS (SELECT user_id FROM vehicles WHERE vin=$2 AND user_id IS NOT NULL),
         d AS (SELECT ($1::timestamptz AT TIME ZONE 'Europe/Warsaw')::date AS day, (SELECT user_id FROM o) AS user_id,
                      CASE WHEN EXISTS (SELECT 1 FROM o) THEN $2 ELSE $6 END AS vin),
         t AS (
           INSERT INTO telemetry_daily (day, vin, user_id, signals) SELECT d.day, d.vin, d.user_id, $3 FROM d
           ON CONFLICT (day, vin) DO UPDATE SET signals = telemetry_daily.signals + EXCLUDED.signals,
             user_id = COALESCE(EXCLUDED.user_id, telemetry_daily.user_id))
         INSERT INTO telemetry_fields_daily (day, vin, field, user_id, signals)
         SELECT d.day, d.vin, f.field, d.user_id, f.n FROM d, unnest($4::text[], $5::bigint[]) AS f(field, n)
         ON CONFLICT (day, vin, field) DO UPDATE SET signals = telemetry_fields_daily.signals + EXCLUDED.signals,
           user_id = COALESCE(EXCLUDED.user_id, telemetry_fields_daily.user_id)`,
        [now, vin, total, names, counts, UNOWNED_VIN]);
    } catch (e) {
      // Nie gubimy liczników: wrócą przy następnym zapisie
      for (const [f, n] of fields) countSignal(vin, f, n);
      console.error('statystyki telemetrii', (e as Error).message);
    }
  }
}

/** Stare wpisy (ponad 400 dni) usuwamy, żeby tabela nie rosła bez końca. */
export async function pruneApiCalls(days = 400) {
  await query('DELETE FROM api_calls WHERE ts < now() - make_interval(days => $1)', [days]);
  await query(`DELETE FROM telemetry_daily WHERE day < (now() AT TIME ZONE 'Europe/Warsaw')::date - $1::int`, [days]);
  await query(`DELETE FROM telemetry_fields_daily WHERE day < (now() AT TIME ZONE 'Europe/Warsaw')::date - $1::int`, [days]);
}

/**
 * Z ilu dni bieżącego miesiąca (czas polski) są dane do kosztu na liście kont:
 * dzień liczy się, gdy jest z niego zapytanie albo sygnał telemetrii dowolnego konta z listy.
 */
export async function monthDataDays(now = new Date()): Promise<{ days: number; elapsed: number }> {
  const today = now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });
  const { rows } = await query<{ days: number }>(
    `SELECT count(*)::int AS days FROM (
       SELECT (ts AT TIME ZONE 'Europe/Warsaw')::date AS day FROM api_calls
       WHERE user_id IS NOT NULL AND ts >= ($1::date::timestamp AT TIME ZONE 'Europe/Warsaw') AND ts < (($2::date + 1)::timestamp AT TIME ZONE 'Europe/Warsaw')
       UNION
       SELECT day FROM telemetry_daily WHERE user_id IS NOT NULL AND signals > 0 AND day BETWEEN $1::date AND $2::date
     ) d`, [`${today.slice(0, 7)}-01`, today]);
  return { days: rows[0].days, elapsed: Number(today.slice(8)) };
}

// --- Raport dla panelu administratora ---

export interface UsageReport {
  from: string; to: string;
  totals: { calls: number; errors: number; data: number; command: number; wake: number; auth: number; partner: number; signals: number;
    /** Szacowany koszt w dolarach według cennika Tesli */
    cost: { data: number; command: number; wake: number; signals: number; total: number } };
  days: { day: string; calls: number; errors: number; signals: number; cost: number }[];
  users: { user_id: number | null; email: string | null; name: string | null; calls: number; errors: number; data: number; command: number; wake: number; auth: number; signals: number; last_call: string | null; cost: number }[];
  endpoints: { method: string; endpoint: string; kind: ApiKind; calls: number; errors: number; avg_ms: number | null; cost: number }[];
  /** Koszt według rodzaju danych w Iskrze (telemetria + zapytania) */
  groups: { key: string; label: string; signals: number; requests: number; cost: number; fields: { field: string; signals: number; cost: number }[] }[];
  /** Bieżący miesiąc kalendarzowy: koszt do dziś i po miesięcznej zniżce Tesli */
  month: MonthBill;
  prices: typeof PRICE_USD;
  /** Kurs do przeliczenia kosztów na złote */
  fx: UsdPln;
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Okres jako daty (czas polski), od–do włącznie. Domyślnie ostatnie 30 dni. */
export function parseRange(from?: string, to?: string, today = new Date()): { from: string; to: string } {
  const iso = (d: Date) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });
  const t = to && DAY_RE.test(to) ? to : iso(today);
  let f = from && DAY_RE.test(from) ? from : iso(new Date(new Date(`${t}T12:00:00Z`).getTime() - 29 * 86_400_000));
  if (f > t) f = t;
  return { from: f, to: t };
}

const KIND_SUMS = `count(*)::int AS calls,
  count(*) FILTER (WHERE status IS NULL OR status >= 400)::int AS errors,
  count(*) FILTER (WHERE kind='data')::int AS data,
  count(*) FILTER (WHERE kind='command')::int AS command,
  count(*) FILTER (WHERE kind='wake')::int AS wake,
  count(*) FILTER (WHERE kind='auth')::int AS auth`;

/** Koszt zapytań w SQL: płatne są zapytania z kodem poniżej 500 (bez błędu sieci). */
/** Specyfikacja auta (/specs) kosztuje 0,10 USD, ale tylko za udany wynik (kod 200). */
const PRICE_CASE = `CASE WHEN kind = 'data' AND endpoint LIKE '%/specs' THEN CASE WHEN status = 200 THEN ${PRICE_USD.specs} ELSE 0 END
  WHEN status < 500 THEN CASE kind WHEN 'data' THEN ${PRICE_USD.data} WHEN 'command' THEN ${PRICE_USD.command} WHEN 'wake' THEN ${PRICE_USD.wake} ELSE 0 END ELSE 0 END`;
export const COST_SQL = `coalesce(sum(${PRICE_CASE}), 0)::float8`;
const kindCostSql = (kind: string) => `coalesce(sum(${PRICE_CASE}) FILTER (WHERE kind='${kind}'), 0)::float8`;
const billedSql = (kind: string) => `count(*) FILTER (WHERE kind='${kind}' AND status < 500)::int`;

const round = (v: number, d = 6) => Math.round(v * 10 ** d) / 10 ** d;

export interface MonthBill { month: string; cost_pln: number; discount_pln: number; discount_left_pln: number; due_pln: number }

/** Rachunek za bieżący miesiąc (czas polski) w złotych: koszt wszystkich kont, zniżka Tesli, ile z niej zostało i ile jest do zapłaty. */
export async function monthBill(now = new Date()): Promise<MonthBill> {
  const today = now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });
  const p = [`${today.slice(0, 7)}-01`, today];
  const [calls, sig, fx] = await Promise.all([
    query<{ cost: number }>(
      `SELECT ${COST_SQL} AS cost FROM api_calls
       WHERE ts >= ($1::date::timestamp AT TIME ZONE 'Europe/Warsaw') AND ts < (($2::date + 1)::timestamp AT TIME ZONE 'Europe/Warsaw')`, p),
    query<{ signals: number | null }>('SELECT sum(signals)::float8 AS signals FROM telemetry_daily WHERE day BETWEEN $1 AND $2', p),
    usdPln(),
  ]);
  const cost = round((calls.rows[0].cost + Number(sig.rows[0]?.signals ?? 0) * PRICE_USD.signal) * fx.rate, 4);
  return {
    month: today.slice(0, 7), cost_pln: cost, discount_pln: MONTHLY_DISCOUNT_PLN,
    discount_left_pln: round(Math.max(0, MONTHLY_DISCOUNT_PLN - cost), 4), due_pln: round(Math.max(0, cost - MONTHLY_DISCOUNT_PLN), 4),
  };
}

export async function usageReport(from: string, to: string, today = new Date()): Promise<UsageReport> {
  // Granice okresu w czasie polskim
  const range = `ts >= ($1::date::timestamp AT TIME ZONE 'Europe/Warsaw') AND ts < (($2::date + 1)::timestamp AT TIME ZONE 'Europe/Warsaw')`;
  const p = [from, to];
  const sig = PRICE_USD.signal;

  const [tot, sigTot, days, users, endpoints, epGroups, fields, month] = await Promise.all([
    query(`SELECT ${KIND_SUMS}, count(*) FILTER (WHERE kind='partner')::int AS partner,
             ${billedSql('data')} AS b_data, ${billedSql('command')} AS b_command, ${billedSql('wake')} AS b_wake,
             ${kindCostSql('data')} AS c_data
           FROM api_calls WHERE ${range}`, p),
    query<{ signals: string | null }>('SELECT sum(signals) AS signals FROM telemetry_daily WHERE day BETWEEN $1 AND $2', p),
    query(
      `WITH d AS (SELECT generate_series($1::date, $2::date, interval '1 day')::date AS day),
       c AS (SELECT (ts AT TIME ZONE 'Europe/Warsaw')::date AS day, count(*)::int AS calls,
                    count(*) FILTER (WHERE status IS NULL OR status >= 400)::int AS errors, ${COST_SQL} AS cost
             FROM api_calls WHERE ${range} GROUP BY 1),
       s AS (SELECT day, sum(signals)::bigint AS signals FROM telemetry_daily WHERE day BETWEEN $1 AND $2 GROUP BY 1)
       SELECT to_char(d.day, 'YYYY-MM-DD') AS day, coalesce(c.calls, 0) AS calls, coalesce(c.errors, 0) AS errors,
              coalesce(s.signals, 0)::float8 AS signals, coalesce(c.cost, 0) + coalesce(s.signals, 0) * ${sig} AS cost
       FROM d LEFT JOIN c USING (day) LEFT JOIN s USING (day) ORDER BY d.day`, p),
    query(
      `WITH c AS (SELECT user_id, ${KIND_SUMS}, ${COST_SQL} AS cost, max(ts) AS last_call FROM api_calls WHERE ${range} AND kind <> 'partner' GROUP BY user_id),
       s AS (SELECT user_id, sum(signals)::float8 AS signals FROM telemetry_daily WHERE day BETWEEN $1 AND $2 GROUP BY user_id),
       k AS (SELECT user_id FROM c UNION SELECT user_id FROM s)
       SELECT k.user_id, u.email, u.name,
              coalesce(c.calls,0) AS calls, coalesce(c.errors,0) AS errors, coalesce(c.data,0) AS data, coalesce(c.command,0) AS command,
              coalesce(c.wake,0) AS wake, coalesce(c.auth,0) AS auth, coalesce(s.signals,0) AS signals, c.last_call,
              coalesce(c.cost,0) + coalesce(s.signals,0) * ${sig} AS cost
       FROM k LEFT JOIN users u ON u.id = k.user_id
       LEFT JOIN c ON c.user_id IS NOT DISTINCT FROM k.user_id
       LEFT JOIN s ON s.user_id IS NOT DISTINCT FROM k.user_id
       ORDER BY cost DESC, calls DESC`, p),
    query(
      `SELECT method, endpoint, kind, count(*)::int AS calls,
              count(*) FILTER (WHERE status IS NULL OR status >= 400)::int AS errors,
              round(avg(duration_ms))::int AS avg_ms, ${COST_SQL} AS cost
       FROM api_calls WHERE ${range} GROUP BY 1,2,3 ORDER BY calls DESC LIMIT 30`, p),
    query<{ endpoint: string; kind: string; calls: number; cost: number }>(
      `SELECT endpoint, kind, count(*)::int AS calls, ${COST_SQL} AS cost
       FROM api_calls WHERE ${range} AND kind IN ('data','command','wake') GROUP BY 1,2`, p),
    query<{ field: string; signals: number }>(
      'SELECT field, sum(signals)::float8 AS signals FROM telemetry_fields_daily WHERE day BETWEEN $1 AND $2 GROUP BY 1', p),
    monthBill(today),
  ]);

  const t = tot.rows[0];
  const signals = Number(sigTot.rows[0]?.signals ?? 0);
  const cost = {
    data: round(t.c_data), command: round(t.b_command * PRICE_USD.command), wake: round(t.b_wake * PRICE_USD.wake),
    signals: round(signals * sig), total: 0,
  };
  cost.total = round(cost.data + cost.command + cost.wake + cost.signals);

  // Rodzaje danych: pola telemetrii i zapytania Fleet API przypisane do funkcji Iskry
  const groups = new Map(GROUPS.map((g) => [g.key, { ...g, signals: 0, requests: 0, cost: 0, fields: [] as { field: string; signals: number; cost: number }[] }]));
  let fieldSignals = 0;
  for (const f of fields.rows) {
    const g = groups.get(fieldGroup(f.field))!;
    g.signals += f.signals; g.cost += f.signals * sig; fieldSignals += f.signals;
    g.fields.push({ field: f.field, signals: f.signals, cost: round(f.signals * sig) });
  }
  // Sygnały policzone przed podziałem na pola (pierwsze minuty po wdrożeniu 0.16.0)
  const unassigned = signals - fieldSignals;
  if (unassigned > 0) { const g = groups.get('other')!; g.signals += unassigned; g.cost += unassigned * sig; }
  for (const e of epGroups.rows) {
    const g = groups.get(endpointGroup(e.kind, e.endpoint))!;
    g.requests += e.calls; g.cost += e.cost;
  }
  const groupList = [...groups.values()]
    .filter((g) => g.signals || g.requests)
    .map((g) => ({ ...g, cost: round(g.cost), fields: g.fields.sort((a, b) => b.signals - a.signals) }))
    .sort((a, b) => b.cost - a.cost);

  const fx = await usdPln();

  return {
    from, to,
    totals: { calls: t.calls, errors: t.errors, data: t.data, command: t.command, wake: t.wake, auth: t.auth, partner: t.partner, signals, cost },
    days: days.rows.map((d) => ({ ...d, cost: round(d.cost) })) as UsageReport['days'],
    users: users.rows.map((u) => ({ ...u, cost: round(u.cost) })) as UsageReport['users'],
    endpoints: endpoints.rows.map((e) => ({ ...e, cost: round(e.cost) })) as UsageReport['endpoints'],
    groups: groupList,
    month,
    prices: PRICE_USD,
    fx,
  };
}
