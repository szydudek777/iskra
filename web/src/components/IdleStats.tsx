import { useState } from 'react';
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { MOTION } from '../motion';
import { useApi } from '../hooks';
import { useVinPath } from '../vehicle';
import { fmt, fmtDate, fmtDuration } from '../format';

interface Day { day: string; asleepHours: number; awakeHours: number; unknownHours: number; lossPct: number | null; lossKm: number | null }
interface Period {
  start: string; end: string; hours: number; ongoing: boolean; socStart: number | null; socEnd: number | null;
  lossPct: number | null; lossKwh: number | null; lossKm: number | null; pctPerDay: number | null;
  asleepHours: number; awakeHours: number; unknownHours: number;
}
interface Idle {
  windowDays: number; whPerKm: number | null; days: Day[]; periods: Period[];
  summary: { parkedHours: number; asleepHours: number; awakeHours: number; unknownHours: number; asleepShare: number | null;
    pctPerDay: number | null; kmPerDay: number | null; kwhPerDay: number | null; totalLossKwh: number | null };
}

const axis = { stroke: '#A8AEDA', fontSize: 12 };
const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' });
const r1 = (v: number) => Math.round(v * 10) / 10;

/** Postoje: kiedy zaparkowane auto spało, kiedy było wybudzone i ile baterii ubyło (drenaż). */
export default function IdleStats() {
  const [days, setDays] = useState(30);
  const { data } = useApi<Idle>(useVinPath(`/api/stats/idle?days=${days}`));
  if (!data) return null;
  const s = data.summary;
  const hasConn = s.asleepHours + s.awakeHours > 0;

  const chart = data.days.map((d) => ({
    label: dayLabel(d.day), asleep: r1(d.asleepHours), awake: r1(d.awakeHours), unknown: r1(d.unknownHours),
    loss: d.lossPct === null ? null : Math.round(d.lossPct * 100) / 100, km: d.lossKm,
  }));

  return (
    <>
      <div className="between" style={{ marginTop: 34, flexWrap: "wrap" }}>
        <h2 style={{ margin: 0 }}>Postoje: sen auta i ubytek baterii</h2>
        <div className="seg">
          {[7, 30, 90].map((d) => <button key={d} className={d === days ? 'on' : ''} onClick={() => setDays(d)}>{d} dni</button>)}
        </div>
      </div>
      <p className="muted" style={{ fontSize: 13, marginTop: 8 }}>
        Wybudzone oznacza, że zaparkowane auto było połączone z serwerem (np. Strażnik, klimatyzacja, sprawdzanie auta w aplikacji Tesla albo w innej aplikacji).
        EVoke tylko odbiera dane wysyłane przez auto i nigdy go nie budzi.
      </p>

      {!data.days.length ? <p className="muted">Wykres pojawi się po pierwszych postojach zarejestrowanych od tej wersji.</p> : (
        <>
          <div className="grid" style={{ marginBottom: 14 }}>
            <div className="card stat"><div className="label">Ubytek na postoju</div><div className="value">{fmt(s.pctPerDay, 2, '%')} <span className="unit">/ dobę</span></div>
              <div className="sub">≈ {fmt(s.kmPerDay, 1, 'km')} zasięgu · {fmt(s.kwhPerDay, 2, 'kWh')} na dobę</div></div>
            <div className="card stat"><div className="label">Auto śpi</div><div className="value">{hasConn ? fmt((s.asleepShare ?? 0) * 100, 0, '%') : '–'}</div>
              <div className="sub">{hasConn ? `czasu postoju · wybudzone ${fmt(s.awakeHours, 0, 'h')}` : 'brak danych o połączeniu'}</div></div>
            <div className="card stat"><div className="label">Łącznie stracone</div><div className="value">{fmt(s.totalLossKwh, 1, 'kWh')}</div>
              <div className="sub">w {data.windowDays} dni postojów · {fmt(s.parkedHours, 0, 'h')}</div></div>
          </div>

          <div className="card chart">
            <ResponsiveContainer>
              <ComposedChart data={chart}>
                <defs>
                  <linearGradient id="g-sleep" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6C5BFF" /><stop offset="1" stopColor="#3A3F9E" /></linearGradient>
                </defs>
                <CartesianGrid stroke="rgba(255,255,255,.08)" vertical={false} />
                <XAxis dataKey="label" {...axis} interval="preserveStartEnd" minTickGap={14} />
                <YAxis yAxisId="h" {...axis} unit=" h" domain={[0, 24]} ticks={[0, 6, 12, 18, 24]} />
                <YAxis yAxisId="p" orientation="right" {...axis} unit=" %" />
                <Tooltip contentStyle={{ background: 'rgba(16,21,52,.95)', border: '1px solid rgba(255,255,255,.13)', borderRadius: 12 }}
                  formatter={(v, n, p) => n === 'Ubytek baterii'
                    ? [`${fmt(Number(v), 2, '%')}${p.payload.km != null ? ` (≈ ${fmt(p.payload.km, 1, 'km')})` : ''}`, n]
                    : [`${fmt(Number(v), 1, 'h')}`, n]} />
                <Bar isAnimationActive={MOTION} yAxisId="h" dataKey="asleep" name="Śpi" stackId="h" fill="url(#g-sleep)" />
                <Bar isAnimationActive={MOTION} yAxisId="h" dataKey="awake" name="Wybudzone" stackId="h" fill="#6EE7FF" />
                {s.unknownHours > 0 && <Bar isAnimationActive={MOTION} yAxisId="h" dataKey="unknown" name="Brak danych" stackId="h" fill="rgba(255,255,255,.18)" />}
                <Line isAnimationActive={MOTION} yAxisId="p" dataKey="loss" name="Ubytek baterii" stroke="#FFC56B" strokeWidth={2} dot={false} connectNulls />
                <Legend />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <div className="card flush" style={{ marginTop: 14 }}>
            <table className="cards">
              <thead><tr><th>Postój od</th><th>Czas</th><th>Sen</th><th>Wybudzone</th><th>Bateria</th><th>Ubytek</th><th>Na dobę</th></tr></thead>
              <tbody>
                {data.periods.filter((p) => p.hours >= 1).slice(0, 10).map((p) => {
                  const known = p.asleepHours + p.awakeHours;
                  return (
                    <tr key={p.start}>
                      <td className="title">{fmtDate(p.start)}{p.ongoing && <span className="pill on" style={{ marginLeft: 8, padding: '2px 8px', fontSize: 11 }}>teraz</span>}</td>
                      <td data-label="Czas">{fmtDuration(p.hours * 60)}</td>
                      <td data-label="Sen">{known ? fmt((p.asleepHours / known) * 100, 0, '%') : '–'}</td>
                      <td data-label="Wybudzone">{known ? fmtDuration(p.awakeHours * 60) : '–'}</td>
                      <td data-label="Bateria">{fmt(p.socStart, 0, '%')} → {fmt(p.socEnd, 0, '%')}</td>
                      <td data-label="Ubytek">{p.lossPct === null ? '–' : `${fmt(p.lossPct, 1, '%')}${p.lossKm !== null ? ` · ${fmt(p.lossKm, 1, 'km')}` : ''}`}</td>
                      <td data-label="Na dobę">{fmt(p.pctPerDay, 2, '%')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ fontSize: 12 }}>Ubytek liczony dla postojów dłuższych niż 2 h. Kilometry według średniego zużycia z ostatnich 90 dni ({fmt(data.whPerKm, 0, 'Wh/km')}).</p>
        </>
      )}
    </>
  );
}
