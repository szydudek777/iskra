import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { Drive } from '../api';
import { Pending, SkelRows, SkelStats, SkelTitle } from '../components/Loading';
import { useApi } from '../hooks';
import { useVinPath } from '../vehicle';
import { effColor, fmt, fmtDate, fmtDuration, place, saving } from '../format';
import { FROM_LIST, useListReturn } from '../listReturn';
import { locale, plural, t } from '../i18n';

interface Stretch { distanceKm: number; drives: number; from: string; to: string; startSoc: number | null; endSoc: number | null; driveIds: number[] }
interface Records {
  longestStretch: Stretch | null; topStretches: Stretch[];
  longestDrive: { id: number; started_at: string; distance_km: number } | null;
  fastest: { id: number; started_at: string; max_speed_kmh: number } | null;
  mostEfficient: { id: number; started_at: string; wh_per_km: number; distance_km: number } | null;
  biggestDay: { day: string; distance_km: number; drives: number } | null;
}

const FILTER_KEYS = ['min_km', 'max_km', 'from', 'to', 'place', 'sort'] as const;
/** Tyle jazd rysujemy na start i po każdym „Pokaż więcej” (cała lista na telefonie miała ponad 100 ekranów). */
const PAGE = 50;
const day = (s: string) => new Date(s).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' });

function RecordsCard() {
  const { data: r, ...state } = useApi<Records>(useVinPath('/api/drives/records'));
  if (!r) return <Pending of={state}><SkelTitle /><SkelStats /><div className="skel-gap" /></Pending>;
  if (!r.longestDrive) return null;
  const ls = r.longestStretch;
  return (
    <>
      <h2>{t('Rekordy')}</h2>
      <div className="grid" style={{ marginBottom: 18 }}>
        {ls && (
          <div className="card stat feature">
            <div className="label">{t('Najdłużej bez ładowania')}</div>
            <div className="value">{fmt(ls.distanceKm, 0, 'km')}</div>
            <div className="sub">{ls.drives} {plural(ls.drives, ['jazda', 'jazdy', 'jazd'], ['drive', 'drives'])} · {day(ls.from)} · {t('bateria')} {fmt(ls.startSoc, 0, '%')} → {fmt(ls.endSoc, 0, '%')}</div>
          </div>
        )}
        <Link to={`/drives/${r.longestDrive.id}`} className="card stat"><div className="label">{t('Najdłuższa jazda')}</div><div className="value">{fmt(r.longestDrive.distance_km, 0, 'km')}</div><div className="sub">{day(r.longestDrive.started_at)}</div></Link>
        {r.biggestDay && <div className="card stat"><div className="label">{t('Najwięcej w jeden dzień')}</div><div className="value">{fmt(r.biggestDay.distance_km, 0, 'km')}</div><div className="sub">{day(r.biggestDay.day)} · {r.biggestDay.drives}{' '}{t('jazd')}</div></div>}
        {r.mostEfficient && <Link to={`/drives/${r.mostEfficient.id}`} className="card stat"><div className="label">{t('Najoszczędniej (min. 10 km)')}</div><div className="value">{fmt(r.mostEfficient.wh_per_km, 0, 'Wh/km')}</div><div className="sub">{day(r.mostEfficient.started_at)} · {fmt(r.mostEfficient.distance_km, 0, 'km')}</div></Link>}
        {r.fastest && <Link to={`/drives/${r.fastest.id}`} className="card stat"><div className="label">{t('Najwyższa prędkość')}</div><div className="value">{fmt(r.fastest.max_speed_kmh, 0, 'km/h')}</div><div className="sub">{day(r.fastest.started_at)}</div></Link>}
      </div>
    </>
  );
}

