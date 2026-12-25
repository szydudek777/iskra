import { query } from '../db.js';
import { HttpError, userVins } from './access.js';
import { plnRate } from './fx.js';
import type { Range } from './period.js';
import { RateLimiter } from './rateLimit.js';
import { CHARGING_SCOPE, fleet, FleetError, tokenScopes } from './tesla.js';

/**
 * Historia Superchargerów z konta Tesli: prawdziwe kwoty zamiast szacunku i faktury PDF.
 *
 * Tesla udostępnia ją z zakresem vehicle_charging_cmds, który pozwala też sterować ładowaniem. Dlatego prosimy
 * o niego osobno, tylko użytkowników, którzy chcą tej funkcji. Mileva wywołuje wyłącznie odczyt (GET).
 * Faktur nie zapisujemy u siebie: PDF pobieramy z Tesli w chwili kliknięcia.
 */

const HISTORY = '/api/1/dx/charging/history';
const INVOICE = '/api/1/dx/charging/invoice/';
const PAGE_SIZE = 50;
const MAX_PAGES = 40;

export interface Invoice { id: string; file_name: string | null }
export interface ParsedSession {
  vin: string; sessionId: string; startedAt: Date; endedAt: Date | null; site: string | null; country: string | null; currency: string | null;
  energyKwh: number | null; chargingCost: number | null; otherCost: number | null; totalCost: number | null;
  fees: Record<string, unknown>[]; invoices: Invoice[];
}

const numOf = (v: unknown) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const strOf = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const dateOf = (v: unknown) => {
  const d = typeof v === 'string' ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};
const round2 = (v: number) => Math.round(v * 100) / 100;

/** Jedna sesja z odpowiedzi Tesli; null, gdy brakuje VIN-u, numeru albo daty. */
export function parseSession(raw: Record<string, any>): ParsedSession | null {
  const vin = strOf(raw?.vin), startedAt = dateOf(raw?.chargeStartDateTime);
  const sessionId = raw?.sessionId ?? raw?.chargeSessionId;
  if (!vin || !startedAt || sessionId === null || sessionId === undefined || sessionId === '') return null;

  const all: Record<string, any>[] = Array.isArray(raw.fees) ? raw.fees.filter((f: unknown) => f && typeof f === 'object') : [];
  const currency = strOf(all.find((f) => strOf(f.currencyCode))?.currencyCode);
  // Kwoty w różnych walutach nie sumują się; w praktyce jedna sesja ma jedną walutę
  const fees = all.filter((f) => !strOf(f.currencyCode) || f.currencyCode === currency);
  let energy: number | null = null, charging: number | null = null, other: number | null = null;
  for (const f of fees) {
    const isCharging = String(f.feeType ?? '').toUpperCase() === 'CHARGING';
    const due = numOf(f.totalDue);
    if (due !== null) { if (isCharging) charging = (charging ?? 0) + due; else other = (other ?? 0) + due; }
    if (isCharging && String(f.uom ?? '').toLowerCase() === 'kwh') {
      const parts = [f.usageBase, f.usageTier1, f.usageTier2, f.usageTier3, f.usageTier4].map(numOf).filter((v) => v !== null);
      if (parts.length) energy = (energy ?? 0) + parts.reduce((a, b) => a + b, 0);
    }
  }
  return {
    vin, sessionId: String(sessionId), startedAt, endedAt: dateOf(raw.chargeStopDateTime), site: strOf(raw.siteLocationName), country: strOf(raw.countryCode), currency,
    energyKwh: energy, chargingCost: charging === null ? null : round2(charging), otherCost: other === null ? null : round2(other),
    totalCost: charging === null && other === null ? null : round2((charging ?? 0) + (other ?? 0)),
    fees: all,
    invoices: (Array.isArray(raw.invoices) ? raw.invoices : [])
      .filter((i: any) => strOf(i?.contentId)).map((i: any) => ({ id: i.contentId, file_name: strOf(i.fileName) })),
  };
}

