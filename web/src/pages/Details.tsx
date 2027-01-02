import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { Pending, SkelStats, SkelTitle } from '../components/Loading';
import { useApi } from '../hooks';
import { realVin, useVehicle, vehicleName } from '../vehicle';
import { fmt } from '../format';
import Stat from '../components/Stat';
import CarPhoto, { carLook, teslaRenders } from '../components/CarPhoto';
import { locale, t, tServer } from '../i18n';

/** Odpowiedź GET /api/vehicles/:vin/details (ten sam kształt co /api/v1/vehicles/{vin}/details). */
export interface VehicleDetails {
  vin: string;
  name: string | null;
  identity: {
    model: string | null; manufacturer: string | null; manufacturer_code: string; body: string | null; steering: 'left' | 'right' | null;
    battery_type: 'nmc' | 'lfp' | null; battery_label: string | null; motors: number | null; performance: boolean | null; drive_unit: string | null;
    year: number | null; year_kind: 'model' | 'production' | null; plant: string | null; plant_country: string | null; serial: string | null;
  };
  configuration: { trim: string | null; paint: string | null; wheels: string | null; interior: string | null; autopilot: string | null; options: { code: string; name: string | null; category: string }[] };
  battery: { tesla_capacity_kwh: number | null; tesla_soh_pct: number | null; tesla_soh_at: string | null; nominal_full_kwh: number | null; reference_kwh: number | null; chemistry: 'nmc' | 'lfp' | null; recommended_daily_limit_pct: number | null };
  specs: { label: string; value: string }[];
  warranty: { name: string; status: 'active' | 'upcoming' | 'expired'; expires_on: string | null; expires_km: number | null; remaining_days: number | null; remaining_km: number | null }[];
  service: {
    status: { in_service: boolean | null; status: string | null; estimated_completion: string | null; visit_number: string | null } | null;
    visits: { id: string | null; date: string | null; title: string | null; status: string | null; odometer_km: number | null; cost: number | null; currency: string | null; items: string[] }[];
    alerts: { name: string; text: string | null; time: string | null }[];
  };
  software: { version: string | null; release_notes: { title: string; subtitle: string | null; description: string | null }[]; notes_version: string | null };
  equipment: { items: { group: string; label: string; value: string }[]; recommended_tire_bar: { front: number | null; rear: number | null }; max_ac_amps: number | null; charger_phases: number | null; driver_assist: string | null; data_at: string | null } | null;
  lifetime: {
    odometer_km: number | null; drives: number; distance_km: number | null; driving_hours: number | null; charges: number; energy_added_kwh: number | null;
    fast_charges: number; charging_cost_pln: number | null; lifetime_charged_kwh: number | null; lifetime_dc_kwh: number | null; dc_share_pct: number | null;
    lifetime_used_kwh: number | null; lifetime_regen_kwh: number | null; lifetime_wh_per_km: number | null; tracked_since: string | null;
  };
  sources: { source: string; label: string; fetched_at: string | null; ok: boolean; error: string | null; cost_usd: number }[];
}

const day = (s: string | null | undefined) => (s ? new Date(s).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' }) : '–');
const when = (s: string | null) => (s ? new Date(s).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : t('jeszcze nie'));
const years = (days: number) => (days >= 730 ? t('{n} roku', { n: fmt(days / 365.25, 1) }) : days >= 60 ? t('{n} mies.', { n: fmt(days / 30.44, 0) }) : t('{n} dni', { n: days }));
const money = (v: number | null, cur: string | null) => (v === null ? null : `${fmt(v, 2)} ${cur ?? ''}`.trim());

function KV({ rows }: { rows: [string, React.ReactNode][] }) {
  const shown = rows.filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== '–');
  if (!shown.length) return null;
  return <dl className="kv">{shown.map(([k, v]) => <div key={k}><dt>{tServer(k)}</dt><dd>{typeof v === 'string' ? tServer(v) : v}</dd></div>)}</dl>;
}

