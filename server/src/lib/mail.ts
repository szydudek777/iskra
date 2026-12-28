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
export const COMPANY_NAME = 'DDK Services Sp. z o.o.';
export const COMPANY_ADDRESS = 'ul. Browarna 950, 34-382 Wieprz';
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
      intro: 'Hasło do Twojego konta w Milevie zostało właśnie zmienione. Inne urządzenia zostały wylogowane, a klucze API przestały działać.',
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
      intro: 'The password for your Mileva account has just been changed. Other devices have been signed out and API keys no longer work.',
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

/** Zaproszenie do konta firmy: kto zaprasza i co zobaczy zaproszona osoba. */
export function inviteMail(lang: MailLang, company: string, role: 'manager' | 'viewer', days: number, url: string): MailContent {
  // Nazwę konta wpisuje użytkownik: jeden wiersz i rozsądna długość, żeby nie podszył się nią pod inną treść
  const from = company.replace(/\s+/g, ' ').trim().slice(0, 80);
  return render(lang, lang === 'pl' ? {
    subject: 'Zaproszenie do floty w Milevie',
    intro: `${from} zaprasza Cię do swojej floty w Milevie. ${role === 'manager' ? 'Zobaczysz panel floty, raporty oraz jazdy, ładowania i trasy aut.' : 'Zobaczysz panel floty i raporty, bez tras i lokalizacji.'}\n\nKliknij przycisk i ustaw swoje hasło.`,
    button: 'Dołącz do floty',
    note: `Link działa raz, przez ${days} dni. Jeśli nie znasz nadawcy zaproszenia, zignoruj tę wiadomość: bez kliknięcia konto nie powstanie.`,
  } : {
    subject: 'Invitation to a fleet in Mileva',
    intro: `${from} invites you to their fleet in Mileva. ${role === 'manager' ? 'You will see the fleet panel, reports, and the drives, charges and routes of the cars.' : 'You will see the fleet panel and reports, without routes or locations.'}\n\nClick the button and set your password.`,
    button: 'Join the fleet',
    note: `The link works once, for ${days} days. If you do not know who sent the invitation, ignore this message: no account is created without the click.`,
  }, url);
}

/** Konto założone przez administratora: login i link do ustawienia pierwszego hasła (samo hasło nigdy nie idzie mailem). */
export function welcomeMail(lang: MailLang, login: string, days: number, url: string): MailContent {
  return render(lang, lang === 'pl' ? {
    subject: 'Twoje konto w Milevie jest gotowe',
    intro: `Założyliśmy Ci konto w Milevie, aplikacji, która pokazuje Twoją Teslę w liczbach.\n\nTwój login: ${login}\n\nKliknij przycisk i ustaw swoje hasło. Po zalogowaniu połączysz konto Tesli w Ustawieniach.`,
    button: 'Ustaw hasło',
    note: `Link działa raz, przez ${days} dni. Gdy wygaśnie, na ekranie logowania wybierz „Nie pamiętam hasła”. Jeśli nie znasz Milevy, zignoruj tę wiadomość.`,
  } : {
    subject: 'Your Mileva account is ready',
    intro: `We have created an account for you in Mileva, the app that shows your Tesla in numbers.\n\nYour login: ${login}\n\nClick the button and set your password. After signing in, connect your Tesla account in Settings.`,
    button: 'Set password',
    note: `The link works once, for ${days} days. If it expires, choose “Forgot password” on the sign-in screen. If you do not know Mileva, ignore this message.`,
  }, url);
}

const TRIAL = {
  pl: {
    soon: (d: number) => `Jeszcze ${d} dni. Twoja Tesla zdążyła się przyzwyczaić`,
    tomorrow: 'Jutro kończy się Twój okres próbny w Milevie',
    soonText: (d: number, day: string) => `Twój okres próbny w Milevie trwa do ${day}, zostały ${d} dni. Od początku sumiennie notujemy każdy kilometr i każdą kilowatogodzinę. Stylu jazdy nie oceniamy, choć wykres zużycia miewa własne zdanie.`,
    tomorrowText: (day: string) => `Jutro, ${day}, jest ostatni dzień Twojego okresu próbnego w Milevie.`,
    pause: 'Potem Mileva przestanie zapisywać nowe dane z auta. Dotychczasowa historia zostaje i nadal możesz ją przeglądać. Chcesz, żeby notowała dalej? Odpisz na tego maila.',
    free: 'Potem nic się nie wyłączy: Mileva działa dalej bezpłatnie, dopóki nie uruchomimy płatności. Napiszemy o tym co najmniej 14 dni wcześniej.',
    price: (zl: string) => `Potem przestaniemy zapisywać nowe dane z auta, a Twoja historia zostanie. Chcesz, żebyśmy notowali dalej? Opłać kolejny miesiąc: ${zl} za wszystkie Twoje auta.`,
    button: 'Otwórz Milevę',
    pay: 'Zobacz abonament',
    note: 'Nic nie pobierzemy: nie mamy danych Twojej karty, a abonament nigdy nie zaczyna się sam.',
  },
  en: {
    soon: (d: number) => `${d} days left. Your Tesla was just getting used to us`,
    tomorrow: 'Your Mileva trial ends tomorrow',
    soonText: (d: number, day: string) => `Your Mileva trial runs until ${day}, ${d} days from now. Since day one we have diligently noted every kilometre and every kilowatt-hour. We don't judge your driving style, although the consumption chart has opinions of its own.`,
    tomorrowText: (day: string) => `Tomorrow, ${day}, is the last day of your Mileva trial.`,
    pause: 'After that, Mileva will stop saving new data from your car. Your history so far stays and you can still browse it. Would you like it to keep taking notes? Just reply to this e-mail.',
    free: 'After that, nothing is switched off: Mileva stays free until we launch payments. We will write to you at least 14 days before that.',
    price: (zl: string) => `After that, we will stop saving new data from your car, and your history so far stays. Would you like us to keep taking notes? Pay for the next month: ${zl} for all your cars.`,
    button: 'Open Mileva',
    pay: 'See the subscription',
    note: 'We will not charge you: we do not have your card details, and a subscription never starts by itself.',
  },
};

