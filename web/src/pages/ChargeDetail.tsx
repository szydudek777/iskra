import { Link, useParams } from 'react-router-dom';
import { Area, AreaChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { MOTION } from '../motion';
import type { ChargeCurve } from '../api';
import { useApi } from '../hooks';
import { fmt, fmtDate, fmtDuration, place } from '../format';
import Stat from '../components/Stat';

const axis = { stroke: '#A8AEDA', fontSize: 12 };
const tip = { contentStyle: { background: 'rgba(16,21,52,.95)', border: '1px solid rgba(255,255,255,.13)', borderRadius: 12 } };
/** Kolory serii: to ładowanie (cyjan, linia ciągła) i typowe ładowanie (fiolet, przerywana) */
export const CURVE_COLORS = { mine: '#6EE7FF', typical: '#A99BFF' };

export default function ChargeDetail() {
  const { id } = useParams();
  const { data, error } = useApi<ChargeCurve>(`/api/charges/${id}/curve`);
  if (error) return <p className="error">{error}</p>;
  if (!data) return null;
  const { charge: c, stats: s, source, points, bins, typical, comparison, insights } = data;
  const fast = !!c.fast_charger;
  // Typowa krzywa ma przedziały co 5%: rysujemy ją w środku przedziału
  const typ = typical.bins.map((b) => ({ soc: Math.min(100, b.soc + 2.5), typical: b.power_kw }));
  const mine = bins.map((b) => ({ soc: b.soc + 0.5, mine: b.power_kw }));
  const span = s.minutes_10_80 !== null ? { l: 'Czas 10 → 80%', v: s.minutes_10_80 } : s.minutes_20_80 !== null ? { l: 'Czas 20 → 80%', v: s.minutes_20_80 } : null;

  return (
    <>
      <p><Link to="/charges" className="muted">← Ładowania</Link></p>
      <h1>Krzywa ładowania</h1>
      <p className="muted">
        {place(c.place, c.lat, c.lon)}{fast && <span className="pill" style={{ marginLeft: 6 }}>DC</span>} · {fmtDate(c.started_at)} – {fmtDate(c.ended_at)}
      </p>

      {source === 'none' && (
        <div className="card">Dla tego ładowania nie ma danych do krzywej. Iskra zapisuje krzywą każdego ładowania od wersji 0.14.0, więc zobaczysz ją przy następnym ładowaniu.</div>
      )}
      {source === 'battery' && (
        <p className="muted" style={{ fontSize: 13 }}>To ładowanie odbyło się przed wersją 0.14.0, więc krzywa jest przybliżona z odczytów baterii co ok. 10 minut. Nowe ładowania mają odczyt co 20 sekund.</p>
      )}

      {source !== 'none' && (
        <>
          <div className="grid">
            <Stat label="Szczyt mocy" value={fmt(s.peak_kw, 0, 'kW')} sub={s.peak_soc !== null ? `przy ${fmt(s.peak_soc, 0, '%')} baterii` : undefined} />
            <Stat label="Średnia moc" value={fmt(s.avg_kw, 0, 'kW')} sub={s.energy_kwh !== null ? `${fmt(s.energy_kwh, 1, 'kWh')} w ${fmtDuration(s.minutes)}` : fmtDuration(s.minutes)} />
            <Stat label="Bateria" value={`${fmt(s.soc_start, 0, '%')} → ${fmt(s.soc_end, 0, '%')}`} sub={s.soc_per_min !== null ? `średnio ${fmt(s.soc_per_min * 60, 0, '% na godzinę')}` : undefined} />
            {fast && span && <Stat label={span.l} value={fmtDuration(span.v)} sub={s.taper_soc !== null ? `moc spada poniżej połowy od ${s.taper_soc}%` : undefined} />}
            {!fast && <Stat label="Ładowarka" value={s.voltage !== null ? `${fmt(s.voltage, 0, 'V')} · ${fmt(s.amps, 0, 'A')}` : '–'} sub="napięcie i prąd w połowie ładowania" />}
            <Stat label="Temperatura baterii" value={fmt(s.temp_start, 0, '°C')} sub={s.temp_max !== null && s.temp_start !== null && Math.round(s.temp_max) > Math.round(s.temp_start) ? `na starcie · maks. ${fmt(s.temp_max, 0, "°C")}` : "na starcie"} />
            {comparison && (
              <Stat label={`Względem typowego ${fast ? 'DC' : 'AC'}`} value={`${comparison.diff_pct > 0 ? '+' : ''}${fmt(comparison.diff_pct, 0, '%')}`}
                sub={`średnia moc w zakresie ${comparison.overlap[0]}–${comparison.overlap[1]}%`} />
            )}
          </div>

          {insights.length > 0 && (
            <div className="card" style={{ marginTop: 14 }}>
              <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>{insights.map((t, i) => <li key={i}>{t}</li>)}</ul>
            </div>
          )}

          <h2>Moc względem poziomu baterii</h2>
          <div className="card chart">
            <ResponsiveContainer>
              <LineChart>
                <CartesianGrid stroke="rgba(255,255,255,.08)" />
                <XAxis dataKey="soc" type="number" domain={[0, 100]} ticks={[0, 20, 40, 60, 80, 100]} {...axis} unit="%" allowDuplicatedCategory={false} />
                <YAxis {...axis} unit=" kW" />
                <Tooltip {...tip} labelFormatter={(v) => `Bateria ${Math.floor(Number(v))}%`} formatter={(v) => `${fmt(Number(v), 0)} kW`} />
                <Legend />
                <Line isAnimationActive={MOTION} data={mine} dataKey="mine" name="To ładowanie" stroke={CURVE_COLORS.mine} strokeWidth={2} dot={false} connectNulls />
                {typ.length > 1 && (
                  <Line isAnimationActive={MOTION} data={typ} dataKey="typical" name={`Typowe ${fast ? 'DC' : 'AC'} (${typical.sessions} ład.)`}
                    stroke={CURVE_COLORS.typical} strokeWidth={2} strokeDasharray="6 4" dot={false} connectNulls />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
          {typ.length <= 1 && <p className="muted" style={{ fontSize: 13 }}>Typową krzywą {fast ? 'DC' : 'AC'} do porównania pokażemy, gdy zapiszą się kolejne ładowania tego rodzaju.</p>}

          <h2>Moc w czasie</h2>
          <div className="card chart">
            <ResponsiveContainer>
              <AreaChart data={points}>
                <CartesianGrid stroke="rgba(255,255,255,.08)" />
                <XAxis dataKey="min" type="number" domain={[0, 'dataMax']} {...axis} tickFormatter={(v) => `${Math.round(v)} min`} />
                <YAxis {...axis} unit=" kW" />
                <Tooltip {...tip} labelFormatter={(v) => `${fmt(Number(v), 1)} min`} formatter={(v) => `${fmt(Number(v), 1)} kW`} />
                <Area isAnimationActive={MOTION} type="monotone" dataKey="power_kw" name="Moc" stroke={CURVE_COLORS.mine} fill="#6EE7FF33" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <h2>Poziom baterii w czasie</h2>
          <div className="card chart">
            <ResponsiveContainer>
              <LineChart data={points}>
                <CartesianGrid stroke="rgba(255,255,255,.08)" />
                <XAxis dataKey="min" type="number" domain={[0, 'dataMax']} {...axis} tickFormatter={(v) => `${Math.round(v)} min`} />
                <YAxis {...axis} unit="%" domain={[0, 100]} />
                <Tooltip {...tip} labelFormatter={(v) => `${fmt(Number(v), 1)} min`} formatter={(v) => `${fmt(Number(v), 0)}%`} />
                <Line isAnimationActive={MOTION} type="stepAfter" dataKey="soc" name="Bateria" stroke="#4BE3A0" strokeWidth={2} dot={false} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </>
  );
}
