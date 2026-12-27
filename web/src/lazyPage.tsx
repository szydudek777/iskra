import { Component, lazy, type ComponentType, type ReactNode } from 'react';
import { LoadError } from './components/Loading';
import { t } from './i18n';

const RELOADED = 'mileva.reloadedAt';

/**
 * Ekran pobierany dopiero przy wejściu. Po wdrożeniu nowej wersji otwarta karta zna stare nazwy plików, których już nie ma:
 * wtedy odświeżamy stronę (najwyżej raz na minutę, żeby przy awarii nie wpaść w pętlę).
 */
export function lazyPage<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
  const page = lazy(() => load().catch((e) => {
    let last = Date.now();
    try { last = Number(sessionStorage.getItem(RELOADED)) || 0; } catch { /* bez zapisu nie odświeżamy sami */ }
    if (!navigator.onLine || Date.now() - last < 60_000) throw e;
    sessionStorage.setItem(RELOADED, String(Date.now()));
    window.location.reload();
    return new Promise<never>(() => {});
  }));
  return Object.assign(page, { preload: () => { load().catch(() => { /* spróbujemy przy wejściu na ekran */ }); } });
}

/** Zamiast pustej strony, gdy ekranu nie da się pobrać albo narysować. */
export class PageBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <LoadError title={t('Nie udało się otworzyć ekranu')} message={t('Sprawdź połączenie z internetem i spróbuj ponownie.')} onRetry={() => window.location.reload()} />;
  }
}
