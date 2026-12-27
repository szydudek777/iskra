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
/** Ten sam formularz z zaznaczonym „Dla firmy”. Rejestracja w aplikacji (/signup) rozumie ten sam parametr. */
export const companyAccessUrl = (lang: 'pl' | 'en') => `${accessUrl(lang)}?dla=firma`;
/**
 * Firma prowadząca Milevę (stopka, podstrona „Dane spółki” i dane strukturalne).
 * Art. 206 KSH wymaga na stronie spółki z o.o.: firmy, siedziby i adresu, sądu i numeru KRS, NIP i kapitału zakładowego.
 * W stopce jest skrót, komplet na podstronie: nie usuwaj linku do niej. Te same dane są w src/legal/ (PL i EN).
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
