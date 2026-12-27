import { MOTION } from '../motion';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, LabelList, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Pending, SkelSection } from './Loading';
import { useApi } from '../hooks';
import { useVinPath } from '../vehicle';
import { effColor, fmt, fmtDate, monthName } from '../format';
import { periodQuery } from '../periods';
import { locale, plural, t } from '../i18n';

interface DriveRef { id: number; started_at: string; distance_km: number; wh_per_km: number }
interface Point { start: string; drives: number; distance_km: number; energy_kwh: number; wh_per_km: number | null; avg_outside_temp_c: number | null }
interface Bucket { bucket: number; drives: number; distance_km: number; wh_per_km: number | null }
interface Report {
  bucket: 'day' | 'month';
  summary: {
    drives: number; distance_km: number; energy_kwh: number; wh_per_km: number | null; kwh_per_100km: number | null;
    avg_outside_temp_c: number | null; reference_wh_per_km: number | null; vs_reference_pct: number | null;
  };
  best_drive: DriveRef | null; worst_drive: DriveRef | null;
  data: Point[]; by_speed: Bucket[]; by_temp: Bucket[];
}

const axis = { stroke: '#A8AEDA', fontSize: 12 };
const tip = { background: 'rgba(16,21,52,.95)', border: '1px solid rgba(255,255,255,.13)', borderRadius: 12 };
const TEMP_COLOR = '#6EE7FF';
const KM_COLOR = '#C9A6FF';
const drivesWord = (n: number) => `${n} ${plural(n, ['jazda', 'jazdy', 'jazd'], ['drive', 'drives'])}`;
const dayName = (d: string, long = false) =>
  new Date(`${d}T12:00:00`).toLocaleDateString(locale(), long ? { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'short' });

