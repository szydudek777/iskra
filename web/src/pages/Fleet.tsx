import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { downloadFile } from '../api';
import { Pending, SkelRows, SkelStats, SkelTitle } from '../components/Loading';
import FleetCars from '../components/FleetCars';
import FleetTeam from '../components/FleetTeam';
import PeriodFilter, { usePeriod } from '../components/PeriodFilter';
import Stat from '../components/Stat';
import { fmt, fmtDate, zl } from '../format';
import { useApi } from '../hooks';
import { getLang, plural, t } from '../i18n';
import { periodQuery, rangeLabel } from '../periods';
import { useVehicle, vehicleName } from '../vehicle';

interface Sums {
  drives: number; distance_km: number; energy_kwh: number; wh_per_km: number | null;
  charges: number; charged_kwh: number; cost_pln: number; charges_without_cost: number; cost_per_100km_pln: number | null;
}
interface Car extends Sums {
  vin: string; name: string | null; online: boolean; updated_at: string | null; soc_pct: number | null; odometer_km: number | null;
  software: string | null; full_kwh: number | null; capacity_pct: number | null;
}
interface Attention { vin: string; name: string | null; code: 'no_data' | 'tires' | 'high_consumption' | 'idle_loss'; value: number | null }
interface FleetResp { from: string; to: string; totals: Sums; previous: Sums | null; vehicles: Car[]; attention: Attention[] }

type SortKey = 'name' | 'soc_pct' | 'odometer_km' | 'distance_km' | 'wh_per_km' | 'cost_pln' | 'cost_per_100km_pln' | 'capacity_pct' | 'software';
const COLS: { key: SortKey; label: string }[] = [
  { key: 'name', label: 'Samochód' }, { key: 'soc_pct', label: 'Bateria' }, { key: 'odometer_km', label: 'Przebieg' }, { key: 'distance_km', label: 'Dystans' },
  { key: 'wh_per_km', label: 'Zużycie' }, { key: 'cost_pln', label: 'Koszt ładowań' }, { key: 'cost_per_100km_pln', label: 'Koszt 100 km' },
  { key: 'capacity_pct', label: 'Pojemność baterii' }, { key: 'software', label: 'Oprogramowanie' },
];
const pct = (v: number | null, d = 0) => (v === null ? '–' : `${fmt(v, d)}%`);
const money = (v: number | null) => (v === null ? '–' : zl(Math.round(v * 100) / 100));

function problem(a: Attention): string {
  switch (a.code) {
    case 'no_data': return a.value === null ? t('auto nie wysłało jeszcze danych') : t('brak danych od {n} dni', { n: a.value });
    case 'tires': return t('ostrzeżenie o ciśnieniu w oponach');
    case 'high_consumption': return t('zużycie wyższe o {p} niż w pozostałych autach', { p: pct(a.value) });
    case 'idle_loss': return t('na postoju ubywa {p} baterii na dobę', { p: pct(a.value, 1) });
  }
}

