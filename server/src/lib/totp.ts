import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Kody jednorazowe TOTP (RFC 6238): 6 cyfr co 30 sekund, HMAC-SHA1.
 * Działa z każdą aplikacją uwierzytelniającą (Google Authenticator, Microsoft Authenticator, 1Password, Authy…).
 */
const STEP_S = 30;
const DIGITS = 6;
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0, value = 0, out = '';
  for (const b of buf) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  const clean = s.toUpperCase().replace(/[\s=-]/g, '');
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const i = B32.indexOf(ch);
    if (i < 0) throw new Error('Nieprawidłowy klucz base32');
    value = (value << 5) | i; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

/** Nowy sekret: 160 bitów, zapisany w base32 (tak go wpisuje się ręcznie do aplikacji). */
export const newSecret = () => base32Encode(randomBytes(20));

export const currentStep = (now = Date.now()) => Math.floor(now / 1000 / STEP_S);

export function hotp(secret: string, counter: number): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac('sha1', base32Decode(secret)).update(msg).digest();
  const off = h[h.length - 1] & 0xf;
  const n = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
  return String(n % 10 ** DIGITS).padStart(DIGITS, '0');
}

/**
 * Sprawdza kod z tolerancją ±1 krok (zegar telefonu może się trochę spieszyć lub spóźniać).
 * Zwraca numer kroku, do którego pasuje kod, albo null. Kroki ≤ lastStep są odrzucane (kod nie zadziała drugi raz).
 */
export function verifyTotp(secret: string, code: string, lastStep: number | null = null, now = Date.now()): number | null {
  const c = code.replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return null;
  const step = currentStep(now);
  for (const s of [step, step - 1, step + 1]) {
    if (lastStep !== null && s <= lastStep) continue;
    const exp = hotp(secret, s);
    if (timingSafeEqual(Buffer.from(exp), Buffer.from(c))) return s;
  }
  return null;
}

/** Link do aplikacji uwierzytelniającej (zawartość kodu QR). */
export function otpauthUrl(secret: string, account: string, issuer = 'Mileva') {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_S}`;
}

/** Kody zapasowe: 10 jednorazowych kodów „xxxx-xxxx” na wypadek utraty telefonu. W bazie trzymamy tylko skróty. */
export function newBackupCodes(n = 10): string[] {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from({ length: n }, () => {
    const s = Array.from(randomBytes(8), (b) => chars[b % chars.length]).join('');
    return `${s.slice(0, 4)}-${s.slice(4)}`;
  });
}

export const normBackupCode = (c: string) => c.toLowerCase().replace(/[^a-z0-9]/g, '');
export const hashBackupCode = (c: string) => createHash('sha256').update(normBackupCode(c)).digest('hex');
