import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { MOTION } from '../motion';
import { Pending, SkelChart, SkelStats, SkelTitle } from '../components/Loading';
import { useApi } from '../hooks';
import { useVinPath } from '../vehicle';
import { fmt, fmtDate, fmtDuration } from '../format';
import ChartInfo from '../components/ChartInfo';
import Stat from '../components/Stat';
import { locale, plural, t } from '../i18n';

interface Span { start: string; end: string; online: boolean }
interface ActDrive { id: number; started_at: string; ended_at: string; distance_km: number | null; wh_per_km: number | null; start_soc: number | null; end_soc: number | null }
interface ActCharge { id: number; started_at: string; ended_at: string; energy_added_kwh: number | null; start_soc: number | null; end_soc: number | null; fast_charger: boolean | null }
interface Sample { ts: string; soc: number | null; current: number | null; voltage: number | null; temp: number | null; outside: number | null }
interface ActivityResp {
  from: string; to: string; drives: ActDrive[]; charges: ActCharge[]; online: Span[]; samples: Sample[]; socPoints: { ts: string; soc: number | null }[];
  summary: { drives: number; distance_km: number; charges: number; charged_kwh: number; online_hours: number; asleep_hours: number; driving_hours: number };
}

const PRESETS = [{ h: 24, l: '24 h' }, { h: 72, l: '72 h' }, { h: 168, l: '7 dni' }, { h: 720, l: '30 dni' }];
const axis = { stroke: '#A8AEDA', fontSize: 12 };
const tip = { contentStyle: { background: 'rgba(16,21,52,.95)', border: '1px solid rgba(255,255,255,.13)', borderRadius: 12 } };
// Wartość do pola datetime-local w czasie lokalnym
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const r1 = (v: number | null) => (v === null ? null : Math.round(Number(v) * 10) / 10);

