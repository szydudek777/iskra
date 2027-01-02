import { MOTION } from '../motion';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import BarLabels from './BarLabels';
import { Pending, SkelSection } from './Loading';
import { useApi } from '../hooks';
import { useVinPath } from '../vehicle';
import { fmt, monthName } from '../format';
import { periodQuery } from '../periods';
import { locale, plural, t } from '../i18n';

interface Point { start: string; drives: number; distance_km: number; energy_kwh: number; wh_per_km: number | null; cost_pln: number; fuel_cost_pln: number | null }
interface Series { bucket: 'day' | 'month'; price_per_kwh_pln: number; data: Point[] }

const axis = { stroke: '#A8AEDA', fontSize: 12 };
const dayName = (d: string, long = false) =>
  new Date(`${d}T12:00:00`).toLocaleDateString(locale(), long ? { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'short' });

/**
 * Przejechane kilometry i koszt jazdy w wybranym okresie, wartości na słupkach.
 * Okres do 62 dni dzień po dniu, dłuższy miesiąc po miesiącu (jak wykres ładowań).
 */
export default function DrivesChart({ period, onPick }: { period: string; onPick?: (period: string) => void }) {
  const { data, ...state } = useApi<Series>(useVinPath(`/api/drives/series?${periodQuery(period)}`));
  if (!data) return <Pending of={state}><SkelSection /></Pending>;
  const daily = data.bucket === 'day';
  const narrow = typeof window !== 'undefined' && window.innerWidth < 700;
  const rows = data.data.map((p) => ({ ...p, label: daily ? dayName(p.start) : monthName(p.start), km: Math.round(p.distance_km), pln: Math.round(p.cost_pln) }));
  const any = rows.some((r) => r.drives > 0);
  const labels = !narrow || rows.filter((r) => r.drives > 0).length <= 8;
  const keyOf = (start: string) => (daily ? `${start}..${start}` : start);
  const pick = onPick ? (p: { payload?: { start: string } }) => { if (p?.payload) onPick(keyOf(p.payload.start)); } : undefined;
  const sum = (f: (p: Point) => number) => data.data.reduce((a, p) => a + f(p), 0);
  const km = sum((p) => p.distance_km), cost = sum((p) => p.cost_pln), fuel = sum((p) => p.fuel_cost_pln ?? 0), drives = sum((p) => p.drives);
  // Oszczędność liczymy z kwot zaokrąglonych do groszy, czyli tych z kart, żeby liczby na ekranie się zgadzały
  const gr = (v: number) => Math.round(v * 100) / 100;
  const saved = gr(fuel) - gr(cost);

  return (
    <>
      <h2>{daily ? t('Kilometry i koszt jazdy dzień po dniu') : t('Kilometry i koszt jazdy miesiąc po miesiącu')}</h2>
      {!any && <p className="muted">{t('Brak jazd w wybranym okresie.')}</p>}
      {any && (
        <>
          <div className="grid" style={{ marginBottom: 14 }}>
            <div className="card stat"><div className="label">{t('Przejechane')}</div><div className="value">{fmt(km, 0, 'km')}</div>
              <div className="sub">{drives} {plural(drives, ['jazda', 'jazdy', 'jazd'], ['drive', 'drives'])} · {fmt(km ? (sum((p) => p.energy_kwh) * 1000) / km : null, 0, 'Wh/km')}</div></div>
            <div className="card stat"><div className="label">{t('Koszt prądu na jazdy')}</div><div className="value">{fmt(gr(cost), 2, 'zł')}</div>
              <div className="sub">{t('{v} na 100 km · prąd po {p}', { v: fmt(km ? (cost / km) * 100 : null, 2, 'zł'), p: fmt(data.price_per_kwh_pln, 2, 'zł/kWh') })}</div></div>
            <div className="card stat"><div className="label">{t('Ten dystans na paliwie')}</div><div className="value">{fmt(gr(fuel), 2, 'zł')}</div>
              <div className="sub">{t('oszczędność')} <span style={{ whiteSpace: 'nowrap' }}>{fmt(saved, 2, 'zł')}</span></div></div>
          </div>
          <div className="card chart">
            <ResponsiveContainer>
              <BarChart data={rows} margin={{ top: 30, right: 4, left: 0, bottom: 0 }} barGap={daily ? 1 : 3}>
                <defs><linearGradient id="g-km" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8E7BFF" /><stop offset="1" stopColor="#4F6BFF" /></linearGradient></defs>
                <CartesianGrid stroke="rgba(255,255,255,.08)" vertical={false} />
                <XAxis dataKey="label" {...axis} interval="preserveStartEnd" minTickGap={8} />
                <YAxis yAxisId="km" {...axis} unit=" km" width={70} hide={narrow} />
                <YAxis yAxisId="pln" orientation="right" {...axis} unit=" zł" width={60} hide={narrow} />
                <Tooltip cursor={{ fill: 'rgba(255,255,255,.05)' }} contentStyle={{ background: 'rgba(16,21,52,.95)', border: '1px solid rgba(255,255,255,.13)', borderRadius: 12 }}
                  labelFormatter={(_l, p) => {
                    const x = p?.[0]?.payload as (Point | undefined);
                    if (!x) return '';
                    return `${daily ? dayName(x.start, true) : monthName(x.start, true)} · ${x.drives} ${plural(x.drives, ['jazda', 'jazdy', 'jazd'], ['drive', 'drives'])}`
                      + `${x.wh_per_km !== null ? ` · ${fmt(x.wh_per_km, 0, 'Wh/km')}` : ''}${x.fuel_cost_pln ? ` · ${t('paliwo')} ${fmt(x.fuel_cost_pln, 0, 'zł')}` : ''}`;
                  }} />
                <Bar isAnimationActive={MOTION} yAxisId="km" dataKey="km" name={t('Przejechane (km)')} fill="url(#g-km)" radius={[6, 6, 0, 0]}
                  onClick={pick} style={onPick ? { cursor: 'pointer' } : undefined} />
                <Bar isAnimationActive={MOTION} yAxisId="pln" dataKey="pln" name={t('Koszt prądu (zł)')} fill="#6EE7FF" radius={[6, 6, 0, 0]}
                  onClick={pick} style={onPick ? { cursor: 'pointer' } : undefined} />
                {labels && <BarLabels rows={rows} gap={daily ? 1 : 3} fontSize={narrow || daily ? 10 : 11}
                  series={[{ key: 'km', axis: 'km', fill: '#E6E9FF' }, { key: 'pln', axis: 'pln', fill: '#6EE7FF' }]} />}
                <Legend wrapperStyle={{ fontSize: 13 }} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          {onPick && <p className="muted" style={{ fontSize: 13 }}>{daily ? t('Kliknij słupek, żeby zawęzić okres do tego dnia.') : t('Kliknij słupek, żeby zawęzić okres do tego miesiąca.')}</p>}
        </>
      )}
    </>
  );
}
