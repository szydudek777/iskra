import { useEffect } from 'react';
import { t } from './i18n';

/** Tytuły ekranów na karcie przeglądarki, w historii i zakładkach (po polsku; tłumaczy je t() przy użyciu). */
const TITLES: Record<string, string> = {
  '/': 'Panel', '/fleet': 'Flota', '/drives': 'Jazdy', '/battery': 'Bateria', '/charges': 'Ładowania', '/analysis': 'Analiza',
  '/activity': 'Aktywność', '/software': 'Oprogramowanie', '/settings': 'Ustawienia', '/details': 'Szczegóły auta',
  '/changelog': 'Co nowego', '/subscription': 'Abonament',
  '/admin': 'Użytkownicy', '/admin/billing': 'Sprzedaż', '/admin/api': 'Zapytania do Tesli',
};

/** Tytuł ekranu z adresu; szczegóły jazdy i ładowania po wczytaniu uzupełniają go o datę przez `usePageTitle`. */
export const pathTitle = (path: string) => {
  const p = path.replace(/(.)\/+$/, '$1');
  const pl = p.startsWith('/drives/') ? 'Jazda' : p.startsWith('/charges/') ? 'Ładowanie' : TITLES[p];
  return pl ? t(pl) : '';
};

/** Ustawia tytuł strony. `null` = jeszcze nie wiadomo, zostaje poprzedni. Bez adresów i tras, bo tytuł trafia do historii przeglądarki. */
export function usePageTitle(title: string | null) {
  useEffect(() => { if (title !== null) document.title = title ? `${title} · Mileva` : 'Mileva'; }, [title]);
}
