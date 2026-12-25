import { useEffect, useMemo } from 'react';
import { MapContainer, useMap } from 'react-leaflet';
import type { LatLngBoundsExpression } from 'leaflet';
import { useApi } from '../hooks';
import { useVinPath } from '../vehicle';
import { periodQuery } from '../periods';
import { plural, t } from '../i18n';
import { BaseLayer, Fit } from './RouteMap';
import { HEAT_CSS, HEAT_TOP, HeatLayer } from '../heatLayer';

interface Heatmap { drives: number; max_passes: number; tracks: { drive_id: number; lines: [number, number][][] }[] }

function Heat({ data }: { data: Heatmap }) {
  const map = useMap();
  useEffect(() => {
    const layer = new HeatLayer(data.tracks.map((x) => x.lines), data.max_passes);
    layer.addTo(map);
    return () => { layer.remove(); };
  }, [map, data]);
  return null;
}

/** Analiza → Jazdy: wszystkie przejazdy z okresu na jednej mapie. Im bardziej czerwona droga, tym częściej tamtędy jeździsz. */
export default function DrivesHeatmap({ period }: { period: string }) {
  const { data, error } = useApi<Heatmap>(useVinPath(`/api/drives/heatmap?${periodQuery(period)}`));
  const bounds = useMemo<LatLngBoundsExpression | null>(() => {
    let s = 90, w = 180, n = -90, e = -180;
    for (const x of data?.tracks ?? []) for (const l of x.lines) for (const [lat, lon] of l) {
      s = Math.min(s, lat); n = Math.max(n, lat); w = Math.min(w, lon); e = Math.max(e, lon);
    }
    return s <= n ? [[s, w], [n, e]] : null;
  }, [data]);

  const missing = data ? data.drives - data.tracks.length : 0;
  const drivesWord = (n: number) => plural(n, ['jazda', 'jazdy', 'jazd'], ['drive', 'drives']);
  return (
    <>
      <h2>{t('Gdzie jeździsz')}</h2>
      {error && <p className="muted">{t('Nie udało się wczytać mapy przejazdów.')}</p>}
      {!data && !error && <div className="map" aria-busy="true" />}
      {data && !bounds && <p className="muted">{t('Brak zapisanych tras w wybranym okresie.')}</p>}
      {data && bounds && (
        <>
          <div className="map">
            <MapContainer bounds={bounds} maxZoom={19} style={{ height: '100%' }} scrollWheelZoom>
              <BaseLayer />
              <Fit bounds={bounds} />
              <Heat data={data} />
            </MapContainer>
          </div>
          <div className="heat-legend">
            <span>{t('Na mapie')}: {data.tracks.length} {drivesWord(data.tracks.length)}{missing > 0 && ` · ${t('bez zapisanej trasy: {n}', { n: missing })}`}</span>
            {data.max_passes > 1 && (
              <span className="heat-scale">
                {t('1 przejazd')}<i style={{ background: HEAT_CSS }} />{data.max_passes > HEAT_TOP ? `${HEAT_TOP}+` : data.max_passes} {plural(Math.min(data.max_passes, HEAT_TOP), ['przejazd', 'przejazdy', 'przejazdów'], ['pass', 'passes'])}
              </span>
            )}
          </div>
        </>
      )}
    </>
  );
}
