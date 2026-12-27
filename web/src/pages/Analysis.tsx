import { Link, useSearchParams } from 'react-router-dom';
import { Pending, SkelRows } from '../components/Loading';
import { useApi } from '../hooks';
import { useVinPath } from '../vehicle';
import { periodQuery } from '../periods';
import { effColor, fmt, fmtDate, fmtDuration } from '../format';
import MonthlyStats from '../components/MonthlyStats';
import IdleStats from '../components/IdleStats';
import ChargesChart from '../components/ChargesChart';
import DrivesChart from '../components/DrivesChart';
import DrivesHeatmap from '../components/DrivesHeatmap';
import PeriodFilter, { usePeriod } from '../components/PeriodFilter';
import { t } from '../i18n';
import ConsumptionTab from '../components/ConsumptionTab';

interface RouteRow {
  route_key: string; drives: number; avg_distance_km: number; avg_duration_min: number; best_duration_min: number;
  avg_wh_per_km: number; best_wh_per_km: number; worst_wh_per_km: number; last_drive: string;
  start_lat: number | null; start_lon: number | null; end_lat: number | null; end_lon: number | null; start_place: string | null; end_place: string | null;
}

const loc = (name: string | null, lat: number | null, lon: number | null) => name ?? (lat !== null && lon !== null ? `${lat.toFixed(3)}, ${lon.toFixed(3)}` : '–');

/** Zakładki Analizy: raporty pogrupowane tematycznie. „Inne” zbiera to, co nie pasuje do pozostałych. */
const TABS = [
  { key: 'drives', label: 'Jazdy' }, { key: 'consumption', label: 'Zużycie' }, { key: 'idle', label: 'Postoje' }, { key: 'charges', label: 'Ładowania' }, { key: 'other', label: 'Inne' },
] as const;
type Tab = (typeof TABS)[number]['key'];

function RoutesTab({ period, onPick }: { period: string; onPick: (period: string) => void }) {
  const q = periodQuery(period);
  const { data: routes, ...state } = useApi<RouteRow[]>(useVinPath(`/api/routes?${q}`));
  return (
    <>
      <DrivesChart period={period} onPick={onPick} />

      <DrivesHeatmap period={period} />

      <h2>{t('Najczęstsze trasy')}</h2>
      {!routes && <Pending of={state}><SkelRows n={5} /></Pending>}
      {routes && !routes.length && <p className="muted">{t('Brak tras przejechanych co najmniej dwa razy w wybranym okresie. Dodaj miejsca (dom, praca) w Ustawieniach, żeby lepiej je grupować.')}</p>}
      {routes && routes.length > 0 && (
        <div className="card flush">
          <table className="cards">
            <thead><tr><th>{t('Trasa')}</th><th>{t('Przejazdy')}</th><th>{t('Dystans')}</th><th>{t('Czas śr. / najlepszy')}</th><th>{t('Zużycie śr.')}</th><th>{t('Najlepsze / najgorsze')}</th><th>{t('Ostatnio')}</th></tr></thead>
            <tbody>
              {routes.map((r) => (
                <tr key={r.route_key}>
                  <td className="title"><Link to={`/drives?route=${encodeURIComponent(r.route_key)}`} className="link">{loc(r.start_place, r.start_lat, r.start_lon)} → {loc(r.end_place, r.end_lat, r.end_lon)}</Link></td>
                  <td data-label={t('Przejazdy')}>{r.drives}</td>
                  <td data-label={t('Dystans')}>{fmt(r.avg_distance_km, 1, 'km')}</td>
                  <td data-label={t('Czas śr. / najlepszy')}>{fmtDuration(r.avg_duration_min)} / {fmtDuration(r.best_duration_min)}</td>
                  <td data-label={t('Zużycie śr.')}><span className="eff" style={{ background: effColor(r.avg_wh_per_km) }} />{fmt(r.avg_wh_per_km, 0, 'Wh/km')}</td>
                  <td data-label={t('Najlepsze / najgorsze')}>{fmt(r.best_wh_per_km, 0)} / {fmt(r.worst_wh_per_km, 0, 'Wh/km')}</td>
                  <td data-label={t('Ostatnio')}>{fmtDate(r.last_drive)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

    </>
  );
}

export default function Analysis() {
  const [params, setParams] = useSearchParams();
  // Jeden filtr okresu dla wszystkich zakładek (domyślnie ten miesiąc); zmiana zakładki go nie zeruje
  const [period, setPeriod] = usePeriod();
  // Pierwsza zakładka (Jazdy) jest domyślna; stary adres ?tab=routes też ją otwiera
  const raw = params.get('tab') === 'routes' ? 'drives' : params.get('tab');
  const tab: Tab = TABS.find((x) => x.key === raw)?.key ?? 'drives';
  return (
    <>
      <div className="between"><h1>{t('Analiza')}</h1><Link to="/activity" className="link">{t('Aktywność w dowolnym okresie ›')}</Link></div>
      <div className="seg" role="tablist" style={{ marginBottom: 6 }}>
        {TABS.map((x) => (
          <button key={x.key} type="button" role="tab" aria-selected={tab === x.key} className={tab === x.key ? 'on' : ''}
            onClick={() => setParams((p) => {
              const n = new URLSearchParams(p);
              if (x.key === 'drives') n.delete('tab'); else n.set('tab', x.key);
              return n;
            }, { replace: true })}>{t(x.label)}</button>
        ))}
      </div>
      <div style={{ marginTop: 14 }}><PeriodFilter value={period} onChange={setPeriod} /></div>

      {tab === 'drives' && <RoutesTab period={period} onPick={setPeriod} />}
      {tab === 'consumption' && <ConsumptionTab period={period} onPick={setPeriod} />}
      {tab === 'idle' && <IdleStats period={period} />}
      {tab === 'charges' && <ChargesChart period={period} onPick={setPeriod} table />}
      {tab === 'other' && <MonthlyStats period={period} />}
    </>
  );
}
