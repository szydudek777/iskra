/** Poradnik (tylko po polsku). Z tej listy powstają kafle, mapa witryny i llms.txt. */
export const GUIDE_INDEX = '/poradnik/';
export interface GuideMeta { path: string; title: string; metaTitle: string; description: string; card: string; published: string; updated: string; }
export const BATTERY: GuideMeta = {
  path: '/poradnik/degradacja-baterii-tesli/',
  title: 'Degradacja baterii Tesli: jak sprawdzić stan baterii',
  metaTitle: 'Degradacja baterii Tesli: jak sprawdzić stan baterii w Model 3 i Y',
  description: 'Jak sprawdzić degradację baterii w Tesli Model 3 i Model Y: test w aucie krok po kroku, ile pojemności zwykle ubywa, co obejmuje gwarancja i na co patrzeć przy zakupie używanej Tesli.',
  card: 'Test w aucie krok po kroku, ile pojemności zwykle ubywa i co obejmuje gwarancja.',
  published: '2026-12-22', updated: '2026-12-22',
};
export const COST: GuideMeta = {
  path: '/poradnik/ile-kosztuje-ladowanie-tesli/',
  title: 'Ile kosztuje ładowanie Tesli?',
  metaTitle: 'Ile kosztuje ładowanie Tesli? Dom, Supercharger i koszt 100 km',
  description: 'Ile kosztuje ładowanie Tesli w domu, na Superchargerze i na publicznych stacjach w Polsce. Koszt 100 km, koszt ładowania do pełna, porównanie z benzyną i kalkulator.',
  card: 'Koszt 100 km i ładowania do pełna w domu i w trasie. Z kalkulatorem.',
  published: '2026-12-22', updated: '2026-12-22',
};
export const APPS: GuideMeta = {
  path: '/poradnik/aplikacje-dla-wlascicieli-tesli/',
  title: 'Aplikacje dla właścicieli Tesli: która do czego',
  metaTitle: 'Najlepsze aplikacje dla właścicieli Tesli: która do czego (2026)',
  description: 'Aplikacja do zarządzania samochodem Tesla, do statystyk, kosztów i planowania tras. Porównanie: aplikacja Tesli, Tessie, Niko, Stats, TeslaFi, TeslaMate, ABRP i Mileva.',
  card: 'Do sterowania autem, statystyk, kosztów i planowania tras. Z tabelą porównawczą.',
  published: '2026-12-22', updated: '2026-12-22',
};
export const GUIDES: GuideMeta[] = [BATTERY, COST, APPS];
