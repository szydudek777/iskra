import type { Charge } from '../api';
import { useApi } from '../hooks';
import { fmt, fmtDate, fmtDuration, place } from '../format';

export default function Charges() {
  const { data, error } = useApi<Charge[]>('/api/charges?limit=200');
  return (
    <>
      <h1>Ładowania</h1>
      {error && <p className="error">{error}</p>}
      {data && !data.length && <p className="muted">Brak zapisanych ładowań.</p>}
      {data && data.length > 0 && (
        <div className="card">
          <table>
            <thead><tr><th>Start</th><th>Miejsce</th><th>Bateria</th><th>Energia</th><th className="hide-sm">Maks. moc</th><th className="hide-sm">Czas</th><th>Koszt</th></tr></thead>
            <tbody>
              {data.map((c) => (
                <tr key={c.id}>
                  <td>{fmtDate(c.started_at)}{!c.ended_at && <span className="pill on" style={{ marginLeft: 6 }}>trwa</span>}</td>
                  <td>{place(c.place, c.lat, c.lon)}{c.fast_charger && <span className="pill" style={{ marginLeft: 6 }}>DC</span>}</td>
                  <td>{fmt(c.start_soc, 0, '%')} → {fmt(c.end_soc, 0, '%')}</td>
                  <td>{fmt(c.energy_added_kwh, 1, 'kWh')}</td>
                  <td className="hide-sm">{fmt(c.max_power_kw, 0, 'kW')}</td>
                  <td className="hide-sm">{fmtDuration(c.duration_min)}</td>
                  <td>{fmt(c.cost_pln, 2, 'zł')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
