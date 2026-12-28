import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import type { Me } from '../api';
import { openGuideWindow } from '../guideWindow';
import { t } from '../i18n';
import { MOTION } from '../motion';
import { FRESH, loadTour, saveTour, type TourSave, type TourStatus } from '../tourState';
import { useVehicle } from '../vehicle';
import Icon from './Icon';

/**
 * Samouczek dla nowych użytkowników: podświetla prawdziwe elementy aplikacji (atrybut data-tour) i prowadzi
 * od połączenia Tesli do pierwszych danych. Niczego nie blokuje, więc w każdej chwili można klikać obok.
 */

/** Co użytkownik już zrobił, a czego nie widać w danych konta: stan auta sprawdzany na żądanie i dodane miejsca. */
type Fact = 'key' | 'telemetry' | 'place';

interface Step {
  id: string;
  title: string;
  text: string;
  /** Strona, na której jest krok */
  route: string;
  /** Selektor CSS podświetlanych elementów; bez niego okienko jest na środku ekranu */
  target?: string;
  /** Krok z zadaniem: true = zrobione. Brak = krok tylko do przeczytania */
  done?: boolean;
  /** false = krok nie ma teraz sensu (np. klucz bez auta) */
  when?: boolean;
}

interface Ctx {
  status: TourStatus;
  start: (step?: string) => void;
  resume: () => void;
  report: (fact: Fact, id: string, ok: boolean) => void;
}

const TourContext = createContext<Ctx>({ status: 'done', start: () => {}, resume: () => {}, report: () => {} });
export const useTour = () => useContext(TourContext);

const isPhone = () => window.matchMedia('(max-width: 700px)').matches;

export function TourProvider({ me, children }: { me: Me; children: ReactNode }) {
  const userId = me.user?.id ?? 0;
  const { vehicles } = useVehicle();
  const [save, setSave] = useState<TourSave>(() => loadTour(userId));
  const [facts, setFacts] = useState<Record<string, boolean>>({});

  const update = useCallback((s: TourSave) => { setSave(s); saveTour(userId, s); }, [userId]);
  const report = useCallback((fact: Fact, id: string, ok: boolean) => {
    setFacts((f) => (f[`${fact}:${id}`] === ok ? f : { ...f, [`${fact}:${id}`]: ok }));
  }, []);
  const start = useCallback((step = FRESH.step) => update({ status: 'active', step }), [update]);
  const resume = useCallback(() => update({ ...save, status: 'active' }), [update, save]);

  // Nowe konto bez Tesli i bez aut: samouczek zaczyna się sam, tylko raz
  useEffect(() => {
    if (save.status === 'new' && vehicles?.length === 0 && me.teslaConfigured && !me.teslaConnected && !me.user?.company) start();
  }, [save.status, vehicles, me.teslaConfigured, me.teslaConnected, me.user?.company, start]);

  const ctx = useMemo(() => ({ status: save.status, start, resume, report }), [save.status, start, resume, report]);
  return (
    <TourContext.Provider value={ctx}>
      {children}
      {save.status === 'active' && vehicles && <TourView me={me} save={save} update={update} facts={facts} />}
    </TourContext.Provider>
  );
}