/** Lista sesji z odpowiedzi; błąd, gdy Tesla zmieni format (lepszy czytelny błąd niż cicho pusta historia). */
function pageOf(body: any): { rows: Record<string, any>[]; total: number | null } {
  const b = body?.data ? body : body?.response ?? body;
  const rows = Array.isArray(b?.data) ? b.data : Array.isArray(b) ? b : null;
  if (!rows) throw new Error('Historia Superchargerów: nieznany format odpowiedzi Tesli');
  return { rows, total: numOf(b.totalResults) };
}

async function saveSession(s: ParsedSession, withSite: boolean): Promise<boolean> {
  const r = await query<{ inserted: boolean }>(
    `INSERT INTO supercharger_sessions (vin, session_id, started_at, ended_at, site, country, currency, energy_kwh, charging_cost, other_cost,
       total_cost, fees, invoices)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
     ON CONFLICT (vin, session_id) DO UPDATE SET started_at=EXCLUDED.started_at, ended_at=EXCLUDED.ended_at, site=EXCLUDED.site,
       country=EXCLUDED.country, currency=EXCLUDED.currency, energy_kwh=EXCLUDED.energy_kwh, charging_cost=EXCLUDED.charging_cost,
       other_cost=EXCLUDED.other_cost, total_cost=EXCLUDED.total_cost,
       cost_pln=round((EXCLUDED.total_cost*supercharger_sessions.pln_rate)::numeric, 2),
       fees=EXCLUDED.fees, invoices=EXCLUDED.invoices, updated_at=now()
     RETURNING (xmax = 0) AS inserted`,
    [s.vin, s.sessionId, s.startedAt, s.endedAt, withSite ? s.site : null, s.country, s.currency, s.energyKwh, s.chargingCost, s.otherCost,
      s.totalCost, JSON.stringify(s.fees), JSON.stringify(s.invoices)]);
  return r.rows[0].inserted;
}

/** Przelicza rachunki na złote. Gdy NBP nie odpowiada, brakujące kwoty uzupełni następne pobranie. */
async function fillPln(vins: string[]) {
  await query(`UPDATE supercharger_sessions SET pln_rate=1, cost_pln=total_cost WHERE vin = ANY($1::text[]) AND currency='PLN' AND cost_pln IS DISTINCT FROM total_cost`, [vins]);
  const rows = (await query<{ id: number; currency: string; started_at: Date }>(
    `SELECT id, currency, started_at FROM supercharger_sessions WHERE vin = ANY($1::text[]) AND total_cost IS NOT NULL AND cost_pln IS NULL
       AND currency IS NOT NULL ORDER BY started_at DESC`, [vins])).rows;
  let failed = 0;
  for (const r of rows) {
    const rate = await plnRate(r.currency, r.started_at);
    if (rate === null) { if (++failed >= 3) return; continue; }
    failed = 0;
    await query('UPDATE supercharger_sessions SET pln_rate=$2::float8, cost_pln=round((total_cost*$2::float8)::numeric, 2) WHERE id=$1', [r.id, rate]);
  }
}

/**
 * Łączy sesje Tesli z ładowaniami zapisanymi przez Milevę: to samo auto i nakładający się czas (z zapasem 10 minut).
 * Gdy pasuje kilka ładowań, wygrywa to z najbliższym początkiem.
 */
async function matchCharges(vins: string[]) {
  await query(
    `UPDATE supercharger_sessions s SET charge_id = m.charge_id FROM (
       SELECT DISTINCT ON (x.id) x.id, c.id AS charge_id
       FROM supercharger_sessions x JOIN charges c ON c.vin = x.vin AND c.ended_at IS NOT NULL AND c.fast_charger IS NOT FALSE
         AND c.started_at < coalesce(x.ended_at, x.started_at) + interval '10 minutes'
         AND c.ended_at > x.started_at - interval '10 minutes'
       WHERE x.charge_id IS NULL AND x.vin = ANY($1::text[])
       ORDER BY x.id, abs(EXTRACT(EPOCH FROM (c.started_at - x.started_at)))) m
     WHERE s.id = m.id`, [vins]);
}

