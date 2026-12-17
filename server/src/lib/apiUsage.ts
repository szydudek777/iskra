import { query } from '../db.js';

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

const pending = new Map<string, number>();

/** Jeden sygnał telemetrii z auta (jedno pole w jednym komunikacie). */
export function countSignal(vin: string, n = 1) {
  pending.set(vin, (pending.get(vin) ?? 0) + n);
}

export async function flushSignals(now = new Date()): Promise<void> {
  if (!pending.size) return;
  const batch = [...pending.entries()];
  pending.clear();
  for (const [vin, n] of batch) {
    try {
      await query(
        `INSERT INTO telemetry_daily (day, vin, user_id, signals)
         VALUES (($1::timestamptz AT TIME ZONE 'Europe/Warsaw')::date, $2, (SELECT user_id FROM vehicles WHERE vin=$2), $3)
         ON CONFLICT (day, vin) DO UPDATE SET signals = telemetry_daily.signals + EXCLUDED.signals,
           user_id = COALESCE(EXCLUDED.user_id, telemetry_daily.user_id)`,
        [now, vin, n]);
    } catch (e) {
      // Nie gubimy licznika: wróci przy następnym zapisie
      countSignal(vin, n);
      console.error('statystyki telemetrii', (e as Error).message);
    }
  }
}

/** Stare wpisy (ponad 400 dni) usuwamy, żeby tabela nie rosła bez końca. */
export async function pruneApiCalls(days = 400) {
  await query('DELETE FROM api_calls WHERE ts < now() - make_interval(days => $1)', [days]);
  await query(`DELETE FROM telemetry_daily WHERE day < (now() AT TIME ZONE 'Europe/Warsaw')::date - $1::int`, [days]);
}

// --- Raport dla panelu administratora ---

export interface UsageReport {
  from: string; to: string;
  totals: { calls: number; errors: number; data: number; command: number; wake: number; auth: number; partner: number; signals: number };
  days: { day: string; calls: number; errors: number; signals: number }[];
  users: { user_id: number | null; email: string | null; name: string | null; calls: number; errors: number; data: number; command: number; wake: number; auth: number; signals: number; last_call: string | null }[];
  endpoints: { method: string; endpoint: string; kind: ApiKind; calls: number; errors: number; avg_ms: number | null }[];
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

export async function usageReport(from: string, to: string): Promise<UsageReport> {
  // Granice okresu w czasie polskim
  const range = `ts >= ($1::date::timestamp AT TIME ZONE 'Europe/Warsaw') AND ts < (($2::date + 1)::timestamp AT TIME ZONE 'Europe/Warsaw')`;
  const p = [from, to];

  const [tot, sig, days, users, endpoints] = await Promise.all([
    query(`SELECT ${KIND_SUMS}, count(*) FILTER (WHERE kind='partner')::int AS partner FROM api_calls WHERE ${range}`, p),
    query<{ signals: string | null }>('SELECT sum(signals) AS signals FROM telemetry_daily WHERE day BETWEEN $1 AND $2', p),
    query(
      `WITH d AS (SELECT generate_series($1::date, $2::date, interval '1 day')::date AS day),
       c AS (SELECT (ts AT TIME ZONE 'Europe/Warsaw')::date AS day, count(*)::int AS calls,
                    count(*) FILTER (WHERE status IS NULL OR status >= 400)::int AS errors
             FROM api_calls WHERE ${range} GROUP BY 1),
       s AS (SELECT day, sum(signals)::bigint AS signals FROM telemetry_daily WHERE day BETWEEN $1 AND $2 GROUP BY 1)
       SELECT to_char(d.day, 'YYYY-MM-DD') AS day, coalesce(c.calls, 0) AS calls, coalesce(c.errors, 0) AS errors, coalesce(s.signals, 0)::float8 AS signals
       FROM d LEFT JOIN c USING (day) LEFT JOIN s USING (day) ORDER BY d.day`, p),
    query(
      `WITH c AS (SELECT user_id, ${KIND_SUMS}, max(ts) AS last_call FROM api_calls WHERE ${range} AND kind <> 'partner' GROUP BY user_id),
       s AS (SELECT user_id, sum(signals)::float8 AS signals FROM telemetry_daily WHERE day BETWEEN $1 AND $2 GROUP BY user_id),
       k AS (SELECT user_id FROM c UNION SELECT user_id FROM s)
       SELECT k.user_id, u.email, u.name,
              coalesce(c.calls,0) AS calls, coalesce(c.errors,0) AS errors, coalesce(c.data,0) AS data, coalesce(c.command,0) AS command,
              coalesce(c.wake,0) AS wake, coalesce(c.auth,0) AS auth, coalesce(s.signals,0) AS signals, c.last_call
       FROM k LEFT JOIN users u ON u.id = k.user_id
       LEFT JOIN c ON c.user_id IS NOT DISTINCT FROM k.user_id
       LEFT JOIN s ON s.user_id IS NOT DISTINCT FROM k.user_id
       ORDER BY calls DESC, signals DESC`, p),
    query(
      `SELECT method, endpoint, kind, count(*)::int AS calls,
              count(*) FILTER (WHERE status IS NULL OR status >= 400)::int AS errors,
              round(avg(duration_ms))::int AS avg_ms
       FROM api_calls WHERE ${range} GROUP BY 1,2,3 ORDER BY calls DESC LIMIT 30`, p),
  ]);

  return {
    from, to,
    totals: { ...(tot.rows[0] as UsageReport['totals']), signals: Number(sig.rows[0]?.signals ?? 0) },
    days: days.rows as UsageReport['days'],
    users: users.rows as UsageReport['users'],
    endpoints: endpoints.rows as UsageReport['endpoints'],
  };
}
