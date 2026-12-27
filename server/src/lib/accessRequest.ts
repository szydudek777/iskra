import { CONTACT_EMAIL, trySendMail, type MailLang } from './mail.js';
import { validEmail } from './users.js';

/**
 * Prośba o dostęp z formularza na stronie produktu (mileva-app.com/dostep/). Idzie mailem na naszą skrzynkę
 * i nigdzie jej nie zapisujemy. „Odpowiedz” w programie pocztowym pisze od razu do nadawcy prośby.
 */
export interface AccessRequest { name: string; email: string; message: string; lang: MailLang; /** Dla kogo konto; null = starsza wersja strony bez tego pytania */ use: 'private' | 'company' | null }

export const LIMITS = { name: 80, email: 254, message: 1000 } as const;

// Znaki sterujące (także nowe wiersze) w jednowierszowych polach zamieniamy na spację, żeby nic nie dopisało się do nagłówków maila
const oneLine = (v: unknown) => String(v ?? '').replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, ' ').trim();

/** Sprawdzone dane z formularza albo null, gdy adres jest niepoprawny lub coś jest za długie. */
export function parseAccessRequest(body: unknown): AccessRequest | null {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const r: AccessRequest = {
    name: oneLine(b.name), email: oneLine(b.email), message: String(b.message ?? '').trim(), lang: b.lang === 'en' ? 'en' : 'pl',
    use: b.use === 'company' || b.use === 'private' ? b.use : null,
  };
  if (!validEmail(r.email)) return null;
  return r.name.length <= LIMITS.name && r.email.length <= LIMITS.email && r.message.length <= LIMITS.message ? r : null;
}

export function sendAccessRequest(r: AccessRequest): Promise<boolean> {
  // Sam tekst, bez HTML: treść pisze obca osoba
  const text = [
    'Nowa prośba o dostęp z formularza na mileva-app.com.', '',
    `E-mail: ${r.email}`,
    `Dla kogo: ${r.use === 'company' ? 'dla firmy (flota aut)' : r.use === 'private' ? 'dla siebie lub małej firmy (bez floty)' : '(nie podano)'}`,
    `Imię: ${r.name || '(nie podano)'}`,
    `Wersja strony: ${r.lang === 'en' ? 'angielska' : 'polska'}`, '',
    'Wiadomość:', r.message || '(brak)', '',
    ...(r.use === 'company' ? ['Przy zakładaniu konta wybierz „Dla firmy (flota aut)”: konto dostanie zakładkę „Flota”.', ''] : []),
    'Adres nie jest potwierdzony: wpisała go osoba wypełniająca formularz.',
  ].join('\n');
  return trySendMail(CONTACT_EMAIL, { subject: `Prośba o dostęp${r.use === 'company' ? ' (firma)' : ''}: ${r.email}`, text, replyTo: { name: r.name, address: r.email } });
}
