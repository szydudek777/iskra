import { Link, useParams } from 'react-router-dom';
import { Area, AreaChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { MOTION } from '../motion';
import type { ChargeCurve } from '../api';
import { Pending, SkelChart, SkelStats } from '../components/Loading';
import { useApi } from '../hooks';
import { usePageTitle } from '../pageTitle';
import { useBackToList } from '../listReturn';
import { fmt, fmtDate, fmtDuration, place } from '../format';
import { InvoiceLinks, money } from '../components/Superchargers';
import Stat from '../components/Stat';
import { clockTicks, fmtClock } from '../clock';
import { t, tServer } from '../i18n';

const axis = { stroke: '#A8AEDA', fontSize: 12 };
const tip = { contentStyle: { background: 'rgba(16,21,52,.95)', border: '1px solid rgba(255,255,255,.13)', borderRadius: 12 } };
/** Kolory serii: to ładowanie (cyjan, linia ciągła) i typowe ładowanie (fiolet, przerywana) */
export const CURVE_COLORS = { mine: '#6EE7FF', typical: '#A99BFF' };

export default function ChargeDetail() {
  const back = useBackToList();
  const { id } = useParams();
  const { data, ...state } = useApi<ChargeCurve>(`/api/charges/${id}/curve`);
  usePageTitle(data ? `${t('Ładowanie')} ${fmtDate(data.charge.started_at)}` : null);
  if (!data) return <><p><Link to="/charges" className="muted" onClick={back}>{t('← Ładowania')}</Link></p><h1>{t('Krzywa ładowania')}</h1><Pending of={state}><SkelStats /><div className="skel-gap" /><SkelChart /></Pending></>;
  const { charge: c, stats: s, source, points, bins, typical, comparison, insights, superchargers } = data;
  const fast = !!c.fast_charger;
  // Typowa krzywa ma przedziały co 5%: rysujemy ją w środku przedziału
  const typ = typical.bins.map((b) => ({ soc: Math.min(100, b.soc + 2.5), typical: b.power_kw }));
  const mine = bins.map((b) => ({ soc: b.soc + 0.5, mine: b.power_kw }));
  const span = s.minutes_10_80 !== null ? { l: t('Czas 10 → 80%'), v: s.minutes_10_80 } : s.minutes_20_80 !== null ? { l: t('Czas 20 → 80%'), v: s.minutes_20_80 } : null;

  // Oś czasu z godzinami zegarowymi, wspólna dla wykresów baterii i mocy w czasie
  const timed = points.map((p) => ({ ...p, at: new Date(p.ts).getTime() }));
  const clockAxis = {
    ...axis, dataKey: 'at', type: 'number' as const, domain: ['dataMin', 'dataMax'], tickFormatter: fmtClock,
    ticks: timed.length ? clockTicks(timed[0].at, timed[timed.length - 1].at) : [],
  };
  const clockLabel = (v: unknown) => fmtDate(new Date(Number(v)).toISOString());

  return (
    <>
      <p><Link to="/charges" className="muted" onClick={back}>{t('← Ładowania')}</Link></p>
      <h1>{t('Krzywa ładowania')}</h1>
      <p className="muted">
        {place(c.place, c.lat, c.lon, c.address)}{fast && <span className="pill" style={{ marginLeft: 6 }}>DC</span>} · {fmtDate(c.started_at)} – {fmtDate(c.ended_at)}
      </p>

      {superchargers.map((x) => (
        <div className="card row between" key={x.id} style={{ marginBottom: 14 }}>
          <div>
            <b>{t('Rachunek z Superchargera')}: {money(x.total_cost, x.currency)}</b>
            <div className="muted" style={{ fontSize: 13 }}>
              {[fmt(x.energy_kwh, 1, 'kWh'), x.price_per_kwh !== null && `${money(x.price_per_kwh, x.currency)}/kWh`,
                !!x.other_cost && t('w tym opłaty dodatkowe {v}', { v: money(x.other_cost, x.currency) }),
                x.currency !== 'PLN' && x.cost_pln !== null && t('po kursie NBP {v}', { v: fmt(x.cost_pln, 2, 'zł') })].filter(Boolean).join(' · ')}
            </div>
          </div>
          <InvoiceLinks s={x} />
        </div>
      ))}

      {source === 'none' && (
        <div className="card">{c.import_id ? t('To ładowanie pochodzi z importu z Tessie. Plik nie zawiera krzywej ładowania.') : t('Dla tego ładowania nie ma danych do krzywej. Mileva zapisuje krzywą każdego ładowania od wersji 0.14.0, więc zobaczysz ją przy następnym ładowaniu.')}</div>
      )}
      {source === 'battery' && (
        <p className="muted" style={{ fontSize: 13 }}>{t('To ładowanie odbyło się przed wersją 0.14.0, więc krzywa jest przybliżona z odczytów baterii co ok. 10 minut. Nowe ładowania mają odczyt co 20 sekund.')}</p>
      )}

      {source !== 'none' && (
        <>
          <div className="grid">
            <Stat label={t('Szczyt mocy')} value={fmt(s.peak_kw, 0, 'kW')} sub={s.peak_soc !== null ? t('przy {p} baterii', { p: fmt(s.peak_soc, 0, '%') }) : undefined} />
            <Stat label={t('Średnia moc')} value={fmt(s.avg_kw, 0, 'kW')} sub={s.energy_kwh !== null ? t('{e} w {d}', { e: fmt(s.energy_kwh, 1, 'kWh'), d: fmtDuration(s.minutes) }) : fmtDuration(s.minutes)} />
            <Stat label={t('Bateria')} value={`${fmt(s.soc_start, 0, '%')} → ${fmt(s.soc_end, 0, '%')}`} sub={s.soc_per_min !== null ? t('średnio {v}% na godzinę', { v: fmt(s.soc_per_min * 60, 0) }) : undefined} />
            {fast && span && <Stat label={span.l} value={fmtDuration(span.v)} sub={s.taper_soc !== null ? t('moc spada poniżej połowy od {p}%', { p: s.taper_soc }) : undefined} />}
            {!fast && <Stat label={t('Ładowarka')} value={s.voltage !== null ? `${fmt(s.voltage, 0, 'V')} · ${fmt(s.amps, 0, 'A')}` : '–'} sub={t('napięcie i prąd w połowie ładowania')} />}
            <Stat label={t('Temperatura baterii')} value={fmt(s.temp_start, 0, '°C')} sub={s.temp_max !== null && s.temp_start !== null && Math.round(s.temp_max) > Math.round(s.temp_start) ? t('na starcie · maks. {v}', { v: fmt(s.temp_max, 0, '°C') }) : t('na starcie')} />
            {comparison && (
              <Stat label={t('Względem typowego {k}', { k: fast ? 'DC' : 'AC' })} value={`${comparison.diff_pct > 0 ? '+' : ''}${fmt(comparison.diff_pct, 0, '%')}`}
                sub={t('średnia moc w zakresie {a}–{b}%', { a: comparison.overlap[0], b: comparison.overlap[1] })} />
            )}
          </div>

          {insights.length > 0 && (
            <div className="card" style={{ marginTop: 14 }}>
              <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>{insights.map((x, i) => <li key={i}>{tServer(x)}</li>)}</ul>
            </div>
          )}

          <h2>{t('Poziom baterii w czasie')}</h2>
          <div className="card chart">
            <ResponsiveContainer>
              <AreaChart data={timed}>
                <CartesianGrid stroke="rgba(255,255,255,.08)" />
                <XAxis {...clockAxis} />
                <YAxis {...axis} unit="%" domain={[0, 100]} ticks={[0, 20, 40, 60, 80, 100]} />
                <Tooltip {...tip} labelFormatter={clockLabel} formatter={(v) => `${fmt(Number(v), 0)}%`} />
                <Area isAnimationActive={MOTION} type="linear" dataKey="soc" name={t('Bateria')} stroke="#4BE3A0" fill="#4BE3A033" strokeWidth={2} connectNulls />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <h2>{t('Moc względem poziomu baterii')}</h2>
          <div className="card chart">
            <ResponsiveContainer>
              <LineChart>
                <CartesianGrid stroke="rgba(255,255,255,.08)" />
                <XAxis dataKey="soc" type="number" domain={[0, 100]} ticks={[0, 20, 40, 60, 80, 100]} {...axis} unit="%" allowDuplicatedCategory={false} />
                <YAxis {...axis} unit=" kW" />
                <Tooltip {...tip} labelFormatter={(v) => t('Bateria {p}%', { p: Math.floor(Number(v)) })} formatter={(v) => `${fmt(Number(v), 0)} kW`} />
                <Legend />
                <Line isAnimationActive={MOTION} data={mine} dataKey="mine" name={t('To ładowanie')} stroke={CURVE_COLORS.mine} strokeWidth={2} dot={false} connectNulls />
                {typ.length > 1 && (
                  <Line isAnimationActive={MOTION} data={typ} dataKey="typical" name={`Typowe ${fast ? 'DC' : 'AC'} (${typical.sessions} ład.)`}
                    stroke={CURVE_COLORS.typical} strokeWidth={2} strokeDasharray="6 4" dot={false} connectNulls />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
          {typ.length <= 1 && <p className="muted" style={{ fontSize: 13 }}>{t('Typową krzywą {k} do porównania pokażemy, gdy zapiszą się kolejne ładowania tego rodzaju.', { k: fast ? 'DC' : 'AC' })}</p>}

          <h2>{t('Moc w czasie')}</h2>
          <div className="card chart">
            <ResponsiveContainer>
              <AreaChart data={timed}>
                <CartesianGrid stroke="rgba(255,255,255,.08)" />
                <XAxis {...clockAxis} />
                <YAxis {...axis} unit=" kW" />
                <Tooltip {...tip} labelFormatter={clockLabel} formatter={(v) => `${fmt(Number(v), 1)} kW`} />
                <Area isAnimationActive={MOTION} type="monotone" dataKey="power_kw" name={t('Moc')} stroke={CURVE_COLORS.mine} fill="#6EE7FF33" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </>
  );
}