/** Wpisuje kwoty z Tesli do ładowań. Koszt wpisany ręcznie zostaje bez zmian. */
export async function applyTeslaCosts(where: { vins: string[] } | { chargeId: number }) {
  const [cond, param] = 'vins' in where ? ['c.vin = ANY($1::text[])', where.vins] : ['c.id = $1', where.chargeId];
  await query(
    `UPDATE charges c SET cost_pln = t.cost FROM (
       SELECT charge_id, sum(cost_pln) AS cost FROM supercharger_sessions WHERE charge_id IS NOT NULL
       GROUP BY charge_id HAVING bool_and(cost_pln IS NOT NULL)) t
     WHERE c.id = t.charge_id AND NOT c.cost_manual AND ${cond}`, [param]);
}

/** Skąd jest koszt ładowania: wpisany ręcznie, z rachunku Tesli albo szacunek z ceny za kWh (fragment SQL, alias c = charges). */
export const COST_SOURCE_SQL = `CASE WHEN c.cost_manual THEN 'manual' WHEN c.cost_pln IS NULL THEN NULL
  WHEN EXISTS (SELECT 1 FROM supercharger_sessions sc WHERE sc.charge_id = c.id) AND NOT EXISTS
    (SELECT 1 FROM supercharger_sessions sc WHERE sc.charge_id = c.id AND sc.cost_pln IS NULL) THEN 'tesla' ELSE 'estimate' END`;

const running = new Map<number, Promise<void>>();

/**
 * Pobiera historię z Tesli. Pierwszy raz całą, potem tylko najnowsze strony (do pierwszej już znanej sesji).
 * Tesla nie opisuje kolejności ani dozwolonych wartości sortBy (chargeStartDateTime odrzuca), więc o nic nie prosimy,
 * a gdy sesje nie idą od najnowszej, czytamy wszystkie strony.
 */
export function syncSuperchargers(userId: number): Promise<void> {
  let p = running.get(userId);
  if (!p) {
    p = doSync(userId).finally(() => running.delete(userId));
    running.set(userId, p);
  }
  return p;
}

async function doSync(userId: number) {
  const acc = (await query<{ charging_synced_at: Date | null; location_consent: boolean | null }>(
    'SELECT a.charging_synced_at, u.location_consent FROM tesla_accounts a JOIN users u ON u.id = a.user_id WHERE a.user_id=$1 AND a.charging_consent_at IS NOT NULL AND NOT u.paused', [userId])).rows[0];
  if (!acc) return;
  const vins = await userVins(userId);
  const own = new Set(vins);
  const first = acc.charging_synced_at === null;
  try {
    const seen = new Set<string>();
    let received = 0, newestFirst = true, last = Infinity;
    for (let pageNo = 1; pageNo <= MAX_PAGES; pageNo++) {
      const q = new URLSearchParams({ pageNo: String(pageNo), pageSize: String(PAGE_SIZE) });
      const { rows, total } = pageOf(await fleet(`${HISTORY}?${q}`, { userId }));
      received += rows.length;
      let fresh = 0, anyKnown = false;
      for (const raw of rows) {
        const s = parseSession(raw);
        if (!s) continue;
        const key = `${s.vin}|${s.sessionId}`;
        if (seen.has(key)) continue;
        seen.add(key); fresh++;
        if (s.startedAt.getTime() > last) newestFirst = false;
        last = s.startedAt.getTime();
        // Konto może mieć auta, których nie ma w Milevie (albo należą tu do innej osoby)
        if (own.has(s.vin) && !(await saveSession(s, acc.location_consent === true))) anyKnown = true;
      }
      if (!fresh || (total !== null ? received >= total : rows.length < PAGE_SIZE) || (!first && newestFirst && anyKnown)) break;
    }
    await fillPln(vins);
    await matchCharges(vins);
    await applyTeslaCosts({ vins });
    await query('UPDATE tesla_accounts SET charging_checked_at=now(), charging_synced_at=now(), charging_error=NULL WHERE user_id=$1', [userId]);
  } catch (e) {
    const denied = e instanceof FleetError && (e.status === 401 || e.status === 403);
    // Konto firmowe: Tesla nie prowadzi dla niego tej historii, więc nie ponawiamy zapytań
    const business = e instanceof FleetError && e.status === 404 && /federation id/i.test(e.message);
    await query('UPDATE tesla_accounts SET charging_checked_at=now(), charging_error=$2 WHERE user_id=$1', [userId, denied ? 'scope' : business ? 'business' : 'tesla']);
    throw e;
  }
}

