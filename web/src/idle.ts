import { useEffect } from 'react';
import { api } from './api';

/** Po tylu minutach bez ruchu myszy, klawiatury czy dotyku Iskra sama wylogowuje. */
export const IDLE_MINUTES = 15;
const IDLE_MS = IDLE_MINUTES * 60_000;
const KEY = 'iskra.lastActivity';
const FLAG = 'iskra.idleLogout';

const now = () => Date.now();
const last = () => Number(localStorage.getItem(KEY)) || now();

/** Czy poprzednia sesja skończyła się automatycznym wylogowaniem (komunikat na ekranie logowania). */
export function takeIdleFlag(): boolean {
  const v = sessionStorage.getItem(FLAG) === '1';
  sessionStorage.removeItem(FLAG);
  return v;
}

/**
 * Wylogowuje po IDLE_MINUTES bez aktywności. Ostatnia aktywność jest w localStorage,
 * więc liczy się ruch w dowolnej karcie, a po wybudzeniu telefonu czy komputera
 * wylogowanie następuje od razu, jeśli minęło za dużo czasu.
 */
export function useIdleLogout(active: boolean, onLogout: () => void) {
  useEffect(() => {
    if (!active) return;
    let done = false;
    let lastWrite = 0;
    const touch = () => {
      const t = now();
      if (t - lastWrite > 5000) { lastWrite = t; localStorage.setItem(KEY, String(t)); }
    };
    const check = async () => {
      if (done || now() - last() < IDLE_MS) return;
      done = true;
      sessionStorage.setItem(FLAG, '1');
      localStorage.removeItem(KEY);
      try { await api('/api/logout', { method: 'POST' }); } catch { /* sesja i tak wygasa */ }
      onLogout();
    };
    // Po zalogowaniu albo otwarciu aplikacji sprawdź, czy przerwa nie była za długa
    if (localStorage.getItem(KEY)) check(); else touch();
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;
    events.forEach((e) => window.addEventListener(e, touch, { passive: true, capture: true }));
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    const timer = window.setInterval(check, 15_000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, touch, { capture: true }));
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(timer);
    };
  }, [active, onLogout]);
}

/** Po świeżym zalogowaniu licz czas od nowa. */
export function resetIdle() { localStorage.setItem(KEY, String(now())); }
