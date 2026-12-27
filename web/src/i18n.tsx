import { createContext, Fragment, useCallback, useContext, useState, type ReactNode } from 'react';

/**
 * Języki interfejsu. Kluczem tłumaczenia jest polski tekst: t('Jazdy') zwraca „Drives” po angielsku,
 * a gdy tłumaczenia brakuje, zostaje tekst polski. Zmienne w tekście: t('Auta: {n}', { n: 2 }).
 */
export type Lang = 'pl' | 'en';
export const LANGS: { code: Lang; label: string; name: string }[] = [
  { code: 'pl', label: 'PL', name: 'Polski' },
  { code: 'en', label: 'EN', name: 'English' },
];
const KEY = 'evoke.lang';

/** Język z ustawienia w tej przeglądarce, a bez niego z języka przeglądarki (polski → PL, każdy inny → EN). */
export function detectLang(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'pl' || saved === 'en') return saved;
  } catch { /* prywatny tryb bez localStorage */ }
  const list = typeof navigator === 'undefined' ? [] : navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const l of list) {
    const code = l?.toLowerCase().slice(0, 2);
    if (code === 'pl') return 'pl';
    if (code === 'en') return 'en';
  }
  return list.length ? 'en' : 'pl';
}

let current: Lang = detectLang();
if (typeof document !== 'undefined') document.documentElement.lang = current;

// Słownik angielski to spory plik, więc pobiera go tylko ten, kto używa angielskiego
let EN: Record<string, string> = {};
let EN_PATTERNS: [RegExp, (m: RegExpMatchArray) => string][] = [];
const loadDict = async (l: Lang) => { if (l === 'en') ({ EN, EN_PATTERNS } = await import('./i18n.en')); };
/** Czeka na słownik przed pierwszym rysowaniem. Gdy się nie pobierze, aplikacja rusza z polskimi tekstami. */
export const dictReady = () => loadDict(current).catch(() => {});

export const getLang = () => current;
/** Locale do dat i liczb (en-GB: zegar 24-godzinny i kolejność dzień–miesiąc, jak w Europie). */
export const locale = () => (current === 'pl' ? 'pl-PL' : 'en-GB');

const fill = (s: string, vars?: Record<string, string | number>) =>
  vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;

/** Tekst interfejsu w bieżącym języku. */
export function t(pl: string, vars?: Record<string, string | number>): string {
  return fill(current === 'en' ? EN[pl] ?? pl : pl, vars);
}

/**
 * Tekst przysłany przez serwer (komunikat błędu, wskazówka, etykieta z Tesli): serwer mówi po polsku,
 * więc tłumaczymy dokładne dopasowanie albo wzorzec z liczbami. Nieznany tekst zostaje bez zmian.
 */
export function tServer(pl: string | null | undefined): string {
  if (!pl) return pl ?? '';
  if (current === 'pl') return pl;
  if (EN[pl]) return EN[pl];
  for (const [re, fn] of EN_PATTERNS) {
    const m = pl.match(re);
    if (m) return fn(m);
  }
  return pl;
}

/** Liczba z odmianą: po polsku 1 jazda / 2 jazdy / 5 jazd, po angielsku 1 drive / 2 drives. */
export function plural(n: number, pl: [string, string, string], en: [string, string]): string {
  if (current === 'en') return n === 1 ? en[0] : en[1];
  const a = Math.abs(n) % 100, b = a % 10;
  if (n === 1) return pl[0];
  return b >= 2 && b <= 4 && (a < 12 || a > 14) ? pl[1] : pl[2];
}

interface Ctx { lang: Lang; setLang: (l: Lang) => void }
const LangContext = createContext<Ctx>({ lang: current, setLang: () => {} });

/**
 * Trzyma wybrany język. Po zmianie cała aplikacja rysuje się od nowa (key),
 * więc teksty liczone poza komponentami też przechodzą na nowy język.
 */
export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setState] = useState<Lang>(current);
  const setLang = useCallback((l: Lang) => {
    try { localStorage.setItem(KEY, l); } catch { /* bez zapisu działa do odświeżenia */ }
    loadDict(l).catch(() => {}).then(() => {
      current = l;
      document.documentElement.lang = l;
      setState(l);
    });
  }, []);
  return <LangContext.Provider value={{ lang, setLang }}><Fragment key={lang}>{children}</Fragment></LangContext.Provider>;
}

export const useLang = () => useContext(LangContext);

/** Przełącznik języka PL / EN. */
export function LangSwitch({ className = '' }: { className?: string }) {
  const { lang, setLang } = useLang();
  return (
    <div className={`seg lang-switch ${className}`} role="group" aria-label={t('Język')}>
      {LANGS.map((l) => (
        <button key={l.code} type="button" className={lang === l.code ? 'on' : ''} aria-pressed={lang === l.code}
          title={l.name} lang={l.code} onClick={() => setLang(l.code)}>{l.label}</button>
      ))}
    </div>
  );
}
