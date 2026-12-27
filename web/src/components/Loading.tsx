import type { ReactNode } from 'react';
import { t } from '../i18n';

/** Nie udało się pobrać danych: co się stało i co można zrobić. */
export function LoadError({ message, status, onRetry, title }: { message: string; status?: number; onRetry: () => void; title?: string }) {
  // Sesja wygasła: ponowna próba nic nie da, trzeba się zalogować
  const expired = status === 401;
  return (
    <div className="card load-error" role="alert">
      <div>
        <b>{title ?? (expired ? t('Sesja wygasła') : t('Nie udało się wczytać danych'))}</b>
        <p className="muted">{expired ? t('Zaloguj się jeszcze raz, żeby zobaczyć swoje dane.') : message}</p>
      </div>
      <button type="button" onClick={expired ? () => window.location.reload() : onRetry}>{expired ? t('Zaloguj się') : t('Spróbuj ponownie')}</button>
    </div>
  );
}

/**
 * Miejsce na dane, których jeszcze nie ma: w trakcie pobierania zarys (children), przy braku auta czy jazdy tekst z serwera.
 * Przy innym błędzie nic, bo komunikat z przyciskiem jest na górze ekranu (LoadErrors).
 */
export function Pending({ of, children }: { of: { error: string | null; missing: string | null }; children: ReactNode }) {
  if (of.missing) return <p className="error">{of.missing}</p>;
  if (of.error) return null;
  return <div className="skel" aria-busy="true"><span className="sr-only">{t('Wczytuję dane…')}</span>{children}</div>;
}

const times = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Szary pasek w miejscu tekstu. */
export const SkelLine = ({ w = '60%', h = 14 }: { w?: string | number; h?: number }) => <span className="skel-line" style={{ width: w, height: h }} />;

export const SkelTitle = () => <h2><SkelLine w={220} h={20} /></h2>;

/** Rząd kafelków z liczbami. */
export const SkelStats = ({ n = 4 }: { n?: number }) => (
  <div className="grid">{times(n).map((i) => <div key={i} className="card stat"><SkelLine w="55%" /><SkelLine w="75%" h={26} /><SkelLine w="65%" h={12} /></div>)}</div>
);

export const SkelChart = () => <div className="card chart" />;

/** Lista: jazdy, ładowania, wersje. */
export const SkelRows = ({ n = 8 }: { n?: number }) => (
  <div className="card flush">{times(n).map((i) => <div key={i} className="skel-row"><SkelLine w="24%" /><SkelLine w="34%" /><SkelLine w="16%" /></div>)}</div>
);

/** Krótka lista w karcie (Ostatnie jazdy na Panelu). */
export const SkelList = () => <>{times(5).map((i) => <div key={i} className="skel-row"><SkelLine w="55%" /><SkelLine w="20%" /></div>)}</>;

/** Nagłówek, kafelki i wykres: tak wygląda większość zakładek z wykresami. */
export const SkelSection = ({ stats = 3 }: { stats?: number }) => <><SkelTitle /><SkelStats n={stats} /><div className="skel-gap" /><SkelChart /></>;

/** Karty o wysokości zbliżonej do kart Panelu. */
export const SkelDashboard = () => (
  <>
    <header className="dash-head"><div><SkelLine w={170} h={12} /><h1><SkelLine w={280} h={30} /></h1></div></header>
    <div className="dash-grid"><div className="card hero span2 skel-hero" />{times(6).map((i) => <div key={i} className="card skel-tile"><SkelLine w="50%" /><SkelLine w="70%" h={30} /><SkelLine w="60%" h={12} /></div>)}</div>
  </>
);

/** Ekran, którego kod jeszcze się pobiera. */
export const PageLoading = () => (
  <Pending of={{ error: null, missing: null }}><h1><SkelLine w={180} h={30} /></h1><SkelSection stats={4} /></Pending>
);
