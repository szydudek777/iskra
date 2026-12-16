import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, type Charge } from '../api';
import { useApi } from '../hooks';
import { useVinPath } from '../vehicle';
import { fmt, fmtDate, fmtDuration, place } from '../format';
import Stat from '../components/Stat';
import ChargeCurves from '../components/ChargeCurves';

interface ChargeSummary {
  days: number; charges: number; grid_kwh: number; cost_pln: number; hours: number; dc_kwh: number;
  avg_price_per_kwh: number | null; efficiency_pct: number | null; efficiency_sample_kwh: number; loss_kwh: number | null;
  wh_per_km: number | null; km_equivalent: number | null; fuel_cost_pln: number | null; saved_pln: number | null;
}

const PERIODS = [{ d: 30, l: '30 dni' }, { d: 90, l: '90 dni' }, { d: 365, l: 'Rok' }];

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
        {fmt(c.cost_pln, 2, 'zł')}{c.cost_manual && <span className="muted" title="wpisane ręcznie" style={{ fontSize: 11 }}>ręcznie</span>}
        <button type="button" className="ghost" title="Zmień koszt" aria-label="Zmień koszt" onClick={(e) => { e.stopPropagation(); setVal(c.cost_pln != null ? String(Number(c.cost_pln).toFixed(2)) : ''); setEdit(true); }}>✎</button>
      </span>
    );
  }
  const n = Number(val.replace(',', '.'));
  return (
    <form className="edit-cost" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); if (val && n >= 0) save(mode === 'pln' ? { cost_pln: n } : { price_per_kwh: n }); }}>
      <input autoFocus inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} aria-label="Koszt" />
      <select value={mode} onChange={(e) => setMode(e.target.value as 'pln' | 'kwh')} style={{ minHeight: 0, padding: '6px 8px' }}>
        <option value="pln">zł</option><option value="kwh">zł/kWh</option>
      </select>
      <button type="submit">OK</button>
      {c.cost_manual && <button type="button" className="ghost" onClick={() => save({ cost_pln: null, price_per_kwh: null })} title="Wróć do ceny z miejsca">Auto</button>}
      <button type="button" className="ghost" onClick={() => setEdit(false)}>×</button>
      {err && <span className="error" style={{ fontSize: 12 }}>{err}</span>}
    </form>
  );
}

export default function Charges() {
  const nav = useNavigate();
  const [days, setDays] = useState(30);
  const { data, error, reload } = useApi<Charge[]>(useVinPath('/api/charges?limit=300'));
  const { data: sum, reload: reloadSum } = useApi<ChargeSummary>(useVinPath(`/api/charges/summary?days=${days}`));
  return (
    <>
      <h1>Ładowania</h1>

      <div className="between" style={{ marginBottom: 10 }}>
        <h2 style={{ margin: 0 }}>Podsumowanie</h2>
        <div className="chips">{PERIODS.map((p) => <button key={p.d} className={`chip ${days === p.d ? 'active' : ''}`} onClick={() => setDays(p.d)}>{p.l}</button>)}</div>
      </div>
      {sum && (
        <div className="grid" style={{ marginBottom: 20 }}>
          <Stat label="Pobrano z sieci" value={fmt(sum.grid_kwh, 0, 'kWh')} sub={`${sum.charges} ładowań · ${fmtDuration(sum.hours * 60)}${sum.dc_kwh ? ` · DC ${fmt(sum.dc_kwh, 0, 'kWh')}` : ''}`} />
          <Stat label="Sprawność ładowania AC" value={fmt(sum.efficiency_pct, 0, '%')}
            sub={sum.loss_kwh !== null ? `straty ${fmt(sum.loss_kwh, 1, 'kWh')} z ${fmt(sum.efficiency_sample_kwh, 0, 'kWh')}` : 'policzymy po kolejnych ładowaniach'} />
          <Stat label="Koszt prądu" value={fmt(sum.cost_pln, 0, 'zł')} sub={`średnio ${fmt(sum.avg_price_per_kwh, 2, 'zł/kWh')}`} />
          <Stat label="Ten zasięg na paliwie" value={fmt(sum.fuel_cost_pln, 0, 'zł')}
            sub={sum.saved_pln !== null ? `${sum.saved_pln >= 0 ? 'oszczędność' : 'drożej o'} ${fmt(Math.abs(sum.saved_pln), 0, 'zł')} · ok. ${fmt(sum.km_equivalent, 0, 'km')}` : 'brak średniego zużycia z jazd'} />
        </div>
      )}
      <p className="muted" style={{ fontSize: 13, marginTop: -8 }}>
        Sprawność to część energii z gniazdka, która trafiła do baterii (reszta to straty na ładowarce, kablu i ogrzewaniu baterii). Przy wolnym ładowaniu AC jest zwykle niższa.
        Koszt ładowania poza znanymi miejscami (np. Supercharger, ładowarki publiczne) wpisz ręcznie ołówkiem przy kwocie.
      </p>

      <ChargeCurves />

      {error && <p className="error">{error}</p>}
      {data && !data.length && <p className="muted">Brak zapisanych ładowań.</p>}
      {data && data.length > 0 && (
        <div className="card flush">
          <table className="cards">
            <thead><tr><th>Start</th><th>Miejsce</th><th>Bateria</th><th>Z sieci → do baterii</th><th>Sprawność</th><th>+ zasięg</th><th>Moc / czas</th><th>Koszt</th><th>Paliwo</th></tr></thead>
            <tbody>
              {data.map((c) => (
                <tr key={c.id} className="click" title="Pokaż krzywą ładowania" onClick={() => nav(`/charges/${c.id}`)}>
                  <td className="title">{fmtDate(c.started_at)}{!c.ended_at && <span className="pill on" style={{ marginLeft: 6 }}>trwa</span>}</td>
                  <td data-label="Miejsce" className="wrap">{place(c.place, c.lat, c.lon)}{c.fast_charger && <span className="pill" style={{ marginLeft: 6 }}>DC</span>}</td>
                  <td data-label="Bateria">{fmt(c.start_soc, 0, '%')} → {fmt(c.end_soc, 0, '%')}</td>
                  <td data-label="Z sieci → do baterii">{fmt(c.energy_added_kwh, 1)}{c.battery_added_kwh != null ? <> → {fmt(c.battery_added_kwh, 1)}</> : null} kWh</td>
                  <td data-label="Sprawność">{fmt(c.efficiency_pct, 0, '%')}</td>
                  <td data-label="+ zasięg">{fmt(c.range_added_km, 0, 'km')}</td>
                  <td data-label="Moc / czas">{fmt(c.max_power_kw, 0, 'kW')} <span className="muted">· {fmtDuration(c.duration_min)}</span></td>
                  <td data-label="Koszt"><CostCell c={c} onSaved={() => { reload(); reloadSum(); }} /></td>
                  <td data-label="Paliwo" title={c.km_equivalent ? `tyle kosztowałoby paliwo na ${fmt(c.km_equivalent, 0, 'km')}` : undefined}>{fmt(c.fuel_cost_pln, 0, 'zł')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
