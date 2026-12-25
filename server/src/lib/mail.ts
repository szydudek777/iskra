import nodemailer, { type Transporter } from 'nodemailer';
import { config } from '../config.js';

/**
 * Poczta wychodząca (SMTP). Bez SMTP_HOST, SMTP_USER i SMTP_PASSWORD w .env wysyłka jest wyłączona,
 * a razem z nią rejestracja i „Nie pamiętam hasła”.
 */
export type MailLang = 'pl' | 'en';
export interface MailContent { subject: string; text: string; html?: string; replyTo?: { name: string; address: string } }

/** Nasza skrzynka: tu przychodzą prośby o dostęp ze strony produktu. */
export const CONTACT_EMAIL = 'contact@mileva-app.com';

/** Spółka prowadząca Milevę (stopka wiadomości, te same dane co na stronie produktu). */
const COMPANY = {
  pl: 'DDK Services Sp. z o.o., ul. Browarna 950, 34-382 Wieprz, KRS 0001084516, NIP 5532588947',
  en: 'DDK Services Sp. z o.o., ul. Browarna 950, 34-382 Wieprz, Poland, KRS 0001084516, VAT ID PL5532588947',
};

interface Template { subject: string; intro: string; button?: string; note: string }

/**
 * signup: potwierdzenie adresu i ustawienie hasła; exists: ktoś zakłada konto na adres, który już je ma;
 * reset: link do nowego hasła; changed: informacja po zmianie hasła linkiem. W żadnym mailu nie ma hasła.
 */
export type MailKind = 'signup' | 'exists' | 'reset' | 'changed';
const TEMPLATES: Record<MailLang, Record<MailKind, Template>> = {
  pl: {
    signup: {
      subject: 'Dokończ zakładanie konta w Milevie',
      intro: 'Kliknij przycisk, żeby potwierdzić ten adres i ustawić hasło do Milevy.',
      button: 'Ustaw hasło',
      note: 'Link działa raz, przez 24 godziny. Jeśli to nie Ty zakładasz konto, zignoruj tę wiadomość: bez kliknięcia konto nie powstanie.',
    },
    exists: {
      subject: 'Masz już konto w Milevie',
      intro: 'Ktoś podał ten adres przy zakładaniu konta, ale konto z tym adresem już istnieje. Możesz się po prostu zalogować. Jeśli nie pamiętasz hasła, na ekranie logowania wybierz „Nie pamiętam hasła”.',
      button: 'Zaloguj się',
      note: 'Jeśli to nie Ty, nic nie musisz robić. Twoje konto się nie zmieniło.',
    },
    reset: {
      subject: 'Nowe hasło do Milevy',
      intro: 'Kliknij przycisk, żeby ustawić nowe hasło do Milevy.',
      button: 'Ustaw nowe hasło',
      note: 'Link działa raz, przez godzinę. Jeśli to nie Ty prosisz o nowe hasło, zignoruj tę wiadomość: obecne hasło działa dalej.',
    },
    changed: {
      subject: 'Hasło do Milevy zostało zmienione',
      intro: 'Hasło do Twojego konta w Milevie zostało właśnie zmienione. Inne urządzenia zostały wylogowane.',
      note: 'Jeśli to nie Ty, od razu ustaw nowe hasło przez „Nie pamiętam hasła” na ekranie logowania i napisz do nas: contact@mileva-app.com.',
    },
  },
  en: {
    signup: {
      subject: 'Finish creating your Mileva account',
      intro: 'Click the button to confirm this address and set your Mileva password.',
      button: 'Set password',
      note: 'The link works once, for 24 hours. If you are not creating an account, ignore this message: no account is created without the click.',
    },
    exists: {
      subject: 'You already have a Mileva account',
      intro: 'Someone entered this address to create an account, but an account with this address already exists. You can simply sign in. If you don\'t remember your password, choose “Forgot password” on the sign-in screen.',
      button: 'Sign in',
      note: 'If this wasn\'t you, there is nothing to do. Your account has not changed.',
    },
    reset: {
      subject: 'New Mileva password',
      intro: 'Click the button to set a new Mileva password.',
      button: 'Set new password',
      note: 'The link works once, for one hour. If you didn\'t ask for a new password, ignore this message: your current password still works.',
    },
    changed: {
      subject: 'Your Mileva password was changed',
      intro: 'The password for your Mileva account has just been changed. Other devices have been signed out.',
      note: 'If this wasn\'t you, set a new password right away with “Forgot password” on the sign-in screen and write to us: contact@mileva-app.com.',
    },
  },
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function mailContent(kind: MailKind, lang: MailLang, url: string): MailContent {
  return render(lang, TEMPLATES[lang][kind], url);
}

/** Powiadomienie o aucie (mailAlerts.ts): przycisk otwiera Milevę, a stopka mówi, gdzie je wyłączyć. */
export function alertMail(lang: MailLang, title: string, body: string, publicUrl: string): MailContent {
  const settings = `${publicUrl}/settings#notifications`;
  return render(lang, {
    subject: title, intro: body, button: lang === 'pl' ? 'Otwórz Milevę' : 'Open Mileva',
    note: lang === 'pl' ? `Dostajesz tę wiadomość, bo masz włączone powiadomienia mailowe. Wyłączysz je w Ustawieniach: ${settings}`
      : `You are getting this message because e-mail notifications are on. Turn them off in Settings: ${settings}`,
  }, publicUrl);
}

const TRIAL = {
  pl: {
    soon: (d: number) => `Jeszcze ${d} dni. Twoja Tesla zdążyła się przyzwyczaić`,
    tomorrow: 'Jutro kończy się Twój okres próbny w Milevie',
    soonText: (d: number, day: string) => `Twój okres próbny w Milevie trwa do ${day}, zostały ${d} dni. Od początku sumiennie notujemy każdy kilometr i każdą kilowatogodzinę. Stylu jazdy nie oceniamy, choć wykres zużycia miewa własne zdanie.`,
    tomorrowText: (day: string) => `Jutro, ${day}, jest ostatni dzień Twojego okresu próbnego w Milevie.`,
    pause: 'Potem Mileva przestanie zapisywać nowe dane z auta. Dotychczasowa historia zostaje i nadal możesz ją przeglądać. Chcesz, żeby notowała dalej? Odpisz na tego maila.',
    free: 'Potem nic się nie wyłączy: Mileva działa dalej bezpłatnie, dopóki nie uruchomimy płatności. Napiszemy o tym co najmniej 14 dni wcześniej.',
    button: 'Otwórz Milevę',
    note: 'Nic nie pobierzemy: nie mamy danych Twojej karty, a abonament nigdy nie zaczyna się sam.',
  },
  en: {
    soon: (d: number) => `${d} days left. Your Tesla was just getting used to us`,
    tomorrow: 'Your Mileva trial ends tomorrow',
    soonText: (d: number, day: string) => `Your Mileva trial runs until ${day}, ${d} days from now. Since day one we have diligently noted every kilometre and every kilowatt-hour. We don't judge your driving style, although the consumption chart has opinions of its own.`,
    tomorrowText: (day: string) => `Tomorrow, ${day}, is the last day of your Mileva trial.`,
    pause: 'After that, Mileva will stop saving new data from your car. Your history so far stays and you can still browse it. Would you like it to keep taking notes? Just reply to this e-mail.',
    free: 'After that, nothing is switched off: Mileva stays free until we launch payments. We will write to you at least 14 days before that.',
    button: 'Open Mileva',
    note: 'We will not charge you: we do not have your card details, and a subscription never starts by itself.',
  },
};

/** Przypomnienie o końcu okresu próbnego: days = 1 to mail „jutro”, więcej to pierwszy, żartobliwy. lastDay w formacie RRRR-MM-DD. */
export function trialMail(lang: MailLang, days: number, lastDay: string, afterEnd: 'pause' | 'free', publicUrl: string): MailContent {
  const m = TRIAL[lang];
  const day = new Date(`${lastDay}T12:00:00Z`).toLocaleDateString(lang === 'pl' ? 'pl-PL' : 'en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  return render(lang, {
    subject: days === 1 ? m.tomorrow : m.soon(days),
    intro: `${days === 1 ? m.tomorrowText(day) : m.soonText(days, day)}\n\n${m[afterEnd]}`,
    button: m.button, note: m.note,
  }, publicUrl);
}