function useSteps(me: Me, facts: Record<string, boolean>): Step[] {
  const { vehicles } = useVehicle();
  const { pathname } = useLocation();
  const cars = (vehicles ?? []).filter((v) => !v.sold_at);
  const has = cars.length > 0;
  const all = (fact: Fact) => has && cars.every((v) => facts[`${fact}:${v.vin}`]);
  const connected = !!me.teslaConnected;
  const many = cars.length > 1;
  const phone = isPhone();
  return [
    { id: 'welcome', route: '/', title: t('Witaj w Milevie!'),
      text: t('Przeprowadzę Cię przez aplikację krok po kroku: połączymy konto Tesli, dodamy klucz w aucie i włączymy zapis jazd. Zajmie to kilka minut, a samouczek możesz w każdej chwili zamknąć i wznowić.') },
    { id: 'settings', route: '/', target: '[data-tour="nav:/settings"]', done: pathname === '/settings', title: t('Otwórz Ustawienia'),
      text: t('Tu dodasz auto i miejsca ładowania. Kliknij podświetlony przycisk.') },
    { id: 'connect', route: '/settings', target: '[data-tour="tesla"]', done: connected, title: t('Połącz konto Tesli'),
      text: t('Kliknij „Połącz z Teslą” i zaloguj się na stronie Tesli tym samym kontem, co w aplikacji Tesla. Zostaw zaznaczone wszystkie uprawnienia. Po powrocie samouczek ruszy dalej sam.') },
    { id: 'cars', route: '/settings', when: connected || has, target: has ? '[data-tour="cars"]' : '[data-tour="tesla"]', done: has ? undefined : false,
      title: has ? t('Twoje auta') : t('Nie widzę jeszcze auta'),
      text: has ? t('Auta z konta Tesli są już na liście. Możesz zmienić nazwę, wpisać pojemność nowej baterii i kliknąć „Pobierz wygląd z Tesli”, żeby zobaczyć swój kolor i felgi.')
        : t('Konto Tesli jest połączone, ale lista aut jest pusta. Kliknij „Odśwież listę aut”.') },
    { id: 'key', route: '/settings', when: has, target: '[data-tour="key"], [data-tour="check"]', done: all('key'), title: t('Dodaj klucz Milevy w aucie'),
      text: `${phone ? t('Stuknij „Dodaj klucz” i zatwierdź go w aplikacji Tesla. Potem w aucie przyłóż kartę do czytnika na konsoli.')
        : t('Ten krok zrób na telefonie z aplikacją Tesla: otwórz tam Milevę, wejdź w Ustawienia i stuknij „Dodaj klucz”. Potem w aucie przyłóż kartę do czytnika na konsoli.')} ${many
        ? t('Powtórz to przy każdym aucie i kliknij „Sprawdź”.') : t('Na koniec kliknij „Sprawdź”.')}` },
    { id: 'telemetry', route: '/settings', when: has, target: '[data-tour="telemetry"]', done: all('telemetry'), title: t('Włącz telemetrię'),
      text: `${many ? t('Kliknij „Włącz telemetrię” przy każdym aucie.') : t('Kliknij „Włącz telemetrię”.')} ${t('Od tej chwili auto samo wysyła dane o jazdach i ładowaniach. Uśpione auto zacznie po przebudzeniu, zwykle w kilka minut.')}` },
    { id: 'places', route: '/settings', target: '[data-tour="places"]', done: !!facts['place:any'], title: t('Dodaj dom i cenę prądu'),
      text: t('Wpisz nazwę, współrzędne i cenę za kWh, a potem kliknij „Dodaj”. Współrzędne skopiujesz np. z Map Google. Mileva policzy z tego koszt ładowań i pogrupuje trasy, np. Dom → Praca.') },
    { id: 'drives', route: '/drives', target: '[data-tour="nav:/drives"]', title: t('Jazdy'),
      text: t('Każda jazda zapisze się tu sama: trasa na mapie, zużycie i koszt. Pierwsza pojawi się po pierwszym przejeździe.') },
    { id: 'charges', route: '/charges', target: '[data-tour="nav:/charges"]', title: t('Ładowania'),
      text: t('Tu zobaczysz każde ładowanie: energię, koszt i krzywą mocy, a także podsumowanie miesięcy.') },
    { id: 'analysis', route: '/analysis', target: '[data-tour="nav:/analysis"]', title: t('Analiza'),
      text: t('Podsumowania z wybranego okresu: zużycie, koszty, najczęstsze trasy i postoje. Najwięcej pokaże po kilku tygodniach.') },
    { id: 'battery', route: '/battery', target: phone ? '[data-tour="more"]' : '[data-tour="nav:/battery"]', title: t('Bateria'),
      text: phone ? t('Kondycja baterii i jej zmiany w czasie. Na telefonie ta zakładka jest pod przyciskiem „Więcej”.') : t('Kondycja baterii i jej zmiany w czasie.') },
    { id: 'finish', route: '/', title: t('To wszystko!'),
      text: has ? t('Panel pokaże stan auta, gdy tylko wyśle ono pierwsze dane. Samouczek i film znajdziesz zawsze w Ustawieniach, w sekcji „Pomoc na start”.')
        : t('Żeby zobaczyć swoje dane, połącz jeszcze konto Tesli. Samouczek i film znajdziesz zawsze w Ustawieniach, w sekcji „Pomoc na start”.') },
  ];
}

interface Rect { x: number; y: number; w: number; h: number }
const PAD = 8, GAP = 14, EDGE = 12;

/** Widoczne elementy pasujące do selektora (menu boczne i dolny pasek mają te same znaczniki, widać tylko jedno z nich). */
const visible = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].filter((e) => {
  const r = e.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
});
const isFixed = (el: HTMLElement) => !!el.closest('.sidebar, .tabbar, .topbar');