/** Czy użytkownik dał Milevie dostęp do historii ładowań i kiedy była ostatnio pobrana. */
export async function superchargerAccess(userId: number) {
  const r = (await query<{ access_token: string; charging_synced_at: Date | null; charging_error: string | null; charging_consent_at: Date | null }>(
    'SELECT access_token, charging_synced_at, charging_error, charging_consent_at FROM tesla_accounts WHERE user_id=$1', [userId])).rows[0];
  // Token bez czytelnej listy zakresów: rozstrzyga odpowiedź Tesli (charging_error)
  const scopes = r ? tokenScopes(r.access_token) : null;
  const granted = !!r && r.charging_consent_at !== null && r.charging_error !== 'scope' && (scopes ? scopes.includes(CHARGING_SCOPE) : r.charging_synced_at !== null);
  return {
    teslaConnected: !!r, granted, syncing: running.has(userId),
    lastSyncAt: r?.charging_synced_at ?? null, error: granted ? r!.charging_error : null,
  };
}

const SESSION_COLS = `id, vin, started_at, ended_at, site, country, currency, energy_kwh, charging_cost, other_cost, total_cost, pln_rate, cost_pln, invoices, charge_id`;

export interface SessionRow {
  id: number; vin: string; started_at: Date; ended_at: Date | null; site: string | null; country: string | null; currency: string | null;
  energy_kwh: number | null; charging_cost: number | null; other_cost: number | null; total_cost: number | null; pln_rate: number | null; cost_pln: number | null;
  invoices: Invoice[]; charge_id: number | null; price_per_kwh: number | null;
}
const toRow = (r: any): SessionRow => ({
  ...r, id: Number(r.id), charge_id: r.charge_id === null ? null : Number(r.charge_id),
  price_per_kwh: r.energy_kwh > 0 && r.charging_cost !== null ? r.charging_cost / r.energy_kwh : null,
});

/** Sesje z okresu od najnowszej, z sumami. */
export async function listSuperchargers(vins: string[], range: Range) {
  const rows = (await query(
    `SELECT ${SESSION_COLS} FROM supercharger_sessions WHERE vin = ANY($1::text[]) AND started_at >= $2 AND started_at < $3
     ORDER BY started_at DESC, id DESC`, [vins, range.from, range.to])).rows.map(toRow);
  const sum = (f: (r: SessionRow) => number | null) => rows.reduce((a, r) => a + (f(r) ?? 0), 0);
  return {
    period: range.period, from: range.from, to: range.to,
    sessions: rows.length, energy_kwh: sum((r) => r.energy_kwh), cost_pln: round2(sum((r) => r.cost_pln)),
    other_cost_pln: round2(sum((r) => (r.other_cost !== null && r.pln_rate !== null ? r.other_cost * r.pln_rate : null))),
    data: rows,
  };
}

/** Sesje Tesli połączone z jednym ładowaniem. */
export const sessionsOfCharge = async (chargeId: number) =>
  (await query(`SELECT ${SESSION_COLS} FROM supercharger_sessions WHERE charge_id=$1 ORDER BY started_at`, [chargeId])).rows.map(toRow);

// Każdy PDF to płatne zapytanie do Tesli, więc pilnujemy, żeby skrypt nie pobierał ich w pętli
const invoiceLimit = new RateLimiter(40, 3600_000);

