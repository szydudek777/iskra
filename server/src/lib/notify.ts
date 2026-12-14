import * as webpush from 'web-push';
import { config } from '../config.js';
import { query } from '../db.js';
import { getNotify, getSetting, setSetting, type NotifySettings } from './settings.js';
import { snapshot, type VehicleState } from './telemetry.js';

/**
 * Powiadomienia push: auto niezamknięte, otwarte szyby gdy pada, nowa aktualizacja.
 * Reguły są czystą funkcją (łatwe testy), wysyłka i pogoda są osobno.
 */
export type AlertKind = 'unlocked' | 'rain' | 'update' | 'test';
export interface Alert { kind: AlertKind; ref: string; title: string; body: string }

export interface RuleInput {
  now: Date;
  state: VehicleState;
  driving: boolean;
  name: string;
  settings: NotifySettings;
  /** Czy w miejscu auta właśnie pada (null = nie sprawdzano / nie wiadomo) */
  raining: boolean | null;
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

  if (i.settings.rain && parked && s.windowsOpen === true && i.raining === true) {
    const since = ts(i.state._WindowsChangedAt);
    out.push({ kind: 'rain', ref: (since ?? i.now).toISOString(), title: 'Pada, a szyby są otwarte', body: `W miejscu, gdzie stoi ${i.name}, zaczął padać deszcz. Zamknij szyby.` });
  }

  if (i.settings.update && s.software.updateVersion) {
    out.push({ kind: 'update', ref: s.software.updateVersion, title: 'Nowa aktualizacja oprogramowania', body: `Dla auta ${i.name} jest dostępna wersja ${s.software.updateVersion}.` });
  }
  return out;
}

/** Czy pogoda w danym miejscu to teraz opad (Open-Meteo, bez klucza API). */
export async function isRaining(lat: number, lon: number): Promise<boolean | null> {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&current=precipitation,rain,showers,weather_code`;
    const r = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!r.ok) return null;
    const j = (await r.json()) as { current?: { precipitation?: number; rain?: number; showers?: number; weather_code?: number } };
    const c = j.current;
    if (!c) return null;
    const code = c.weather_code ?? 0;
    // Kody WMO: 51–67 mżawka/deszcz, 80–82 przelotny deszcz, 95–99 burza
    return (c.precipitation ?? 0) > 0 || (c.rain ?? 0) > 0 || (c.showers ?? 0) > 0 || (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95;
  } catch {
    return null;
  }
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

/** Wysyła powiadomienie, jeśli takie samo (rodzaj + ref) nie poszło wcześniej. Deszcz: najwyżej raz na 3 h. */
export async function deliver(userId: number, vin: string, a: Alert): Promise<boolean> {
  const dup = await query(
    `SELECT 1 FROM notifications_log WHERE vin=$1 AND kind=$2 AND (ref=$3 OR ($2='rain' AND sent_at > now() - interval '3 hours')) LIMIT 1`,
    [vin, a.kind, a.ref]);
  if (dup.rowCount) return false;
  await query('INSERT INTO notifications_log (vin, kind, ref, title, body) VALUES ($1,$2,$3,$4,$5)', [vin, a.kind, a.ref, a.title, a.body]);
  await sendPush(userId, a.title, a.body);
  return true;
}

const RAIN_CHECK_MS = 10 * 60_000;
const lastRainCheck = new Map<string, { at: number; raining: boolean | null }>();

/** Wywoływane co minutę dla każdego auta (z ingest.ts); powiadomienia idą do właściciela auta. */
export async function checkAlerts(userId: number, vin: string, state: VehicleState, driving: boolean, name: string, now = new Date()) {
  const settings = await getNotify(userId);
  const s = snapshot(state);
  let raining: boolean | null = null;
  // Pogodę sprawdzamy tylko, gdy szyby są otwarte na postoju (i nie częściej niż co 10 min)
  if (settings.rain && s.windowsOpen && !driving && s.location) {
    const prev = lastRainCheck.get(vin);
    if (prev && now.getTime() - prev.at < RAIN_CHECK_MS) raining = prev.raining;
    else {
      raining = await isRaining(s.location.lat, s.location.lon);
      lastRainCheck.set(vin, { at: now.getTime(), raining });
    }
  }
  for (const a of evaluateRules({ now, state, driving, name, settings, raining })) await deliver(userId, vin, a);
}
