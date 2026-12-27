import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

/** Stan linku do szczegółów: dzięki niemu „← Lista” działa jak „Wstecz”. */
export const FROM_LIST = { fromList: true };

/** Co pamiętamy o liście: ile pozycji było widać oraz otwarty wiersz i jego wysokość na ekranie. */
interface Saved { shown: number; row?: { id: number; top: number } }
// Klucz wpisu w historii przeglądarki: „Wstecz” wraca do tego samego klucza, a nowe wejście na listę ma nowy.
const saved = new Map<string, Saved>();

/**
 * Lista ze szczegółami na osobnej stronie: po „Wstecz” wraca do otwartego wiersza.
 * `ready` = dane listy są już narysowane. Wiersze potrzebują atrybutu `data-row={id}`.
 */
export function useListReturn(page: number, ready: boolean) {
  const { key } = useLocation();
  const nav = useNavigate();
  const [, redraw] = useState(0);
  const shown = saved.get(key)?.shown ?? page;
  const row = useRef(saved.get(key)?.row);

  useEffect(() => {
    const r = row.current;
    if (!ready || !r) return;
    row.current = undefined;
    const place = () => {
      const el = document.querySelector(`[data-row="${r.id}"]`);
      if (el) window.scrollBy({ top: el.getBoundingClientRect().top - r.top, behavior: 'instant' as ScrollBehavior });
    };
    place();
    // Klawiatura i czytnik ekranu też wracają do otwartego wiersza, a nie na początek strony
    document.querySelector<HTMLElement>(`[data-row="${r.id}"] a`)?.focus({ preventScroll: true });
    // Karty i wykresy nad listą wczytują się osobno i ją przesuwają: poprawiamy, dopóki użytkownik sam nie ruszy strony
    const ro = new ResizeObserver(place);
    ro.observe(document.body);
    const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
    const stop = () => { ro.disconnect(); clearTimeout(timer); events.forEach((e) => window.removeEventListener(e, stop)); };
    const timer = setTimeout(stop, 3000);
    events.forEach((e) => window.addEventListener(e, stop, { passive: true }));
    return stop;
  }, [ready]);

  const more = useCallback(() => { saved.set(key, { shown: shown + page }); redraw((n) => n + 1); }, [key, shown, page]);
  /**
   * Atrybuty wiersza `<tr>`: kliknięcie w dowolnym miejscu otwiera szczegóły, a z Ctrl/⌘ lub środkowym przyciskiem w nowej karcie.
   * W wierszu musi być też zwykły `<Link state={FROM_LIST}>`: dla klawiatury, czytnika ekranu i menu pod prawym przyciskiem.
   */
  const rowProps = (path: string, id: number) => ({
    'data-row': id,
    className: 'click',
    onClick: (e: React.MouseEvent<HTMLElement>) => {
      const onLink = !!(e.target as HTMLElement).closest('a');
      if (e.metaKey || e.ctrlKey || e.shiftKey) { if (!onLink) window.open(path, '_blank'); return; }
      saved.set(key, { shown, row: { id, top: e.currentTarget.getBoundingClientRect().top } });
      if (!onLink) nav(path, { state: FROM_LIST });
    },
    onAuxClick: (e: React.MouseEvent<HTMLElement>) => {
      if (e.button === 1 && !(e.target as HTMLElement).closest('a, button, form')) window.open(path, '_blank');
    },
  });
  return { shown, more, rowProps };
}

/** Link „← Lista” na stronie szczegółów: gdy przyszliśmy z listy, działa jak „Wstecz” (zostają filtry i miejsce na liście). */
export function useBackToList() {
  const { state } = useLocation();
  const nav = useNavigate();
  return (e: React.MouseEvent) => {
    if (!(state as { fromList?: boolean } | null)?.fromList || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    nav(-1);
  };
}
