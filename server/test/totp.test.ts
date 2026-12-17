import { describe, expect, it } from 'vitest';
import { base32Decode, base32Encode, hashBackupCode, hotp, newBackupCodes, newSecret, otpauthUrl, verifyTotp } from '../src/lib/totp.js';

// Wektory testowe z RFC 6238 (SHA-1, sekret "12345678901234567890"), ostatnie 6 cyfr
const RFC = base32Encode(Buffer.from('12345678901234567890'));

describe('TOTP', () => {
  it('base32 w obie strony', () => {
    expect(RFC).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    expect(base32Decode(RFC).toString()).toBe('12345678901234567890');
    expect(base32Decode(newSecret())).toHaveLength(20);
  });

  it('zgadza się z RFC 6238', () => {
    expect(hotp(RFC, Math.floor(59 / 30))).toBe('287082');
    expect(hotp(RFC, Math.floor(1111111109 / 30))).toBe('081804');
    expect(hotp(RFC, Math.floor(1234567890 / 30))).toBe('005924');
    expect(hotp(RFC, Math.floor(2000000000 / 30))).toBe('279037');
  });

  it('przyjmuje kod z sąsiedniego kroku i odrzuca użyty ponownie', () => {
    const now = 1111111109_000;
    const step = Math.floor(now / 30000);
    expect(verifyTotp(RFC, '081804', null, now)).toBe(step);
    expect(verifyTotp(RFC, '081 804', null, now)).toBe(step);
    expect(verifyTotp(RFC, hotp(RFC, step - 1), null, now)).toBe(step - 1);
    expect(verifyTotp(RFC, hotp(RFC, step + 1), null, now)).toBe(step + 1);
    expect(verifyTotp(RFC, hotp(RFC, step - 2), null, now)).toBeNull();
    expect(verifyTotp(RFC, '081804', step, now)).toBeNull();
    expect(verifyTotp(RFC, '12345', null, now)).toBeNull();
    expect(verifyTotp(RFC, 'abcdef', null, now)).toBeNull();
  });

  it('kody zapasowe i link do aplikacji', () => {
    const codes = newBackupCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const c of codes) expect(c).toMatch(/^[a-z0-9]{4}-[a-z0-9]{4}$/);
    expect(hashBackupCode('ABCD-efgh')).toBe(hashBackupCode('abcdefgh'));
    expect(otpauthUrl('ABC', 'ja@example.com')).toBe('otpauth://totp/Mileva%3Aja%40example.com?secret=ABC&issuer=Mileva&algorithm=SHA1&digits=6&period=30');
  });
});
