import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { LoadError } from './components/Loading';
import { api, ApiError, type Summary, type Vehicle } from './api';

interface Ctx {
  vehicles: Vehicle[] | null;
  vin: string | null;
  vehicle: Vehicle | null;
  /** Lista aut się nie wczytała i nie ma czego pokazać */
  failure: { message: string; status: number } | null;
  /** Osoba z firmy: tylko odczyt, bez przycisków zmieniających dane */
  readOnly: boolean;
  select: (vin: string) => void;
  reload: () => void;
}

const VehicleContext = createContext<Ctx>({ vehicles: null, vin: null, vehicle: null, failure: null, readOnly: false, select: () => {}, reload: () => {} });
const KEY = 'iskra.vin';

export interface LiveEvent { vin: string; online: boolean; driving: boolean; charging: boolean; summary: Summary; state: Record<string, unknown> }
// Osobny kontekst: dane na żywo przychodzą często i nie powinny odświeżać stron, które z nich nie korzystają
const LiveContext = createContext<Record<string, LiveEvent>>({});
/** Ostatni stan aut z podglądu na żywo (według VIN); puste, dopóki auto nic nie przyśle. */
export const useLive = () => useContext(LiveContext);

/** Lista aut i aktualnie wybrane auto (zapamiętane w przeglądarce). */
export function VehicleProvider({ role = null, children }: { /** Rola osoby z firmy; podgląd nie ma dostępu do pojedynczych aut */ role?: 'manager' | 'viewer' | null; children: ReactNode }) {
  const [vehicles, setVehicles] = useState<Vehicle[] | null>(null);
  const [vin, setVin] = useState<string | null>(() => localStorage.getItem(KEY));

  const [failure, setFailure] = useState<Ctx['failure']>(null);
  const reload = useCallback(() => {
    setFailure(null);
    if (role === 'viewer') { setVehicles([]); return; }
    api<Vehicle[]>('/api/vehicles').then(setVehicles).catch((e) => setFailure({ message: String(e.message ?? e), status: e instanceof ApiError ? e.status : 0 }));
  }, [role]);
  useEffect(() => { reload(); }, [reload]);

  // Jeden podgląd na żywo dla całej aplikacji (menu i Panel)
  const [live, setLive] = useState<Record<string, LiveEvent>>({});
  useEffect(() => {
    if (role) return; // podgląd na żywo ma tylko właściciel aut
    const es = new EventSource('/api/live');
    let opened = false;
    es.onmessage = (m) => { const e = JSON.parse(m.data) as LiveEvent; setLive((l) => ({ ...l, [e.vin]: e })); };
    // Po przerwie w połączeniu mogły nas ominąć zmiany, więc pobieramy bieżący stan
    es.onopen = () => {
      if (opened) api<Vehicle[]>('/api/vehicles').then((v) => { setVehicles(v); setFailure(null); setLive({}); }).catch(() => {});
      opened = true;
    };
    return () => es.close();
  }, [role]);

  // Gdy zapamiętanego auta nie ma na liście, wybierz pierwsze
  useEffect(() => {
    if (vehicles?.length && !vehicles.some((v) => v.vin === vin)) setVin(vehicles[0].vin);
  }, [vehicles, vin]);

  const select = useCallback((v: string) => { localStorage.setItem(KEY, v); setVin(v); }, []);
  const vehicle = useMemo(() => vehicles?.find((v) => v.vin === vin) ?? null, [vehicles, vin]);
  return <VehicleContext.Provider value={{ vehicles, vin: vehicle?.vin ?? null, vehicle, failure: vehicles ? null : failure, readOnly: !!role, select, reload }}><LiveContext.Provider value={live}>{children}</LiveContext.Provider></VehicleContext.Provider>;
}

export const useVehicle = () => useContext(VehicleContext);

/** Bez listy aut żaden ekran nie ma danych, więc zamiast niego pokazujemy błąd z ponowną próbą. */
export function VehiclesReady({ children }: { children: ReactNode }) {
  const { failure, reload } = useVehicle();
  return failure ? <LoadError {...failure} onRetry={reload} /> : children;
}

/** Dokleja ?vin= wybranego auta do adresu API. Zwraca null, dopóki auto nie jest znane. */
export function useVinPath(path: string): string | null {
  const { vin, vehicles } = useVehicle();
  if (!vehicles) return null;
  if (!vin) return vehicles.length ? null : path;
  return `${path}${path.includes('?') ? '&' : '?'}vin=${encodeURIComponent(vin)}`;
}

const text = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim() : null);

/** Numer VIN do pokazania; sprzedane auto ma w identyfikatorze dopisek po „~”. */
export const realVin = (vin: string) => vin.split('~')[0];

/** Nazwa auta: wpisana w Iskrze, potem nazwa z auta, potem model z VIN; pusty tekst traktujemy jak brak. */
export const vehicleName = (v: Vehicle | null | undefined) => {
  if (!v) return '';
  const model = ({ '3': 'Model 3', Y: 'Model Y', S: 'Model S', X: 'Model X' } as Record<string, string>)[v.vin.charAt(3)];
  return text(v.name) ?? text(v.state?.VehicleName) ?? model ?? realVin(v.vin);
};
