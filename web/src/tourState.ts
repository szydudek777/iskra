/** Postęp samouczka w tej przeglądarce. Osobno dla każdego konta, żeby przetrwał wyjście na stronę Tesli i ponowne logowanie. */
export type TourStatus = 'new' | 'active' | 'paused' | 'done';
export interface TourSave {
  status: TourStatus;
  /** id kroku z components/Tour.tsx */
  step: string;
  /** Krok czekał na zrobienie: jeśli po powrocie jest zrobiony, samouczek sam idzie dalej */
  waiting?: boolean;
}

const key = (userId: number) => `mileva.tour.${userId}`;
const STATUSES = ['new', 'active', 'paused', 'done'];
export const FRESH: TourSave = { status: 'new', step: 'welcome' };

export function loadTour(userId: number): TourSave {
  try {
    const v = JSON.parse(localStorage.getItem(key(userId)) ?? 'null') as TourSave | null;
    if (v && STATUSES.includes(v.status) && typeof v.step === 'string') return v;
  } catch { /* uszkodzony zapis albo brak localStorage: zaczynamy od nowa */ }
  return FRESH;
}

export function saveTour(userId: number, s: TourSave) {
  try { localStorage.setItem(key(userId), JSON.stringify(s)); } catch { /* bez zapisu działa do odświeżenia strony */ }
}
