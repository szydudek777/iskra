import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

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
  const open = useCallback((path: string, id: number, el: HTMLElement) => {
    saved.set(key, { shown, row: { id, top: el.getBoundingClientRect().top } });
    nav(path, { state: { fromList: true } });
  }, [key, shown, nav]);
  return { shown, more, open };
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
