import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, type Charge } from '../api';
import { useApi } from '../hooks';
import { useVinPath } from '../vehicle';
import { fmt, fmtDate, fmtDuration, monthName, place } from '../format';
import Stat from '../components/Stat';
import ChargeCurves from '../components/ChargeCurves';
import ChargesMonthly from '../components/ChargesMonthly';
import { PERIODS, isMonthKey, isPeriodKey, lastMonths, periodQuery, rangeLabel } from '../periods';
import { plural, t } from '../i18n';

interface ChargeSummary {
  days: number; period: string | null; from: string; to: string; charges: number; grid_kwh: number; cost_pln: number; hours: number; dc_kwh: number;
  avg_price_per_kwh: number | null; efficiency_pct: number | null; efficiency_sample_kwh: number; loss_kwh: number | null;
  wh_per_km: number | null; km_equivalent: number | null; fuel_cost_pln: number | null; saved_pln: number | null;
}

/** Koszt ładowania z możliwością ręcznej zmiany (kwota w zł albo cena za kWh). */
function CostCell({ c, onSaved }: { c: Charge; onSaved: () => void }) {
  const [edit, setEdit] = useState(false);
  const [val, setVal] = useState('');
  const [mode, setMode] = useState<'pln' | 'kwh'>('pln');
  const [err, setErr] = useState<string | null>(null);
  const save = async (body: Record<string, number | null>) => {
    try { await api(`/api/charges/${c.id}`, { method: 'PATCH', body }); setEdit(false); setErr(null); onSaved(); }
    catch (e) { setErr((e as Error).message); }
  };
  if (!edit) {
    return (
      <span className="edit-cost">
        {fmt(c.cost_pln, 2, 'zł')}{c.cost_manual && <span className="muted" title={t('wpisane ręcznie')} style={{ fontSize: 11 }}>{t('ręcznie')}</span>}
        <button type="button" className="ghost" title={t('Zmień koszt')} aria-label={t('Zmień koszt')} onClick={(e) => { e.stopPropagation(); setVal(c.cost_pln != null ? String(Number(c.cost_pln).toFixed(2)) : ''); setEdit(true); }}>✎</button>
      </span>
    );
  }
  const n = Number(val.replace(',', '.'));
  return (
    <form className="edit-cost" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); if (val && n >= 0) save(mode === 'pln' ? { cost_pln: n } : { price_per_kwh: n }); }}>
      <input autoFocus inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} aria-label={t('Koszt')} />
      <select value={mode} onChange={(e) => setMode(e.target.value as 'pln' | 'kwh')} style={{ minHeight: 0, padding: '6px 8px' }}>
        <option value="pln">{t('zł')}</option><option value="kwh">{t('zł/kWh')}</option>
      </select>
      <button type="submit">OK</button>
      {c.cost_manual && <button type="button" className="ghost" onClick={() => save({ cost_pln: null, price_per_kwh: null })} title={t('Wróć do ceny z miejsca')}>{t('Auto')}</button>}
      <button type="button" className="ghost" onClick={() => setEdit(false)}>×</button>
      {err && <span className="error" style={{ fontSize: 12 }}>{err}</span>}
    </form>
  );
}

