import { Link } from 'react-router-dom';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { MOTION } from '../motion';
import type { ChargeCurves as Curves } from '../api';
import { useApi } from '../hooks';
import { useVinPath } from '../vehicle';
import { fmt, fmtDate, fmtDuration } from '../format';
import Stat from './Stat';

/** „z 1 ładowania”, „z 5 ładowań” */
const ofCharges = (n: number) => `${n} ${n === 1 ? 'ładowania' : 'ładowań'}`;
const axis = { stroke: '#A8AEDA', fontSize: 12 };

/** Typowa krzywa ładowania DC wybranego auta i średnia moc AC – na stronie Ładowania. */
export default function ChargeCurves() {
  const { data } = useApi<Curves>(useVinPath('/api/charges/curves'));
  if (!data) return null;
  const { dc, ac } = data;
  if (!dc && !ac) {
    return <p className="muted" style={{ fontSize: 13 }}>Krzywa ładowania: EVoke zapisuje teraz moc co 20 sekund w trakcie każdego ładowania. Kliknij ładowanie na liście, żeby zobaczyć jego krzywą.</p>;
  }
  const series = (dc?.bins ?? []).map((b) => ({ soc: b.soc + 2.5, kw: b.power_kw }));
  return (
    <>
      <h2>Krzywa ładowania</h2>
      <div className="grid" style={{ marginBottom: 14 }}>
        {dc?.best && (
          <Stat label="Najwyższa moc DC" value={fmt(dc.best.peak_kw, 0, 'kW')}
            sub={<Link to={`/charges/${dc.best.id}`} className="link">{dc.best.peak_soc !== null ? `przy ${fmt(dc.best.peak_soc, 0, '%')} · ` : ''}{fmtDate(dc.best.started_at)}</Link>} />
        )}
        {dc && (dc.median_10_80 !== null || dc.median_20_80 !== null) && (
          <Stat label={`Typowo ${dc.median_10_80 !== null ? '10' : '20'} → 80% (DC)`} value={fmtDuration(dc.median_10_80 ?? dc.median_20_80)} sub={`mediana z ${ofCharges(dc.sessions)} DC`} />
        )}
        {dc && <Stat label="Moc DC spada od" value={fmt(dc.median_taper_soc, 0, '%')} sub="poniżej połowy szczytu" />}
        {ac && <Stat label="Typowa moc AC" value={fmt(ac.median_kw, 1, 'kW')} sub={`mediana z ${ofCharges(ac.sessions)} AC`} />}
      </div>
      {series.length > 1 && (
        <div className="card chart" style={{ marginBottom: 8 }}>
          <ResponsiveContainer>
            <LineChart data={series}>
              <CartesianGrid stroke="rgba(255,255,255,.08)" />
              <XAxis dataKey="soc" type="number" domain={[0, 100]} ticks={[0, 20, 40, 60, 80, 100]} {...axis} unit="%" />
              <YAxis {...axis} unit=" kW" />
              <Tooltip contentStyle={{ background: 'rgba(16,21,52,.95)', border: '1px solid rgba(255,255,255,.13)', borderRadius: 12 }}
                labelFormatter={(v) => `Bateria ${Math.floor(Number(v) - 2.5)}–${Math.floor(Number(v) + 2.5)}%`} formatter={(v) => `${fmt(Number(v), 0)} kW`} />
              <Line isAnimationActive={MOTION} type="monotone" dataKey="kw" name="Typowa moc DC" stroke="#A99BFF" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
        {series.length > 1 ? 'Typowa moc ładowania DC w zależności od poziomu baterii (mediana z ostatnich ładowań). ' : ''}
        Kliknij ładowanie na liście, żeby zobaczyć jego krzywą i porównanie z typowym.
      </p>
    </>
  );
}
