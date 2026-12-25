import { config } from '../config.js';
import { query } from '../db.js';
import { alertMail, mailConfigured, trySendMail, type MailLang } from './mail.js';
import { evaluateRules } from './notify.js';
import { getUserSetting, setUserSetting } from './settings.js';
import { snapshot, type VehicleState } from './telemetry.js';

/**
 * Powiadomienia mailowe o aucie. Domyślnie wszystkie wyłączone: każdy włącza je sam w Ustawieniach.
 * Reguły tylko dopisują maila do kolejki (notifications_log), a wysyłka idzie osobno, żeby wolny serwer pocztowy nie wstrzymywał telemetrii.
 */
export type MailAlertKind = 'unlocked' | 'update' | 'charged' | 'low_battery';
export interface MailAlertSettings {
  unlocked: boolean; unlockedMinutes: number;
  update: boolean;
  charged: boolean;
  lowBattery: boolean; lowBatteryPct: number;
  /** Język maili: ten, w którym użytkownik ostatnio miał otwarte Ustawienia */
  lang: MailLang;
}
export const MAIL_ALERT_DEFAULTS: MailAlertSettings = {
  unlocked: false, unlockedMinutes: 10, update: false, charged: false, lowBattery: false, lowBatteryPct: 20, lang: 'pl',
};
export const getMailAlerts = (userId: number) => getUserSetting(userId, 'mail_alerts', MAIL_ALERT_DEFAULTS);
export const anyMailAlert = (s: MailAlertSettings) => s.unlocked || s.update || s.charged || s.lowBattery;

/** Zapisuje poprawne pola z zapytania, resztę zostawia bez zmian. */
export async function saveMailAlerts(userId: number, b: Partial<Record<keyof MailAlertSettings, unknown>>): Promise<MailAlertSettings> {
  const cur = await getMailAlerts(userId);
  const flag = (k: 'unlocked' | 'update' | 'charged' | 'lowBattery') => (typeof b[k] === 'boolean' ? b[k] as boolean : cur[k]);
  const int = (v: unknown, min: number, max: number, old: number) => (typeof v === 'number' && v >= min && v <= max ? Math.round(v) : old);
  const v: MailAlertSettings = {
    unlocked: flag('unlocked'), update: flag('update'), charged: flag('charged'), lowBattery: flag('lowBattery'),
    unlockedMinutes: int(b.unlockedMinutes, 1, 240, cur.unlockedMinutes),
    lowBatteryPct: int(b.lowBatteryPct, 5, 50, cur.lowBatteryPct),
    lang: b.lang === 'pl' || b.lang === 'en' ? b.lang : cur.lang,
  };
  await setUserSetting(userId, 'mail_alerts', v);
  return v;
}

export interface MailAlert { kind: MailAlertKind; ref: string; title: string; body: string }
export interface FinishedCharge { id: number; minutes: number; end_soc: number | null; energy_added_kwh: number | null; cost_pln: number | null }

export interface MailRuleInput {
  now: Date;
  state: VehicleState;
  driving: boolean;
  name: string;
  settings: MailAlertSettings;
  /** Ostatnie ładowanie auta: o niskiej baterii piszemy raz, aż do następnego ładowania */
  lastChargeId: number | null;
  /** Ładowania zakończone niedawno */
  finished: FinishedCharge[];
}

