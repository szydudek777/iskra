/**
 * Adres aplikacji (logowanie, rejestracja, dokumentacja API).
 * Tymczasowo tesla.ddk-software.com: pod tą domeną aplikacja jest zarejestrowana w Tesli.
 * Docelowo https://app.mileva-app.com (wymaga ponownej rejestracji domeny w Tesli i parowania kluczy).
 */
export const APP_URL = 'https://tesla.ddk-software.com';
export const API_DOCS_URL = `${APP_URL}/api/docs`;
export const CONTACT_EMAIL = 'contact@mileva-app.com';
/**
 * Dokąd prowadzą główne przyciski strony. Konta zakłada na razie administrator, więc to e-mail z prośbą o dostęp.
 * Po otwarciu rejestracji: zwróć tu APP_URL i przywróć teksty „try”, „tryLong” i pierwszy krok w pl.ts i en.ts.
 */
export const accessUrl = (lang: 'pl' | 'en') =>
  `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(lang === 'pl' ? 'Dostęp do Milevy' : 'Mileva access request')}`;
/**
 * Firma prowadząca Milevę (stopka i dane strukturalne). Dane wymagane na stronie spółki z o.o. (art. 206 KSH).
 */
export const COMPANY = {
  name: 'DDK Services Sp. z o.o.',
  taxId: '5532588947',
  street: 'ul. Browarna 950',
  postalCode: '34-382',
  city: 'Wieprz',
  krs: '0001084516',
};
export const SITE_URL = 'https://mileva-app.com';
