import type { Charge } from '../api';
import { useApi } from '../hooks';
import { useVinPath } from '../vehicle';
import { fmt, fmtDate, fmtDuration, place } from '../format';

export default function Charges() {
  const { data, error } = useApi<Charge[]>(useVinPath('/api/charges?limit=200'));
  return (
    <>
      <h1>Ładowania</h1>
      {error && <p className="error">{error}</p>}
      {data && !data.length && <p className="muted">Brak zapisanych ładowań.</p>}
      {data && data.length > 0 && (
        <div className="card flush">
          <table className="cards">
            <thead><tr><th>Start</th><th>Miejsce</th><th>Bateria</th><th>Energia</th><th>Maks. moc</th><th>Czas</th><th>Koszt</th></tr></thead>
            <tbody>
              {data.map((c) => (
                <tr key={c.id}>
                  <td className="title">{fmtDate(c.started_at)}{!c.ended_at && <span className="pill on" style={{ marginLeft: 6 }}>trwa</span>}</td>
                  <td data-label="Miejsce" className="wrap">{place(c.place, c.lat, c.lon)}{c.fast_charger && <span className="pill" style={{ marginLeft: 6 }}>DC</span>}</td>
                  <td data-label="Bateria">{fmt(c.start_soc, 0, '%')} → {fmt(c.end_soc, 0, '%')}</td>
                  <td data-label="Energia">{fmt(c.energy_added_kwh, 1, 'kWh')}</td>
                  <td data-label="Maks. moc">{fmt(c.max_power_kw, 0, 'kW')}</td>
                  <td data-label="Czas">{fmtDuration(c.duration_min)}</td>
                  <td data-label="Koszt">{fmt(c.cost_pln, 2, 'zł')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
