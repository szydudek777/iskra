import * as webpush from 'web-push';
import { config } from '../config.js';
import { query } from '../db.js';
import { NOTIFICATIONS_ENABLED, getNotify, getSetting, setSetting, type NotifySettings } from './settings.js';
import { snapshot, type VehicleState } from './telemetry.js';

/**
 * Powiadomienia push: auto niezamknięte, nowa aktualizacja. Wyłączone od 0.41.0 (NOTIFICATIONS_ENABLED w settings.ts).
 * Reguły są czystą funkcją (łatwe testy), wysyłka jest osobno.
 */
export type AlertKind = 'unlocked' | 'update' | 'test';
export interface Alert { kind: AlertKind; ref: string; title: string; body: string }

export interface RuleInput {
  now: Date;
  state: VehicleState;
  driving: boolean;
  name: string;
  settings: NotifySettings;
}

const ts = (v: unknown) => (typeof v === 'string' ? new Date(v) : null);

export function evaluateRules(i: RuleInput): Alert[] {
  const s = snapshot(i.state);
  const out: Alert[] = [];
  const parked = !i.driving && s.gear !== 'D' && s.gear !== 'R' && s.gear !== 'N';

  if (i.settings.unlocked && parked && s.locked === false) {
    const since = ts(i.state._LockedChangedAt);
    if (since && i.now.getTime() - since.getTime() >= i.settings.unlockedMinutes * 60_000) {
      out.push({ kind: 'unlocked', ref: since.toISOString(), title: `${i.name} jest otwarta`, body: `Auto stoi niezamknięte od ${Math.round((i.now.getTime() - since.getTime()) / 60_000)} min.` });
    }
  }

  if (i.settings.update && s.software.updateVersion) {
    out.push({ kind: 'update', ref: s.software.updateVersion, title: 'Nowa aktualizacja oprogramowania', body: `Dla auta ${i.name} jest dostępna wersja ${s.software.updateVersion}.` });
  }
  return out;
}

// --- Web Push ---

interface Vapid { publicKey: string; privateKey: string }
let vapid: Vapid | null = null;

/** Klucze VAPID: tworzone raz i trzymane w bazie, więc nie trzeba niczego ustawiać w .env. */
export async function vapidKeys(): Promise<Vapid> {
  if (vapid) return vapid;
  const stored = await getSetting<Partial<Vapid>>('vapid', {});
  if (stored.publicKey && stored.privateKey) vapid = stored as Vapid;
  else {
    vapid = webpush.generateVAPIDKeys();
    await setSetting('vapid', vapid);
  }
  return vapid;
}

/** Wysyła powiadomienie na wszystkie urządzenia danego użytkownika. */
export async function sendPush(userId: number, title: string, body: string, url = '/'): Promise<{ sent: number; failed: number }> {
  if (!NOTIFICATIONS_ENABLED) return { sent: 0, failed: 0 };
  const keys = await vapidKeys();
  const subs = (await query<{ endpoint: string; keys: { p256dh: string; auth: string } }>(
    'SELECT endpoint, keys FROM push_subscriptions WHERE user_id=$1', [userId])).rows;
  let sent = 0, failed = 0;
  const payload = JSON.stringify({ title, body, url });
  for (const s of subs) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, payload, {
        vapidDetails: { subject: config.publicUrl.startsWith('https://') ? config.publicUrl : 'https://example.com', publicKey: keys.publicKey, privateKey: keys.privateKey },
        TTL: 3600,
      });
      sent++;
    } catch (e) {
      failed++;
      const code = (e as { statusCode?: number }).statusCode;
      // Subskrypcja wygasła lub została cofnięta w przeglądarce
      if (code === 404 || code === 410) await query('DELETE FROM push_subscriptions WHERE endpoint=$1', [s.endpoint]);
      else console.error('push', code ?? (e as Error).message);
    }
  }
  return { sent, failed };
}

/** Wysyła powiadomienie, jeśli takie samo (rodzaj + ref) nie poszło wcześniej. */
export async function deliver(userId: number, vin: string, a: Alert): Promise<boolean> {
  const dup = await query(
    `SELECT 1 FROM notifications_log WHERE channel='push' AND vin=$1 AND kind=$2 AND ref=$3 LIMIT 1`,
    [vin, a.kind, a.ref]);
  if (dup.rowCount) return false;
  await query('INSERT INTO notifications_log (vin, kind, ref, title, body) VALUES ($1,$2,$3,$4,$5)', [vin, a.kind, a.ref, a.title, a.body]);
  await sendPush(userId, a.title, a.body);
  return true;
}

/** Wywoływane co minutę dla każdego auta (z ingest.ts); powiadomienia idą do właściciela auta. */
export async function checkAlerts(userId: number, vin: string, state: VehicleState, driving: boolean, name: string, now = new Date()) {
  if (!NOTIFICATIONS_ENABLED) return;
  const settings = await getNotify(userId);
  for (const a of evaluateRules({ now, state, driving, name, settings })) await deliver(userId, vin, a);
}