/** Faktura PDF prosto z Tesli. Tylko dla sesji własnego auta i faktury, która do niej należy. */
export async function superchargerInvoice(userId: number, vins: string[], id: number, invoiceId: string): Promise<{ pdf: Buffer; fileName: string }> {
  const s = (await query<{ started_at: Date; invoices: Invoice[] }>(
    'SELECT started_at, invoices FROM supercharger_sessions WHERE id=$1 AND vin = ANY($2::text[])', [id, vins])).rows[0];
  const inv = s?.invoices.find((i) => i.id === invoiceId);
  if (!inv) throw new HttpError(404, 'Nie ma takiej faktury');
  if (!invoiceLimit.hit(String(userId)).ok) throw new HttpError(429, 'Za dużo pobranych faktur w ciągu godziny. Spróbuj później');
  let pdf: Buffer;
  try {
    pdf = await fleet<Buffer>(INVOICE + encodeURIComponent(inv.id), { userId, binary: true });
  } catch (e) {
    console.warn('faktura z Tesli', (e as Error).message.slice(0, 300));
    throw new HttpError(502, 'Tesla nie wydała tej faktury. Znajdziesz ją w aplikacji Tesla, w historii ładowań');
  }
  if (pdf.subarray(0, 5).toString('latin1') !== '%PDF-') throw new HttpError(502, 'Tesla nie wydała tej faktury. Znajdziesz ją w aplikacji Tesla, w historii ładowań');
  const base = (inv.file_name ?? '').replace(/\.pdf$/i, '').replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80);
  return { pdf, fileName: `${base || `tesla-${s.started_at.toISOString().slice(0, 10)}`}.pdf` };
}

/**
 * Konta, dla których warto teraz zapytać Teslę (każde zapytanie kosztuje): godzinę po szybkim ładowaniu,
 * potem raz na dobę przez 5 dni, dopóki brakuje sesji albo faktury, i kontrolnie raz w tygodniu.
 */
export async function dueUsers(): Promise<number[]> {
  const rows = (await query<{ user_id: number; access_token: string }>(
    `SELECT a.user_id, a.access_token FROM tesla_accounts a JOIN users u ON u.id = a.user_id
     WHERE NOT u.paused AND a.charging_consent_at IS NOT NULL AND coalesce(a.charging_error, '') NOT IN ('scope', 'business') AND (
       a.charging_checked_at IS NULL OR a.charging_checked_at < now() - interval '7 days'
       OR (a.charging_error = 'tesla' AND a.charging_checked_at < now() - interval '6 hours')
       OR EXISTS (SELECT 1 FROM charges c JOIN vehicles v USING (vin) WHERE v.user_id = a.user_id AND c.fast_charger
            AND c.ended_at BETWEEN now() - interval '5 days' AND now() - interval '1 hour'
            AND (c.ended_at > a.charging_checked_at - interval '1 hour' OR a.charging_checked_at < now() - interval '20 hours')
            AND NOT EXISTS (SELECT 1 FROM supercharger_sessions s WHERE s.charge_id = c.id))
       OR (a.charging_checked_at < now() - interval '20 hours' AND EXISTS (
            SELECT 1 FROM supercharger_sessions s JOIN vehicles v USING (vin) WHERE v.user_id = a.user_id
            AND s.started_at > now() - interval '5 days' AND (s.total_cost IS NULL OR (s.total_cost > 0 AND s.invoices = '[]'::jsonb)))))`)).rows;
  return rows.filter((r) => tokenScopes(r.access_token)?.includes(CHARGING_SCOPE)).map((r) => r.user_id);
}

/** Sprawdza co pół godziny, czy są nowe ładowania do rozliczenia. */
export function startSuperchargerSync(): () => void {
  const run = async () => {
    for (const id of await dueUsers()) {
      await syncSuperchargers(id).catch((e) => console.warn('historia Superchargerów', id, (e as Error).message.slice(0, 300)));
    }
  };
  const tick = () => { run().catch((e) => console.error('historia Superchargerów', e)); };
  const first = setTimeout(tick, 60_000);
  const timer = setInterval(tick, 30 * 60_000);
  first.unref(); timer.unref();
  return () => { clearTimeout(first); clearInterval(timer); };
}