const duration = (min: number) => (min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`);

export function mailRules(i: MailRuleInput): MailAlert[] {
  const { settings: s, name } = i;
  const pl = s.lang === 'pl';
  const snap = snapshot(i.state);
  const charging = snap.charge === 'charging' || snap.charge === 'starting';
  const n = (v: number, digits: number) => v.toLocaleString(pl ? 'pl-PL' : 'en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const out: MailAlert[] = [];

  // Otwarte auto i aktualizacja: te same reguły co w powiadomieniach push, tylko inne teksty
  for (const a of evaluateRules(i)) {
    if (a.kind === 'unlocked') {
      const min = Math.round((i.now.getTime() - new Date(a.ref).getTime()) / 60_000);
      out.push({ kind: 'unlocked', ref: a.ref,
        title: pl ? `${name}: auto jest otwarte` : `${name}: the car is unlocked`,
        body: pl ? `Auto stoi niezamknięte od ${duration(min)}. Zamkniesz je w aplikacji Tesla.` : `The car has been left unlocked for ${duration(min)}. You can lock it in the Tesla app.` });
    } else if (a.kind === 'update') {
      out.push({ kind: 'update', ref: a.ref,
        title: pl ? `${name}: nowa aktualizacja oprogramowania` : `${name}: new software update`,
        body: pl ? `Dla auta jest dostępna wersja ${a.ref}.` : `Version ${a.ref} is available for the car.` });
    }
  }

  // Gdy auto straci zasięg w trakcie ładowania, sesja zamyka się sama, a ostatni znany stan to nadal „ładuje”: wtedy nie piszemy, że to koniec
  if (s.charged && !charging) {
    for (const c of i.finished) {
      const parts = [
        c.end_soc !== null && (pl ? `Bateria: ${Math.round(c.end_soc)}%.` : `Battery: ${Math.round(c.end_soc)}%.`),
        c.energy_added_kwh !== null && (pl ? `Pobrana energia: ${n(c.energy_added_kwh, 1)} kWh.` : `Energy used: ${n(c.energy_added_kwh, 1)} kWh.`),
        pl ? `Czas: ${duration(c.minutes)}.` : `Time: ${duration(c.minutes)}.`,
        c.cost_pln !== null && (pl ? `Szacowany koszt: ${n(c.cost_pln, 2)} zł.` : `Estimated cost: PLN ${n(c.cost_pln, 2)}.`),
      ];
      out.push({ kind: 'charged', ref: String(c.id), title: pl ? `${name}: ładowanie zakończone` : `${name}: charging finished`, body: parts.filter(Boolean).join(' ') });
    }
  }

  const parked = !i.driving && snap.gear !== 'D' && snap.gear !== 'R' && snap.gear !== 'N';
  if (s.lowBattery && parked && !charging && snap.soc !== null && snap.soc < s.lowBatteryPct) {
    const soc = Math.round(snap.soc);
    out.push({ kind: 'low_battery', ref: `po-${i.lastChargeId ?? 0}`,
      title: pl ? `${name}: niski poziom baterii` : `${name}: low battery`,
      body: pl ? `Auto stoi i ma ${soc}% baterii. Kolejny taki mail przyjdzie dopiero po następnym ładowaniu.` : `The car is parked with ${soc}% battery. You will get another e-mail like this only after the next charge.` });
  }
  return out;
}

/** Najwyżej tyle maili na dobę na konto (np. gdy auto co chwilę zgłasza otwarcie i zamknięcie). */
export const DAILY_LIMIT = 20;

/** Dopisuje maile do kolejki; to samo zdarzenie (rodzaj + ref) tylko raz. */
export async function queueMailAlerts(userId: number, vin: string, alerts: MailAlert[]): Promise<number> {
  let queued = 0;
  for (const a of alerts) {
    const r = await query(
      `INSERT INTO notifications_log (user_id, vin, kind, ref, title, body, channel, status)
       SELECT $1,$2,$3,$4,$5,$6,'mail','pending'
       WHERE (SELECT count(*) FROM notifications_log WHERE user_id=$1 AND channel='mail' AND created_at > now() - interval '1 day') < $7
       ON CONFLICT (user_id, vin, kind, ref) WHERE channel = 'mail' DO NOTHING`,
      [userId, vin, a.kind, a.ref, a.title, a.body, DAILY_LIMIT]);
    queued += r.rowCount ?? 0;
  }
  return queued;
}

/** Wywoływane co minutę dla każdego auta (z ingest.ts). */
export async function checkMailAlerts(userId: number, vin: string, state: VehicleState, driving: boolean, name: string, now = new Date()) {
  if (!mailConfigured()) return;
  const settings = await getMailAlerts(userId);
  if (!anyMailAlert(settings)) return;
  const lastChargeId = settings.lowBattery
    ? (await query<{ id: string }>('SELECT id FROM charges WHERE vin=$1 AND import_id IS NULL ORDER BY started_at DESC LIMIT 1', [vin])).rows[0]?.id : null;
  // Bardzo krótkie wpięcia pomijamy
  const finished = settings.charged ? (await query(
    `SELECT id, round(extract(epoch FROM ended_at - started_at) / 60)::int AS minutes, end_soc, energy_added_kwh, cost_pln FROM charges
     WHERE vin=$1 AND import_id IS NULL AND ended_at > $2::timestamptz - interval '1 hour' AND energy_added_kwh >= 0.5 ORDER BY ended_at`, [vin, now])).rows : [];
  const num = (v: unknown) => (v === null ? null : Number(v));
  await queueMailAlerts(userId, vin, mailRules({
    now, state, driving, name, settings, lastChargeId: lastChargeId ? Number(lastChargeId) : null,
    finished: finished.map((c) => ({ id: Number(c.id), minutes: c.minutes, end_soc: num(c.end_soc), energy_added_kwh: num(c.energy_added_kwh), cost_pln: num(c.cost_pln) })),
  }));
}

const MAX_ATTEMPTS = 5;
let sending = false;

/** Wysyła maile z kolejki. Nieudane ponawia co minutę, najwyżej 5 razy i przez godzinę: spóźnione powiadomienie już nie pomaga. */
export async function sendQueuedMails(): Promise<void> {
  if (sending || !mailConfigured()) return;
  sending = true;
  try {
    await query(`UPDATE notifications_log SET status='failed' WHERE status='pending' AND (attempts >= $1 OR created_at < now() - interval '1 hour')`, [MAX_ATTEMPTS]);
    const rows = (await query<{ id: string; title: string; body: string; email: string; user_id: number }>(
      `SELECT l.id, l.title, l.body, l.user_id, u.email FROM notifications_log l JOIN users u ON u.id = l.user_id
       WHERE l.status='pending' AND NOT u.disabled AND u.email LIKE '%@%' ORDER BY l.created_at LIMIT 50`)).rows;
    for (const r of rows) {
      const { lang } = await getMailAlerts(r.user_id);
      const ok = await trySendMail(r.email, alertMail(lang, r.title, r.body, config.publicUrl));
      await query(`UPDATE notifications_log SET attempts=attempts+1, status=CASE WHEN $2 THEN 'sent' ELSE status END, sent_at=now() WHERE id=$1`, [r.id, ok]);
    }
  } finally { sending = false; }
}

/** Wysłane powiadomienia, od najnowszego (Ustawienia i /api/v1/notifications). */
export async function listNotifications(vins: string[], limit: number) {
  return (await query(
    `SELECT id, vin, kind, channel, title, body, sent_at FROM notifications_log
     WHERE vin = ANY($1::text[]) AND status='sent' ORDER BY sent_at DESC, id DESC LIMIT $2`, [vins, limit])).rows.map((r) => ({ ...r, id: Number(r.id) }));
}