const mailDay = (lang: MailLang, day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString(lang === 'pl' ? 'pl-PL' : 'en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const mailPrice = (lang: MailLang, grosz: number) => (lang === 'pl' ? `${(grosz / 100).toFixed(2).replace('.', ',')} zł` : `PLN ${(grosz / 100).toFixed(2)}`);

/**
 * Przypomnienie o końcu okresu próbnego: days = 1 to mail „jutro”, więcej to pierwszy, żartobliwy. lastDay w formacie RRRR-MM-DD.
 * price = cena miesiąca w groszach, gdy klient może już zapłacić.
 */
export function trialMail(lang: MailLang, days: number, lastDay: string, afterEnd: 'pause' | 'free', publicUrl: string, price: number | null = null): MailContent {
  const m = TRIAL[lang];
  const day = mailDay(lang, lastDay);
  const pay = afterEnd === 'pause' && price !== null;
  return render(lang, {
    subject: days === 1 ? m.tomorrow : m.soon(days),
    intro: `${days === 1 ? m.tomorrowText(day) : m.soonText(days, day)}\n\n${pay ? m.price(mailPrice(lang, price)) : m[afterEnd]}`,
    button: pay ? m.pay : m.button, note: m.note,
  }, pay ? `${publicUrl}/subscription` : publicUrl);
}

/** Przypomnienie o końcu opłaconego okresu. amount = cena następnego miesiąca, list = cena bez rabatu (w groszach). */
export function paidMail(lang: MailLang, days: number, lastDay: string, amount: number, list: number, publicUrl: string): MailContent {
  const day = mailDay(lang, lastDay), price = mailPrice(lang, amount), full = mailPrice(lang, list);
  const pl = lang === 'pl';
  const cheaper = amount < list ? (pl ? ` z rabatem (bez niego ${full})` : ` with your discount (${full} without it)`) : '';
  return render(lang, {
    subject: days === 1 ? (pl ? 'Jutro kończy się Twój opłacony dostęp do Milevy' : 'Your paid access to Mileva ends tomorrow')
      : (pl ? `Twój dostęp do Milevy kończy się za ${days} dni` : `Your access to Mileva ends in ${days} days`),
    intro: pl
      ? `Dostęp do Milevy masz do ${day}. Potem przestaniemy zapisywać nowe dane z auta, a historia zostanie.\n\nKolejny miesiąc kosztuje ${price}${cheaper}. Zacznie się po obecnym, więc płacąc wcześniej, nic nie tracisz.`
      : `You have access to Mileva until ${day}. After that we will stop saving new data from your car, and your history will stay.\n\nThe next month costs ${price}${cheaper}. It starts after the current one, so you lose nothing by paying early.`,
    button: pl ? 'Opłać kolejny miesiąc' : 'Pay for the next month',
    note: pl ? 'Nic nie pobierzemy sami: każdy miesiąc zamawiasz osobno.' : 'We never charge you by ourselves: you order each month separately.',
  }, `${publicUrl}/subscription`);
}

/** Auto zniknęło z konta Tesli właściciela. sold = oznaczyliśmy je już jako sprzedane. */
export function saleMail(lang: MailLang, car: string, sold: boolean, publicUrl: string): MailContent {
  const name = car.replace(/\s+/g, ' ').trim().slice(0, 60);
  const pl = lang === 'pl';
  return render(lang, {
    subject: pl ? `${name}: auta nie ma już na Twoim koncie Tesli` : `${name}: this car is no longer in your Tesla account`,
    intro: pl
      ? `Tesla nie pokazuje już auta ${name} na Twoim koncie, więc przestaliśmy zapisywać jego dane. Cała Twoja historia została.\n\n${sold ? 'Oznaczyliśmy auto jako sprzedane. Nie liczy się już do ceny abonamentu.' : 'Sprzedane? W Ustawieniach kliknij „Sprzedałem auto”. Jeśli nadal je masz, połącz tam ponownie konto Tesli, na którym jest to auto.'}`
      : `Tesla no longer shows ${name} in your account, so we have stopped saving its data. All your history is still there.\n\n${sold ? 'We have marked the car as sold. It no longer counts towards the subscription price.' : 'Sold it? Click “I sold this car” in Settings. If you still have it, reconnect the Tesla account that has this car there.'}`,
    button: pl ? 'Otwórz Ustawienia' : 'Open Settings',
    note: pl ? 'Historię sprzedanego auta możesz dalej przeglądać, pobrać albo usunąć w Ustawieniach.' : 'You can still view, download or delete the history of a sold car in Settings.',
  }, `${publicUrl}/settings`);
}

/** Zamówienie z przelewem: dane do wpłaty. */
export function transferMail(lang: MailLang, id: number, d: { recipient: string; address: string; account: string; title: string; amountGrosz: number }, publicUrl: string): MailContent {
  const price = mailPrice(lang, d.amountGrosz);
  const terms = lang === 'pl' ? 'https://mileva-app.com/regulamin/' : 'https://mileva-app.com/en/terms/';
  return render(lang, lang === 'pl' ? {
    subject: `Zamówienie ${id}: dane do przelewu`,
    intro: `Dziękujemy za zamówienie miesiąca dostępu do Milevy. Czekamy na przelew ${price} (brutto).\n\nOdbiorca: ${d.recipient}, ${d.address}\n\nNumer konta: ${d.account}\n\nTytuł: ${d.title}\n\nGdy przelew dotrze, włączymy opłacony miesiąc i napiszemy do Ciebie. Zwykle trwa to 1–2 dni robocze.`,
    button: 'Zobacz zamówienie',
    note: `Płatność jest jednorazowa i nie odnawia się sama. Zamówienie przyjęto na Twoje żądanie z rozpoczęciem usługi przed upływem 14 dni na odstąpienie. Nieopłacone zamówienie anulujesz w aplikacji. Regulamin i wzór odstąpienia: ${terms}`,
  } : {
    subject: `Order ${id}: bank transfer details`,
    intro: `Thank you for ordering a month of access to Mileva. We are waiting for your transfer of ${price} (VAT included).\n\nRecipient: ${d.recipient}, ${d.address}\n\nAccount number: PL${d.account}\n\nTitle: ${d.title}\n\nOnce the transfer arrives, we will turn on the paid month and write to you. This usually takes 1–2 business days.`,
    button: 'See the order',
    note: `This is a one-time payment and it does not renew by itself. We accepted the order at your request to start the service before the 14-day withdrawal period ends. You can cancel an unpaid order in the app. Terms and withdrawal form: ${terms}`,
  }, `${publicUrl}/subscription`);
}

/** Potwierdzenie opłaconego zamówienia (umowa na odległość wymaga potwierdzenia na trwałym nośniku). */
export function orderMail(lang: MailLang, o: { id: number; grosz: number; from: string; to: string }, publicUrl: string): MailContent {
  const price = mailPrice(lang, o.grosz), from = mailDay(lang, o.from), to = mailDay(lang, o.to);
  const terms = lang === 'pl' ? 'https://mileva-app.com/regulamin/' : 'https://mileva-app.com/en/terms/';
  return render(lang, lang === 'pl' ? {
    subject: `Dziękujemy za płatność. Zamówienie ${o.id}`,
    intro: `Twoja płatność ${price} (brutto) dotarła. Dostęp do Milevy masz opłacony od ${from} do ${to}.\n\nPłatność nie odnawia się sama. Przypomnimy Ci mailem przed końcem okresu.`,
    button: 'Zobacz abonament',
    note: `Zamówienie przyjęto na Twoje żądanie z rozpoczęciem usługi przed upływem 14 dni na odstąpienie. Od umowy możesz odstąpić w ciągu 14 dni od zamówienia, pisząc na ${CONTACT_EMAIL}; zapłacisz wtedy tylko za wykorzystane dni. Regulamin i wzór odstąpienia: ${terms}`,
  } : {
    subject: `Thank you for your payment. Order ${o.id}`,
    intro: `We have received your payment of ${price} (VAT included). Your access to Mileva is paid from ${from} to ${to}.\n\nThe payment does not renew by itself. We will remind you by e-mail before the period ends.`,
    button: 'See the subscription',
    note: `We accepted the order at your request to start the service before the 14-day withdrawal period ends. You can withdraw within 14 days of ordering by writing to ${CONTACT_EMAIL}; you then pay only for the days used. Terms and withdrawal form: ${terms}`,
  }, `${publicUrl}/subscription`);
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
