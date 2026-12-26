import { createHash, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';

/**
 * Przelewy24 (REST API v1): rejestracja płatności, sprawdzenie powiadomienia i potwierdzenie transakcji.
 * Bez potwierdzenia (verify) Przelewy24 nie przekaże nam pieniędzy. Kwoty w groszach.
 */
export const p24Ready = () => {
  const { merchantId, crc, apiKey } = config.p24;
  return !!(merchantId && crc && apiKey);
};

const host = () => config.p24.url || (config.p24.test ? 'https://sandbox.przelewy24.pl' : 'https://secure.przelewy24.pl');
const ids = () => ({ merchantId: config.p24.merchantId, posId: config.p24.posId || config.p24.merchantId });
/** Podpis: SHA-384 z JSON-a o ustalonej kolejności pól, z kluczem CRC na końcu. */
const sign = (fields: Record<string, string | number>) => createHash('sha384').update(JSON.stringify({ ...fields, crc: config.p24.crc })).digest('hex');

async function call(method: 'POST' | 'PUT', path: string, body: object): Promise<any> {
  const res = await fetch(`${host()}/api/v1${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Basic ${Buffer.from(`${ids().posId}:${config.p24.apiKey}`).toString('base64')}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const data = await res.json().catch(() => null);
  // Do logu tylko kod i opis błędu, bez danych klienta
  if (!res.ok || !data) throw new Error(`Przelewy24 ${path}: ${res.status} ${String(JSON.stringify(data?.error) ?? '').slice(0, 200)}`);
  return data;
}

export interface Payment { sessionId: string; amount: number; description: string; email: string; lang: 'pl' | 'en'; urlReturn: string; urlStatus: string }

/** Rejestruje płatność i zwraca adres, pod którym klient płaci. */
export async function registerPayment(p: Payment): Promise<string> {
  const currency = 'PLN';
  const r = await call('POST', '/transaction/register', {
    ...ids(), sessionId: p.sessionId, amount: p.amount, currency, description: p.description, email: p.email,
    country: 'PL', language: p.lang, urlReturn: p.urlReturn, urlStatus: p.urlStatus, encoding: 'UTF-8',
    sign: sign({ sessionId: p.sessionId, merchantId: ids().merchantId, amount: p.amount, currency }),
  });
  if (typeof r.data?.token !== 'string') throw new Error('Przelewy24 /transaction/register: brak tokenu');
  return `${host()}/trnRequest/${encodeURIComponent(r.data.token)}`;
}

export interface Notification { sessionId: string; amount: number; currency: string; orderId: number }

/** Sprawdza podpis powiadomienia o wpłacie; null, gdy nie przyszło od Przelewy24. */
export function readNotification(body: unknown): Notification | null {
  const b = (body ?? {}) as Record<string, any>;
  const numbers = ['merchantId', 'posId', 'amount', 'originAmount', 'orderId', 'methodId'];
  if (!numbers.every((k) => Number.isSafeInteger(b[k])) || !['sessionId', 'currency', 'statement', 'sign'].every((k) => typeof b[k] === 'string')) return null;
  const { merchantId, posId, sessionId, amount, originAmount, currency, orderId, methodId, statement } = b;
  if (merchantId !== ids().merchantId || posId !== ids().posId) return null;
  const want = Buffer.from(sign({ merchantId, posId, sessionId, amount, originAmount, currency, orderId, methodId, statement }));
  const got = Buffer.from(b.sign);
  return want.length === got.length && timingSafeEqual(want, got) ? { sessionId, amount, currency, orderId } : null;
}

export async function verifyPayment(n: Notification): Promise<void> {
  const { sessionId, orderId, amount, currency } = n;
  const r = await call('PUT', '/transaction/verify', { ...ids(), sessionId, amount, currency, orderId, sign: sign({ sessionId, orderId, amount, currency }) });
  if (r.data?.status !== 'success') throw new Error('Przelewy24 /transaction/verify: brak potwierdzenia');
}
