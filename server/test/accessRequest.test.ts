/** Formularz „Poproś o dostęp” ze strony produktu. Bez bazy; poczta jest podstawiona. */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const smtp = vi.hoisted(() => ({ sendMail: vi.fn() }));
vi.mock('nodemailer', () => ({ default: { createTransport: () => smtp } }));

describe('prośba o dostęp', () => {
  let app: Awaited<ReturnType<typeof import('../src/app.js')['buildApp']>>;
  let config: typeof import('../src/config.js')['config'];
  let ip = 1;
  const post = (payload: object, from = `10.1.0.${ip++}`) =>
    app.inject({ method: 'POST', url: '/api/access-request', payload, headers: { 'x-forwarded-for': from, host: 'mileva-app.com' } });

  beforeAll(async () => {
    process.env.DATABASE_URL ??= 'postgres://localhost/nieuzywana';
    process.env.SESSION_SECRET ??= 'test';
    Object.assign(process.env, { PUBLIC_URL: 'https://app.example.com', SMTP_HOST: 'smtp.example.com', SMTP_USER: 'login', SMTP_PASSWORD: 'x' });
    ({ config } = await import('../src/config.js'));
    app = await (await import('../src/app.js')).buildApp({ logger: false });
  });
  beforeEach(() => { smtp.sendMail.mockReset(); smtp.sendMail.mockResolvedValue({}); });
  afterAll(() => app?.close());

  it('trafia na naszą skrzynkę, a odpowiedź idzie do nadawcy', async () => {
    expect((await post({ name: 'Ala', email: ' ala@example.com ', message: 'Model 3\ni Model Y', lang: 'en' })).json()).toEqual({ ok: true });
    const m = smtp.sendMail.mock.calls[0][0];
    expect(m.to).toEqual({ name: '', address: 'contact@mileva-app.com' });
    expect(m.replyTo).toEqual({ name: 'Ala', address: 'ala@example.com' });
    expect(m.text).toContain('Model 3\ni Model Y');
    expect(m.text).toContain('angielska');
    expect(m.html).toBeUndefined();
  });

  it('mail mówi, czy konto ma być dla firmy', async () => {
    for (const use of ['company', 'private', undefined, 'x']) await post({ email: 'ala@example.com', use });
    const m = smtp.sendMail.mock.calls.map((c) => c[0]);
    expect(m[0].subject).toBe('Prośba o dostęp (firma): ala@example.com');
    expect(m[0].text).toContain('Dla kogo: dla firmy (flota aut)');
    expect(m[1].text).toContain('Dla kogo: dla siebie lub małej firmy');
    expect(m[1].subject).toBe('Prośba o dostęp: ala@example.com');
    for (const i of [2, 3]) expect(m[i].text).toContain('Dla kogo: (nie podano)');
  });

  it('imię i wiadomość są nieobowiązkowe; nowe wiersze nie wchodzą do nagłówków', async () => {
    expect((await post({ email: 'ala@example.com' })).statusCode).toBe(200);
    expect((await post({ name: 'Ala\r\nBcc: ktos@example.com', email: 'ala@example.com' })).statusCode).toBe(200);
    expect(smtp.sendMail.mock.calls[1][0].replyTo.name).toBe('Ala Bcc: ktos@example.com');
  });

  it('odrzuca zły adres i za długie pola', async () => {
    for (const bad of [{}, { email: 'ala' }, { email: 'a@example.com\nb@example.com' }, { email: 'a@example.com', message: 'x'.repeat(1001) }, { email: 'a@example.com', name: 'x'.repeat(81) }])
      expect((await post(bad)).statusCode).toBe(400);
    expect(smtp.sendMail).not.toHaveBeenCalled();
  });

  it('ukryte pole wypełnione przez automat: zwykła odpowiedź, bez maila', async () => {
    expect((await post({ email: 'bot@example.com', topic: 'oferta' })).json()).toEqual({ ok: true });
    expect(smtp.sendMail).not.toHaveBeenCalled();
  });

  it('mówi o błędzie poczty i o jej braku', async () => {
    smtp.sendMail.mockRejectedValueOnce(new Error('x'));
    expect((await post({ email: 'ala@example.com' })).statusCode).toBe(502);
    const host = config.smtp.host;
    config.smtp.host = '';
    expect((await post({ email: 'ala@example.com' })).statusCode).toBe(503);
    config.smtp.host = host;
  });

  it('najwyżej 5 próśb na godzinę z jednego adresu IP', async () => {
    for (let i = 0; i < 5; i++) expect((await post({ email: 'ala@example.com' }, '10.9.9.9')).statusCode).toBe(200);
    expect((await post({ email: 'ala@example.com' }, '10.9.9.9')).statusCode).toBe(429);
  });
});
