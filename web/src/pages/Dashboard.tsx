import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Drive, Summary } from '../api';
import { useApi } from '../hooks';
import { useVehicle, useVinPath, vehicleName } from '../vehicle';
import { CHARGE, GEAR, fmt, fmtDate, fmtDuration } from '../format';
import Stat from '../components/Stat';
import RouteMap from '../components/RouteMap';

interface LiveEvent { vin: string; online: boolean; driving: boolean; charging: boolean; summary: Summary; state: Record<string, unknown> }

export default function Dashboard({ teslaConnected }: { teslaConnected: boolean }) {
  const { vehicles, vehicle } = useVehicle();
  const { data: stats } = useApi<any>(useVinPath('/api/stats/summary?period=30d'));
  const { data: drives } = useApi<Drive[]>(useVinPath('/api/drives?limit=5'));
  const [live, setLive] = useState<Record<string, LiveEvent>>({});

  useEffect(() => {
    const es = new EventSource('/api/live');
    es.onmessage = (m) => { const e = JSON.parse(m.data) as LiveEvent; setLive((l) => ({ ...l, [e.vin]: e })); };
    return () => es.close();
  }, []);

  if (!vehicles) return null;
  if (!vehicle) {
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

  const l = live[vehicle.vin];
  const s = l?.summary ?? vehicle.summary;
  const online = l?.online ?? vehicle.online;
  const updated = (l?.state._updatedAt as string) ?? vehicle.updated_at;
  const charging = s.charge === 'charging' || s.charge === 'starting';
  const status = l?.driving ? 'W trasie' : charging ? 'Ładuje się' : s.gear ? GEAR[s.gear] : 'Postój';

  return (
    <>
      <div className="card hero">
        <div className={`ring ${charging ? 'charging' : ''}`} style={{ ['--p' as string]: s.soc ?? 0 }}>
          <div><b>{fmt(s.soc, 0, '%')}</b><small>{fmt(s.rangeKm, 0, 'km')}</small></div>
        </div>
        <div>
          <h1>{vehicleName(vehicle)}</h1>
          <div className="row chips">
            <span className={`pill ${online ? 'on' : 'off'}`}>{online ? 'online' : 'offline'}</span>
            <span className="pill">{status}</span>
            {charging && <span className="pill on">{fmt(s.chargePowerKw, 1, 'kW')}</span>}
            <span className="pill">{s.locked === null ? 'zamki: –' : s.locked ? 'zamknięta' : 'otwarta'}</span>
          </div>
          <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>aktualizacja {fmtDate(updated)} · <Link to="/battery" className="link">szczegóły baterii</Link></p>
        </div>
      </div>

      <h2>Teraz</h2>
      <div className="grid">
        <Stat label="Prędkość" value={fmt(s.speedKmh, 0, 'km/h')} sub={s.gear ? GEAR[s.gear] : undefined} />
        <Stat label="Ładowanie" value={s.charge ? CHARGE[s.charge] ?? s.charge : '–'} sub={s.chargeEnergyKwh ? `+${fmt(s.chargeEnergyKwh, 1, 'kWh')} w tej sesji` : undefined} />
        <Stat label="W kabinie" value={fmt(s.insideTemp, 0, '°C')} sub={`na zewnątrz ${fmt(s.outsideTemp, 0, '°C')}`} />
        <Stat label="Przebieg" value={fmt(s.odometerKm, 0, 'km')} />
      </div>

      {s.location && (
        <>
          <h2>Lokalizacja</h2>
          <RouteMap marker={{ ...s.location }} small />
        </>
      )}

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
          <div className="card flush">
            <table className="cards"><tbody>
              {drives.map((d) => (
                <tr key={d.id}>
                  <td className="title"><Link to={`/drives/${d.id}`} className="link">{fmtDate(d.started_at)}</Link></td>
                  <td data-label="Dystans">{fmt(d.distance_km, 1, 'km')}</td>
                  <td data-label="Czas">{fmtDuration(d.duration_min)}</td>
                  <td data-label="Zużycie">{fmt(d.wh_per_km, 0, 'Wh/km')}</td>
                </tr>
              ))}
            </tbody></table>
          </div>
        </>
      )}
    </>
  );
}
