import { Link } from 'react-router-dom';
import { Pending, SkelRows, SkelStats, SkelTitle } from '../components/Loading';
import { useApi } from '../hooks';
import { useVinPath } from '../vehicle';
import { fmt } from '../format';
import Stat from '../components/Stat';
import { locale, t } from '../i18n';

interface SoftwareResp {
  version: string | null; updateVersion: string | null; downloadPct: number | null; installPct: number | null; expectedMinutes: number | null;
  history: { version: string; first_seen: string; days_since_previous: number | null; first_reading: boolean }[];
  updates: number; avg_days_between: number | null; last_update: string | null;
}

const day = (s: string) => new Date(s).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });

export default function Software() {
  const { data, ...state } = useApi<SoftwareResp>(useVinPath('/api/software'));
  if (!data) return <><p><Link to="/" className="muted">{t('← Panel')}</Link></p><h1>{t('Oprogramowanie')}</h1><Pending of={state}><SkelStats /><SkelTitle /><SkelRows n={4} /></Pending></>;
  const sinceLast = data.last_update ? (Date.now() - new Date(data.last_update).getTime()) / 86_400_000 : null;
  return (
    <>
      <p><Link to="/" className="muted">{t('← Panel')}</Link></p>
      <h1>{t('Oprogramowanie')}</h1>
      <div className="grid">
        <Stat label={t('Zainstalowana wersja')} value={data.version ?? '–'} sub={data.last_update ? `od ${day(data.last_update)}` : undefined} />
        <Stat label={t('Oczekująca aktualizacja')} value={data.updateVersion ?? t('brak')}
          sub={data.updateVersion ? (data.installPct ? t('instalacja {p}', { p: fmt(data.installPct, 0, '%') }) : data.downloadPct !== null ? t('pobrano {p}', { p: fmt(data.downloadPct, 0, '%') }) : undefined) : undefined} />
        <Stat label={t('Aktualizacje')} value={String(data.updates)} sub={data.avg_days_between !== null ? t('średnio co {n} dni', { n: fmt(data.avg_days_between, 0) }) : t('od początku śledzenia')} />
        <Stat label={t('Od ostatniej')} value={sinceLast !== null ? t('{n} dni', { n: fmt(sinceLast, 0) }) : '–'} />
      </div>

      <h2>{t('Historia wersji')}</h2>
      {!data.history.length && <p className="muted">{t('Historia pojawi się, gdy auto poda wersję oprogramowania.')}</p>}
      {data.history.length > 0 && (
        <div className="card flush">
          <table className="cards">
            <thead><tr><th>{t('Wersja')}</th><th>{t('Zainstalowana')}</th><th>{t('Po ilu dniach')}</th></tr></thead>
            <tbody>
              {data.history.map((h) => (
                <tr key={h.version}>
                  <td className="title">{h.version}</td>
                  <td data-label={t('Zainstalowana')}>{h.first_reading ? <span className="muted">{t('pierwszy odczyt')}{' '}{day(h.first_seen)}</span> : day(h.first_seen)}</td>
                  <td data-label={t('Po ilu dniach')}>{h.days_since_previous !== null ? t('{n} dni', { n: fmt(h.days_since_previous, 0) }) : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="muted" style={{ fontSize: 13 }}>{t('Data instalacji to moment, w którym auto pierwszy raz zgłosiło nową wersję.')}</p>
    </>
  );
}
