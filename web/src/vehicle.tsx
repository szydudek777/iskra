import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, type Vehicle } from './api';

interface Ctx {
  vehicles: Vehicle[] | null;
  vin: string | null;
  vehicle: Vehicle | null;
  select: (vin: string) => void;
  reload: () => void;
}

const VehicleContext = createContext<Ctx>({ vehicles: null, vin: null, vehicle: null, select: () => {}, reload: () => {} });
const KEY = 'iskra.vin';

/** Lista aut i aktualnie wybrane auto (zapamiętane w przeglądarce). */
export function VehicleProvider({ children }: { children: ReactNode }) {
  const [vehicles, setVehicles] = useState<Vehicle[] | null>(null);
  const [vin, setVin] = useState<string | null>(() => localStorage.getItem(KEY));

  const reload = useCallback(() => {
    api<Vehicle[]>('/api/vehicles').then(setVehicles).catch(() => setVehicles([]));
  }, []);
  useEffect(() => { reload(); }, [reload]);

  // Gdy zapamiętanego auta nie ma na liście, wybierz pierwsze
  useEffect(() => {
    if (vehicles?.length && !vehicles.some((v) => v.vin === vin)) setVin(vehicles[0].vin);
  }, [vehicles, vin]);

  const select = useCallback((v: string) => { localStorage.setItem(KEY, v); setVin(v); }, []);
  const vehicle = useMemo(() => vehicles?.find((v) => v.vin === vin) ?? null, [vehicles, vin]);
  return <VehicleContext.Provider value={{ vehicles, vin: vehicle?.vin ?? null, vehicle, select, reload }}>{children}</VehicleContext.Provider>;
}

export const useVehicle = () => useContext(VehicleContext);

/** Dokleja ?vin= wybranego auta do adresu API. Zwraca null, dopóki auto nie jest znane. */
export function useVinPath(path: string): string | null {
  const { vin, vehicles } = useVehicle();
  if (!vehicles) return null;
  if (!vin) return vehicles.length ? null : path;
  return `${path}${path.includes('?') ? '&' : '?'}vin=${encodeURIComponent(vin)}`;
}

const text = (x: unknown) => (typeof x === 'string' && x.trim() ? x.trim() : null);

/** Nazwa auta: wpisana w Iskrze, potem nazwa z auta, potem model z VIN; pusty tekst traktujemy jak brak. */
export const vehicleName = (v: Vehicle | null | undefined) => {
  if (!v) return '';
  const model = ({ '3': 'Model 3', Y: 'Model Y', S: 'Model S', X: 'Model X' } as Record<string, string>)[v.vin.charAt(3)];
  return text(v.name) ?? text(v.state?.VehicleName) ?? model ?? v.vin;
};
