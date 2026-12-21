/**
 * Adres aplikacji (logowanie, rejestracja, dokumentacja API).
 * Tymczasowo tesla.ddk-software.com: pod tą domeną aplikacja jest zarejestrowana w Tesli.
 * Docelowo https://app.mileva-app.com (wymaga ponownej rejestracji domeny w Tesli i parowania kluczy).
 */
export const APP_URL = 'https://tesla.ddk-software.com';
export const API_DOCS_URL = `${APP_URL}/api/docs`;
export const CONTACT_EMAIL = 'contact@mileva-app.com';
/**
 * Firma prowadząca Milevę (stopka i dane strukturalne). Puste pola się nie wyświetlają.
 * Spółka z o.o. musi podać na stronie także adres siedziby, sąd rejestrowy z numerem KRS i kapitał zakładowy (art. 206 KSH).
 */
export const COMPANY = {
  name: 'DDK Services Sp. z o.o.',
  taxId: '5532588947',
  address: '',
  court: '',
  krs: '',
  capital: '',
};
export const SITE_URL = 'https://mileva-app.com';
