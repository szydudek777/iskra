import { config } from '../config.js';
import { query } from '../db.js';
import { userVins } from './access.js';
import { getQuote, salesOpen } from './subscription.js';
import { mailConfigured, trialMail, trySendMail, type MailLang } from './mail.js';
import { getSetting, setSetting } from './settings.js';
import { configureTelemetry, removeTelemetry } from './telemetryConfig.js';
import { hasTeslaAccount } from './tesla.js';

/**
 * Okres próbny: 14 dni od pierwszego połączenia konta Tesli. Dotyczy kont bez `trial_exempt`, poza administratorami.
 * Dni liczymy w czasie polskim; ostatni dzień (trial_last_day) jest jeszcze w całości próbny.
 */
export const TRIAL_DAYS = 14;

/** Co po okresie próbnym: pause = historia zostaje, a nowych danych nie zbieramy; free = nic się nie zmienia. */
export interface TrialSettings { afterEnd: 'pause' | 'free' }
export const getTrialSettings = () => getSetting<TrialSettings>('trial', { afterEnd: 'pause' });
export const setTrialSettings = (s: TrialSettings) => setSetting('trial', s);

/** Dzisiejsza data w Polsce (fragment SQL, $1 = chwila) */
const TODAY = `($1::timestamptz AT TIME ZONE 'Europe/Warsaw')::date`;
const ON_TRIAL = 'NOT u.trial_exempt AND NOT u.is_admin';

export interface Trial {
  /** none = konto bez limitu, waiting = ruszy po połączeniu Tesli */
  status: 'none' | 'waiting' | 'active' | 'ended';
  lastDay: string | null;
  /** 0 = dziś jest ostatni dzień; null, gdy okres nie ruszył albo minął */
  daysLeft: number | null;
  /** Czy zbieranie nowych danych jest wstrzymane */
  paused: boolean;
}

export async function getTrial(userId: number, now = new Date()): Promise<Trial> {
  const r = (await query<{ on_trial: boolean; last_day: string | null; days: number | null; paused: boolean }>(
    `SELECT ${ON_TRIAL} AS on_trial, u.trial_last_day::text AS last_day, u.trial_last_day - ${TODAY} AS days, u.paused FROM users u WHERE id=$2`, [now, userId])).rows[0];
  if (!r?.on_trial) return { status: 'none', lastDay: null, daysLeft: null, paused: !!r?.paused };
  if (r.days === null) return { status: 'waiting', lastDay: null, daysLeft: null, paused: r.paused };
  return { status: r.days < 0 ? 'ended' : 'active', lastDay: r.last_day, daysLeft: r.days < 0 ? null : r.days, paused: r.paused };
}

/** Start okresu próbnego przy pierwszym połączeniu Tesli. Ponowne połączenie niczego nie zmienia. */
export async function startTrial(userId: number, now = new Date()) {
  await query(`UPDATE users u SET trial_last_day = ${TODAY} + ${TRIAL_DAYS} WHERE id=$2 AND trial_last_day IS NULL AND ${ON_TRIAL}`, [now, userId]);
}

/** Administrator: przedłuża okres o podaną liczbę dni (po zakończonym licząc od dziś). false = okres jeszcze nie ruszył. */
export async function extendTrial(userId: number, days: number, now = new Date()): Promise<boolean> {
  return !!(await query(
    `UPDATE users SET trial_last_day = greatest(trial_last_day, ${TODAY}) + $3::int WHERE id=$2 AND trial_last_day IS NOT NULL AND NOT trial_exempt`, [now, userId, days])).rowCount;
}

/** Administrator: konto bez limitu albo z powrotem na okresie próbnym (14 dni od teraz, jeśli Tesla jest połączona). */
export async function setExempt(userId: number, exempt: boolean, now = new Date()) {
  await query('UPDATE users SET trial_exempt=$2, trial_last_day=NULL WHERE id=$1 AND trial_exempt <> $2', [userId, exempt]);
  if (!exempt && (await hasTeslaAccount(userId))) await startTrial(userId, now);
}

/** Zaznacza konta do wstrzymania i do wznowienia. Od tej chwili ingest i zapytania do Tesli działają już według nowego stanu. */
export async function markPauses(now = new Date()): Promise<number> {
  const { afterEnd } = await getTrialSettings();
  // Konto działa dalej, dopóki trwa okres próbny, opłacony (paid_until) albo zapas na dojście przelewu (grace_until, zob. subscription.ts)
  const want = `($2 AND ${ON_TRIAL} AND coalesce(u.trial_last_day < ${TODAY}, false) AND coalesce(greatest(u.paid_until, u.grace_until) < ${TODAY}, true))`;
  return (await query(`UPDATE users u SET paused = ${want}, pause_changed_at = $1, pause_pending = true WHERE u.paused <> ${want}`,
    [now, afterEnd === 'pause'])).rowCount ?? 0;
}

let applying = false;

