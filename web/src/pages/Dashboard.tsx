import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Charge, Drive, Summary } from '../api';
import { useApi } from '../hooks';
import { useVehicle, useVinPath, vehicleName } from '../vehicle';
import GuideVideo from '../components/GuideVideo';
import { GEAR, fmt, fmtDate, fmtDuration } from '../format';
import Stat from '../components/Stat';
import RouteMap from '../components/RouteMap';
import { BatteryRing, MiniRoute, Sparkline, WeekBars, chargeLabel } from '../components/Viz';
import CarPhoto, { carLook, teslaRenders } from '../components/CarPhoto';
import Tires from '../components/Tires';

interface LiveEvent { vin: string; online: boolean; driving: boolean; charging: boolean; summary: Summary; state: Record<string, unknown> }
interface Month { month: string; wh_per_km: number | null }
interface BatteryInfo { derived: { degradationPct: number | null; fullKwh: number | null; referenceKwh: number | null } }

const DAY = ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'];
// „niż w …” – miesiące w miejscowniku
const MONTH_LOC = ['w styczniu', 'w lutym', 'w marcu', 'w kwietniu', 'w maju', 'w czerwcu', 'w lipcu', 'w sierpniu', 'we wrześniu', 'w październiku', 'w listopadzie', 'w grudniu'];
const today = () => {
  const s = new Date().toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export default function Dashboard({ teslaConnected }: { teslaConnected: boolean }) {
  const { vehicles, vehicle } = useVehicle();
  const { data: stats } = useApi<any>(useVinPath('/api/stats/summary?period=30d'));
  const { data: months } = useApi<Month[]>(useVinPath('/api/stats/monthly?months=2'));
  const { data: drives } = useApi<Drive[]>(useVinPath('/api/drives?limit=5'));
  const { data: charges } = useApi<Charge[]>(useVinPath('/api/charges?limit=60'));
  const { data: battery } = useApi<BatteryInfo>(useVinPath('/api/battery'));
  const lastId = drives?.find((d) => d.ended_at)?.id;
  const { data: lastDrive } = useApi<{ drive: Drive; points: { lat: number; lon: number }[] }>(lastId ? `/api/drives/${lastId}` : null);
  const [live, setLive] = useState<Record<string, LiveEvent>>({});
  const [showRange, setShowRange] = useState(true);

  useEffect(() => {
    const es = new EventSource('/api/live');
    es.onmessage = (m) => { const e = JSON.parse(m.data) as LiveEvent; setLive((l) => ({ ...l, [e.vin]: e })); };
    return () => es.close();
  }, []);

  // Energia ładowania w ostatnich 7 dniach (dzień po dniu)
  const week = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (6 - i));
      return { date: d, label: DAY[d.getDay()], kwh: 0, cost: 0 };
    });
    for (const c of charges ?? []) {
      const t = new Date(c.started_at); t.setHours(0, 0, 0, 0);
      const day = days.find((d) => d.date.getTime() === t.getTime());
      if (day) { day.kwh += c.energy_added_kwh ?? 0; day.cost += c.cost_pln ?? 0; }
    }
    return days;
  }, [charges]);
  const weekKwh = week.reduce((a, d) => a + d.kwh, 0);
  const weekCost = week.reduce((a, d) => a + d.cost, 0);

  if (!vehicles) return null;
  if (!vehicle) {
    return (
      <div className="card">
        <h1>Witaj w Iskrze</h1>
        <p className="muted">
          {teslaConnected ? 'Konto Tesli jest połączone, ale nie widzę jeszcze żadnego auta. Odśwież listę w Ustawieniach.' : 'Połącz konto Tesli w Ustawieniach, żeby zobaczyć swoje auto.'}
        </p>
        <Link to="/settings"><button>Przejdź do ustawień</button></Link>
        <h3 style={{ marginTop: 24 }}>Pierwsze kroki z Iskrą</h3>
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
  const headline = driving ? `${name} jest w trasie` : charging ? `${name} się ładuje` : `${name} odpoczywa`;
  const limit = typeof state.ChargeLimitSoc === 'number' ? state.ChargeLimitSoc : Number(state.ChargeLimitSoc) || null;

  const [thisM, prevM] = months ?? [];
  const effDiff = thisM?.wh_per_km && prevM?.wh_per_km ? ((thisM.wh_per_km - prevM.wh_per_km) / prevM.wh_per_km) * 100 : null;
  const prevName = prevM ? MONTH_LOC[Number(prevM.month.slice(5, 7)) - 1] : '';
  const health = battery?.derived.degradationPct != null ? 100 - battery.derived.degradationPct : null;
  const ld = lastDrive?.drive;

  // Zasięg realny: energia w baterii / Twoje średnie zużycie z 30 dni (gdy brak – zasięg wg auta).
  // Okręgi liczone w linii prostej, z poprawką ~1,25 na to, że drogi nie są proste.
  const ROAD = 1.25;
  const realRange = s.energyKwh && stats?.wh_per_km ? (s.energyKwh * 1000) / stats.wh_per_km : s.rangeKm;
  const circles = showRange && realRange ? [
    { radiusKm: realRange / ROAD, color: '#8E7BFF', label: `W jedną stronę: ok. ${fmt(realRange, 0)} km drogą` },
    { radiusKm: realRange / 2 / ROAD, color: '#4BE3A0', label: `Tam i z powrotem: ok. ${fmt(realRange / 2, 0)} km w jedną stronę` },
  ] : undefined;
  const sw = s.software;

  return (
    <>
      <header className="dash-head">
        <div>
          <p className="eyebrow">{today()}</p>
          <h1>{headline}</h1>
        </div>
        <div className="row">
          <span className={`pill ${online ? 'on' : 'off'}`}><span className={`dot ${online ? 'on' : ''}`} />{online ? 'Telemetria na żywo' : 'Auto offline'}</span>
          {s.locked !== null && <span className="pill">{s.locked ? 'Zamknięte' : 'Otwarte'}</span>}
          <span className="pill">{fmtDate(updated)}</span>
        </div>
      </header>

      <div className="dash-grid">
        <section className="card hero span2">
          <div className="hero-left">
            <CarPhoto look={carLook({ ...vehicle, state })} renders={teslaRenders(vehicle)} />
            <Link to="/details" className="details-link">Pokaż szczegóły</Link>
            <div className="hero-stats">
              <div><div className="label">Zasięg</div><div className="v">{fmt(s.rangeKm, 0)} <span className="unit">km</span></div></div>
              <div><div className="label">Wewnątrz</div><div className="v">{fmt(s.insideTemp, 0)}°</div></div>
              <div><div className="label">Na zewnątrz</div><div className="v">{fmt(s.outsideTemp, 0)}°</div></div>
              <div><div className="label">Licznik</div><div className="v">{fmt(s.odometerKm, 0)}</div></div>
              {driving && <div><div className="label">Prędkość</div><div className="v">{fmt(s.speedKmh, 0)} <span className="unit">km/h</span></div></div>}
            </div>
          </div>
          <BatteryRing soc={s.soc} charging={charging}
            sub={charging ? `${fmt(s.chargePowerKw, 1, 'kW')}` : limit ? `limit ${limit}%` : s.gear ? GEAR[s.gear] : undefined} />
        </section>

        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="between"><h3>Ładowania · 7 dni</h3><span className="muted" style={{ fontSize: 12 }}>kWh</span></div>
          <div className="big">{fmt(weekKwh, 1)} <small>kWh · {fmt(weekCost, 0, 'zł')}</small></div>
          {charging && <div className="muted" style={{ fontSize: 13 }}>{chargeLabel(s.charge)} · +{fmt(s.chargeEnergyKwh, 1, 'kWh')}</div>}
          <WeekBars days={week} />
        </section>

        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="between"><h3>Ostatnia jazda</h3><span className="muted" style={{ fontSize: 12 }}>{ld ? fmtDate(ld.started_at) : ''}</span></div>
          {ld ? (
            <>
              <Link to={`/drives/${ld.id}`} aria-label="Szczegóły ostatniej jazdy"><MiniRoute points={lastDrive!.points} /></Link>
              <div className="trip-stats">
                <span><b>{fmt(ld.distance_km, 1)}</b>km</span><span><b>{fmtDuration(ld.duration_min)}</b></span><span><b>{fmt(ld.wh_per_km, 0)}</b>Wh/km</span>
              </div>
            </>
          ) : <p className="muted">Pierwsza jazda pojawi się tu automatycznie.</p>}
        </section>

        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h3>Efektywność · 30 dni</h3>
          <div className="big">{fmt(stats?.wh_per_km, 0)} <small>Wh/km</small></div>
          <Sparkline values={(stats?.perDay ?? []).map((d: { wh_per_km: number | null }) => d.wh_per_km)} />
          <div className="muted" style={{ fontSize: 12 }}>
            {effDiff !== null ? `W tym miesiącu o ${fmt(Math.abs(effDiff), 0, '%')} ${effDiff <= 0 ? 'lepiej' : 'gorzej'} niż ${prevName}` : `${fmt(stats?.distance_km, 0, 'km')} w ${stats?.drives ?? 0} jazdach`}
          </div>
        </section>

        <section className="card feature" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="between"><h3>Kondycja baterii</h3><Link to="/battery" className="link" style={{ fontSize: 13 }}>Szczegóły</Link></div>
          <div className="big" style={{ fontSize: 48, fontWeight: 700 }}>{fmt(health, 1, '%')}</div>
          <div className="meter"><div style={{ width: `${health ?? 0}%` }} /></div>
          <div style={{ fontSize: 13, color: '#D6D9FF', lineHeight: 1.5 }}>
            {battery?.derived.fullKwh
              ? <>Szacowana pojemność {fmt(battery.derived.fullKwh, 1, 'kWh')}{battery.derived.referenceKwh ? <> z {fmt(battery.derived.referenceKwh, 1, 'kWh')} fabrycznie</> : null}.</>
              : 'Wpisz pojemność nowej baterii w Ustawieniach, żeby policzyć kondycję.'}
          </div>
        </section>

        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h3>Opony</h3>
          {s.tires ? <Tires tires={s.tires} /> : <p className="muted">Brak danych z czujników.</p>}
        </section>

        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="between"><h3>Oprogramowanie</h3><Link to="/software" className="link" style={{ fontSize: 13 }}>Historia</Link></div>
          <div className="big" style={{ fontSize: 28 }}>{sw?.version ?? '–'}</div>
          {sw?.updateVersion ? (
            <>
              <div style={{ fontSize: 14 }}>Dostępna aktualizacja <b>{sw.updateVersion}</b>{sw.expectedMinutes ? <span className="muted"> · instalacja ok. {fmt(sw.expectedMinutes, 0, 'min')}</span> : null}</div>
              {sw.installPct ? <><div className="progress"><div style={{ width: `${sw.installPct}%` }} /></div><div className="muted" style={{ fontSize: 12 }}>Instalacja {fmt(sw.installPct, 0, '%')}</div></>
                : sw.downloadPct !== null ? <><div className="progress"><div style={{ width: `${sw.downloadPct}%` }} /></div><div className="muted" style={{ fontSize: 12 }}>Pobrano {fmt(sw.downloadPct, 0, '%')}</div></> : null}
            </>
          ) : <div className="muted" style={{ fontSize: 13 }}>{sw?.version ? 'Brak oczekujących aktualizacji' : 'Wersja pojawi się po kolejnym połączeniu auta'}</div>}
          {s.windowsOpen && <div className="pill" style={{ alignSelf: 'flex-start', color: '#FFC857' }}>Szyby otwarte</div>}
        </section>
      </div>

      {s.location && (
        <>
          <div className="between"><h2>Lokalizacja i zasięg</h2>
            <label className="switch-row" style={{ fontSize: 13 }}><input type="checkbox" checked={showRange} onChange={(e) => setShowRange(e.target.checked)} />Pokaż zasięg</label></div>
          <RouteMap marker={{ ...s.location }} small={!showRange} circles={circles} />
          {showRange && realRange ? (
            <p className="muted" style={{ fontSize: 13 }}>
              Przy {fmt(s.soc, 0, '%')} baterii dojedziesz ok. {fmt(realRange, 0, 'km')}{s.energyKwh && stats?.wh_per_km ? ` (Twoje średnie zużycie ${fmt(stats.wh_per_km, 0, 'Wh/km')})` : ' (wg auta)'}.
              Fioletowy okrąg to cel w jedną stronę, zielony to wyjazd z powrotem bez ładowania. Okręgi uwzględniają, że droga jest ok. 25% dłuższa niż linia prosta.
            </p>
          ) : null}
        </>
      )}

      {stats && (
        <>
          <h2>Ostatnie 30 dni</h2>
          <div className="grid">
            <Stat label="Przejechane" value={fmt(stats.distance_km, 0, 'km')} sub={`${stats.drives} jazd`} />
            <Stat label="Średnie zużycie" value={fmt(stats.wh_per_km, 0, 'Wh/km')} />
            <Stat label="Naładowano" value={fmt(stats.energy_added_kwh, 0, 'kWh')} sub={`${stats.charges} sesji`} />
            <Stat label="Koszt prądu" value={fmt(stats.cost_pln, 0, 'zł')} sub={stats.cost_per_100km_pln ? `${fmt(stats.cost_per_100km_pln, 2)} zł / 100 km` : undefined} />
            <Stat label="Paliwo na tym dystansie" value={fmt(stats.fuel_cost_pln, 0, 'zł')}
              sub={stats.saved_pln !== null && stats.saved_pln !== undefined ? `${stats.saved_pln >= 0 ? 'oszczędność' : 'drożej o'} ${fmt(Math.abs(stats.saved_pln), 0, 'zł')} · ${fmt(stats.fuel_per_100km_pln, 2)} zł / 100 km` : undefined} />
          </div>
        </>
      )}
    </>
  );
}