export default function Drives() {
  const [params, setParams] = useSearchParams();
  const routeKey = params.get('route');
  const [form, setForm] = useState<Record<string, string>>(() => Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) ?? ''])));
  const qs = new URLSearchParams({ limit: '500' });
  if (routeKey) qs.set('route_key', routeKey);
  for (const k of FILTER_KEYS) {
    const v = params.get(k);
    if (!v) continue;
    // Daty z pola „do” włącznie: koniec dnia
    if (k === 'to') qs.set('to', new Date(new Date(`${v}T00:00`).getTime() + 86_400_000).toISOString());
    else if (k === 'from') qs.set('from', new Date(`${v}T00:00`).toISOString());
    else qs.set(k, v);
  }
  const { data, ...state } = useApi<Drive[]>(useVinPath(`/api/drives?${qs}`));
  const list = useListReturn(PAGE, !!data?.length);
  const active = FILTER_KEYS.some((k) => params.get(k));
  // Telefon: filtry są zwinięte, a na przycisku widać, ile ich działa (sortowanie ma osobne pole)
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeCount = FILTER_KEYS.filter((k) => k !== 'sort' && params.get(k)).length;

  const apply = (e?: React.FormEvent, override?: Record<string, string>) => {
    e?.preventDefault();
    const f = { ...form, ...override };
    setForm(f);
    if (e) setFiltersOpen(false);
    const next = new URLSearchParams();
    if (routeKey) next.set('route', routeKey);
    for (const k of FILTER_KEYS) if (f[k]) next.set(k, f[k]);
    setParams(next);
  };
  const clear = () => { const empty = Object.fromEntries(FILTER_KEYS.map((k) => [k, ''])); setForm(empty); setParams(routeKey ? { route: routeKey } : {}); };

  const sum = (f: (d: Drive) => number | null | undefined) => (data ?? []).reduce((a, d) => a + Number(f(d) ?? 0), 0);
  const km = sum((d) => d.distance_km), cost = sum((d) => d.cost_pln), fuel = sum((d) => d.fuel_cost_pln);

  return (
    <>
      <h1>{routeKey ? t('Przejazdy tą trasą') : t('Jazdy')}</h1>
      {!routeKey && !active && <RecordsCard />}

      <form className={`filters card drive-filters${filtersOpen ? ' open' : ''}`} onSubmit={apply}>
        <button type="button" className="ghost filters-toggle" aria-expanded={filtersOpen} aria-controls="drive-filters" onClick={() => setFiltersOpen(!filtersOpen)}>
          {t('Filtry')}{activeCount > 0 && ` (${activeCount})`} <span aria-hidden="true">{filtersOpen ? '▴' : '▾'}</span>
        </button>
        <div className="filters-fields" id="drive-filters">
        <label>{t('Min. km')}<input inputMode="decimal" value={form.min_km} onChange={(e) => setForm({ ...form, min_km: e.target.value })} placeholder={t('np. 300')} /></label>
        <label>{t('Maks. km')}<input inputMode="decimal" value={form.max_km} onChange={(e) => setForm({ ...form, max_km: e.target.value })} /></label>
        <label>{t('Od')}<input type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} /></label>
        <label>{t('Do')}<input type="date" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} /></label>
        <label>{t('Miejsce')}<input value={form.place} onChange={(e) => setForm({ ...form, place: e.target.value })} placeholder={t('np. Dom')} /></label>
        </div>
        <label className="filters-sort">{t('Sortuj')}<select value={form.sort} onChange={(e) => apply(undefined, { sort: e.target.value })}>
            <option value="">{t('Od najnowszych')}</option><option value="distance">{t('Najdłuższe')}</option>
            <option value="wh">{t('Najoszczędniejsze')}</option><option value="speed">{t('Najszybsze')}</option>
          </select>
        </label>
        <button type="submit" className="filters-submit">{t('Filtruj')}</button>
        {active && <button type="button" className="ghost" onClick={clear}>{t('Wyczyść')}</button>}
      </form>

      {!data && <Pending of={state}><SkelRows n={10} /></Pending>}
      {data && !data.length && <p className="muted">{active ? t('Żadna jazda nie pasuje do filtrów.') : t('Brak zapisanych jazd. Pojawią się automatycznie po pierwszej przejażdżce.')}</p>}
      {data && data.length > 0 && (
        <>
          <p className="muted" style={{ fontSize: 13 }}>
            {data.length} {plural(data.length, ['jazda', 'jazdy', 'jazd'], ['drive', 'drives'])} · {fmt(km, 0, 'km')} · {t('prąd ok. {v}', { v: fmt(cost, 2, 'zł') })} · {t('paliwo byłoby ok. {v}', { v: fmt(fuel, 2, 'zł') })}
            {fuel > 0 && <> · <span className="saved">{t('oszczędność')}{' '}{fmt(saving(fuel, cost), 2, 'zł')}</span></>}
            {data.length === 500 && <><br />{t('Pokazujemy najwyżej 500 jazd naraz. Pozostałe znajdziesz, wybierając daty w polach Od i Do.')}</>}
          </p>
          <div className="card flush">
            <table className="cards">
              <thead><tr><th>{t('Start')}</th><th>{t('Trasa')}</th><th>{t('Dystans')}</th><th>{t('Czas')}</th><th>{t('Zużycie')}</th><th>{t('Śr. prędkość')}</th><th>{t('Bateria')}</th><th>{t('Prąd / paliwo')}</th></tr></thead>
              <tbody>
                {data.slice(0, list.shown).map((d) => (
                  <tr key={d.id} {...list.rowProps(`/drives/${d.id}`, d.id)}>
                    <td className="title"><Link to={`/drives/${d.id}`} state={FROM_LIST}>{fmtDate(d.started_at)}</Link>{!d.ended_at && <span className="pill on" style={{ marginLeft: 6 }}>{t('trwa')}</span>}</td>
                    <td data-label={t('Trasa')} className="wrap">{place(d.start_place, d.start_lat, d.start_lon, d.start_address)} → {place(d.end_place, d.end_lat, d.end_lon, d.end_address)}</td>
                    <td data-label={t('Dystans')}>{fmt(d.distance_km, 1, 'km')}</td>
                    <td data-label={t('Czas')}>{fmtDuration(d.duration_min)}</td>
                    <td data-label={t('Zużycie')}><span className="eff" style={{ background: effColor(d.wh_per_km) }} />{fmt(d.wh_per_km, 0, 'Wh/km')}</td>
                    <td data-label={t('Śr. prędkość')}>{fmt(d.avg_speed_kmh, 0, 'km/h')}</td>
                    <td data-label={t('Bateria')}>{fmt(d.start_soc, 0, '%')} → {fmt(d.end_soc, 0, '%')}</td>
                    <td data-label={t('Prąd / paliwo')}>{fmt(d.cost_pln, 2, 'zł')} <span className="muted">/ {fmt(d.fuel_cost_pln, 2, 'zł')}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.length > list.shown && (
            <div className="list-more">
              <button type="button" className="ghost" onClick={list.more}>{t('Pokaż więcej')}</button>
              <span className="muted">{t('Widać {a} z {b}', { a: list.shown, b: data.length })}</span>
            </div>
          )}
        </>
      )}
    </>
  );
}