/** Wyłącza albo włącza telemetrię w autach kont zaznaczonych przez markPauses. Nieudane próby wracają co godzinę przez 3 dni. */
export async function applyPauses(): Promise<void> {
  if (applying) return;
  applying = true;
  try {
    const rows = (await query<{ id: number; paused: boolean; paused_vins: string[] }>(
      `SELECT id, paused, paused_vins FROM users WHERE pause_pending AND pause_changed_at > now() - interval '3 days'`)).rows;
    for (const u of rows) {
      try {
        let done = true;
        if (await hasTeslaAccount(u.id)) {
          if (u.paused) {
            // Po wznowieniu włączymy telemetrię tylko tam, skąd dane rzeczywiście przychodziły
            const active = (await query<{ vin: string }>(
              `SELECT vin FROM vehicles JOIN vehicle_state s USING (vin) WHERE user_id=$1 AND sold_at IS NULL AND missing_since IS NULL AND s.state ? '_updatedAt'`, [u.id])).rows.map((r) => r.vin);
            await query('UPDATE users SET paused_vins=$2 WHERE id=$1', [u.id, active]);
            await query('UPDATE vehicle_state s SET online=false FROM vehicles v WHERE v.vin = s.vin AND v.user_id=$1', [u.id]);
            done = (await removeTelemetry(u.id, await userVins(u.id))).failed === 0;
          } else {
            const own = (await query<{ vin: string }>('SELECT vin FROM vehicles WHERE user_id=$1 AND sold_at IS NULL AND missing_since IS NULL', [u.id])).rows.map((r) => r.vin);
            const back = u.paused_vins.filter((v) => own.includes(v));
            if (back.length) await configureTelemetry(u.id, back);
          }
        }
        // Warunek na paused: w trakcie wywołań Tesli administrator mógł zmienić stan konta
        if (done) await query(`UPDATE users SET pause_pending=false, paused_vins = CASE WHEN paused THEN paused_vins ELSE '{}' END WHERE id=$1 AND paused=$2`, [u.id, u.paused]);
      } catch (e) { console.error('okres próbny: telemetria', u.id, (e as Error).message); }
    }
  } finally { applying = false; }
}

/** Po zmianie w panelu administratora: stan kont od razu, telemetria w autach w tle. */
export async function refreshPauses() {
  await markPauses();
  applyPauses().catch((e) => console.error('okres próbny', e));
}

/** Przypomnienia: 3 dni i 1 dzień przed ostatnim dniem, wysyłane między 9 a 20 czasu polskiego. Zwraca liczbę wysłanych. */
export async function sendTrialMails(now = new Date()): Promise<number> {
  const hour = Number(now.toLocaleString('en-GB', { timeZone: 'Europe/Warsaw', hour: '2-digit', hourCycle: 'h23' }));
  if (!mailConfigured() || hour < 9 || hour >= 20) return 0;
  const { afterEnd } = await getTrialSettings();
  const sales = await salesOpen();
  let sent = 0;
  // Dwa dni przed końcem nadrabiamy pierwsze przypomnienie, gdyby poprzedniego dnia serwer lub poczta nie działały
  for (const [col, from, to] of [['trial_mail3_for', 2, 3], ['trial_mail1_for', 1, 1]] as const) {
    const rows = (await query<{ id: number; email: string; lang: MailLang | null; last_day: string; days: number }>(
      `SELECT u.id, u.email, u.lang, u.trial_last_day::text AS last_day, u.trial_last_day - ${TODAY} AS days FROM users u
       WHERE ${ON_TRIAL} AND NOT u.disabled AND u.email LIKE '%@%' AND u.trial_last_day - ${TODAY} BETWEEN $2 AND $3 AND u.${col} IS DISTINCT FROM u.trial_last_day
         AND coalesce(u.paid_until <= u.trial_last_day, true)`,
      [now, from, to])).rows;
    for (const u of rows) {
      const price = sales ? (await getQuote(u.id, now)).amountGrosz || null : null;
      if (!(await trySendMail(u.email, trialMail(u.lang === 'en' ? 'en' : 'pl', u.days, u.last_day, afterEnd, config.publicUrl, price)))) continue;
      await query(`UPDATE users SET ${col}=$2 WHERE id=$1`, [u.id, u.last_day]);
      sent++;
    }
  }
  return sent;
}

/** Co godzinę: wstrzymanie i wznowienie kont oraz przypomnienia; also = dodatkowe zadania (abonament). */
export function startTrialJobs(also: () => Promise<unknown> = async () => undefined) {
  let busy = false;
  const run = async () => {
    if (busy) return;
    busy = true;
    try {
      await markPauses();
      await applyPauses();
      await sendTrialMails();
      await also();
    } catch (e) { console.error('okres próbny', e); } finally { busy = false; }
  };
  const first = setTimeout(run, 60_000);
  const timer = setInterval(run, 3600_000);
  return () => { clearTimeout(first); clearInterval(timer); };
}