/** Pusty wiersz w `intro` zaczyna nowy akapit. */
function render(lang: MailLang, m: Template, url: string): MailContent {
  const hello = lang === 'pl' ? 'Cześć,' : 'Hi,';
  const text = [hello, '', m.intro, '', ...(m.button ? [`${m.button}: ${url}`, ''] : []), m.note, '', 'Mileva', COMPANY[lang]].join('\n');
  const html = `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(m.subject)}</title></head>
<body style="margin:0;padding:24px 12px;background:#eef0f8;font-family:-apple-system,'Segoe UI',Roboto,Arial,sans-serif;font-size:15px;line-height:1.5;color:#171b36">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;text-align:left">
<tr><td style="padding:20px 28px;background:#10163a;border-radius:16px 16px 0 0;color:#ffffff;font-size:22px;font-weight:700">Mileva</td></tr>
<tr><td style="padding:24px 28px">
<p style="margin:0 0 12px">${hello}</p>
${m.intro.split('\n\n').map((p) => `<p style="margin:0 0 20px">${esc(p)}</p>`).join('\n')}
${m.button ? `<p style="margin:0 0 10px"><a href="${esc(url)}" style="display:inline-block;padding:12px 24px;background:#4a6cf0;border-radius:12px;color:#ffffff;font-weight:600;text-decoration:none">${m.button}</a></p>
<p style="margin:0 0 22px;font-size:13px;color:#5b6180;word-break:break-all">${esc(url)}</p>
` : ''}<p style="margin:0;font-size:13px;color:#5b6180">${esc(m.note)}</p>
</td></tr></table>
<p style="max-width:520px;margin:16px auto 0;font-size:12px;color:#5b6180">${COMPANY[lang]}</p>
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

/** Wysyłka bez rzucania błędu: false, gdy się nie udała. W logach tylko powód, bez adresu i treści (jest w niej link). */
export async function trySendMail(to: string, m: MailContent): Promise<boolean> {
  try {
    await sendMail(to, m);
    return true;
  } catch (e) {
    const err = e as { code?: string; responseCode?: number };
    console.error(`mail niewysłany: ${err.code ?? 'błąd'}${err.responseCode ? ` (SMTP ${err.responseCode})` : ''}`);
    return false;
  }
}
