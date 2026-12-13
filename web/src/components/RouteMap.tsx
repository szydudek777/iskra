import { MapContainer, TileLayer, Polyline, CircleMarker, Tooltip, useMap } from 'react-leaflet';
import { useEffect } from 'react';
import type { LatLngBoundsExpression, LatLngExpression } from 'leaflet';
import { effColor, fmt } from '../format';

export interface Seg { path: [number, number][]; wh_per_km: number | null; avg_speed_kmh: number | null; from_km: number; to_km: number }

function Fit({ bounds }: { bounds: LatLngBoundsExpression | null }) {
  const map = useMap();
  useEffect(() => { if (bounds) map.fitBounds(bounds, { padding: [30, 30] }); }, [map, bounds]);
  return null;
}

// Kafelki OpenStreetMap (bez klucza API), przyciemnione filtrem CSS .tiles-dark
const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

/** Mapa trasy. Gdy podano segmenty, trasa jest kolorowana zużyciem energii. */
export default function RouteMap({ points, segments, marker, small }: {
  points?: { lat: number; lon: number }[];
  segments?: Seg[];
  marker?: { lat: number; lon: number; label?: string } | null;
  small?: boolean;
}) {
  const latlngs: LatLngExpression[] = (points ?? []).map((p) => [p.lat, p.lon]);
  const all = [...latlngs, ...(marker ? [[marker.lat, marker.lon] as LatLngExpression] : [])];
  const bounds = all.length > 1 ? (all as LatLngBoundsExpression) : null;
  const center: LatLngExpression = marker ? [marker.lat, marker.lon] : latlngs[0] ?? [52.23, 21.01];

  // Kolorowe odcinki (~1 km) według zużycia energii
  const segLines = (segments ?? []).map((s) => ({ line: s.path as LatLngExpression[], color: effColor(s.wh_per_km), s }));

  return (
    <div className={`map ${small ? 'small' : ''}`}>
      <MapContainer center={center} zoom={14} style={{ height: '100%' }} scrollWheelZoom>
        <TileLayer url={TILES} attribution={ATTR} className="tiles-dark" maxZoom={19} />
        <Fit bounds={bounds} />
        {segLines.length
          ? segLines.map((l, i) => (
              <Polyline key={i} positions={l.line} pathOptions={{ color: l.color, weight: 5 }}>
                <Tooltip sticky>{fmt(l.s.wh_per_km, 0, 'Wh/km')} · {fmt(l.s.avg_speed_kmh, 0, 'km/h')}</Tooltip>
              </Polyline>
            ))
          : latlngs.length > 1 && <Polyline positions={latlngs} pathOptions={{ color: '#f5b041', weight: 4 }} />}
        {marker && (
          <CircleMarker center={[marker.lat, marker.lon]} radius={9} pathOptions={{ color: '#f5b041', fillOpacity: 0.9 }}>
            {marker.label && <Tooltip permanent direction="top">{marker.label}</Tooltip>}
          </CircleMarker>
        )}
      </MapContainer>
    </div>
  );
}
