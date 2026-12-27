import { Link } from 'react-router-dom';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { MOTION } from '../motion';
import type { ChargeCurves as Curves } from '../api';
import { Pending, SkelSection } from './Loading';
import { useApi } from '../hooks';
import { useVinPath } from '../vehicle';
import { fmt, fmtDate, fmtDuration } from '../format';
import Stat from './Stat';
import { t } from '../i18n';

/** „z 1 ładowania”, „z 5 ładowań” */
const ofCharges = (n: number) => `${n} ${n === 1 ? t('ładowania') : t('ładowań')}`;
const axis = { stroke: '#A8AEDA', fontSize: 12 };

/** Typowa krzywa ładowania DC wybranego auta i średnia moc AC – na stronie Ładowania. */
export default function ChargeCurves() {
  const { data, ...state } = useApi<Curves>(useVinPath('/api/charges/curves'));
  if (!data) return <Pending of={state}><SkelSection /></Pending>;
  const { dc, ac } = data;
  if (!dc && !ac) {
    return (
      <p className="muted" style={{ fontSize: 13 }}>{t('Krzywa ładowania: Mileva zapisuje teraz moc co 20 sekund w trakcie każdego ładowania. Kliknij ładowanie na liście, żeby zobaczyć jego krzywą.')}</p>
    );
  }
  const series = (dc?.bins ?? []).map((b) => ({ soc: b.soc + 2.5, kw: b.power_kw }));
  return (
    <>
      <h2>{t('Krzywa ładowania')}</h2>
      <div className="grid" style={{ marginBottom: 14 }}>
        {dc?.best && (
          <Stat label={t('Najwyższa moc DC')} value={fmt(dc.best.peak_kw, 0, 'kW')}
            sub={<Link to={`/charges/${dc.best.id}`} className="link">{dc.best.peak_soc !== null ? `${t('przy {v}', { v: fmt(dc.best.peak_soc, 0, '%') })} · ` : ''}{fmtDate(dc.best.started_at)}</Link>} />
        )}
        {dc && (dc.median_10_80 !== null || dc.median_20_80 !== null) && (
          <Stat label={t('Typowo {from} → 80% (DC)', { from: dc.median_10_80 !== null ? '10' : '20' })} value={fmtDuration(dc.median_10_80 ?? dc.median_20_80)} sub={t('mediana z {n} DC', { n: ofCharges(dc.sessions) })} />
        )}
        {dc && <Stat label={t('Moc DC spada od')} value={fmt(dc.median_taper_soc, 0, '%')} sub={t('poniżej połowy szczytu')} />}
        {ac && <Stat label={t('Typowa moc AC')} value={fmt(ac.median_kw, 1, 'kW')} sub={t('mediana z {n} AC', { n: ofCharges(ac.sessions) })} />}
      </div>
      {series.length > 1 && (
        <div className="card chart" style={{ marginBottom: 8 }}>
          <ResponsiveContainer>
            <LineChart data={series}>
              <CartesianGrid stroke="rgba(255,255,255,.08)" />
              <XAxis dataKey="soc" type="number" domain={[0, 100]} ticks={[0, 20, 40, 60, 80, 100]} {...axis} unit="%" />
              <YAxis {...axis} unit=" kW" />
              <Tooltip contentStyle={{ background: 'rgba(16,21,52,.95)', border: '1px solid rgba(255,255,255,.13)', borderRadius: 12 }}
                labelFormatter={(v) => t('Bateria {a}–{b}%', { a: Math.floor(Number(v) - 2.5), b: Math.floor(Number(v) + 2.5) })} formatter={(v) => `${fmt(Number(v), 0)} kW`} />
              <Line isAnimationActive={MOTION} type="monotone" dataKey="kw" name={t('Typowa moc DC')} stroke="#A99BFF" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
        {series.length > 1 ? t('Typowa moc ładowania DC w zależności od poziomu baterii (mediana z ostatnich ładowań).') + ' ' : ''}{t('Kliknij ładowanie na liście, żeby zobaczyć jego krzywą i porównanie z typowym.')}</p>
    </>
  );
}
