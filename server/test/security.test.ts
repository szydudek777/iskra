import { describe, expect, it, vi } from 'vitest';
import { CSP, urlForLog, validPushEndpoint } from '../src/lib/security.js';

describe('zabezpieczenia', () => {
  it('przyjmuje tylko adresy usług powiadomień przeglądarek', () => {
    expect(validPushEndpoint('https://fcm.googleapis.com/fcm/send/abc')).toBe(true);
    expect(validPushEndpoint('https://updates.push.services.mozilla.com/wpush/v2/abc')).toBe(true);
    expect(validPushEndpoint('https://web.push.apple.com/QAbc')).toBe(true);
    expect(validPushEndpoint('https://wns2-par02p.notify.windows.com/w/?token=abc')).toBe(true);
    expect(validPushEndpoint('https://tesla-proxy:4443/api/1/vehicles')).toBe(false);
    expect(validPushEndpoint('https://fcm.googleapis.com.evil.pl/x')).toBe(false);
    expect(validPushEndpoint('http://fcm.googleapis.com/x')).toBe(false);
    expect(validPushEndpoint('https://fcm.googleapis.com:8443/x')).toBe(false);
    expect(validPushEndpoint('https://user@fcm.googleapis.com/x')).toBe(false);
    expect(validPushEndpoint('https://169.254.169.254/latest')).toBe(false);
    expect(validPushEndpoint(42)).toBe(false);
  });

  it('logi bez parametrów adresu (np. kodu OAuth)', () => {
    expect(urlForLog('/auth/tesla/callback?code=tajny&state=x')).toBe('/auth/tesla/callback');
  });

  it('CSP blokuje cudze skrypty i osadzanie w ramce', () => {
    expect(CSP).toContain("script-src 'self'");
    expect(CSP).toContain("frame-ancestors 'none'");
    expect(CSP).not.toMatch(/script-src[^;]*unsafe/);
  });

  it('CSP nie wpuszcza zewnętrznych serwerów map (mapa z naszej domeny)', () => {
    expect(CSP).toContain("connect-src 'self'");
    expect(CSP).not.toMatch(/img-src[^;]*https:(\s|;|$)/);
    expect(CSP).not.toContain('openstreetmap');
  });
});

describe('blokada kodów 2FA', () => {
  it('każda kolejna blokada trwa dwa razy dłużej, poprawny kod ją zeruje', async () => {
    Object.assign(process.env, { DATABASE_URL: process.env.DATABASE_URL ?? 'postgres://x@localhost/x', SESSION_SECRET: process.env.SESSION_SECRET ?? 'test' });
    const tf = await import('../src/lib/twofactor.js');
    vi.useFakeTimers();
    try {
      const fail5 = () => { for (let i = 0; i < 5; i++) tf.codeFailed(777); };
      fail5();
      expect(tf.codeLocked(777)).toBe(true);
      vi.advanceTimersByTime(5 * 60_000 + 1);
      expect(tf.codeLocked(777)).toBe(false);
      fail5();
      vi.advanceTimersByTime(5 * 60_000 + 1);
      expect(tf.codeLocked(777)).toBe(true); // druga blokada: 10 minut
      vi.advanceTimersByTime(5 * 60_000);
      expect(tf.codeLocked(777)).toBe(false);
      tf.codeOk(777);
      fail5();
      vi.advanceTimersByTime(5 * 60_000 + 1);
      expect(tf.codeLocked(777)).toBe(false); // po poprawnym kodzie znowu od 5 minut
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('logowanie do Tesli', () => {
  it('nie prosi o uprawnienia do komend (Mileva tylko czyta dane)', async () => {
    const { authorizeUrl } = await import('../src/lib/tesla.js');
    const scopes = new URL(authorizeUrl('stan')).searchParams.get('scope')!.split(' ');
    expect(scopes).toEqual(expect.arrayContaining(['vehicle_device_data', 'vehicle_location', 'offline_access']));
    expect(scopes).not.toContain('vehicle_cmds');
    expect(scopes).not.toContain('vehicle_charging_cmds');
  });
});
