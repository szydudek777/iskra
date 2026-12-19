import { MOTION } from '../motion';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApi } from '../hooks';
import { useVinPath } from '../vehicle';
import { effColor, fmt, fmtDate, fmtDuration } from '../format';
import MonthlyStats from '../components/MonthlyStats';
import IdleStats from '../components/IdleStats';
import ChargesChart from '../components/ChargesChart';
import PeriodFilter, { usePeriod } from '../components/PeriodFilter';
import { plural, t } from '../i18n';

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
          <Tooltip contentStyle={{ background: 'rgba(16,21,52,.95)', border: '1px solid rgba(255,255,255,.13)', borderRadius: 12 }} formatter={(v, _n, p) => [`${v} Wh/km (${p.payload.drives} ${plural(p.payload.drives, ['jazda', 'jazdy', 'jazd'], ['drive', 'drives'])}, ${Math.round(p.payload.distance_km)} km)`, t('Zużycie')]} />
          <Bar isAnimationActive={MOTION} dataKey="wh">{rows.map((r, i) => <Cell key={i} fill={effColor(r.wh)} />)}</Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Zakładki Analizy: raporty pogrupowane tematycznie. „Inne” zbiera to, co nie pasuje do pozostałych. */
const TABS = [
  { key: 'charges', label: 'Ładowania' }, { key: 'routes', label: 'Trasy' }, { key: 'idle', label: 'Postoje' }, { key: 'other', label: 'Inne' },
] as const;
type Tab = (typeof TABS)[number]['key'];

function RoutesTab() {
  const { data: eff } = useApi<{ bySpeed: Bucket[]; byTemp: Bucket[] }>(useVinPath('/api/stats/efficiency?period=365d'));
  const { data: routes } = useApi<RouteRow[]>(useVinPath('/api/routes'));
  return (
    <>
      <h2>{t('Najczęstsze trasy')}</h2>
      {routes && !routes.length && <p className="muted">{t('Trasy pojawią się, gdy przejedziesz tę samą drogę co najmniej dwa razy. Dodaj miejsca (dom, praca) w Ustawieniach, żeby lepiej je grupować.')}</p>}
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

      <div className="panels">
      <section>
      <h2>{t('Zużycie a średnia prędkość jazdy')}</h2>
      {eff && (eff.bySpeed.length ? <EffChart data={eff.bySpeed} unit=" km/h" /> : <p className="muted">{t('Za mało danych.')}</p>)}

      </section>
      <section>
      <h2>{t('Zużycie a temperatura na zewnątrz')}</h2>
      {eff && (eff.byTemp.length ? <EffChart data={eff.byTemp} unit="°C" /> : <p className="muted">{t('Za mało danych.')}</p>)}
      </section>
      </div>
    </>
  );
}

/** Zakładka Ładowania: wykres i tabela za wybrany okres (domyślnie ten miesiąc). */
function ChargesTab({ onPick }: { onPick: (period: string) => void }) {
  const [period, setPeriod] = usePeriod();
  return (
    <>
      <div style={{ marginTop: 14 }}><PeriodFilter value={period} onChange={setPeriod} /></div>
      <ChargesChart period={period} onPick={onPick} table />
    </>
  );
}

export default function Analysis() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab: Tab = TABS.find((x) => x.key === params.get('tab'))?.key ?? 'charges';
  return (
    <>
      <div className="between"><h1>{t('Analiza')}</h1><Link to="/activity" className="link">{t('Aktywność w dowolnym okresie ›')}</Link></div>
      <div className="seg" role="tablist" style={{ marginBottom: 6 }}>
        {TABS.map((x) => (
          <button key={x.key} type="button" role="tab" aria-selected={tab === x.key} className={tab === x.key ? 'on' : ''}
            onClick={() => setParams(x.key === 'charges' ? {} : { tab: x.key }, { replace: true })}>{t(x.label)}</button>
        ))}
      </div>

      {tab === 'charges' && <ChargesTab onPick={(k) => navigate(`/charges?period=${encodeURIComponent(k)}`)} />}
      {tab === 'routes' && <RoutesTab />}
      {tab === 'idle' && <IdleStats />}
      {tab === 'other' && <MonthlyStats />}
    </>
  );
}
