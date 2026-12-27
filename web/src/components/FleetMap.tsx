import { CircleMarker, MapContainer, Tooltip } from 'react-leaflet';
import type { LatLngExpression } from 'leaflet';
import { t } from '../i18n';
import { BaseLayer, Fit } from './RouteMap';

export interface Parked { vin: string; name: string; lat: number; lon: number; place: string | null }

/** Auta stojące obok siebie (ok. 100 m), np. na parkingu firmy, mają jeden znacznik, bo podpisy zasłaniałyby się nawzajem. */
function group(cars: Parked[]): Parked[][] {
  const near = (a: Parked, b: Parked) => Math.abs(a.lat - b.lat) < 0.001 && Math.abs(a.lon - b.lon) < 0.001 / Math.cos((a.lat * Math.PI) / 180);
  const out: Parked[][] = [];
  for (const c of cars) (out.find((g) => near(g[0], c)) ?? out[out.push([]) - 1]).push(c);
  return out;
}

/** Mapa zaparkowanych aut floty. `focus` = auto wybrane w tabeli: mapa przybliża się do niego. */
export default function FleetMap({ cars, focus }: { cars: Parked[]; focus: string | null }) {
  const groups = group(cars);
  const chosen = cars.find((c) => c.vin === focus);
  const all = (chosen ? [chosen] : cars).map((c) => [c.lat, c.lon] as [number, number]);
  // Kilkaset metrów wokół skrajnych aut, żeby pojedyncze auto nie wypełniło mapy maksymalnym zbliżeniem
  const lats = all.map((p) => p[0]), lons = all.map((p) => p[1]), m = 0.004;
  const bounds: [number, number][] = [[Math.min(...lats) - m, Math.min(...lons) - m], [Math.max(...lats) + m, Math.max(...lons) + m]];
  // Stały podpis ma znacznik, obok którego jest miejsce; pozostałe podpisujemy po najechaniu albo dotknięciu
  const [h, w] = [bounds[1][0] - bounds[0][0], bounds[1][1] - bounds[0][1]];
  const alone = (g: Parked[]) => groups.every((o) => o === g || Math.abs(o[0].lat - g[0].lat) > h * 0.12 || Math.abs(o[0].lon - g[0].lon) > w * 0.35);
  return (
    <div className="map">
      <MapContainer center={all[0] as LatLngExpression} zoom={12} maxZoom={19} style={{ height: '100%' }} scrollWheelZoom>
        <BaseLayer />
        <Fit bounds={bounds} />
        {groups.map((g) => {
          const names = g.map((c) => c.name).join(', ');
          return (
            <CircleMarker key={g.map((c) => c.vin).join()} center={[g[0].lat, g[0].lon]} radius={g.length > 1 ? 12 : 9} pathOptions={{ color: '#8E7BFF', fillOpacity: 0.9 }}>
              <Tooltip key={String(alone(g))} permanent={alone(g)} direction="top">{g.length > 3 ? t('Aut: {n}', { n: g.length }) : names}</Tooltip>
            </CircleMarker>
          );
        })}
      </MapContainer>
    </div>
  );
}
