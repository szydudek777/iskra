import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { Drive } from '../api';
import { useApi } from '../hooks';
import { useVinPath } from '../vehicle';
import { effColor, fmt, fmtDate, fmtDuration, place } from '../format';

interface Stretch { distanceKm: number; drives: number; from: string; to: string; startSoc: number | null; endSoc: number | null; driveIds: number[] }
interface Records {
  longestStretch: Stretch | null; topStretches: Stretch[];
  longestDrive: { id: number; started_at: string; distance_km: number } | null;
  fastest: { id: number; started_at: string; max_speed_kmh: number } | null;
  mostEfficient: { id: number; started_at: string; wh_per_km: number; distance_km: number } | null;
  biggestDay: { day: string; distance_km: number; drives: number } | null;
}

const FILTER_KEYS = ['min_km', 'max_km', 'from', 'to', 'place', 'sort'] as const;
const day = (s: string) => new Date(s).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short', year: 'numeric' });

function RecordsCard() {
  const { data: r } = useApi<Records>(useVinPath('/api/drives/records'));
  if (!r || !r.longestDrive) return null;
  const ls = r.longestStretch;
  return (
    <>
      <h2>Rekordy</h2>
      <div className="grid" style={{ marginBottom: 18 }}>
        {ls && (
          <div className="card stat feature">
            <div className="label">Najdłużej bez ładowania</div>
            <div className="value">{fmt(ls.distanceKm, 0, 'km')}</div>
            <div className="sub">{ls.drives} {ls.drives === 1 ? 'jazda' : 'jazdy'} · {day(ls.from)} · bateria {fmt(ls.startSoc, 0, '%')} → {fmt(ls.endSoc, 0, '%')}</div>
          </div>
        )}
        <Link to={`/drives/${r.longestDrive.id}`} className="card stat"><div className="label">Najdłuższa jazda</div><div className="value">{fmt(r.longestDrive.distance_km, 0, 'km')}</div><div className="sub">{day(r.longestDrive.started_at)}</div></Link>
        {r.biggestDay && <div className="card stat"><div className="label">Najwięcej w jeden dzień</div><div className="value">{fmt(r.biggestDay.distance_km, 0, 'km')}</div><div className="sub">{day(r.biggestDay.day)} · {r.biggestDay.drives} jazd</div></div>}
        {r.mostEfficient && <Link to={`/drives/${r.mostEfficient.id}`} className="card stat"><div className="label">Najoszczędniej (min. 10 km)</div><div className="value">{fmt(r.mostEfficient.wh_per_km, 0, 'Wh/km')}</div><div className="sub">{day(r.mostEfficient.started_at)} · {fmt(r.mostEfficient.distance_km, 0, 'km')}</div></Link>}
        {r.fastest && <Link to={`/drives/${r.fastest.id}`} className="card stat"><div className="label">Najwyższa prędkość</div><div className="value">{fmt(r.fastest.max_speed_kmh, 0, 'km/h')}</div><div className="sub">{day(r.fastest.started_at)}</div></Link>}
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
  const { data, error } = useApi<Drive[]>(useVinPath(`/api/drives?${qs}`));
  const nav = useNavigate();
  const active = FILTER_KEYS.some((k) => params.get(k));

  const apply = (e?: React.FormEvent, override?: Record<string, string>) => {
    e?.preventDefault();
    const f = { ...form, ...override };
    setForm(f);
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
      <h1>{routeKey ? 'Przejazdy tą trasą' : 'Jazdy'}</h1>
      {!routeKey && !active && <RecordsCard />}

      <form className="filters card" onSubmit={apply}>
        <label>Min. km<input inputMode="decimal" value={form.min_km} onChange={(e) => setForm({ ...form, min_km: e.target.value })} placeholder="np. 300" /></label>
        <label>Maks. km<input inputMode="decimal" value={form.max_km} onChange={(e) => setForm({ ...form, max_km: e.target.value })} /></label>
        <label>Od<input type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} /></label>
        <label>Do<input type="date" value={form.to} onChange={(e) => setForm({ ...form, to: e.target.value })} /></label>
        <label>Miejsce<input value={form.place} onChange={(e) => setForm({ ...form, place: e.target.value })} placeholder="np. Dom" /></label>
        <label>Sortuj
          <select value={form.sort} onChange={(e) => apply(undefined, { sort: e.target.value })}>
            <option value="">Od najnowszych</option><option value="distance">Najdłuższe</option>
            <option value="wh">Najoszczędniejsze</option><option value="speed">Najszybsze</option>
          </select>
        </label>
        <button type="submit">Filtruj</button>
        {active && <button type="button" className="ghost" onClick={clear}>Wyczyść</button>}
      </form>

      {error && <p className="error">{error}</p>}
      {data && !data.length && <p className="muted">{active ? 'Żadna jazda nie pasuje do filtrów.' : 'Brak zapisanych jazd. Pojawią się automatycznie po pierwszej przejażdżce.'}</p>}
      {data && data.length > 0 && (
        <>
          <p className="muted" style={{ fontSize: 13 }}>
            {data.length} jazd · {fmt(km, 0, 'km')} · prąd ok. {fmt(cost, 0, 'zł')} · paliwo byłoby ok. {fmt(fuel, 0, 'zł')}
            {fuel > 0 && <> · <span className="saved">oszczędność {fmt(fuel - cost, 0, 'zł')}</span></>}
          </p>
          <div className="card flush">
            <table className="cards">
              <thead><tr><th>Start</th><th>Trasa</th><th>Dystans</th><th>Czas</th><th>Zużycie</th><th>Śr. prędkość</th><th>Bateria</th><th>Prąd / paliwo</th></tr></thead>
              <tbody>
                {data.map((d) => (
                  <tr key={d.id} className="click" onClick={() => nav(`/drives/${d.id}`)}>
                    <td className="title">{fmtDate(d.started_at)}{!d.ended_at && <span className="pill on" style={{ marginLeft: 6 }}>trwa</span>}</td>
                    <td data-label="Trasa" className="wrap">{place(d.start_place, d.start_lat, d.start_lon)} → {place(d.end_place, d.end_lat, d.end_lon)}</td>
                    <td data-label="Dystans">{fmt(d.distance_km, 1, 'km')}</td>
                    <td data-label="Czas">{fmtDuration(d.duration_min)}</td>
                    <td data-label="Zużycie"><span className="eff" style={{ background: effColor(d.wh_per_km) }} />{fmt(d.wh_per_km, 0, 'Wh/km')}</td>
                    <td data-label="Śr. prędkość">{fmt(d.avg_speed_kmh, 0, 'km/h')}</td>
                    <td data-label="Bateria">{fmt(d.start_soc, 0, '%')} → {fmt(d.end_soc, 0, '%')}</td>
                    <td data-label="Prąd / paliwo">{fmt(d.cost_pln, 2, 'zł')} <span className="muted">/ {fmt(d.fuel_cost_pln, 2, 'zł')}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
