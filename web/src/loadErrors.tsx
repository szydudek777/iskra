import { createContext, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { LoadError } from './components/Loading';

export interface Failure { message: string; status: number; retry: () => void }
type Report = (f: Failure) => () => void;

/** Tu useApi zgłasza nieudane pobranie. Dostaje w zamian funkcję, która zgłoszenie wycofuje. */
export const LoadErrorsContext = createContext<Report>(() => () => {});

/**
 * Jeden komunikat na ekran: każda karta pobiera dane osobno, a przy awarii serwera nie chcemy pięciu takich samych błędów.
 * „Spróbuj ponownie” powtarza wszystkie nieudane pobrania.
 */
export function LoadErrors({ children }: { children: ReactNode }) {
  const [failures, setFailures] = useState<Failure[]>([]);
  const report = useCallback<Report>((f) => {
    setFailures((l) => [...l, f]);
    return () => setFailures((l) => l.filter((x) => x !== f));
  }, []);
  const retry = () => {
    // Przycisk zaraz zniknie, więc fokus klawiatury zostaje na początku treści
    document.querySelector<HTMLElement>('main')?.focus({ preventScroll: true });
    failures.forEach((f) => f.retry());
  };
  const first = failures[0];
  return (
    <LoadErrorsContext.Provider value={report}>
      {first && <LoadError message={first.message} status={first.status} onRetry={retry} />}
      {children}
    </LoadErrorsContext.Provider>
  );
}

/** Zgłasza błąd na ekranie, dopóki trwa (null = nie ma błędu). */
export function useReportFailure(report: Report, failure: Omit<Failure, 'retry'> | null, retry: () => void) {
  const message = failure?.message, status = failure?.status;
  const f = useMemo(() => (message === undefined ? null : { message, status: status!, retry }), [message, status, retry]);
  useEffect(() => (f ? report(f) : undefined), [f, report]);
}
