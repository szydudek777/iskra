import { query } from '../db.js';

/** Ustawienia aplikacji w tabeli settings (klucz → JSON), z wartościami domyślnymi. */
export async function getSetting<T extends object>(key: string, defaults: T): Promise<T> {
  const r = await query<{ value: Partial<T> }>('SELECT value FROM settings WHERE key=$1', [key]);
  return { ...defaults, ...(r.rows[0]?.value ?? {}) };
}

export async function setSetting<T extends object>(key: string, value: T): Promise<void> {
  await query(
    `INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [key, JSON.stringify(value)],
  );
}

/** Ustawienia konkretnego użytkownika (tabela user_settings), z wartościami domyślnymi. */
export async function getUserSetting<T extends object>(userId: number, key: string, defaults: T): Promise<T> {
  const r = await query<{ value: Partial<T> }>('SELECT value FROM user_settings WHERE user_id=$1 AND key=$2', [userId, key]);
  return { ...defaults, ...(r.rows[0]?.value ?? {}) };
}

export async function setUserSetting<T extends object>(userId: number, key: string, value: T): Promise<void> {
  await query(
    `INSERT INTO user_settings (user_id, key, value) VALUES ($1, $2, $3) ON CONFLICT (user_id, key) DO UPDATE SET value = EXCLUDED.value`,
    [userId, key, JSON.stringify(value)],
  );
}

/**
 * Porównanie z autem spalinowym.
 * source=auto: cena to średnia z danego miesiąca w wybranym kraju (Biuletyn Naftowy KE), pricePerL to cena zapasowa;
 * source=manual: zawsze pricePerL wpisana przez użytkownika.
 */
export interface FuelSettings {
  source: 'auto' | 'manual';
  country: string;
  fuelType: 'petrol' | 'diesel';
  lPer100km: number;
  pricePerL: number;
}
export const FUEL_DEFAULTS: FuelSettings = { source: 'auto', country: 'PL', fuelType: 'petrol', lPer100km: 8, pricePerL: 6.0 };
export const getFuel = (userId: number) => getUserSetting(userId, 'fuel', FUEL_DEFAULTS);

/**
 * Powiadomienia push są wyłączone od 0.41.0: serwer niczego nie wysyła, a Ustawienia nie pokazują tej sekcji.
 * Żeby je przywrócić, zmień na true tutaj i w web/src/push.ts, przywróć teksty o powiadomieniach i wpisy w polityce prywatności (site/src/legal).
 */
export const NOTIFICATIONS_ENABLED: boolean = false;

/** Które powiadomienia wysyłać. */
export interface NotifySettings { unlocked: boolean; unlockedMinutes: number; update: boolean }
export const NOTIFY_DEFAULTS: NotifySettings = { unlocked: true, unlockedMinutes: 10, update: true };
export const getNotify = (userId: number) => getUserSetting(userId, 'notifications', NOTIFY_DEFAULTS);
