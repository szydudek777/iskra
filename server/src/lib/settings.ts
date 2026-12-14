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

/** Porównanie z autem spalinowym: cena paliwa i spalanie. */
export interface FuelSettings { pricePerL: number; lPer100km: number }
export const FUEL_DEFAULTS: FuelSettings = { pricePerL: 6.0, lPer100km: 7.0 };
export const getFuel = () => getSetting('fuel', FUEL_DEFAULTS);

/** Które powiadomienia wysyłać. */
export interface NotifySettings { unlocked: boolean; unlockedMinutes: number; rain: boolean; update: boolean }
export const NOTIFY_DEFAULTS: NotifySettings = { unlocked: true, unlockedMinutes: 10, rain: true, update: true };
export const getNotify = () => getSetting('notifications', NOTIFY_DEFAULTS);
