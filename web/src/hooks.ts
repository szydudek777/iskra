import { useEffect, useRef, useState, useCallback } from 'react';
import { api } from './api';

/** Pobiera dane z API (null = jeszcze nie pobieraj); reload() odświeża. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const lastPath = useRef<string | null>(null);
  useEffect(() => {
    // Brak adresu (np. auto bez jazd) albo inne auto: nie pokazuj starych danych
    if (!path) { setData(null); setError(null); lastPath.current = null; return; }
    if (lastPath.current !== path) { setData(null); lastPath.current = path; }
    let alive = true;
    api<T>(path).then((d) => alive && (setData(d), setError(null))).catch((e) => alive && setError(String(e.message ?? e)));
    return () => { alive = false; };
  }, [path, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, reload };
}
