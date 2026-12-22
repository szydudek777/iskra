import { api } from './api';
import { t } from './i18n';

/** Powiadomienia są wyłączone i ukryte od 0.41.0. Drugi przełącznik: NOTIFICATIONS_ENABLED w server/src/lib/settings.ts. */
export const NOTIFICATIONS_ENABLED: boolean = false;

/** Web Push w przeglądarce: rejestracja service workera i subskrypcja powiadomień. */
export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export async function registerSW() {
  if (!('serviceWorker' in navigator)) return null;
  return navigator.serviceWorker.register('/sw.js').catch(() => null);
}

const b64ToBytes = (b64: string) => {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ?? null;
}

export async function subscribePush(): Promise<void> {
  if (!pushSupported()) throw new Error(t('Ta przeglądarka nie obsługuje powiadomień. Na iPhonie dodaj aplikację Mileva do ekranu początkowego i otwórz ją stamtąd.'));
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error(t('Powiadomienia są zablokowane w ustawieniach przeglądarki.'));
  const reg = (await registerSW()) ?? (await navigator.serviceWorker.ready);
  const { publicKey } = await api<{ publicKey: string }>('/api/push/key');
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) });
  await api('/api/push/subscribe', { method: 'POST', body: sub.toJSON() });
}

export async function unsubscribePush(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  await api('/api/push/subscribe', { method: 'DELETE', body: { endpoint: sub.endpoint } });
  await sub.unsubscribe();
}