/** Położenie podświetlanych elementów, śledzone przy przewijaniu i zmianach układu strony. */
function useRects(selector: string | undefined): Rect[] {
  const [rects, setRects] = useState<Rect[]>([]);
  useEffect(() => {
    if (!selector) { setRects([]); return; }
    let last = '', raf = 0;
    const tick = () => {
      const next = visible(selector).map((e) => {
        const r = e.getBoundingClientRect();
        return { x: Math.round(r.x) - PAD, y: Math.round(r.y) - PAD, w: Math.round(r.width) + 2 * PAD, h: Math.round(r.height) + 2 * PAD };
      });
      const sig = JSON.stringify(next);
      if (sig !== last) { last = sig; setRects(next); }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [selector]);
  return rects;
}

/** Prostokąt obejmujący wszystkie podświetlone elementy, żeby okienko żadnego nie zasłoniło. */
const union = (rs: Rect[]): Rect => {
  const x = Math.min(...rs.map((r) => r.x)), y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, h: Math.max(...rs.map((r) => r.y + r.h)) - y };
};

/** Miejsce okienka obok elementu: pod, nad, po prawej, po lewej; gdy nigdzie się nie mieści, w rogu ekranu. */
function place(r: Rect, w: number, h: number): CSSProperties {
  const vw = window.innerWidth, vh = window.innerHeight;
  const left = Math.max(EDGE, Math.min(r.x, vw - w - EDGE));
  const top = Math.max(EDGE, Math.min(r.y, vh - h - EDGE));
  const right = r.x + r.w + GAP;
  if (r.w < 320 && right + w + EDGE <= vw) return { left: right, top };
  if (r.y + r.h + GAP + h + EDGE <= vh) return { left, top: r.y + r.h + GAP };
  if (r.y - GAP - h >= EDGE) return { left, top: r.y - GAP - h };
  if (right + w + EDGE <= vw) return { left: right, top };
  if (r.x - GAP - w >= EDGE) return { left: r.x - GAP - w, top };
  return { right: EDGE, bottom: EDGE };
}

function TourView({ me, save, update, facts }: { me: Me; save: TourSave; update: (s: TourSave) => void; facts: Record<string, boolean> }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const steps = useSteps(me, facts);
  const found = steps.findIndex((s) => s.id === save.step);
  const index = found < 0 ? 0 : found;
  const step = steps[index];
  const here = pathname === step.route || step.id === 'settings';
  const target = here ? step.target : undefined;
  const rects = useRects(target);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 360, h: 220 });

  const go = useCallback((dir: 1 | -1) => {
    let i = index + dir;
    while (steps[i]?.when === false) i += dir;
    const next = steps[i];
    if (!next) return;
    update({ status: 'active', step: next.id });
    if (pathname !== next.route) navigate(next.route);
  }, [index, steps, update, pathname, navigate]);

  const task = step.done !== undefined;
  const done = step.done === true;

  // Zapamiętaj, że krok czeka na zrobienie. Połączenie Tesli kończy się powrotem na świeżo wczytaną stronę
  useEffect(() => {
    if (task && !done && !save.waiting) update({ ...save, waiting: true });
  }, [task, done, save, update]);

  // Zrobione: krótka chwila na zobaczenie efektu i następny krok
  const goRef = useRef(go);
  goRef.current = go;
  const advance = !!save.waiting && done;
  useEffect(() => {
    if (!advance) return;
    const id = window.setTimeout(() => goRef.current(1), step.id === 'settings' ? 0 : 1100);
    return () => window.clearTimeout(id);
  }, [advance, step.id]);

  // Krok, który stracił sens (np. auto odłączone w trakcie), pomijamy
  const gone = step.when === false;
  useEffect(() => { if (gone) goRef.current(1); }, [gone]);

  // Przewiń do elementu, gdy się pojawi. Druga próba po wczytaniu reszty strony, bo karty wyżej mogą go przesunąć
  const hasTarget = rects.length > 0;
  useEffect(() => {
    if (!target || !hasTarget) return;
    const scroll = () => {
      const el = visible(target)[0];
      if (!el || isFixed(el)) return;
      const r = el.getBoundingClientRect();
      const phone = isPhone();
      const top = phone ? 84 : Math.max(90, (window.innerHeight - r.height) / 3);
      if (Math.abs(r.top - top) > 40) window.scrollTo({ top: window.scrollY + r.top - top, behavior: MOTION ? 'smooth' : 'auto' });
    };
    scroll();
    const id = window.setTimeout(scroll, 900);
    // Gdy użytkownik sam przewija, nie poprawiamy położenia
    const stop = () => window.clearTimeout(id);
    window.addEventListener('wheel', stop, { passive: true, once: true });
    window.addEventListener('touchmove', stop, { passive: true, once: true });
    return () => { stop(); window.removeEventListener('wheel', stop); window.removeEventListener('touchmove', stop); };
  }, [target, hasTarget]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setSize((s) => (s.w === el.offsetWidth && s.h === el.offsetHeight ? s : { w: el.offsetWidth, h: el.offsetHeight }));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  if (gone) return null;
  const last = index === steps.length - 1;
  const center = here && !step.target;
  const phone = isPhone();
  // Telefon: okienko na dole nad paskiem zakładek; gdy podświetlony element jest w dolnej połowie strony, na górze
  const first = rects[0];
  const low = !!first && first.y > window.innerHeight * 0.45 && first.y < window.innerHeight - 80;
  const cls = `tour-box${center ? ' center' : ''}${phone && !center ? (low ? ' dock-top' : ' dock') : ''}`;
  const style = center || phone ? undefined : first ? place(union(rects), size.w, size.h) : { right: EDGE, bottom: EDGE };

  return createPortal(
    <>
      {(center || rects.length > 0) && (
        <svg className="tour-shade" aria-hidden>
          <defs><mask id="tour-mask"><rect width="100%" height="100%" fill="#fff" />
            {rects.map((r, i) => <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} rx={16} fill="#000" />)}</mask></defs>
          <rect width="100%" height="100%" fill="rgba(3,5,20,.5)" mask="url(#tour-mask)" />
          {rects.map((r, i) => <rect key={i} className="tour-ring" x={r.x} y={r.y} width={r.w} height={r.h} rx={16} />)}
        </svg>
      )}
      <div ref={box} className={cls} style={style} role="dialog" aria-label={t('Samouczek')}>
        <div className="tour-head">
          <span className="tour-count">{t('Krok {n} z {m}', { n: index + 1, m: steps.length })}</span>
          <button type="button" className="tour-close" aria-label={t('Zamknij samouczek')} title={t('Zamknij samouczek')}
            onClick={() => update({ ...save, status: last ? 'done' : 'paused' })}>×</button>
        </div>
        <div className="tour-bar"><i style={{ width: `${((index + 1) / steps.length) * 100}%` }} /></div>
        <div aria-live="polite">
          <h3>{step.title}</h3>
          <p>{step.text}</p>
          {task && done && <p className="tour-ok"><Icon name="check" size={18} />{t('Zrobione')}</p>}
        </div>
        <div className="tour-actions">
          {index > 0 && <button type="button" className="ghost small" onClick={() => go(-1)}>{t('Wstecz')}</button>}
          {step.id === 'welcome' && <button type="button" className="ghost small" onClick={() => void openGuideWindow()}>{t('Pokaż film w osobnym oknie')}</button>}
          <span className="tour-gap" />
          {!here ? <button type="button" className="small" onClick={() => navigate(step.route)}>{t('Wróć do tego kroku')}</button>
            : last ? <button type="button" className="small" onClick={() => update({ status: 'done', step: FRESH.step })}>{t('Zakończ')}</button>
            : task && !done && step.id !== 'settings' ? <button type="button" className="ghost small" onClick={() => go(1)}>{t('Pomiń krok')}</button>
            : <button type="button" className="small" onClick={() => go(1)}>{index === 0 ? t('Zaczynamy') : t('Dalej')}</button>}
        </div>
      </div>
    </>,
    document.body,
  );
}

/** Przycisk startu albo wznowienia samouczka (Panel nowego użytkownika i Ustawienia). */
export function TourButton() {
  const { status, start, resume } = useTour();
  const navigate = useNavigate();
  if (status === 'active') return null;
  if (status === 'paused') return (
    <>
      <button type="button" onClick={resume}>{t('Wznów samouczek')}</button>
      <button type="button" className="ghost" onClick={() => { start(); navigate('/'); }}>{t('Od początku')}</button>
    </>
  );
  return <button type="button" onClick={() => { start(); navigate('/'); }}>{t('Uruchom samouczek')}</button>;
}