function EffChart({ data, unit }: { data: Bucket[]; unit: string }) {
  const rows = data.filter((b) => b.wh_per_km !== null).map((b) => ({ ...b, label: `${b.bucket}${unit}`, wh: Math.round(b.wh_per_km ?? 0) }));
  return (
    <div className="card chart">
      <ResponsiveContainer>
        <BarChart data={rows} margin={{ top: 22, right: 4, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="rgba(255,255,255,.08)" vertical={false} />
          <XAxis dataKey="label" {...axis} />
          <YAxis {...axis} unit=" Wh" />
          <Tooltip cursor={{ fill: 'rgba(255,255,255,.05)' }} contentStyle={tip}
            formatter={(v, _n, p) => [`${v} Wh/km (${drivesWord(p.payload.drives)}, ${Math.round(p.payload.distance_km)} km)`, t('Zużycie')]} />
          <Bar isAnimationActive={MOTION} dataKey="wh" radius={[6, 6, 0, 0]}>
            {rows.map((r, i) => <Cell key={i} fill={effColor(r.wh)} />)}
            <LabelList dataKey="wh" position="top" fill="#E6E9FF" fontSize={11} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function DriveCard({ label, d }: { label: string; d: DriveRef | null }) {
  return (
    <div className="card stat">
      <div className="label">{label}</div>
      {d ? (
        <>
          <div className="value"><span className="eff" style={{ background: effColor(d.wh_per_km) }} />{fmt(d.wh_per_km, 0, 'Wh/km')}</div>
          <div className="sub"><Link to={`/drives/${d.id}`} className="link">{fmtDate(d.started_at)} · {fmt(d.distance_km, 1, 'km')} ›</Link></div>
        </>
      ) : <><div className="value">–</div><div className="sub">{t('brak jazd od {n} km', { n: 5 })}</div></>}
    </div>
  );
}

/**
 * Zakładka „Zużycie” w Analizie: liczniki, zużycie Wh/km dzień po dniu albo miesiąc po miesiącu
 * z temperaturą na zewnątrz i przejechanymi kilometrami oraz zużycie według prędkości i temperatury, wszystko dla wybranego okresu.
 */
export default function ConsumptionTab({ period, onPick }: { period: string; onPick?: (period: string) => void }) {
  const { data, ...state } = useApi<Report>(useVinPath(`/api/stats/consumption?${periodQuery(period)}`));
  if (!data) return <Pending of={state}><SkelSection stats={4} /></Pending>;
  const s = data.summary;
  const daily = data.bucket === 'day';
  const narrow = typeof window !== 'undefined' && window.innerWidth < 700;
  // Kilometry rysujemy od pierwszego do ostatniego dnia z jazdą: dzień postoju w środku to 0 km, a dni przyszłe i sprzed pierwszej jazdy zostają puste.
  const first = data.data.findIndex((p) => p.drives > 0);
  const last = data.data.reduce((acc, p, i) => (p.drives > 0 ? i : acc), -1);
  const rows = data.data.map((p, i) => ({
    ...p, label: daily ? dayName(p.start) : monthName(p.start),
    wh: p.wh_per_km !== null ? Math.round(p.wh_per_km) : null,
    temp: p.avg_outside_temp_c !== null ? Math.round(p.avg_outside_temp_c * 10) / 10 : null,
    km: first >= 0 && i >= first && i <= last ? Math.round(p.distance_km * 10) / 10 : null,
  }));
  const withData = rows.filter((r) => r.wh !== null).length;
  const labels = !narrow || withData <= 8;
  const keyOf = (start: string) => (daily ? `${start}..${start}` : start);
  const pick = onPick ? (p: { payload?: { start: string } }) => { if (p?.payload) onPick(keyOf(p.payload.start)); } : undefined;
  const vs = s.vs_reference_pct !== null ? Math.round(s.vs_reference_pct) : null;

  return (
    <>
      <h2>{daily ? t('Zużycie energii dzień po dniu') : t('Zużycie energii miesiąc po miesiącu')}</h2>
      {!s.drives && <p className="muted">{t('Brak jazd w wybranym okresie.')}</p>}
      {s.drives > 0 && (
        <>
          <div className="grid" style={{ marginBottom: 14 }}>
            <div className="card stat">
              <div className="label">{t('Średnie zużycie')}</div>
              <div className="value">{s.wh_per_km !== null && <span className="eff" style={{ background: effColor(s.wh_per_km) }} />}{fmt(s.wh_per_km, 0, 'Wh/km')}</div>
              <div className="sub">
                {vs !== null
                  ? <span style={{ color: vs === 0 ? undefined : vs < 0 ? '#4ADE80' : '#F87171' }}>{t('{v} vs ostatnie 12 mies. ({r})', { v: `${vs > 0 ? '+' : ''}${fmt(Math.abs(vs) < 1 ? 0 : vs, 0, '%')}`, r: fmt(s.reference_wh_per_km, 0, 'Wh/km') })}</span>
                  : t('brak danych z ostatnich 12 mies.')}
              </div>
            </div>
            <div className="card stat">
              <div className="label">{t('Zużyta energia')}</div>
              <div className="value">{fmt(s.energy_kwh, 1, 'kWh')}</div>
              <div className="sub">{fmt(s.kwh_per_100km, 1, 'kWh/100 km')} · {fmt(s.distance_km, 0, 'km')} · {drivesWord(s.drives)}</div>
            </div>
            <DriveCard label={t('Najoszczędniejsza jazda')} d={data.best_drive} />
            <DriveCard label={t('Najmniej oszczędna jazda')} d={data.worst_drive} />
          </div>
          <div className="card chart">
            <ResponsiveContainer>
              <ComposedChart data={rows} margin={{ top: 22, right: 4, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="rgba(255,255,255,.08)" vertical={false} />
                <XAxis dataKey="label" {...axis} interval="preserveStartEnd" minTickGap={8} />
                <YAxis yAxisId="wh" {...axis} unit=" Wh" width={70} hide={narrow} />
                <YAxis yAxisId="t" orientation="right" {...axis} stroke={TEMP_COLOR} unit="°C" width={50} hide={narrow} />
                <YAxis yAxisId="km" orientation="right" {...axis} stroke={KM_COLOR} unit=" km" width={64} domain={[0, 'auto']} hide={narrow} />
                <Tooltip cursor={{ fill: 'rgba(255,255,255,.05)' }} contentStyle={tip}
                  labelFormatter={(_l, p) => {
                    const x = p?.[0]?.payload as (Point | undefined);
                    if (!x) return '';
                    return `${daily ? dayName(x.start, true) : monthName(x.start, true)} · ${drivesWord(x.drives)}`
                      + (x.drives ? ` · ${fmt(x.energy_kwh, 1, 'kWh')}` : '');
                  }}
                  formatter={(v, name) => (name === 'temp' ? [`${fmt(Number(v), 1)}°C`, t('Temperatura na zewnątrz')]
                    : name === 'km' ? [fmt(Number(v), 1, 'km'), t('Przejechane')]
                    : [`${v} Wh/km`, t('Zużycie')])} />
                <Bar isAnimationActive={MOTION} yAxisId="wh" dataKey="wh" name="wh" fill="#4ADE80" radius={[6, 6, 0, 0]}
                  onClick={pick} style={onPick ? { cursor: 'pointer' } : undefined}>
                  {rows.map((r, i) => <Cell key={i} fill={effColor(r.wh)} />)}
                  {labels && <LabelList dataKey="wh" position="top" fill="#E6E9FF" fontSize={narrow || daily ? 10 : 11} />}
                </Bar>
                <Line isAnimationActive={MOTION} yAxisId="t" dataKey="temp" name="temp" stroke={TEMP_COLOR} strokeWidth={2} dot={{ r: 3 }} connectNulls />
                <Line isAnimationActive={MOTION} yAxisId="km" dataKey="km" name="km" stroke={KM_COLOR} strokeWidth={2} dot={{ r: 3 }} />
                <Legend wrapperStyle={{ fontSize: 13 }} formatter={(v) => (v === 'temp' ? t('Temperatura na zewnątrz (°C)') : v === 'km' ? t('Przejechane (km)') : t('Zużycie (Wh/km)'))} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          {onPick && <p className="muted" style={{ fontSize: 13 }}>{daily ? t('Kliknij słupek, żeby zawęzić okres do tego dnia.') : t('Kliknij słupek, żeby zawęzić okres do tego miesiąca.')} {t('Kolor słupka: zielony = oszczędnie, czerwony = dużo.')}</p>}
        </>
      )}

      <div className="panels">
        <section>
          <h2>{t('Zużycie a średnia prędkość jazdy')}</h2>
          {data.by_speed.length ? <EffChart data={data.by_speed} unit=" km/h" /> : <p className="muted">{t('Za mało danych.')}</p>}
        </section>
        <section>
          <h2>{t('Zużycie a temperatura na zewnątrz')}</h2>
          {data.by_temp.length ? <EffChart data={data.by_temp} unit="°C" /> : <p className="muted">{t('Za mało danych.')}</p>}
        </section>
      </div>
    </>
  );
}