export default function Charges() {
  const nav = useNavigate();
  // Wybrany okres trzymamy w adresie (?period=), żeby dało się do niego wrócić i podlinkować z Analizy
  const [params, setParams] = useSearchParams();
  const raw = params.get('period');
  const period = isPeriodKey(raw) ? raw : '30';
  const setPeriod = (k: string) => setParams(k === '30' ? {} : { period: k }, { replace: true });
  const q = periodQuery(period);
  const { data, error, reload } = useApi<Charge[]>(useVinPath(`/api/charges?limit=500&${q}`));
  const { data: sum, reload: reloadSum } = useApi<ChargeSummary>(useVinPath(`/api/charges/summary?${q}`));
  const months = lastMonths(24);
  return (
    <>
      <h1>{t('Ładowania')}</h1>

      <ChargesMonthly selected={period} onPick={setPeriod} />

      <div className="between" style={{ marginBottom: 10, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ margin: 0 }}>{t('Podsumowanie')}</h2>
          {sum?.from && <div className="muted" style={{ fontSize: 13, marginTop: 4 }}>{rangeLabel(sum.from, sum.to)}</div>}
        </div>
        <div className="chips period-chips">
          {PERIODS.map((p) => <button key={p.key} className={`chip ${period === p.key ? 'active' : ''}`} onClick={() => setPeriod(p.key)}>{t(p.l)}</button>)}
          <select className={`chip ${isMonthKey(period) ? 'active' : ''}`} aria-label={t('Wybierz miesiąc')} value={isMonthKey(period) ? period : ''}
            onChange={(e) => e.target.value && setPeriod(e.target.value)}>
            <option value="">{t('Wybierz miesiąc…')}</option>
            {months.map((m) => <option key={m} value={m}>{monthName(m, true)}</option>)}
          </select>
        </div>
      </div>
      {sum && (
        <div className="grid" style={{ marginBottom: 20 }}>
          <Stat label={t('Dodana energia')} value={fmt(sum.grid_kwh, 0, 'kWh')} sub={`${sum.charges} ${plural(sum.charges, ['ładowanie', 'ładowania', 'ładowań'], ['charge', 'charges'])} · ${fmtDuration(sum.hours * 60)}${sum.dc_kwh ? ` · DC ${fmt(sum.dc_kwh, 0, 'kWh')}` : ''}`} />
          <Stat label={t('Koszt prądu')} value={fmt(sum.cost_pln, 0, 'zł')} sub={t('średnio {v}', { v: fmt(sum.avg_price_per_kwh, 2, 'zł/kWh') })} />
          <Stat label={t('Ten zasięg na paliwie')} value={fmt(sum.fuel_cost_pln, 0, 'zł')}
            sub={sum.saved_pln !== null ? `${sum.saved_pln >= 0 ? t('oszczędność') : t('drożej o')} ${fmt(Math.abs(sum.saved_pln), 0, 'zł')} · ${t('ok.')} ${fmt(sum.km_equivalent, 0, 'km')}` : t('brak średniego zużycia z jazd')} />
        </div>
      )}
      <p className="muted" style={{ fontSize: 13, marginTop: -8 }}>{t('Koszt ładowania poza znanymi miejscami (np. Supercharger, ładowarki publiczne) wpisz ręcznie ołówkiem przy kwocie.')}</p>

      <ChargeCurves />

      {error && <p className="error">{error}</p>}
      {data && !data.length && <p className="muted">{t('Brak ładowań w wybranym okresie.')}</p>}
      {data && data.length > 0 && (
        <div className="card flush">
          <table className="cards">
            <thead><tr><th>{t('Start')}</th><th>{t('Miejsce')}</th><th>{t('Bateria')}</th><th>{t('Dodana energia')}</th><th>{t('+ zasięg')}</th><th>{t('Moc / czas')}</th><th>{t('Koszt')}</th><th>{t('Paliwo')}</th></tr></thead>
            <tbody>
              {data.map((c) => (
                <tr key={c.id} className="click" title={t('Pokaż krzywą ładowania')} onClick={() => nav(`/charges/${c.id}`)}>
                  <td className="title">{fmtDate(c.started_at)}{!c.ended_at && <span className="pill on" style={{ marginLeft: 6 }}>{t('trwa')}</span>}</td>
                  <td data-label={t('Miejsce')} className="wrap">{place(c.place, c.lat, c.lon)}{c.fast_charger && <span className="pill" style={{ marginLeft: 6 }}>DC</span>}</td>
                  <td data-label={t('Bateria')}>{fmt(c.start_soc, 0, '%')} → {fmt(c.end_soc, 0, '%')}</td>
                  <td data-label={t('Dodana energia')}>{fmt(c.energy_added_kwh, 1, 'kWh')}</td>
                  <td data-label={t('+ zasięg')}>{fmt(c.range_added_km, 0, 'km')}</td>
                  <td data-label={t('Moc / czas')}>{fmt(c.max_power_kw, 0, 'kW')} <span className="muted">· {fmtDuration(c.duration_min)}</span></td>
                  <td data-label={t('Koszt')}><CostCell c={c} onSaved={() => { reload(); reloadSum(); }} /></td>
                  <td data-label={t('Paliwo')} title={c.km_equivalent ? t('tyle kosztowałoby paliwo na {v}', { v: fmt(c.km_equivalent, 0, 'km') }) : undefined}>{fmt(c.fuel_cost_pln, 0, 'zł')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