/** Komunikat, gdy Tesla nie podała danych z danego źródła. */
function Missing({ d, source, empty }: { d: VehicleDetails; source: string; empty: string }) {
  const s = d.sources.find((x) => x.source === source);
  return <p className="muted" style={{ fontSize: 13 }}>{s?.error ? `${tServer(s.error)}.` : s?.ok ? t(empty) : t('Dane pojawią się po pierwszym pobraniu z Tesli.')}</p>;
}

export default function Details() {
  const { vehicle, vin } = useVehicle();
  const { data, error, missing, reload } = useApi<VehicleDetails>(vin ? `/api/vehicles/${encodeURIComponent(vin)}/details` : null);
  const [busy, setBusy] = useState(false);
  const [refreshMsg, setRefreshMsg] = useState<string | null>(null);

  const refresh = async () => {
    if (!vin) return;
    setBusy(true); setRefreshMsg(null);
    try {
      await api(`/api/vehicles/${encodeURIComponent(vin)}/details?refresh=1`);
      reload();
      setRefreshMsg(t('Pobrano aktualne dane. Specyfikację z Tesli odświeżamy najwyżej raz na dobę.'));
    } catch (e) { setRefreshMsg(String((e as Error).message ?? e)); } finally { setBusy(false); }
  };

  if (!vehicle) return <Pending of={{ error, missing }}><SkelStats n={4} /></Pending>;
  const name = vehicleName(vehicle);
  if (!data) {
    return (
      <>
        <p><Link to="/" className="muted">{t('← Panel')}</Link></p>
        <h1>{name}</h1>
        {!error && <p className="muted">{t('Zbieram szczegóły auta z Tesli. Za pierwszym razem trwa to kilka sekund.')}</p>}
        <Pending of={{ error, missing }}><SkelStats n={4} /><SkelTitle /><SkelStats n={4} /></Pending>
      </>
    );
  }

  const id = data.identity, cfg = data.configuration, b = data.battery, life = data.lifetime, eq = data.equipment;
  const groups = eq ? [...new Set(eq.items.map((i) => i.group))] : [];
  const lastFetch = data.sources.map((s) => s.fetched_at).filter(Boolean).sort().pop() ?? null;
  const facts = [id.model, cfg.trim, id.year ? `${id.year_kind === 'production' ? t('produkcja') : t('rocznik')} ${id.year}` : null, id.plant && tServer(id.plant), id.drive_unit && tServer(id.drive_unit),
    id.battery_type ? (id.battery_type === 'lfp' ? t('bateria LFP') : t('bateria NMC')) : null, eq?.driver_assist].filter(Boolean) as string[];
  const ourHealth = b.reference_kwh && b.nominal_full_kwh ? Math.min(100, (b.nominal_full_kwh / b.reference_kwh) * 100) : null;

  return (
    <div className="details">
      <p><Link to="/" className="muted">{t('← Panel')}</Link></p>
      <header className="dash-head">
        <div>
          <p className="eyebrow">{t('Szczegóły auta')}</p>
          <h1>{name}</h1>
        </div>
        <div className="row">
          <span className="pill">{t('Dane z Tesli:')}{' '}{when(lastFetch)}</span>
          {!vehicle?.sold_at && <button className="ghost small" onClick={refresh} disabled={busy}>{busy ? t('Pobieram…') : t('Odśwież z Tesli')}</button>}
        </div>
      </header>
      {refreshMsg && <p className="muted" style={{ fontSize: 13 }}>{refreshMsg}</p>}

      <section className="card hero details-hero">
        <CarPhoto look={carLook(vehicle)} renders={teslaRenders(vehicle)} />
        <div>
          <div className="chips">{facts.map((f) => <span key={f} className="pill">{f}</span>)}</div>
          <p className="muted vin">VIN {realVin(data.vin)}</p>
        </div>
      </section>

      <div className="details-grid">
        <section className="card">
          <h3>{t('Auto według numeru VIN')}</h3>
          <KV rows={[
            ['Model', id.model], ['Nadwozie', id.body], ['Kierownica', id.steering === 'left' ? t('po lewej') : id.steering === 'right' ? t('po prawej') : null],
            ['Napęd', id.drive_unit], ['Bateria', id.battery_label],
            [id.year_kind === 'production' ? t('Rok produkcji') : t('Rok modelowy'), id.year ? String(id.year) : null],
            ['Fabryka', id.plant ? `${tServer(id.plant)}${id.plant_country ? `, ${tServer(id.plant_country)}` : ''}` : id.manufacturer], ['Numer seryjny', id.serial],
          ]} />
        </section>

        <section className="card">
          <h3>{t('Konfiguracja fabryczna')}</h3>
          <KV rows={[['Wersja', cfg.trim], ['Lakier', cfg.paint], ['Felgi', cfg.wheels], ['Wnętrze', cfg.interior], ['Autopilot', cfg.autopilot]]} />
          {cfg.options.length > 0 ? (
            <details className="more">
              <summary>{t('Wszystkie kody opcji (')}{cfg.options.length})</summary>
              <dl className="kv">{cfg.options.map((o) => <div key={o.code}><dt>{o.category} · {o.code}</dt><dd>{o.name ?? '–'}</dd></div>)}</dl>
            </details>
          ) : <p className="muted" style={{ fontSize: 13 }}>{t('Tesla nie podała jeszcze kodów opcji. Pobierzesz je przyciskiem „Pobierz wygląd” w Ustawieniach.')}</p>}
        </section>

        <section className="card feature">
          <h3>{t('Bateria według Tesli')}</h3>
          {b.tesla_soh_pct !== null ? (
            <>
              <div className="big" style={{ fontSize: 44, fontWeight: 700, margin: '8px 0' }}>{fmt(b.tesla_soh_pct, 1, '%')}</div>
              <div className="meter"><div style={{ width: `${Math.min(100, b.tesla_soh_pct)}%` }} /></div>
            </>
          ) : <Missing d={data} source="specs" empty="Tesla nie ma jeszcze oceny stanu tej baterii." />}
          <KV rows={[
            ['Pojemność według Tesli', b.tesla_capacity_kwh !== null ? fmt(b.tesla_capacity_kwh, 1, 'kWh') : null],
            ['Ocena Tesli z dnia', b.tesla_soh_at ? day(b.tesla_soh_at) : null],
            ['Pojemność teraz (telemetria)', b.nominal_full_kwh !== null ? fmt(b.nominal_full_kwh, 1, 'kWh') : null],
            ['Kondycja według Milevy', ourHealth !== null ? fmt(ourHealth, 1, '%') : null],
            ['Chemia ogniw', b.chemistry === 'lfp' ? 'LFP' : b.chemistry === 'nmc' ? 'NMC/NCA' : null],
          ]} />
          {b.recommended_daily_limit_pct !== null && (
            <p style={{ fontSize: 13, color: '#D6D9FF', lineHeight: 1.5, margin: '10px 0 0' }}>
              {b.chemistry === 'lfp'
                ? t('Bateria LFP: Tesla zaleca ładowanie do 100% przynajmniej raz w tygodniu, żeby auto dobrze liczyło zasięg.')
                : t('Na co dzień Tesla zaleca limit do {p}%, a 100% tylko przed dłuższą trasą.', { p: b.recommended_daily_limit_pct ?? '' })}
            </p>
          )}
        </section>

        <section className="card">
          <h3>{t('Gwarancja')}</h3>
          {data.warranty.length ? (
            <ul className="warranty">
              {data.warranty.map((w) => (
                <li key={w.name + w.status} className={w.status}>
                  <div className="between"><b>{w.name}</b><span className={`tag ${w.status}`}>{w.status === 'active' ? t('aktywna') : w.status === 'upcoming' ? t('przyszła') : t('wygasła')}</span></div>
                  <div className="muted" style={{ fontSize: 13 }}>
                    {[w.expires_on ? t('do {v}', { v: day(w.expires_on) }) : null, w.expires_km !== null ? t('do {v}', { v: fmt(w.expires_km, 0, 'km') }) : null].filter(Boolean).join(` ${t('lub')} `)}
                    {w.status === 'active' && (w.remaining_days !== null || w.remaining_km !== null)
                      ? ` · ${t('zostało {v}', { v: [w.remaining_days !== null ? years(w.remaining_days) : null, w.remaining_km !== null ? fmt(w.remaining_km, 0, 'km') : null].filter(Boolean).join(` ${t('albo')} `) })}` : ''}
                  </div>
                </li>
              ))}
            </ul>
          ) : <Missing d={data} source="warranty" empty="Tesla nie podała gwarancji dla tego auta." />}
        </section>

        <section className="card">
          <div className="between"><h3>{t('Serwis')}</h3>
            {data.service.status?.in_service !== null && data.service.status && (
              <span className={`tag ${data.service.status.in_service ? 'upcoming' : 'active'}`}>{data.service.status.in_service ? t('w serwisie') : t('nie jest w serwisie')}</span>
            )}</div>
          {data.service.status?.in_service && (
            <p style={{ fontSize: 14 }}>{t('Wizyta')} {data.service.status.visit_number ?? ''}{data.service.status.estimated_completion ? `, ${t('planowany odbiór {v}', { v: when(data.service.status.estimated_completion) })}` : ''}.</p>
          )}
          {data.service.visits.length ? (
            <ul className="visits">
              {data.service.visits.map((v, i) => (
                <li key={v.id ?? i}>
                  <div className="between"><b>{v.title ?? t('Wizyta w serwisie')}</b><span className="muted" style={{ fontSize: 13 }}>{day(v.date)}</span></div>
                  <div className="muted" style={{ fontSize: 13 }}>{[v.odometer_km !== null ? fmt(v.odometer_km, 0, 'km') : null, money(v.cost, v.currency), v.status].filter(Boolean).join(' · ')}</div>
                  {v.items.length > 0 && <ul className="items">{v.items.map((it) => <li key={it}>{it}</li>)}</ul>}
                </li>
              ))}
            </ul>
          ) : <Missing d={data} source="service_history" empty="Brak wizyt w serwisie." />}
          {data.service.alerts.length > 0 && (
            <details className="more">
              <summary>{t('Ostatnie alerty auta (')}{data.service.alerts.length})</summary>
              <ul className="visits">{data.service.alerts.map((a, i) => (
                <li key={i}><div className="between"><b>{a.text ?? a.name}</b><span className="muted" style={{ fontSize: 12 }}>{when(a.time)}</span></div>
                  {a.text && <div className="muted" style={{ fontSize: 12 }}>{a.name}</div>}</li>
              ))}</ul>
            </details>
          )}
        </section>

        <section className="card">
          <div className="between"><h3>{t('Oprogramowanie')}</h3><Link to="/software" className="link" style={{ fontSize: 13 }}>{t('Historia wersji')}</Link></div>
          <div className="big" style={{ fontSize: 26, margin: '8px 0' }}>{data.software.version ?? '–'}</div>
          {data.software.release_notes.length ? (
            <details className="more">
              <summary>{t('Co nowego w')}{' '}{data.software.notes_version ?? t('tej wersji')} ({data.software.release_notes.length})</summary>
              {data.software.release_notes.map((n, i) => (
                <div key={i} className="note"><b>{n.title}</b>{n.subtitle && <span className="muted"> · {n.subtitle}</span>}{n.description && <p>{n.description}</p>}</div>
              ))}
              <p className="muted" style={{ fontSize: 12 }}>{t('Notatki w języku, w jakim podaje je Tesla.')}</p>
            </details>
          ) : <Missing d={data} source="release_notes" empty="Tesla nie podała notatek do tej wersji." />}
        </section>

        <section className="card span2">
          <h3>{t('Wyposażenie i ustawienia')}</h3>
          {eq && eq.items.length ? (
            <>
              <div className="equip">
                {groups.map((g) => (
                  <div key={g}><h4>{tServer(g)}</h4><KV rows={eq.items.filter((i) => i.group === g).map((i) => [i.label, i.value] as [string, string])} /></div>
                ))}
                {(eq.recommended_tire_bar.front !== null || eq.recommended_tire_bar.rear !== null) && (
                  <div><h4>{t('Opony')}</h4><KV rows={[[t('Zalecane ciśnienie przód'), fmt(eq.recommended_tire_bar.front, 1, 'bar')], [t('Zalecane ciśnienie tył'), fmt(eq.recommended_tire_bar.rear, 1, 'bar')]]} /></div>
                )}
              </div>
              {eq.data_at && <p className="muted" style={{ fontSize: 12 }}>{t('Stan zapisany przez Teslę {when}. Nie budzimy auta, żeby go pobrać.', { when: when(eq.data_at) })}</p>}
            </>
          ) : <Missing d={data} source="cached_data" empty="Tesla nie ma jeszcze zapisanego stanu tego auta." />}
        </section>
      </div>

      <h2>{t('Całe życie auta')}</h2>
      <div className="grid">
        <Stat label={t('Przebieg')} value={fmt(life.odometer_km, 0, 'km')} />
        <Stat label={t('Naładowano łącznie')} value={fmt(life.lifetime_charged_kwh, 0, 'kWh')} sub={life.dc_share_pct !== null ? t('{p} na szybkich ładowarkach', { p: fmt(life.dc_share_pct, 0, '%') }) : undefined} />
        <Stat label={t('Zużyto łącznie')} value={fmt(life.lifetime_used_kwh, 0, 'kWh')} sub={life.lifetime_wh_per_km !== null ? t('średnio {v}', { v: fmt(life.lifetime_wh_per_km, 0, 'Wh/km') }) : undefined} />
        {life.lifetime_regen_kwh !== null && <Stat label={t('Odzyskano z rekuperacji')} value={fmt(life.lifetime_regen_kwh, 0, 'kWh')} />}
      </div>
      <h2>{t('Od dodania do Milevy')}{life.tracked_since ? ` (${day(life.tracked_since)})` : ''}</h2>
      <div className="grid">
        <Stat label={t('Jazdy')} value={String(life.drives)} sub={`${fmt(life.distance_km, 0, 'km')} · ${t('{h} za kierownicą', { h: fmt(life.driving_hours, 0, 'h') })}`} />
        <Stat label={t('Ładowania')} value={String(life.charges)} sub={`${fmt(life.energy_added_kwh, 0, 'kWh')} · ${t('{n} na szybkich', { n: life.fast_charges })}`} />
        <Stat label={t('Koszt prądu')} value={fmt(life.charging_cost_pln, 2, 'zł')} />
      </div>

      {data.specs.length > 0 && (
        <details className="card more" style={{ marginTop: 24 }}>
          <summary>{t('Specyfikacja z dnia sprzedaży (')}{data.specs.length})</summary>
          <dl className="kv">{data.specs.map((s) => <div key={s.label}><dt>{s.label}</dt><dd>{s.value}</dd></div>)}</dl>
        </details>
      )}

      <details className="card more" style={{ marginTop: 16 }}>
        <summary>{t('Skąd są te dane')}</summary>
        <table className="sources">
          <tbody>
            {data.sources.map((s) => (
              <tr key={s.source}>
                <td>{tServer(s.label)}</td>
                <td className="muted">{s.error ? <span style={{ color: 'var(--warn)' }}>{tServer(s.error)}</span> : when(s.fetched_at)}</td>
                <td className="muted">{fmt(s.cost_usd, s.cost_usd < 0.01 ? 3 : 2)} USD</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted" style={{ fontSize: 12 }}>{t('Numer VIN, kody opcji i statystyki liczymy u siebie, bez kosztów. Dane z Tesli pobieramy, gdy się zestarzeją: gwarancję i historię serwisu co tydzień, status serwisu, alerty i wyposażenie co dobę, notatki po każdej aktualizacji, a płatną specyfikację ze stanem baterii raz w miesiącu.')}</p>
      </details>
    </div>
  );
}
