import { MOTION } from '../motion';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApi } from '../hooks';
import { useVinPath } from '../vehicle';
import { effColor, fmt, fmtDate, fmtDuration } from '../format';
import MonthlyStats from '../components/MonthlyStats';
import IdleStats from '../components/IdleStats';

interface Bucket { bucket: number; drives: number; distance_km: number; wh_per_km: number }
interface RouteRow {
  route_key: string; drives: number; avg_distance_km: number; avg_duration_min: number; best_duration_min: number;
  avg_wh_per_km: number; best_wh_per_km: number; worst_wh_per_km: number; last_drive: string;
  start_lat: number | null; start_lon: number | null; end_lat: number | null; end_lon: number | null; start_place: string | null; end_place: string | null;
}

const axis = { stroke: '#A8AEDA', fontSize: 12 };
const loc = (name: string | null, lat: number | null, lon: number | null) => name ?? (lat !== null && lon !== null ? `${lat.toFixed(3)}, ${lon.toFixed(3)}` : '–');

function EffChart({ data, unit }: { data: Bucket[]; unit: string }) {
  const rows = data.map((b) => ({ ...b, label: `${b.bucket}${unit}`, wh: Math.round(b.wh_per_km) }));
  return (
    <div className="card chart">
      <ResponsiveContainer>
        <BarChart data={rows}>
          <CartesianGrid stroke="rgba(255,255,255,.08)" vertical={false} />
          <XAxis dataKey="label" {...axis} />
          <YAxis {...axis} unit=" Wh" />
          <Tooltip contentStyle={{ background: 'rgba(16,21,52,.95)', border: '1px solid rgba(255,255,255,.13)', borderRadius: 12 }} formatter={(v, _n, p) => [`${v} Wh/km (${p.payload.drives} jazd, ${Math.round(p.payload.distance_km)} km)`, 'Zużycie']} />
          <Bar isAnimationActive={MOTION} dataKey="wh">{rows.map((r, i) => <Cell key={i} fill={effColor(r.wh)} />)}</Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export default function Analysis() {
  const { data: eff } = useApi<{ bySpeed: Bucket[]; byTemp: Bucket[] }>(useVinPath('/api/stats/efficiency?period=365d'));
  const { data: routes } = useApi<RouteRow[]>(useVinPath('/api/routes'));
  return (
    <>
      <div className="between"><h1>Analiza tras i zużycia</h1><Link to="/activity" className="link">Aktywność w dowolnym okresie ›</Link></div>

      <MonthlyStats />

      <IdleStats />

      <h2>Najczęstsze trasy</h2>
      {routes && !routes.length && <p className="muted">Trasy pojawią się, gdy przejedziesz tę samą drogę co najmniej dwa razy. Dodaj miejsca (dom, praca) w Ustawieniach, żeby lepiej je grupować.</p>}
      {routes && routes.length > 0 && (
        <div className="card flush">
          <table className="cards">
            <thead><tr><th>Trasa</th><th>Przejazdy</th><th>Dystans</th><th>Czas śr. / najlepszy</th><th>Zużycie śr.</th><th>Najlepsze / najgorsze</th><th>Ostatnio</th></tr></thead>
            <tbody>
              {routes.map((r) => (
                <tr key={r.route_key}>
                  <td className="title"><Link to={`/drives?route=${encodeURIComponent(r.route_key)}`} className="link">{loc(r.start_place, r.start_lat, r.start_lon)} → {loc(r.end_place, r.end_lat, r.end_lon)}</Link></td>
                  <td data-label="Przejazdy">{r.drives}</td>
                  <td data-label="Dystans">{fmt(r.avg_distance_km, 1, 'km')}</td>
                  <td data-label="Czas śr. / najlepszy">{fmtDuration(r.avg_duration_min)} / {fmtDuration(r.best_duration_min)}</td>
                  <td data-label="Zużycie śr."><span className="eff" style={{ background: effColor(r.avg_wh_per_km) }} />{fmt(r.avg_wh_per_km, 0, 'Wh/km')}</td>
                  <td data-label="Najlepsze / najgorsze">{fmt(r.best_wh_per_km, 0)} / {fmt(r.worst_wh_per_km, 0, 'Wh/km')}</td>
                  <td data-label="Ostatnio">{fmtDate(r.last_drive)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2>Zużycie a średnia prędkość jazdy</h2>
      {eff && (eff.bySpeed.length ? <EffChart data={eff.bySpeed} unit=" km/h" /> : <p className="muted">Za mało danych.</p>)}

      <h2>Zużycie a temperatura na zewnątrz</h2>
      {eff && (eff.byTemp.length ? <EffChart data={eff.byTemp} unit="°C" /> : <p className="muted">Za mało danych.</p>)}
    </>
  );
}
