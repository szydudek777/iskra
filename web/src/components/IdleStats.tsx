import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { MOTION } from '../motion';
import { Pending, SkelSection } from './Loading';
import { useApi } from '../hooks';
import { useVinPath } from '../vehicle';
import { fmt, fmtDate, fmtDuration, monthName } from '../format';
import { periodQuery } from '../periods';
import { locale, t } from '../i18n';

interface Day { day: string; asleepHours: number; awakeHours: number; unknownHours: number; lossPct: number | null; lossKm: number | null }
interface Period {
  start: string; end: string; hours: number; ongoing: boolean; socStart: number | null; socEnd: number | null;
  lossPct: number | null; lossKwh: number | null; lossKm: number | null; pctPerDay: number | null;
  asleepHours: number; awakeHours: number; unknownHours: number;
}
interface Idle {
  windowDays: number; bucket: 'day' | 'month'; whPerKm: number | null; days: Day[]; periods: Period[];
  summary: { parkedHours: number; asleepHours: number; awakeHours: number; unknownHours: number; asleepShare: number | null;
    pctPerDay: number | null; kmPerDay: number | null; kwhPerDay: number | null; totalLossKwh: number | null };
}

const axis = { stroke: '#A8AEDA', fontSize: 12 };
const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
const r1 = (v: number) => Math.round(v * 10) / 10;

