import nodemailer, { type Transporter } from 'nodemailer';
import { config } from '../config.js';

/**
 * Poczta wychodząca (SMTP). Bez SMTP_HOST, SMTP_USER i SMTP_PASSWORD w .env wysyłka jest wyłączona,
 * a aplikacja działa jak dotąd: administrator sam przekazuje dane logowania.
 */
export type MailLang = 'pl' | 'en';
export interface MailContent { subject: string; text: string; html: string }

/** Spółka prowadząca Milevę (stopka wiadomości, te same dane co na stronie produktu). */
const COMPANY = {
  pl: 'DDK Services Sp. z o.o., ul. Browarna 950, 34-382 Wieprz, KRS 0001084516, NIP 5532588947',
  en: 'DDK Services Sp. z o.o., ul. Browarna 950, 34-382 Wieprz, Poland, KRS 0001084516, VAT ID PL5532588947',
};

const WELCOME = {
  pl: {
    subject: 'Twoje konto w Milevie',
    hello: (name: string | null) => (name ? `Cześć ${name},` : 'Cześć,'),
    intro: 'Twoje konto w Milevie jest gotowe. Mileva zapisuje jazdy, ładowania i zużycie Twojej Tesli.',
    address: 'Adres', login: 'Login', password: 'Hasło startowe', button: 'Zaloguj się',
    next: 'Co dalej',
    steps: ['Zaloguj się i ustaw własne hasło. Hasło startowe przestanie wtedy działać.', 'W Ustawieniach połącz konto Tesli i dodaj auto.'],
    warn: 'Nie przekazuj nikomu tej wiadomości. Jeśli nie spodziewasz się konta w Milevie, zignoruj ją.',
  },
  en: {
    subject: 'Your Mileva account',
    hello: (name: string | null) => (name ? `Hi ${name},` : 'Hi,'),
    intro: 'Your Mileva account is ready. Mileva records the drives, charges and energy use of your Tesla.',
    address: 'Address', login: 'Login', password: 'Initial password', button: 'Sign in',
    next: 'What\'s next',
    steps: ['Sign in and set your own password. The initial password will then stop working.', 'In Settings, connect your Tesla account and add your car.'],
    warn: 'Don\'t forward this message to anyone. If you weren\'t expecting a Mileva account, ignore it.',
  },
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Wiadomość powitalna z danymi do pierwszego logowania. */
export function welcomeMail(o: { name: string | null; email: string; password: string; url: string; lang: MailLang }): MailContent {
  const m = WELCOME[o.lang];
  const text = [
    m.hello(o.name), '', m.intro, '',
    `${m.address}: ${o.url}`, `${m.login}: ${o.email}`, `${m.password}: ${o.password}`, '',
    `${m.next}:`, ...m.steps.map((s, i) => `${i + 1}. ${s}`), '',
    m.warn, '', 'Mileva', COMPANY[o.lang],
  ].join('\n');

  const row = (label: string, value: string) =>
    `<tr><td style="padding:6px 16px 6px 0;color:#5b6180;white-space:nowrap">${label}</td>`
    + `<td style="padding:6px 0;font-family:Menlo,Consolas,monospace;font-size:16px;word-break:break-all">${esc(value)}</td></tr>`;
  const html = `<!doctype html>
<html lang="${o.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${m.subject}</title></head>
<body style="margin:0;padding:24px 12px;background:#eef0f8;font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;font-size:15px;line-height:1.5;color:#171b36">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;text-align:left">
<tr><td style="padding:20px 28px;background:#10163a;border-radius:16px 16px 0 0;color:#ffffff;font-size:22px;font-weight:700">Mileva</td></tr>
<tr><td style="padding:24px 28px">
<p style="margin:0 0 12px">${esc(m.hello(o.name))}</p>
<p style="margin:0 0 18px">${m.intro}</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px">${row(m.login, o.email)}${row(m.password, o.password)}</table>
<p style="margin:0 0 6px"><a href="${esc(o.url)}" style="display:inline-block;padding:12px 24px;background:#4a6cf0;border-radius:12px;color:#ffffff;font-weight:600;text-decoration:none">${m.button}</a></p>
<p style="margin:0 0 22px;font-size:13px;color:#5b6180">${esc(o.url)}</p>
<p style="margin:0 0 6px;font-weight:600">${m.next}</p>
<ol style="margin:0 0 20px;padding-left:20px">${m.steps.map((s) => `<li style="margin:0 0 4px">${s}</li>`).join('')}</ol>
<p style="margin:0;font-size:13px;color:#5b6180">${m.warn}</p>
</td></tr></table>
<p style="max-width:520px;margin:16px auto 0;font-size:12px;color:#5b6180">${COMPANY[o.lang]}</p>
</td></tr></table></body></html>`;
  return { subject: m.subject, text, html };
}

export const mailConfigured = () => !!(config.smtp.host && config.smtp.user && config.smtp.password);

let transport: Transporter | null = null;
function getTransport() {
  const { host, port, user, password } = config.smtp;
  // Port 465 = szyfrowanie od początku połączenia; na innych wymagamy STARTTLS, żeby hasła nie szły otwartym tekstem
  transport ??= nodemailer.createTransport({
    host, port, secure: port === 465, requireTLS: port !== 465, auth: { user, pass: password },
    connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 15_000,
  });
  return transport;
}

/** Wysyła wiadomość na jeden adres. Rzuca błąd, gdy serwer pocztowy jej nie przyjmie. */
export async function sendMail(to: string, m: MailContent) {
  // Adresy jako obiekty: nodemailer nie rozbiera ich wtedy na części, więc jeden wpis to zawsze jeden odbiorca
  await getTransport().sendMail({
    from: { name: 'Mileva', address: config.smtp.from || config.smtp.user },
    to: { name: '', address: to },
    ...m,
  });
}

/** Mail powitalny do nowego użytkownika. Nieudana wysyłka nie cofa założenia konta, tylko zwraca false. */
export async function sendWelcome(u: { email: string; name: string | null }, password: string, lang: MailLang): Promise<boolean> {
  try {
    await sendMail(u.email, welcomeMail({ ...u, password, url: config.publicUrl, lang }));
    return true;
  } catch (e) {
    // Bez treści wiadomości i adresu: w logach ma być tylko powód
    const err = e as { code?: string; responseCode?: number };
    console.error(`Mail powitalny niewysłany: ${err.code ?? 'błąd'}${err.responseCode ? ` (SMTP ${err.responseCode})` : ''}`);
    return false;
  }
}
