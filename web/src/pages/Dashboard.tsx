import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Drive, Summary, Vehicle } from '../api';
import { useApi } from '../hooks';
import { CHARGE, GEAR, fmt, fmtDate, fmtDuration } from '../format';
import Stat from '../components/Stat';
import RouteMap from '../components/RouteMap';

interface LiveEvent { vin: string; online: boolean; driving: boolean; charging: boolean; summary: Summary; state: Record<string, unknown> }

export default function Dashboard({ teslaConnected }: { teslaConnected: boolean }) {
  const { data: vehicles } = useApi<Vehicle[]>('/api/vehicles');
  const { data: stats } = useApi<any>('/api/stats/summary?period=30d');
  const { data: drives } = useApi<Drive[]>('/api/drives?limit=5');
  const [live, setLive] = useState<Record<string, LiveEvent>>({});

  useEffect(() => {
    const es = new EventSource('/api/live');
    es.onmessage = (m) => { const e = JSON.parse(m.data) as LiveEvent; setLive((l) => ({ ...l, [e.vin]: e })); };
    return () => es.close();
  }, []);

  if (!vehicles) return null;
  if (!vehicles.length) {
    return (
      <div className="card">
        <h1>Witaj w Iskrze</h1>
        <p className="muted">
          {teslaConnected ? 'Konto Tesli jest połączone, ale nie widzę jeszcze żadnego auta. Odśwież listę w Ustawieniach.' : 'Połącz konto Tesli w Ustawieniach, żeby zobaczyć swoje auto.'}
        </p>
        <Link to="/settings"><button>Przejdź do ustawień</button></Link>
      </div>
    );
  }

  return (
    <>
      {vehicles.map((v) => {
        const l = live[v.vin];
        const s = l?.summary ?? v.summary;
        const online = l?.online ?? v.online;
        const updated = (l?.state._updatedAt as string) ?? v.updated_at;
        const status = l?.driving ? 'W trasie' : s.charge === 'charging' ? 'Ładuje się' : s.gear ? GEAR[s.gear] : 'Postój';
        return (
          <section key={v.vin}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <h1>{v.name ?? (v.state.VehicleName as string) ?? v.vin}</h1>
              <div className="row">
                <span className={`pill ${online ? 'on' : 'off'}`}>{online ? 'online' : 'offline'}</span>
                <span className="pill">{status}</span>
                <span className="muted" style={{ fontSize: 13 }}>aktualizacja {fmtDate(updated)}</span>
              </div>
            </div>
            <div className="grid">
              <div className="card stat">
                <div className="label">Bateria</div>
                <div className="value">{fmt(s.soc, 0, '%')}</div>
                <div className="sub">{fmt(s.rangeKm, 0, 'km zasięgu')}</div>
                <div className="battery"><div style={{ width: `${s.soc ?? 0}%` }} /></div>
              </div>
              <Stat label="Prędkość" value={fmt(s.speedKmh, 0, 'km/h')} sub={s.gear ? GEAR[s.gear] : undefined} />
              <Stat label="Ładowanie" value={s.charge ? CHARGE[s.charge] ?? s.charge : '–'} sub={s.chargePowerKw ? fmt(s.chargePowerKw, 1, 'kW') : undefined} />
              <Stat label="Temperatura" value={fmt(s.insideTemp, 0, '°C')} sub={`na zewnątrz ${fmt(s.outsideTemp, 0, '°C')}`} />
              <Stat label="Zamki" value={s.locked === null ? '–' : s.locked ? 'Zamknięte' : 'Otwarte'} />
              <Stat label="Przebieg" value={fmt(s.odometerKm, 0, 'km')} />
            </div>
            {s.location && (
              <>
                <h2>Lokalizacja</h2>
                <RouteMap marker={{ ...s.location }} small />
              </>
            )}
          </section>
        );
      })}

      {stats && (
        <>
          <h2>Ostatnie 30 dni</h2>
          <div className="grid">
            <Stat label="Przejechane" value={fmt(stats.distance_km, 0, 'km')} sub={`${stats.drives} jazd`} />
            <Stat label="Średnie zużycie" value={fmt(stats.wh_per_km, 0, 'Wh/km')} />
            <Stat label="Naładowano" value={fmt(stats.energy_added_kwh, 0, 'kWh')} sub={`${stats.charges} sesji`} />
            <Stat label="Koszt prądu" value={fmt(stats.cost_pln, 0, 'zł')} sub={stats.cost_per_100km_pln ? `${fmt(stats.cost_per_100km_pln, 2)} zł / 100 km` : undefined} />
          </div>
        </>
      )}

      {drives && drives.length > 0 && (
        <>
          <h2>Ostatnie jazdy</h2>
          <div className="card">
            <table><tbody>
              {drives.map((d) => (
                <tr key={d.id}><td><Link to={`/drives/${d.id}`}>{fmtDate(d.started_at)}</Link></td>
                  <td>{fmt(d.distance_km, 1, 'km')}</td><td>{fmtDuration(d.duration_min)}</td><td>{fmt(d.wh_per_km, 0, 'Wh/km')}</td></tr>
              ))}
            </tbody></table>
          </div>
        </>
      )}
    </>
  );
}
