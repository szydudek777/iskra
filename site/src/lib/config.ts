import { PATHS } from './paths';

/** Adres aplikacji (logowanie, rejestracja, dokumentacja API). */
export const APP_URL = 'https://app.mileva-app.com';
export const API_DOCS_URL = `${APP_URL}/api/docs`;
export const CONTACT_EMAIL = 'contact@mileva-app.com';
/**
 * Dokąd prowadzą główne przyciski strony. Konta zakłada na razie administrator, więc to formularz z prośbą o dostęp.
 * Po otwarciu rejestracji: zwróć tu `${APP_URL}/signup` i zmień teksty „try”, „tryLong” i pierwszy krok w pl.ts i en.ts.
 */
export const accessUrl = (lang: 'pl' | 'en') => PATHS[lang].access;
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
/** Identyfikator pomiaru Google Analytics 4. Skrypt Google ładuje się dopiero po zgodzie (public/zgoda.js). */
export const GA_ID = 'G-HQBGHFQNQM';
