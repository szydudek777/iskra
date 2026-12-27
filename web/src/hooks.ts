import { useContext, useEffect, useRef, useState, useCallback } from 'react';
import { api, ApiError } from './api';
import { LoadErrorsContext, useReportFailure } from './loadErrors';

/**
 * Pobiera dane z API (null = jeszcze nie pobieraj); reload() odświeża.
 * Błąd pokazuje się sam na górze ekranu z przyciskiem „Spróbuj ponownie”. Wyjątkiem jest brak danych (404, np. konto bez auta):
 * to nie awaria, więc tekst z serwera jest w `missing` i ekran sam decyduje, czy go pokazać.
 */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [failure, setFailure] = useState<{ message: string; status: number } | null>(null);
  const [tick, setTick] = useState(0);
  const lastPath = useRef<string | null>(null);
  useEffect(() => {
    // Brak adresu (np. auto bez jazd) albo inne auto: nie pokazuj starych danych
    setFailure(null);
    if (!path) { setData(null); lastPath.current = null; return; }
    if (lastPath.current !== path) { setData(null); lastPath.current = path; }
    let alive = true;
    api<T>(path).then((d) => alive && setData(d))
      .catch((e) => alive && setFailure({ message: String(e.message ?? e), status: e instanceof ApiError ? e.status : 0 }));
    return () => { alive = false; };
  }, [path, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  const gone = failure?.status === 404;
  useReportFailure(useContext(LoadErrorsContext), gone ? null : failure, reload);
  return { data, error: failure?.message ?? null, missing: gone ? failure.message : null, reload };
}
