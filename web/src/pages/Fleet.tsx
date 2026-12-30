import { Suspense, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { downloadFile } from '../api';
import { Pending, SkelRows, SkelStats, SkelTitle } from '../components/Loading';
import CarPhoto from '../components/CarPhoto';
import FleetCars from '../components/FleetCars';
import Icon from '../components/Icon';
import FleetTeam from '../components/FleetTeam';
import PeriodFilter, { usePeriod } from '../components/PeriodFilter';
import Stat from '../components/Stat';
import { fmt, fmtDate, zl } from '../format';
import { useApi } from '../hooks';
import { lazyPage } from '../lazyPage';
import { getLang, locale, plural, t } from '../i18n';
import { periodQuery, rangeLabel } from '../periods';
import { useVehicle, vehicleName } from '../vehicle';

interface Sums {
  drives: number; distance_km: number; energy_kwh: number; wh_per_km: number | null;
  charges: number; charged_kwh: number; cost_pln: number; charges_without_cost: number; cost_per_100km_pln: number | null;
}
/** Kończy się z datą albo przebiegiem, co nastąpi wcześniej */
interface Warranty { expires_on: string | null; expires_km: number | null; expired: boolean }
interface Car extends Sums {
  vin: string; name: string | null; online: boolean; updated_at: string | null; soc_pct: number | null; odometer_km: number | null;
  software: string | null; full_kwh: number | null; capacity_pct: number | null;
  /** Podstawowa, na całe auto */
  warranty: Warranty | null;
  /** Na baterię i napęd */
  battery_warranty: Warranty | null;
  /** Wizualizacje z konfiguratora Tesli do wypróbowania po kolei, jak na Panelu */
  images: string[];
}
interface Attention { vin: string; name: string | null; code: 'no_data' | 'tires' | 'high_consumption' | 'idle_loss'; value: number | null }
/** location: tylko gdy auto stoi i zapisujemy lokalizację */
interface Position { vin: string; moving: boolean; location: { lat: number; lon: number; place: string | null } | null }
interface FleetResp { /** null = rola bez dostępu do lokalizacji */ positions: Position[] | null; from: string; to: string; totals: Sums; previous: Sums | null; vehicles: Car[]; attention: Attention[] }

// Mapa jest ciężka, więc pobiera się osobno
const FleetMap = lazyPage(() => import('../components/FleetMap'));

type SortKey = 'name' | 'soc_pct' | 'odometer_km' | 'distance_km' | 'wh_per_km' | 'cost_pln' | 'cost_per_100km_pln' | 'capacity_pct' | 'warranty' | 'battery_warranty' | 'software';
const COLS: { key: SortKey; label: string }[] = [
  { key: 'name', label: 'Samochód' }, { key: 'soc_pct', label: 'Bateria' }, { key: 'odometer_km', label: 'Przebieg' }, { key: 'distance_km', label: 'Dystans' },
  { key: 'wh_per_km', label: 'Zużycie' }, { key: 'cost_pln', label: 'Koszt ładowań' }, { key: 'cost_per_100km_pln', label: 'Koszt 100 km' },
  { key: 'capacity_pct', label: 'Pojemność baterii' }, { key: 'warranty', label: 'Koniec gwarancji' }, { key: 'battery_warranty', label: 'Gwarancja baterii i napędu' },
  { key: 'software', label: 'Oprogramowanie' },
];
const day = (iso: string) => new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });
const pct = (v: number | null, d = 0) => (v === null ? '–' : `${fmt(v, d)}%`);
/** Nazwy od A, gwarancje od najbliższego końca, reszta od największej wartości */
const descFirst = (key: SortKey) => key !== 'name' && key !== 'warranty' && key !== 'battery_warranty';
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
  // Zmiana aut we flocie odświeża listę aut do wyboru przy osobach
  const [carsKey, setCarsKey] = useState(0);
  const { data, reload, ...state } = useApi<FleetResp>(`/api/fleet?${periodQuery(period)}`);
  const { vehicles, select } = useVehicle();
  const navigate = useNavigate();
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: 'name', desc: false });

  const name = (v: { vin: string; name: string | null }) => vehicleName(vehicles?.find((x) => x.vin === v.vin)) || v.name || v.vin;
  // Wejście w auto wybiera je w całej aplikacji i otwiera jego Panel
  const open = (vin: string) => { select(vin); navigate('/'); };
  const sortBy = (key: SortKey) => setSort((s) => ({ key, desc: s.key === key ? !s.desc : descFirst(key) }));

  const [focus, setFocus] = useState<string | null>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const positions = new Map(data?.positions?.map((p) => [p.vin, p]));
  const parked = (data?.vehicles ?? []).flatMap((v) => { const l = positions.get(v.vin)?.location; return l ? [{ vin: v.vin, name: name(v), ...l }] : []; });
  const showOnMap = (vin: string) => { setFocus(vin); mapRef.current?.scrollIntoView({ block: 'center' }); };
  const position = (vin: string) => {
    const p = positions.get(vin);
    if (p?.moving) return t('w trasie');
    if (!p?.location) return '–';
    return <button type="button" className="row-btn text-link" onClick={(e) => { e.stopPropagation(); showOnMap(vin); }}>{p.location.place ?? t('pokaż na mapie')}</button>;
  };

  const warranty = (w: Warranty | null) => {
    if (!w || (!w.expires_on && w.expires_km === null)) return '–';
    const km = w.expires_km === null ? null : fmt(w.expires_km, 0, 'km');
    return (
      <div className={w.expired ? 'fleet-expired' : undefined}>{w.expires_on ? day(w.expires_on) : km}
        {(w.expired || (w.expires_on && km)) && <div className="muted" style={{ fontSize: 12 }}>{w.expired ? (km && w.expires_on && Date.parse(w.expires_on) > Date.now() ? t('wygasła przy {v}', { v: km }) : t('wygasła')) : t('lub {v}', { v: km! })}</div>}</div>
    );
  };

  const rows = [...(data?.vehicles ?? [])].sort((a, b) => {
    const by = (v: Car) => (sort.key === 'name' ? name(v) : sort.key === 'warranty' || sort.key === 'battery_warranty' ? v[sort.key]?.expires_on ?? null : v[sort.key]);
    const x = by(a), y = by(b);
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

          {parked.length > 0 && (
            <div ref={mapRef}>
              <div className="between"><h2>{t('Gdzie stoją auta')}</h2>{focus && parked.length > 1 && <button type="button" className="row-btn text-link" onClick={() => setFocus(null)}>{t('Pokaż wszystkie')}</button>}</div>
              <Suspense fallback={<div className="card map" aria-busy="true" />}><FleetMap cars={parked} focus={focus} /></Suspense>
              <p className="muted" style={{ fontSize: 13 }}>{t('Ostatnie znane miejsce postoju. Aut w trasie nie pokazujemy na mapie.')}</p>
            </div>
          )}

          <h2>{t('Auta')}</h2>
          <label className="fleet-sort">{t('Sortuj')}
            <select value={sort.key} onChange={(e) => { const key = e.target.value as SortKey; setSort({ key, desc: descFirst(key) }); }}>
              {COLS.map((c) => <option key={c.key} value={c.key}>{t(c.label)}</option>)}
            </select>
          </label>
          {!rows.length ? <p className="muted">{vehicles?.length ? t('Żadne auto nie należy jeszcze do floty.') : t('Na koncie nie ma jeszcze aut.')}</p> : (
            <div className="card flush">
              <table className="cards">
                <thead><tr>{COLS.flatMap((c) => [
                  <th key={c.key} aria-sort={sort.key === c.key ? (sort.desc ? 'descending' : 'ascending') : undefined}>
                    <button type="button" className="row-btn th-sort" onClick={() => sortBy(c.key)}>{t(c.label)}<span aria-hidden="true">{sort.key === c.key ? (sort.desc ? ' ↓' : ' ↑') : ''}</span></button>
                  </th>,
                  // Pozycja obok nazwy: szeroka tabela przewija się w bok i ostatnie kolumny są schowane
                  c.key === 'name' && data.positions && <th key="pos">{t('Pozycja')}</th>,
                ])}</tr></thead>
                <tbody>
                  {rows.map((v) => (
                    <tr key={v.vin} className={cars ? 'click' : undefined} onClick={cars ? () => open(v.vin) : undefined}>
                      <td className="title"><div className="fleet-car">
                        <div className="fleet-thumb" aria-hidden="true"><CarPhoto look="m3" renders={v.images} credit={false} fallback={<Icon name="car" size={34} />} /></div>
                        <div>{cars ? <button type="button" className="row-btn" onClick={(e) => { e.stopPropagation(); open(v.vin); }}>{name(v)}</button> : name(v)}
                        <div className="muted" style={{ fontSize: 12, fontWeight: 400 }}>{v.updated_at ? t('dane z {d}', { d: fmtDate(v.updated_at) }) : t('brak danych')}</div></div></div></td>
                      {data.positions && <td data-label={t('Pozycja')}>{position(v.vin)}</td>}
                      <td data-label={t('Bateria')}>{pct(v.soc_pct)}</td>
                      <td data-label={t('Przebieg')}>{fmt(v.odometer_km, 0, 'km')}</td>
                      <td data-label={t('Dystans')}>{fmt(v.distance_km, 0, 'km')}</td>
                      <td data-label={t('Zużycie')}>{fmt(v.wh_per_km, 0, 'Wh/km')}</td>
                      <td data-label={t('Koszt ładowań')}>{money(v.cost_pln)}</td>
                      <td data-label={t('Koszt 100 km')}>{money(v.cost_per_100km_pln)}</td>
                      <td data-label={t('Pojemność baterii')}>{pct(v.capacity_pct)}</td>
                      <td data-label={t('Koniec gwarancji')}>{warranty(v.warranty)}</td>
                      <td data-label={t('Gwarancja baterii i napędu')}>{warranty(v.battery_warranty)}</td>
                      <td data-label={t('Oprogramowanie')}>{v.software ?? '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="muted" style={{ fontSize: 13 }}>{t('Pojemność baterii to procent pojemności nowego auta, a gdy jej nie znamy, najwyższej zmierzonej.')} {t('Gwarancja kończy się z podaną datą albo przebiegiem, zależnie od tego, co nastąpi wcześniej.')}</p>
          <ReportCard period={period} />
          {!role && <FleetCars onChange={() => { reload(); setCarsKey((k) => k + 1); }} />}
          {!role && <FleetTeam carsKey={carsKey} />}
        </>
      )}
    </>
  );
}
