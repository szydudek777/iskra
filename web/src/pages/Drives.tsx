import { useNavigate, useSearchParams } from 'react-router-dom';
import type { Drive } from '../api';
import { useApi } from '../hooks';
import { useVinPath } from '../vehicle';
import { effColor, fmt, fmtDate, fmtDuration, place } from '../format';

export default function Drives() {
  const [params] = useSearchParams();
  const routeKey = params.get('route');
  const { data, error } = useApi<Drive[]>(useVinPath(`/api/drives?limit=200${routeKey ? `&route_key=${encodeURIComponent(routeKey)}` : ''}`));
  const nav = useNavigate();
  return (
    <>
      <h1>{routeKey ? 'Przejazdy tą trasą' : 'Jazdy'}</h1>
      {error && <p className="error">{error}</p>}
      {data && !data.length && <p className="muted">Brak zapisanych jazd. Pojawią się automatycznie po pierwszej przejażdżce.</p>}
      {data && data.length > 0 && (
        <div className="card flush">
          <table className="cards">
            <thead><tr><th>Start</th><th>Trasa</th><th>Dystans</th><th>Czas</th><th>Zużycie</th><th>Śr. prędkość</th><th>Bateria</th></tr></thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.id} className="click" onClick={() => nav(`/drives/${d.id}`)}>
                  <td className="title">{fmtDate(d.started_at)}{!d.ended_at && <span className="pill on" style={{ marginLeft: 6 }}>trwa</span>}</td>
                  <td data-label="Trasa" className="wrap">{place(d.start_place, d.start_lat, d.start_lon)} → {place(d.end_place, d.end_lat, d.end_lon)}</td>
                  <td data-label="Dystans">{fmt(d.distance_km, 1, 'km')}</td>
                  <td data-label="Czas">{fmtDuration(d.duration_min)}</td>
                  <td data-label="Zużycie"><span className="eff" style={{ background: effColor(d.wh_per_km) }} />{fmt(d.wh_per_km, 0, 'Wh/km')}</td>
                  <td data-label="Śr. prędkość">{fmt(d.avg_speed_kmh, 0, 'km/h')}</td>
                  <td data-label="Bateria">{fmt(d.start_soc, 0, '%')} → {fmt(d.end_soc, 0, '%')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