/** Raport floty do pobrania: PDF dla szefa, CSV dla księgowości. */
function ReportCard({ period }: { period: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const get = async (ext: 'pdf' | 'csv') => {
    setBusy(ext); setError(null);
    try { await downloadFile(`/api/fleet/report.${ext}?${periodQuery(period)}&lang=${getLang()}`); } catch (e) { setError((e as Error).message); }
    setBusy(null);
  };
  return (
    <div className="card report-card">
      <div>
        <b>{t('Raport floty za wybrany okres')}</b>
        <p className="muted">{t('PDF z podsumowaniem i tabelą aut albo CSV do arkusza dla księgowości. Bez tras i lokalizacji.')}</p>
        {error && <p className="error">{error}</p>}
      </div>
      <div className="row">
        <button type="button" disabled={!!busy} onClick={() => get('pdf')}>{busy === 'pdf' ? t('Przygotowuję…') : t('Pobierz PDF')}</button>
        <button type="button" className="ghost" disabled={!!busy} onClick={() => get('csv')}>{busy === 'csv' ? t('Przygotowuję…') : t('Pobierz CSV')}</button>
      </div>
    </div>
  );
}

/** Panel floty (wersja dla firm): auta wybrane do floty w jednym widoku. */
export default function Fleet({ role = null }: { /** Rola osoby z firmy; null = konto firmy */ role?: 'manager' | 'viewer' | null }) {
  // Podgląd nie ma dostępu do pojedynczych aut, więc nazwy aut nie są wtedy przyciskami
  const cars = role !== 'viewer';
  const [period, setPeriod] = usePeriod();
  const { data, reload, ...state } = useApi<FleetResp>(`/api/fleet?${periodQuery(period)}`);
  const { vehicles, select } = useVehicle();
  const navigate = useNavigate();
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'name', desc: false });

  const name = (v: { vin: string; name: string | null }) => vehicleName(vehicles?.find((x) => x.vin === v.vin)) || v.name || v.vin;
  // Wejście w auto wybiera je w całej aplikacji i otwiera jego Panel
  const open = (vin: string) => { select(vin); navigate('/'); };
  const sortBy = (key: SortKey) => setSort((s) => ({ key, desc: s.key === key ? !s.desc : key !== 'name' }));

  const rows = [...(data?.vehicles ?? [])].sort((a, b) => {
    const x = sort.key === 'name' ? name(a) : a[sort.key], y = sort.key === 'name' ? name(b) : b[sort.key];
    // Auta bez danych zawsze na końcu
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    const d = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true });
    return sort.desc ? -d : d;
  });
  const vs = (k: keyof Sums) => {
    const now = data?.totals[k], before = data?.previous?.[k];
    if (now === null || now === undefined || !before) return t('brak danych z poprzedniego okresu');
    const d = Math.round((now / before - 1) * 100);
    const change = `${d > 0 ? '+' : ''}${fmt(d)}%`;
    return t('{p} do poprzedniego okresu', { p: change });
  };

  return (
    <>
      <h1>{t('Flota')}</h1>
      <PeriodFilter value={period} onChange={setPeriod} />
      {!data && <Pending of={state}><SkelStats /><SkelTitle /><SkelRows n={5} /></Pending>}
      {data && (
        <>
          <p className="muted" style={{ fontSize: 13 }}>{rangeLabel(data.from, data.to)} · {data.vehicles.length} {plural(data.vehicles.length, ['auto', 'auta', 'aut'], ['car', 'cars'])}</p>
          <div className="grid">
            <Stat label={t('Dystans')} value={fmt(data.totals.distance_km, 0, 'km')} sub={vs('distance_km')} />
            <Stat label={t('Naładowano')} value={fmt(data.totals.charged_kwh, 0, 'kWh')} sub={vs('charged_kwh')} />
            <Stat label={t('Koszt ładowań')} value={money(data.totals.cost_pln)} sub={vs('cost_pln')} />
            <Stat label={t('Koszt 100 km')} value={money(data.totals.cost_per_100km_pln)} sub={vs('cost_per_100km_pln')} />
          </div>
          {data.totals.charges_without_cost > 0 && (
            <p className="muted" style={{ fontSize: 13 }}>{t('Ładowania bez znanego kosztu: {n}. Suma kosztów ich nie obejmuje.', { n: data.totals.charges_without_cost })}</p>
          )}

          <h2>{t('Do sprawdzenia')}</h2>
          <div className="card">
            {!data.attention.length ? <p className="muted" style={{ margin: 0 }}>{t('Żadne auto nie wymaga teraz uwagi.')}</p> : (
              <ul className="fleet-attention">
                {data.attention.map((a) => (
                  <li key={a.vin + a.code}>{cars ? <button type="button" className="row-btn" onClick={() => open(a.vin)}><b>{name(a)}</b></button> : <b>{name(a)}</b>}<span>{problem(a)}</span></li>
                ))}
              </ul>
            )}
          </div>

          <h2>{t('Auta')}</h2>
          <label className="fleet-sort">{t('Sortuj')}
            <select value={sort.key} onChange={(e) => { const key = e.target.value as SortKey; setSort({ key, desc: key !== 'name' }); }}>
              {COLS.map((c) => <option key={c.key} value={c.key}>{t(c.label)}</option>)}
            </select>
          </label>
          {!rows.length ? <p className="muted">{vehicles?.length ? t('Żadne auto nie należy jeszcze do floty.') : t('Na koncie nie ma jeszcze aut.')}</p> : (
            <div className="card flush">
              <table className="cards">
                <thead><tr>{COLS.map((c) => (
                  <th key={c.key} aria-sort={sort.key === c.key ? (sort.desc ? 'descending' : 'ascending') : undefined}>
                    <button type="button" className="row-btn th-sort" onClick={() => sortBy(c.key)}>{t(c.label)}<span aria-hidden="true">{sort.key === c.key ? (sort.desc ? ' ↓' : ' ↑') : ''}</span></button>
                  </th>
                ))}</tr></thead>
                <tbody>
                  {rows.map((v) => (
                    <tr key={v.vin} className={cars ? 'click' : undefined} onClick={cars ? () => open(v.vin) : undefined}>
                      <td className="title">{cars ? <button type="button" className="row-btn" onClick={(e) => { e.stopPropagation(); open(v.vin); }}>{name(v)}</button> : name(v)}
                        <div className="muted" style={{ fontSize: 12, fontWeight: 400 }}>{v.updated_at ? t('dane z {d}', { d: fmtDate(v.updated_at) }) : t('brak danych')}</div></td>
                      <td data-label={t('Bateria')}>{pct(v.soc_pct)}</td>
                      <td data-label={t('Przebieg')}>{fmt(v.odometer_km, 0, 'km')}</td>
                      <td data-label={t('Dystans')}>{fmt(v.distance_km, 0, 'km')}</td>
                      <td data-label={t('Zużycie')}>{fmt(v.wh_per_km, 0, 'Wh/km')}</td>
                      <td data-label={t('Koszt ładowań')}>{money(v.cost_pln)}</td>
                      <td data-label={t('Koszt 100 km')}>{money(v.cost_per_100km_pln)}</td>
                      <td data-label={t('Pojemność baterii')}>{pct(v.capacity_pct)}</td>
                      <td data-label={t('Oprogramowanie')}>{v.software ?? '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="muted" style={{ fontSize: 13 }}>{t('Pojemność baterii to procent pojemności nowego auta, a gdy jej nie znamy, najwyższej zmierzonej.')}</p>
          <ReportCard period={period} />
          {!role && <FleetCars onChange={reload} />}
          {!role && <FleetTeam />}
        </>
      )}
    </>
  );
}
