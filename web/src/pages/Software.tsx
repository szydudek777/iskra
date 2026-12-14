import { Link } from 'react-router-dom';
import { useApi } from '../hooks';
import { useVinPath } from '../vehicle';
import { fmt } from '../format';
import Stat from '../components/Stat';

interface SoftwareResp {
  version: string | null; updateVersion: string | null; downloadPct: number | null; installPct: number | null; expectedMinutes: number | null;
  history: { version: string; first_seen: string; days_since_previous: number | null; first_reading: boolean }[];
  updates: number; avg_days_between: number | null; last_update: string | null;
}

const day = (s: string) => new Date(s).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' });

export default function Software() {
  const { data, error } = useApi<SoftwareResp>(useVinPath('/api/software'));
  if (error) return <p className="error">{error}</p>;
  if (!data) return null;
  const sinceLast = data.last_update ? (Date.now() - new Date(data.last_update).getTime()) / 86_400_000 : null;
  return (
    <>
      <p><Link to="/" className="muted">← Panel</Link></p>
      <h1>Oprogramowanie</h1>
      <div className="grid">
        <Stat label="Zainstalowana wersja" value={data.version ?? '–'} sub={data.last_update ? `od ${day(data.last_update)}` : undefined} />
        <Stat label="Oczekująca aktualizacja" value={data.updateVersion ?? 'brak'}
          sub={data.updateVersion ? (data.installPct ? `instalacja ${fmt(data.installPct, 0, '%')}` : data.downloadPct !== null ? `pobrano ${fmt(data.downloadPct, 0, '%')}` : undefined) : undefined} />
        <Stat label="Aktualizacje" value={String(data.updates)} sub={data.avg_days_between !== null ? `średnio co ${fmt(data.avg_days_between, 0)} dni` : 'od początku śledzenia'} />
        <Stat label="Od ostatniej" value={sinceLast !== null ? `${fmt(sinceLast, 0)} dni` : '–'} />
      </div>

      <h2>Historia wersji</h2>
      {!data.history.length && <p className="muted">Historia pojawi się, gdy auto poda wersję oprogramowania.</p>}
      {data.history.length > 0 && (
        <div className="card flush">
          <table className="cards">
            <thead><tr><th>Wersja</th><th>Zainstalowana</th><th>Po ilu dniach</th></tr></thead>
            <tbody>
              {data.history.map((h) => (
                <tr key={h.version}>
                  <td className="title">{h.version}</td>
                  <td data-label="Zainstalowana">{h.first_reading ? <span className="muted">pierwszy odczyt {day(h.first_seen)}</span> : day(h.first_seen)}</td>
                  <td data-label="Po ilu dniach">{h.days_since_previous !== null ? `${fmt(h.days_since_previous, 0)} dni` : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted" style={{ fontSize: 13 }}>Data instalacji to moment, w którym auto pierwszy raz zgłosiło nową wersję. Powiadomienie o dostępnej aktualizacji włączysz w Ustawieniach.</p>
    </>
  );
}