export default function Activity() {
  const [range, setRange] = useState(() => ({ from: local(new Date(Date.now() - 72 * 3_600_000)), to: local(new Date()), preset: 72 as number | null }));
  const [draft, setDraft] = useState(range);
  const path = `/api/activity?from=${encodeURIComponent(new Date(range.from).toISOString())}&to=${encodeURIComponent(new Date(range.to).toISOString())}`;
  const { data, ...state } = useApi<ActivityResp>(useVinPath(path));

  const preset = (h: number) => {
    const r = { from: local(new Date(Date.now() - h * 3_600_000)), to: local(new Date()), preset: h };
    setRange(r); setDraft(r);
  };

  const t0 = data ? new Date(data.from).getTime() : 0;
  const span = data ? new Date(data.to).getTime() - t0 : 1;
  const pos = (a: string, b: string) => {
    const s = Math.max(0, (new Date(a).getTime() - t0) / span), e = Math.min(1, (new Date(b).getTime() - t0) / span);
    return { left: `${s * 100}%`, width: `${Math.max(0, e - s) * 100}%` };
  };
  const long = span > 3 * 86_400_000;
  const tick = (v: number) => new Date(v).toLocaleString(locale(), long ? { day: 'numeric', month: 'short' } : { weekday: 'short', hour: '2-digit', minute: '2-digit' });

  const series = useMemo(() => {
    if (!data) return [];
    const m = new Map<number, Record<string, number | null>>();
    for (const s of data.samples) m.set(new Date(s.ts).getTime(), { soc: r1(s.soc), current: r1(s.current), voltage: r1(s.voltage), temp: r1(s.temp), outside: r1(s.outside) });
    for (const p of data.socPoints) { const k = new Date(p.ts).getTime(); m.set(k, { ...(m.get(k) ?? {}), soc: r1(p.soc) }); }
    return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([t, v]) => ({ t, ...v }));
  }, [data]);

  const events = data ? [
    ...data.drives.map((d) => ({ kind: 'drive' as const, at: d.started_at, d })),
    ...data.charges.map((c) => ({ kind: 'charge' as const, at: c.started_at, c })),
  ].sort((a, b) => +new Date(b.at) - +new Date(a.at)) : [];

  return (
    <>
      <h1>{t('Aktywność')}</h1>
      <div className="filters card">
        <div className="chips">{PRESETS.map((p) => <button key={p.h} type="button" className={`chip ${range.preset === p.h ? 'active' : ''}`} onClick={() => preset(p.h)}>{t(p.l)}</button>)}</div>
        <label>{t('Od')}<input type="datetime-local" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} /></label>
        <label>{t('Do')}<input type="datetime-local" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} /></label>
        <button type="button" onClick={() => setRange({ ...draft, preset: null })}>{t('Pokaż')}</button>
      </div>
      {!data && <Pending of={state}><SkelStats n={3} /><SkelTitle /><div className="card skel-tile" /><SkelTitle /><SkelChart /></Pending>}
      {data && (
        <>
          <div className="grid">
            <Stat label={t('Jazdy')} value={fmt(data.summary.distance_km, 0, 'km')} sub={`${data.summary.drives} ${plural(data.summary.drives, ['jazda', 'jazdy', 'jazd'], ['drive', 'drives'])} · ${fmtDuration(data.summary.driving_hours * 60)}`} />
            <Stat label={t('Ładowania')} value={fmt(data.summary.charged_kwh, 1, 'kWh')} sub={`${data.summary.charges} ${plural(data.summary.charges, ['sesja', 'sesje', 'sesji'], ['session', 'sessions'])}`} />
            <Stat label={t('Online')} value={fmtDuration(data.summary.online_hours * 60)} sub={t('uśpione {d}', { d: fmtDuration(data.summary.asleep_hours * 60) })} />
          </div>

          <h2>{t('Oś czasu')}</h2>
          <div className="card">
            <div className="timeline" aria-label={t('Online i sen')}>
              {data.online.map((o, i) => <span key={i} className={o.online ? 'online' : 'asleep'} style={pos(o.start, o.end)} title={`${o.online ? 'online' : t('uśpione')}: ${fmtDate(o.start)} – ${fmtDate(o.end)}`} />)}
            </div>
            <div className="timeline" style={{ marginTop: 8 }} aria-label={t('Jazdy i ładowania')}>
              {data.drives.map((d) => <Link key={`d${d.id}`} to={`/drives/${d.id}`} className="drive" style={pos(d.started_at, d.ended_at)} title={t('Jazda {v}', { v: fmt(d.distance_km, 1, 'km') })} />)}
              {data.charges.map((c) => <span key={`c${c.id}`} className="charge" style={pos(c.started_at, c.ended_at)} title={t('Ładowanie +{v}', { v: fmt(c.energy_added_kwh, 1, 'kWh') })} />)}
            </div>
            <div className="between muted" style={{ fontSize: 12, marginTop: 6 }}><span>{fmtDate(data.from)}</span><span>{fmtDate(data.to)}</span></div>
            <div className="legend">
              <span><i style={{ background: 'rgba(110,231,255,.6)' }} />{t('online')}</span><span><i style={{ background: 'rgba(83,90,134,.9)' }} />{t('uśpione')}</span>
              <span><i style={{ background: '#8E7BFF' }} />{t('jazda')}</span><span><i style={{ background: '#4BE3A0' }} />{t('ładowanie')}</span>
            </div>
          </div>
          <ChartInfo
            meaning={t('Górny pasek pokazuje, kiedy auto było online, a kiedy uśpione. Uśpione auto zużywa najmniej energii na postoju. Dolny pasek pokazuje jazdy i ładowania. Kliknij jazdę, żeby zobaczyć jej szczegóły.')}
            source={t('Górny pasek powstaje z momentów, w których auto łączy się z Milevą i rozłącza. Brak zasięgu, np. w garażu podziemnym, też wygląda jak sen. Jazdy i ładowania Mileva rozpoznaje z danych wysyłanych przez auto.')} />

          {series.length > 0 && (
            <>
              <div className="panels">
              <section>
              <h2>{t('Bateria')}</h2>
              <div className="card chart">
                <ResponsiveContainer>
                  <LineChart data={series}>
                    <CartesianGrid stroke="rgba(255,255,255,.08)" />
                    <XAxis dataKey="t" type="number" domain={[t0, t0 + span]} scale="time" tickFormatter={tick} {...axis} />
                    <YAxis yAxisId="p" {...axis} unit="%" domain={[0, 100]} />
                    <YAxis yAxisId="c" orientation="right" {...axis} unit="°C" />
                    <Tooltip {...tip} labelFormatter={(v) => new Date(Number(v)).toLocaleString(locale())} />
                    <Line isAnimationActive={MOTION} yAxisId="p" dataKey="soc" name={t('Naładowanie %')} stroke="#4BE3A0" dot={false} connectNulls />
                    <Line isAnimationActive={MOTION} yAxisId="c" dataKey="temp" name={t('Temp. baterii')} stroke="#B26BFF" dot={false} connectNulls />
                    <Line isAnimationActive={MOTION} yAxisId="c" dataKey="outside" name={t('Na zewnątrz')} stroke="#6EE7FF" dot={false} connectNulls strokeDasharray="4 3" />
                    <Legend />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <ChartInfo
                meaning={t('Zielona linia to poziom naładowania: spada podczas jazdy i postoju, rośnie podczas ładowania. Pozostałe linie to temperatura baterii i powietrza na zewnątrz (skala po prawej).')}
                source={t('Odczyty wysyłane przez auto, najwyżej co 10 minut, a poziom naładowania podczas jazdy częściej. Temperatura baterii to środek między najchłodniejszym i najcieplejszym miejscem. Gdy auto śpi, nie ma odczytów i linia łączy sąsiednie punkty.')} />
              </section>
              <section>
              <h2>{t('Prąd i napięcie pakietu')}</h2>
              <div className="card chart">
                <ResponsiveContainer>
                  <LineChart data={series}>
                    <CartesianGrid stroke="rgba(255,255,255,.08)" />
                    <XAxis dataKey="t" type="number" domain={[t0, t0 + span]} scale="time" tickFormatter={tick} {...axis} />
                    <YAxis yAxisId="a" {...axis} unit=" A" />
                    <YAxis yAxisId="v" orientation="right" {...axis} unit=" V" domain={['dataMin - 5', 'dataMax + 5']} />
                    <Tooltip {...tip} labelFormatter={(v) => new Date(Number(v)).toLocaleString(locale())} />
                    <Line isAnimationActive={MOTION} yAxisId="a" dataKey="current" name={t('Prąd')} stroke="#FFC857" dot={false} connectNulls />
                    <Line isAnimationActive={MOTION} yAxisId="v" dataKey="voltage" name={t('Napięcie')} stroke="#8E7BFF" dot={false} connectNulls />
                    <Legend />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <ChartInfo
                meaning={t('Prąd pokazuje, jak mocno bateria pracuje: blisko zera na postoju, a przy jeździe i ładowaniu ma przeciwne znaki. Napięcie rośnie wraz z naładowaniem i chwilowo spada przy mocnym przyspieszaniu.')}
                source={t('Pomiar w aucie na głównym przyłączu baterii. Mileva zapisuje go najwyżej co 10 minut, a w dłuższych okresach uśrednia, więc krótkich skoków, np. przy przyspieszaniu, zwykle tu nie widać.')} />
              </section>
              </div>
            </>
          )}

          <h2>{t('Zdarzenia')}</h2>
          {!events.length && <p className="muted">{t('W tym okresie auto nie jeździło ani się nie ładowało.')}</p>}
          {events.length > 0 && (
            <div className="card flush">
              <table className="cards">
                <thead><tr><th>{t('Kiedy')}</th><th>{t('Co')}</th><th>{t('Szczegóły')}</th><th>{t('Bateria')}</th></tr></thead>
                <tbody>
                  {events.map((e) => e.kind === 'drive' ? (
                    <tr key={`d${e.d.id}`}>
                      <td className="title">{fmtDate(e.d.started_at)}</td>
                      <td data-label={t('Co')}><Link to={`/drives/${e.d.id}`} className="link">{t('Jazda')}</Link></td>
                      <td data-label={t('Szczegóły')}>{fmt(e.d.distance_km, 1, 'km')} · {fmt(e.d.wh_per_km, 0, 'Wh/km')}</td>
                      <td data-label={t('Bateria')}>{fmt(e.d.start_soc, 0, '%')} → {fmt(e.d.end_soc, 0, '%')}</td>
                    </tr>
                  ) : (
                    <tr key={`c${e.c.id}`}>
                      <td className="title">{fmtDate(e.c.started_at)}</td>
                      <td data-label={t('Co')}>{t('Ładowanie')}{e.c.fast_charger ? ' DC' : ''}</td>
                      <td data-label={t('Szczegóły')}>+{fmt(e.c.energy_added_kwh, 1, 'kWh')}</td>
                      <td data-label={t('Bateria')}>{fmt(e.c.start_soc, 0, '%')} → {fmt(e.c.end_soc, 0, '%')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </>
  );
}
