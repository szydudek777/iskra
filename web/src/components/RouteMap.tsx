import { MapContainer, Polyline, CircleMarker, Circle, Tooltip, useMap } from 'react-leaflet';
import { useEffect, useState } from 'react';
import type * as L from 'leaflet';
import type { LatLngBoundsExpression, LatLngExpression } from 'leaflet';
import { leafletLayer } from 'protomaps-leaflet';
import { LayeredPMTiles } from '../mapSource';
import { zorzaRules } from '../mapStyle';
import { getLang } from '../i18n';
import { effColor, fmt } from '../format';
import { MOTION } from '../motion';
import type { TrackPoint } from '../routePlayback';
import RoutePlayer from './RoutePlayer';

/** Trasa „rysuje się” na mapie: każdy odcinek po kolei (stroke-dashoffset). Po animacji czyścimy styl, żeby zoom nie ucinał linii. */
function drawIn(el: SVGPathElement | null | undefined, delay: number, duration: number) {
  if (!MOTION || !el || typeof el.getTotalLength !== 'function') return;
  const len = el.getTotalLength();
  if (!len) return;
  el.style.strokeDasharray = `${len}`;
  el.style.setProperty('--len', `${len}`);
  el.style.animation = `dash ${duration}s linear ${delay}s both`;
  el.addEventListener('animationend', () => { el.style.animation = ''; el.style.strokeDasharray = ''; }, { once: true });
}
const pathEl = (e: { target: { getElement?: () => Element | undefined } }) => e.target.getElement?.() as SVGPathElement | undefined;

export interface Seg { path: [number, number][]; wh_per_km: number | null; avg_speed_kmh: number | null; from_km: number; to_km: number }

export function Fit({ bounds }: { bounds: LatLngBoundsExpression | null }) {
  const map = useMap();
  // Dopasuj widok tylko, gdy zmienią się współrzędne (nie przy każdym odświeżeniu stanu na żywo)
  const key = JSON.stringify(bounds);
  useEffect(() => { if (bounds) map.fitBounds(bounds, { padding: [30, 30] }); }, [map, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/**
 * Podkład mapy: wektorowe kafelki Protomaps (dane OpenStreetMap) z plików PMTiles na naszym serwerze.
 * Przeglądarka pobiera fragmenty plików z tej samej domeny (Caddy, /maps/), więc położenie auta
 * nie trafia do żadnego zewnętrznego serwera kafelków. Pliki przygotowuje scripts/maps.sh.
 */
export const MAP_URL = '/maps/mileva.pmtiles';
export const MAP_OVERVIEW_URL = '/maps/mileva-swiat.pmtiles';
const ATTR = '<a href="https://protomaps.com" target="_blank" rel="noreferrer">Protomaps</a> &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>';

export function BaseLayer() {
  const map = useMap();
  useEffect(() => {
    // Styl Zorza (granatowy); nazwy miejsc w języku interfejsu, a gdy ich brak – nazwa lokalna
    const layer = leafletLayer({ url: new LayeredPMTiles(MAP_URL, MAP_OVERVIEW_URL), ...zorzaRules(getLang()), attribution: ATTR, maxDataZoom: 15 }) as unknown as L.Layer;
    layer.addTo(map);
    return () => { layer.remove(); };
  }, [map]);
  return null;
}

/** Mapa trasy. Gdy podano segmenty, trasa jest kolorowana zużyciem energii. */
export interface RangeCircle { radiusKm: number; color: string; label: string }

/** Prostokąt obejmujący okrąg o danym promieniu (do dopasowania widoku mapy). */
const circleBounds = (lat: number, lon: number, km: number): LatLngExpression[] => {
  const dLat = km / 111.32;
  const dLon = km / (111.32 * Math.cos((lat * Math.PI) / 180));
  return [[lat - dLat, lon - dLon], [lat + dLat, lon + dLon]];
};

export default function RouteMap({ points, segments, marker, small, circles, playback }: {
  points?: { lat: number; lon: number }[];
  segments?: Seg[];
  marker?: { lat: number; lon: number; label?: string } | null;
  small?: boolean;
  /** Okręgi zasięgu wokół znacznika */
  circles?: RangeCircle[];
  /** Punkty z czasem: pod mapą pojawia się odtwarzanie przejazdu */
  playback?: TrackPoint[];
}) {
  const [bar, setBar] = useState<HTMLDivElement | null>(null);
  const latlngs: LatLngExpression[] = (points ?? []).map((p) => [p.lat, p.lon]);
  const maxCircle = marker && circles?.length ? Math.max(...circles.map((c) => c.radiusKm)) : 0;
  const all = [...latlngs, ...(marker ? [[marker.lat, marker.lon] as LatLngExpression] : []),
    ...(maxCircle > 0 && marker ? circleBounds(marker.lat, marker.lon, maxCircle) : [])];
  const bounds = all.length > 1 ? (all as LatLngBoundsExpression) : null;
  const center: LatLngExpression = marker ? [marker.lat, marker.lon] : latlngs[0] ?? [52.23, 21.01];

  // Kolorowe odcinki (~1 km) według zużycia energii
  const segLines = (segments ?? []).map((s) => ({ line: s.path as LatLngExpression[], color: effColor(s.wh_per_km), s }));

  return (
    <>
    <div className={`map ${small ? 'small' : ''}`}>
      <MapContainer center={center} zoom={14} maxZoom={19} style={{ height: '100%' }} scrollWheelZoom>
        <BaseLayer />
        <Fit bounds={bounds} />
        {segLines.length
          ? segLines.map((l, i) => (
              <Polyline key={i} positions={l.line} pathOptions={{ color: l.color, weight: 5 }}
                eventHandlers={{ add: (e) => drawIn(pathEl(e), (i * 2.2) / segLines.length, 2.2 / segLines.length + 0.05) }}>
                <Tooltip sticky>{fmt(l.s.wh_per_km, 0, 'Wh/km')} · {fmt(l.s.avg_speed_kmh, 0, 'km/h')}</Tooltip>
              </Polyline>
            ))
          : latlngs.length > 1 && <Polyline positions={latlngs} pathOptions={{ color: '#8E7BFF', weight: 4 }} eventHandlers={{ add: (e) => drawIn(pathEl(e), 0, 2.2) }} />}
        {marker && circles?.filter((c) => c.radiusKm > 0).map((c) => (
          <Circle key={c.label} center={[marker.lat, marker.lon]} radius={c.radiusKm * 1000}
            pathOptions={{ color: c.color, weight: 2, fillColor: c.color, fillOpacity: 0.08, dashArray: '6 6' }}>
            <Tooltip sticky>{c.label}</Tooltip>
          </Circle>
        ))}
        {marker && (
          <CircleMarker center={[marker.lat, marker.lon]} radius={9} pathOptions={{ color: '#8E7BFF', fillOpacity: 0.9 }}>
            {marker.label && <Tooltip permanent direction="top">{marker.label}</Tooltip>}
          </CircleMarker>
        )}
        {playback && <RoutePlayer points={playback} bar={bar} />}
      </MapContainer>
    </div>
    {playback && <div className="route-player" ref={setBar} />}
    </>
  );
}
