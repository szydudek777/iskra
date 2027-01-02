import { Suspense, useMemo, useState, useSyncExternalStore } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { Charge, Drive, Me } from '../api';
import { Pending, SkelDashboard, SkelLine, SkelList, SkelStats, SkelTitle } from '../components/Loading';
import { useApi } from '../hooks';
import { SaleNotice } from '../components/CarSale';
import { useLive, useVehicle, useVinPath, vehicleName } from '../vehicle';
import GuideVideo from '../components/GuideVideo';
import { TourButton, useTour } from '../components/Tour';
import type { Month } from '../components/MonthsChart';
import { effColor, gearLabel, fmt, fmtDate, fmtDuration, place, saving } from '../format';
import { lazyPage } from '../lazyPage';
import Stat from '../components/Stat';
import { BatteryRing, MiniRoute, Sparkline, WeekBars, chargeLabel } from '../components/Viz';
import CarPhoto, { carLook, teslaRenders } from '../components/CarPhoto';
import Tires from '../components/Tires';
import { getLang, locale, plural, t } from '../i18n';

// Mapa i wykres to największe biblioteki: liczby na Panelu mają się pokazać, zanim się pobiorą
const RouteMap = lazyPage(() => import('../components/RouteMap'));
const MonthsChart = lazyPage(() => import('../components/MonthsChart'));
/** Ekran, na którym widać wykres miesięcy (ta sama szerokość co `.ultra-only` w styles.css); na mniejszych go nie pobieramy. */
const ULTRA = {
  get: () => window.matchMedia('(min-width: 2800px)').matches,
  subscribe: (cb: () => void) => { const m = window.matchMedia('(min-width: 2800px)'); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); },
};

interface BatteryInfo { derived: { degradationPct: number | null; fullKwh: number | null; referenceKwh: number | null } }