/** Postoje: kiedy zaparkowane auto spało, kiedy było wybudzone i ile baterii ubyło (drenaż). */
export default function IdleStats({ period }: { period: string }) {
  const { data, ...state } = useApi<Idle>(useVinPath(`/api/stats/idle?${periodQuery(period)}`));
  if (!data) return <Pending of={state}><SkelSection /></Pending>;
  const s = data.summary;
  const hasConn = s.asleepHours + s.awakeHours > 0;

  const chart = data.days.map((d) => ({
    label: d.day.length === 7 ? monthName(d.day) : dayLabel(d.day), asleep: r1(d.asleepHours), awake: r1(d.awakeHours), unknown: r1(d.unknownHours),
    loss: d.lossPct === null ? null : Math.round(d.lossPct * 100) / 100, km: d.lossKm,
  }));

  return (
    <>
      <h2>{data.bucket === 'month' ? t('Postoje miesiąc po miesiącu: sen auta i ubytek baterii') : t('Postoje: sen auta i ubytek baterii')}</h2>
      <p className="muted" style={{ fontSize: 13, marginTop: 8 }}>{t('Wybudzone oznacza, że zaparkowane auto było połączone z serwerem (np. Strażnik, klimatyzacja, sprawdzanie auta w aplikacji Tesla albo w innej aplikacji). Mileva tylko odbiera dane wysyłane przez auto i nigdy go nie budzi.')}</p>

      {!data.days.length ? <p className="muted">{t('Brak postojów w wybranym okresie.')}</p> : (
        <>
          <div className="grid" style={{ marginBottom: 14 }}>
            <div className="card stat"><div className="label">{t('Ubytek na postoju')}</div><div className="value">{fmt(s.pctPerDay, 2, '%')} <span className="unit">{t('/ dobę')}</span></div>
              <div className="sub">{t('≈ {km} zasięgu · {kwh} na dobę', { km: fmt(s.kmPerDay, 1, 'km'), kwh: fmt(s.kwhPerDay, 2, 'kWh') })}</div></div>
            <div className="card stat"><div className="label">{t('Auto śpi')}</div><div className="value">{hasConn ? fmt((s.asleepShare ?? 0) * 100, 0, '%') : '–'}</div>
              <div className="sub">{hasConn ? t('czasu postoju · wybudzone {h}', { h: fmt(s.awakeHours, 0, 'h') }) : t('brak danych o połączeniu')}</div></div>
            <div className="card stat"><div className="label">{t('Łącznie stracone')}</div><div className="value">{fmt(s.totalLossKwh, 1, 'kWh')}</div>
              <div className="sub">{t('w {n} dni postojów', { n: data.windowDays })} · {fmt(s.parkedHours, 0, 'h')}</div></div>
          </div>

          <div className="card chart">
            <ResponsiveContainer>
              <ComposedChart data={chart}>
                <defs>
                  <linearGradient id="g-sleep" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6C5BFF" /><stop offset="1" stopColor="#3A3F9E" /></linearGradient>
                </defs>
                <CartesianGrid stroke="rgba(255,255,255,.08)" vertical={false} />
                <XAxis dataKey="label" {...axis} interval="preserveStartEnd" minTickGap={14} />
                {data.bucket === 'month'
                  ? <YAxis yAxisId="h" {...axis} unit=" h" />
                  : <YAxis yAxisId="h" {...axis} unit=" h" domain={[0, 24]} ticks={[0, 6, 12, 18, 24]} />}
                <YAxis yAxisId="p" orientation="right" {...axis} unit=" %" />
                <Tooltip contentStyle={{ background: 'rgba(16,21,52,.95)', border: '1px solid rgba(255,255,255,.13)', borderRadius: 12 }}
                  formatter={(v, n, p) => n === t('Ubytek baterii')
                    ? [`${fmt(Number(v), 2, '%')}${p.payload.km != null ? ` (≈ ${fmt(p.payload.km, 1, 'km')})` : ''}`, n]
                    : [`${fmt(Number(v), 1, 'h')}`, n]} />
                <Bar isAnimationActive={MOTION} yAxisId="h" dataKey="asleep" name={t('Śpi')} stackId="h" fill="url(#g-sleep)" />
                <Bar isAnimationActive={MOTION} yAxisId="h" dataKey="awake" name={t('Wybudzone')} stackId="h" fill="#6EE7FF" />
                {s.unknownHours > 0 && <Bar isAnimationActive={MOTION} yAxisId="h" dataKey="unknown" name={t('Brak danych')} stackId="h" fill="rgba(255,255,255,.18)" />}
                <Line isAnimationActive={MOTION} yAxisId="p" dataKey="loss" name={t('Ubytek baterii')} stroke="#FFC56B" strokeWidth={2} dot={false} connectNulls />
                <Legend />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <div className="card flush" style={{ marginTop: 14 }}>
            <table className="cards">
              <thead><tr><th>{t('Postój od')}</th><th>{t('Czas')}</th><th>{t('Sen')}</th><th>{t('Wybudzone')}</th><th>{t('Bateria')}</th><th>{t('Ubytek')}</th><th>{t('Na dobę')}</th></tr></thead>
              <tbody>
                {data.periods.filter((p) => p.hours >= 1).slice(0, 10).map((p) => {
                  const known = p.asleepHours + p.awakeHours;
                  return (
                    <tr key={p.start}>
                      <td className="title">{fmtDate(p.start)}{p.ongoing && <span className="pill on" style={{ marginLeft: 8, padding: '2px 8px', fontSize: 11 }}>{t('teraz')}</span>}</td>
                      <td data-label={t('Czas')}>{fmtDuration(p.hours * 60)}</td>
                      <td data-label={t('Sen')}>{known ? fmt((p.asleepHours / known) * 100, 0, '%') : '–'}</td>
                      <td data-label={t('Wybudzone')}>{known ? fmtDuration(p.awakeHours * 60) : '–'}</td>
                      <td data-label={t('Bateria')}>{fmt(p.socStart, 0, '%')} → {fmt(p.socEnd, 0, '%')}</td>
                      <td data-label={t('Ubytek')}>{p.lossPct === null ? '–' : `${fmt(p.lossPct, 1, '%')}${p.lossKm !== null ? ` · ${fmt(p.lossKm, 1, 'km')}` : ''}`}</td>
                      <td data-label={t('Na dobę')}>{fmt(p.pctPerDay, 2, '%')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ fontSize: 12 }}>{t('Ubytek liczony dla postojów dłuższych niż 2 h. Kilometry według średniego zużycia z ostatnich 90 dni ({v}).', { v: fmt(data.whPerKm, 0, 'Wh/km') })}</p>
        </>
      )}
    </>
  );
}