// „niż w …” – miesiące w miejscowniku
const DAY_PL = ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'];
const MONTH_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTH_LOC = ['w styczniu', 'w lutym', 'w marcu', 'w kwietniu', 'w maju', 'w czerwcu', 'w lipcu', 'w sierpniu', 'we wrześniu', 'w październiku', 'w listopadzie', 'w grudniu'];
const today = () => {
  const s = new Date().toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export default function Dashboard({ teslaConnected, teslaReconnect, paused, subscription }: { teslaConnected: boolean; teslaReconnect?: boolean; paused?: boolean; subscription?: Me['subscription'] }) {
  const { vehicles, vehicle } = useVehicle();
  const tour = useTour();
  const navigate = useNavigate();
  const { data: stats, ...statsState } = useApi<any>(useVinPath('/api/stats/summary?period=30d'));
  const { data: months } = useApi<Month[]>(useVinPath('/api/stats/monthly?months=12'));
  const { data: drives, ...drivesState } = useApi<Drive[]>(useVinPath('/api/drives?limit=8'));
  const { data: charges, ...chargesState } = useApi<Charge[]>(useVinPath('/api/charges?limit=60'));
  const { data: battery, ...batteryState } = useApi<BatteryInfo>(useVinPath('/api/battery'));
  const lastId = drives?.find((d) => d.ended_at)?.id;
  const { data: lastDrive, ...lastState } = useApi<{ drive: Drive; points: { lat: number; lon: number }[] }>(lastId ? `/api/drives/${lastId}` : null);
  const live = useLive();
  const [showRange, setShowRange] = useState(true);
  const ultra = useSyncExternalStore(ULTRA.subscribe, ULTRA.get);

  // Energia ładowania w ostatnich 7 dniach (dzień po dniu)
  const week = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (6 - i));
      return { date: d, label: getLang() === 'pl' ? DAY_PL[d.getDay()] : d.toLocaleDateString(locale(), { weekday: 'short' }), kwh: 0, cost: 0 };
    });
    for (const c of charges ?? []) {
      const d0 = new Date(c.started_at); d0.setHours(0, 0, 0, 0);
      const day = days.find((d) => d.date.getTime() === d0.getTime());
      if (day) { day.kwh += c.energy_added_kwh ?? 0; day.cost += c.cost_pln ?? 0; }
    }
    return days;
  }, [charges]);
  const weekKwh = week.reduce((a, d) => a + d.kwh, 0);
  const weekCost = week.reduce((a, d) => a + d.cost, 0);

  if (!vehicles) return <Pending of={{ error: null, missing: null }}><SkelDashboard /></Pending>;
  if (!vehicle) {
    return (
      <div className="card">
        <h1>{t('Witaj w Milevie')}</h1>
        <p className="muted">
          {teslaConnected ? t('Konto Tesli jest połączone, ale nie widzę jeszcze żadnego auta. Odśwież listę w Ustawieniach.') : t('Połącz konto Tesli w Ustawieniach, żeby zobaczyć swoje auto.')}
        </p>
        <div className="row">
          <TourButton />
          <Link to="/settings" className="btn ghost">{t('Przejdź do ustawień')}</Link>
        </div>
        <h3 style={{ marginTop: 24 }}>{t('Pierwsze kroki z Milevą')}</h3>
        <GuideVideo />
      </div>
    );
  }

  const l = live[vehicle.vin];
  const state = l?.state ?? vehicle.state ?? {};
  const s = l?.summary ?? vehicle.summary;
  const online = l?.online ?? vehicle.online;
  const updated = (state._updatedAt as string) ?? vehicle.updated_at;
  const charging = s.charge === 'charging' || s.charge === 'starting';
  const driving = l?.driving || s.gear === 'D' || s.gear === 'R';
  const name = vehicleName(vehicle);
  const headline = vehicle.sold_at ? name : driving ? t('{name} jest w trasie', { name }) : charging ? t('{name} się ładuje', { name }) : t('{name} odpoczywa', { name });
  const limit = typeof state.ChargeLimitSoc === 'number' ? state.ChargeLimitSoc : Number(state.ChargeLimitSoc) || null;

  const [thisM, prevM] = months ?? [];
  const effDiff = thisM?.wh_per_km && prevM?.wh_per_km ? ((thisM.wh_per_km - prevM.wh_per_km) / prevM.wh_per_km) * 100 : null;
  const prevName = prevM ? (getLang() === 'en' ? `in ${MONTH_EN[Number(prevM.month.slice(5, 7)) - 1]}` : MONTH_LOC[Number(prevM.month.slice(5, 7)) - 1]) : '';
  const health = battery?.derived.degradationPct != null ? 100 - battery.derived.degradationPct : null;
  const ld = lastDrive?.drive;

  // Zasięg realny: energia w baterii / Twoje średnie zużycie z 30 dni (gdy brak – zasięg wg auta).
  // Okręgi liczone w linii prostej, z poprawką ~1,25 na to, że drogi nie są proste.
  const ROAD = 1.25;
  const realRange = s.energyKwh && stats?.wh_per_km ? (s.energyKwh * 1000) / stats.wh_per_km : s.rangeKm;
  const circles = showRange && realRange ? [
    { radiusKm: realRange / ROAD, color: '#8E7BFF', label: t('W jedną stronę: ok. {km} km drogą', { km: fmt(realRange, 0) }) },
    { radiusKm: realRange / 2 / ROAD, color: '#4BE3A0', label: t('Tam i z powrotem: ok. {km} km w jedną stronę', { km: fmt(realRange / 2, 0) }) },
  ] : undefined;
  const sw = s.software;

  return (
    <>
      {paused && subscription?.available && (
        <div className="card row between" style={{ marginBottom: 16 }}>
          <div>
            <b>{subscription.status === 'expired' ? t('Opłacony dostęp się skończył') : t('Okres próbny się skończył')}</b>
            <p className="muted" style={{ margin: '6px 0 0' }}>{t('Twoja historia zostaje, ale nie zapisujemy nowych danych z auta. Zaczniemy znowu, gdy opłacisz dostęp.')}</p>
          </div>
          <Link to="/subscription" className="btn">{t('Zobacz abonament')}</Link>
        </div>
      )}
      {paused && !subscription?.available && (
        <div className="card" style={{ marginBottom: 16 }}>
          <b>{t('Okres próbny się skończył')}</b>
          <p className="muted" style={{ margin: '6px 0 0' }}>{t('Twoja historia zostaje i możesz ją dalej przeglądać, ale nowe dane z auta się nie zapisują. Chcesz korzystać dalej? Napisz do nas:')}{' '}<a href="mailto:contact@mileva-app.com" style={{ color: 'var(--c1)', textDecoration: 'underline' }}>contact@mileva-app.com</a></p>
        </div>
      )}
      <SaleNotice />
      {teslaReconnect && (
        <div className="card row between" style={{ marginBottom: 16 }}>
          <span>{t('Połącz ponownie konto Tesli')}</span>
          <Link to="/settings" className="btn">{t('Przejdź do ustawień')}</Link>
        </div>
      )}
      {/* Auto dodane, ale bez żadnych danych: zwykle brakuje klucza albo telemetrii (np. po przejściu na telefon) */}
      {!updated && !paused && !vehicle.sold_at && !vehicle.missing_since && tour.status !== 'active' && (
        <div className="card row between" style={{ marginBottom: 16 }}>
          <span>{t('Auto jest dodane, ale nie wysłało jeszcze danych. Sprawdź, czy ma klucz Milevy i włączoną telemetrię.')}</span>
          <button type="button" onClick={() => { tour.start('key'); navigate('/settings'); }}>{t('Pokaż krok po kroku')}</button>
        </div>
      )}
      <header className="dash-head">
        <div>
          <p className="eyebrow">{today()}</p>
          <h1>{headline}</h1>
        </div>
        <div className="row">
          <span className={`pill ${online ? 'on' : 'off'}`}><span className={`dot ${online ? 'on' : ''}`} />{online ? t('Telemetria na żywo') : t('Auto offline')}</span>
          {s.locked !== null && <span className="pill">{s.locked ? t('Zamknięte') : t('Otwarte')}</span>}
          <span className="pill">{fmtDate(updated)}</span>
        </div>
      </header>

      <div className="dash">
      <div className="dash-grid">
        <section className="card hero span2">
          <div className="hero-left">
            <CarPhoto look={carLook({ ...vehicle, state })} renders={teslaRenders(vehicle)} />
            <Link to="/details" className="details-link">{t('Pokaż szczegóły')}</Link>
            <div className="hero-stats">
              <div><div className="label">{t('Zasięg')}</div><div className="v">{fmt(s.rangeKm, 0)} <span className="unit">km</span></div></div>
              <div><div className="label">{t('Wewnątrz')}</div><div className="v">{fmt(s.insideTemp, 0)}°</div></div>
              <div><div className="label">{t('Na zewnątrz')}</div><div className="v">{fmt(s.outsideTemp, 0)}°</div></div>
              <div><div className="label">{t('Licznik')}</div><div className="v">{fmt(s.odometerKm, 0)}</div></div>
              {driving && <div><div className="label">{t('Prędkość')}</div><div className="v">{fmt(s.speedKmh, 0)} <span className="unit">{t('km/h')}</span></div></div>}
            </div>
          </div>
          <BatteryRing soc={s.soc} charging={charging}
            sub={charging ? `${fmt(s.chargePowerKw, 1, 'kW')}` : limit ? t('limit {p}%', { p: limit }) : s.gear ? gearLabel(s.gear) : undefined} />
        </section>

        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="between"><h3>{t('Ładowania · 7 dni')}</h3><span className="muted" style={{ fontSize: 12 }}>kWh</span></div>
          {charges ? <div className="big">{fmt(weekKwh, 1)} <small>kWh · {fmt(weekCost, 2, 'zł')}</small></div> : <Pending of={chargesState}><SkelLine w="60%" h={30} /></Pending>}
          {charging && <div className="muted" style={{ fontSize: 13 }}>{chargeLabel(s.charge)} · +{fmt(s.chargeEnergyKwh, 1, 'kWh')}</div>}
          <WeekBars days={week} />
        </section>

        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="between"><h3>{t('Ostatnia jazda')}</h3><span className="muted" style={{ fontSize: 12 }}>{ld ? fmtDate(ld.started_at) : ''}</span></div>
          {ld ? (
            <>
              <Link to={`/drives/${ld.id}`} aria-label={t('Szczegóły ostatniej jazdy')}><MiniRoute points={lastDrive!.points} /></Link>
              <div className="trip-stats">
                <span><b>{fmt(ld.distance_km, 1)}</b>km</span><span><b>{fmtDuration(ld.duration_min)}</b></span><span><b>{fmt(ld.wh_per_km, 0)}</b>Wh/km</span>
              </div>
            </>
          ) : drives && !lastId ? <p className="muted">{t('Pierwsza jazda pojawi się tu automatycznie.')}</p>
            : <Pending of={drives ? lastState : drivesState}><div className="skel-route" /><SkelLine w="80%" /></Pending>}
        </section>

        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h3>{t('Efektywność · 30 dni')}</h3>
          {stats ? <div className="big">{fmt(stats.wh_per_km, 0)} <small>Wh/km</small></div> : <Pending of={statsState}><SkelLine w="60%" h={30} /></Pending>}
          <Sparkline values={(stats?.perDay ?? []).map((d: { wh_per_km: number | null }) => d.wh_per_km)} />
          <div className="muted" style={{ fontSize: 12 }}>
            {!stats ? null : effDiff !== null ? t(effDiff <= 0 ? 'W tym miesiącu o {p} lepiej niż {prev}' : 'W tym miesiącu o {p} gorzej niż {prev}', { p: fmt(Math.abs(effDiff), 0, '%'), prev: prevName }) : t('{km} w {n} jazdach', { km: fmt(stats?.distance_km, 0, 'km'), n: stats?.drives ?? 0 })}
          </div>
        </section>

        <section className="card feature" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="between"><h3>{t('Kondycja baterii')}</h3><Link to="/battery" className="link" style={{ fontSize: 13 }}>{t('Szczegóły')}</Link></div>
          {battery ? <div className="big" style={{ fontSize: 48, fontWeight: 700 }}>{fmt(health, 1, '%')}</div> : <Pending of={batteryState}><SkelLine w="60%" h={48} /></Pending>}
          <div className="meter"><div style={{ width: `${health ?? 0}%` }} /></div>
          <div style={{ fontSize: 13, color: '#D6D9FF', lineHeight: 1.5 }}>
            {!battery ? null : battery.derived.fullKwh
              ? <>{battery.derived.referenceKwh
                ? t('Szacowana pojemność {now} z {ref} fabrycznie.', { now: fmt(battery.derived.fullKwh, 1, 'kWh'), ref: fmt(battery.derived.referenceKwh, 1, 'kWh') })
                : t('Szacowana pojemność {now}.', { now: fmt(battery.derived.fullKwh, 1, 'kWh') })}</>
              : t('Wpisz pojemność nowej baterii w Ustawieniach, żeby policzyć kondycję.')}
          </div>
        </section>

        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h3>{t('Opony')}</h3>
          {s.tires ? <Tires tires={s.tires} /> : <p className="muted">{t('Brak danych z czujników.')}</p>}
        </section>

        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="between"><h3>{t('Oprogramowanie')}</h3><Link to="/software" className="link" style={{ fontSize: 13 }}>{t('Historia')}</Link></div>
          <div className="big" style={{ fontSize: 28 }}>{sw?.version ?? '–'}</div>
          {sw?.updateVersion ? (
            <>
              <div style={{ fontSize: 14 }}>{t('Dostępna aktualizacja')}{' '}<b>{sw.updateVersion}</b>{sw.expectedMinutes ? <span className="muted">{' '}{t('· instalacja ok.')}{' '}{fmt(sw.expectedMinutes, 0, 'min')}</span> : null}</div>
              {sw.installPct ? <><div className="progress"><div style={{ width: `${sw.installPct}%` }} /></div><div className="muted" style={{ fontSize: 12 }}>{t('Instalacja')}{' '}{fmt(sw.installPct, 0, '%')}</div></>
                : sw.downloadPct !== null ? <><div className="progress"><div style={{ width: `${sw.downloadPct}%` }} /></div><div className="muted" style={{ fontSize: 12 }}>{t('Pobrano')}{' '}{fmt(sw.downloadPct, 0, '%')}</div></> : null}
            </>
          ) : <div className="muted" style={{ fontSize: 13 }}>{sw?.version ? t('Brak oczekujących aktualizacji') : t('Wersja pojawi się po kolejnym połączeniu auta')}</div>}
          {s.windowsOpen && <div className="pill" style={{ alignSelf: 'flex-start', color: '#FFC857' }}>{t('Szyby otwarte')}</div>}
        </section>
      </div>

      <div className={`dash-lower${s.location ? '' : ' no-map'}`}>
      {s.location && (
        <section className="dash-map">
          <div className="between"><h2>{t('Lokalizacja i zasięg')}</h2>
            <label className="switch-row" style={{ fontSize: 13 }}><input type="checkbox" checked={showRange} onChange={(e) => setShowRange(e.target.checked)} />{t('Pokaż zasięg')}</label></div>
          <Suspense fallback={<div className={`card map${showRange ? '' : ' small'}`} aria-busy="true" />}>
            <RouteMap marker={{ ...s.location }} small={!showRange} circles={circles} />
          </Suspense>
          {showRange && realRange ? (
            <p className="muted" style={{ fontSize: 13 }}>{t('Przy {soc} baterii dojedziesz ok. {km}', { soc: fmt(s.soc, 0, '%'), km: fmt(realRange, 0, 'km') })}{s.energyKwh && stats?.wh_per_km ? ` (${t('Twoje średnie zużycie {v}', { v: fmt(stats.wh_per_km, 0, 'Wh/km') })})` : ` (${t('wg auta')})`}{'. '}{t('Fioletowy okrąg to cel w jedną stronę, zielony to wyjazd z powrotem bez ładowania. Okręgi uwzględniają, że droga jest ok. 25% dłuższa niż linia prosta.')}</p>
          ) : null}
        </section>
      )}

      {!stats && !statsState.error && <section className="dash-stats"><Pending of={statsState}><SkelTitle /><SkelStats n={5} /></Pending></section>}
      {stats && (
        <section className="dash-stats">
          <h2>{t('Ostatnie 30 dni')}</h2>
          <div className="grid">
            <Stat label={t('Przejechane')} value={fmt(stats.distance_km, 0, 'km')} sub={`${stats.drives} ${plural(stats.drives, ['jazda', 'jazdy', 'jazd'], ['drive', 'drives'])}`} />
            <Stat label={t('Średnie zużycie')} value={fmt(stats.wh_per_km, 0, 'Wh/km')} />
            <Stat label={t('Naładowano')} value={fmt(stats.energy_added_kwh, 0, 'kWh')} sub={`${stats.charges} ${plural(stats.charges, ['sesja', 'sesje', 'sesji'], ['session', 'sessions'])}`} />
            <Stat label={t('Koszt prądu')} value={fmt(stats.cost_pln, 2, 'zł')} sub={stats.cost_per_100km_pln ? `${fmt(stats.cost_per_100km_pln, 2)} zł / 100 km` : undefined} />
            <Stat label={t('Paliwo na tym dystansie')} value={fmt(stats.fuel_cost_pln, 2, 'zł')}
              sub={stats.saved_pln !== null && stats.saved_pln !== undefined ? `${stats.saved_pln >= 0 ? t('oszczędność') : t('drożej o')} ${fmt(Math.abs(saving(stats.fuel_cost_pln, stats.cost_pln) ?? 0), 2, 'zł')} · ${fmt(stats.fuel_per_100km_pln, 2)} zł / 100 km` : undefined} />
          </div>
          {/* Tylko na ultraszerokich ekranach: kilometry i zużycie w ostatnich 12 miesiącach */}
          {ultra && months && months.length > 1 && (
            <div className="card ultra-only dash-months">
              <div className="between"><h3>{t('Kilometry w kolejnych miesiącach')}</h3><Link to="/analysis?tab=other" className="link" style={{ fontSize: 13 }}>{t('Szczegóły')}</Link></div>
              <div className="dash-months-chart">
                <Suspense fallback={null}><MonthsChart months={months} /></Suspense>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Tylko na dużych ekranach (Full HD i więcej): wolne miejsce wypełniają ostatnie jazdy i ładowania */}
      <section className="dash-recent wide-only">
        <div className="card recent">
          <div className="between"><h3>{t('Ostatnie jazdy')}</h3><Link to="/drives" className="link" style={{ fontSize: 13 }}>{t('Wszystkie')}</Link></div>
          {drives?.length ? (
            <ul className="recent-list">
              {drives.slice(0, 8).map((d, i) => (
                <li key={d.id} className={i >= 5 ? 'recent-extra' : undefined}><Link to={`/drives/${d.id}`}>
                  <span className="recent-main"><span>{fmtDate(d.started_at)}</span><small>{place(d.start_place, d.start_lat, d.start_lon)} → {place(d.end_place, d.end_lat, d.end_lon)}</small></span>
                  <span className="recent-val"><b>{fmt(d.distance_km, 1, 'km')}</b><small><span className="eff" style={{ background: effColor(d.wh_per_km) }} />{fmt(d.wh_per_km, 0, 'Wh/km')}</small></span>
                </Link></li>
              ))}
            </ul>
          ) : drives ? <p className="muted">{t('Pierwsza jazda pojawi się tu automatycznie.')}</p> : <Pending of={drivesState}><SkelList /></Pending>}
        </div>
        <div className="card recent">
          <div className="between"><h3>{t('Ostatnie ładowania')}</h3><Link to="/charges" className="link" style={{ fontSize: 13 }}>{t('Wszystkie')}</Link></div>
          {charges?.length ? (
            <ul className="recent-list">
              {charges.slice(0, 8).map((c, i) => (
                <li key={c.id} className={i >= 5 ? 'recent-extra' : undefined}><Link to={`/charges/${c.id}`}>
                  <span className="recent-main"><span>{fmtDate(c.started_at)}{c.fast_charger && <span className="tag">DC</span>}</span><small>{place(c.place, c.lat, c.lon)}</small></span>
                  <span className="recent-val"><b>+{fmt(c.energy_added_kwh, 1, 'kWh')}</b><small>{fmt(c.start_soc, 0, '%')} → {fmt(c.end_soc, 0, '%')} · {fmt(c.cost_pln, 2, 'zł')}</small></span>
                </Link></li>
              ))}
            </ul>
          ) : charges ? <p className="muted">{t('Brak zapisanych ładowań.')}</p> : <Pending of={chargesState}><SkelList /></Pending>}
        </div>
      </section>
      </div>
      </div>
    </>
  );
}
