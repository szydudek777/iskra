import { MOTION } from '../motion';
import { Link, useParams } from 'react-router-dom';
import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Drive } from '../api';
import { Pending, SkelLine, SkelStats } from '../components/Loading';
import { useApi } from '../hooks';
import { usePageTitle } from '../pageTitle';
import { useBackToList } from '../listReturn';
import { fmt, fmtDate, fmtDuration, place, saving } from '../format';
import Stat from '../components/Stat';
import RouteMap, { type Seg } from '../components/RouteMap';
import { t } from '../i18n';

interface Detail {
  drive: Drive;
  points: { ts: string; lat: number; lon: number; speed_kmh: number | null; soc: number | null; energy_kwh: number | null }[];
  segments: Seg[];
  sameRoute: { n: number; avg_wh_per_km: number | null; avg_duration_min: number | null; best_wh_per_km: number | null } | null;
  costs?: { price_per_kwh: number; electricity_pln: number | null; fuel_pln: number | null; saved_pln: number | null; fuel: { pricePerL: number; lPer100km: number; priceMonth?: string | null } };
}

const axis = { stroke: '#A8AEDA', fontSize: 12 };

export default function DriveDetail() {
  const back = useBackToList();
  const { id } = useParams();
  const { data, ...state } = useApi<Detail>(`/api/drives/${id}`);
  usePageTitle(data ? `${t('Jazda')} ${fmtDate(data.drive.started_at)}` : null);
  if (!data) return <><p><Link to="/drives" className="muted" onClick={back}>{t('← Jazdy')}</Link></p><Pending of={state}><h1><SkelLine w="70%" h={30} /></h1><SkelStats n={6} /><div className="skel-gap" /><div className="card map" /></Pending></>;
  const { drive: d, points, segments, sameRoute, costs } = data;
  const t0 = points.length ? new Date(points[0].ts).getTime() : 0;
  const series = points.map((p) => ({ min: (new Date(p.ts).getTime() - t0) / 60000, speed: p.speed_kmh, soc: p.soc }));
  const segSeries = segments.map((s) => ({ km: Number(s.to_km.toFixed(1)), wh: s.wh_per_km === null ? null : Math.round(s.wh_per_km), speed: s.avg_speed_kmh }));
  const diff = sameRoute?.n && sameRoute.avg_wh_per_km && d.wh_per_km ? ((d.wh_per_km - sameRoute.avg_wh_per_km) / sameRoute.avg_wh_per_km) * 100 : null;

  return (
    <>
      <p><Link to="/drives" className="muted" onClick={back}>{t('← Jazdy')}</Link></p>
      <h1>{place(d.start_place, d.start_lat, d.start_lon, d.start_address)} → {place(d.end_place, d.end_lat, d.end_lon, d.end_address)}</h1>
      <p className="muted">{fmtDate(d.started_at)} – {fmtDate(d.ended_at)}{d.tag && <span className="pill" style={{ marginLeft: 8, padding: '4px 10px' }}>{d.tag}</span>}</p>
      <div className="grid">
        <Stat label={t('Dystans')} value={fmt(d.distance_km, 1, 'km')} sub={fmtDuration(d.duration_min)} />
        <Stat label={t('Zużycie')} value={fmt(d.wh_per_km, 0, 'Wh/km')} sub={fmt(d.energy_kwh, 2, 'kWh')} />
        <Stat label={t('Prędkość')} value={fmt(d.avg_speed_kmh, 0, 'km/h')} sub={t('maks. {v}', { v: fmt(d.max_speed_kmh, 0, 'km/h') })} />
        <Stat label={t('Bateria')} value={`${fmt(d.start_soc, 0, '%')} → ${fmt(d.end_soc, 0, '%')}`} sub={t('na zewnątrz {v}', { v: fmt(d.avg_outside_temp, 0, '°C') })} />
        {costs && <Stat label={t('Koszt prądu')} value={fmt(costs.electricity_pln, 2, 'zł')} sub={t('średnio {v}', { v: fmt(costs.price_per_kwh, 2, 'zł/kWh') })} />}
        {costs && <Stat label={t('Autem spalinowym')} value={fmt(costs.fuel_pln, 2, 'zł')}
          sub={costs.saved_pln !== null ? `${costs.saved_pln >= 0 ? t('oszczędność') : t('drożej o')} ${fmt(Math.abs(saving(costs.fuel_pln, costs.electricity_pln) ?? 0), 2, 'zł')} · ${fmt(costs.fuel.lPer100km, 1)} l/100 km · ${fmt(costs.fuel.pricePerL, 2, 'zł/l')}` : undefined} />}
      </div>

      {sameRoute && sameRoute.n > 0 && (
        <div className="card" style={{ marginTop: 14 }}>{t('Wcześniejsze przejazdy tą trasą: {n}. Średnio {wh} i {time}', { n: sameRoute.n, wh: fmt(sameRoute.avg_wh_per_km, 0, 'Wh/km'), time: fmtDuration(sameRoute.avg_duration_min) })}
          {diff !== null && <>{' '}{t('· ten przejazd:')}{' '}<b style={{ color: diff > 0 ? '#FF6B8A' : '#4BE3A0' }}>{diff > 0 ? '+' : ''}{fmt(diff, 0, '%')}</b>{' '}{t('zużycia względem średniej')}</>}
          {' '}· <Link to={`/drives?route=${encodeURIComponent(d.route_key ?? '')}`} className="link">{t('wszystkie przejazdy')}</Link>
        </div>
      )}

      {d.import_id && points.length < 2 ? (
        <div className="card muted" style={{ marginTop: 14 }}>{t('Ta jazda pochodzi z importu z Tessie. Plik nie zawiera przebiegu trasy, dlatego nie ma mapy ani wykresów.')}</div>
      ) : (
      <div className="split">
      <section className="split-map">
      <h2>{t('Trasa (kolor = zużycie energii)')}</h2>
      <RouteMap points={points} segments={segments} playback={points} />

      </section>
      <section>
      <h2>{t('Zużycie na kolejnych kilometrach')}</h2>
      <div className="card chart">
        <ResponsiveContainer>
          <AreaChart data={segSeries}>
            <CartesianGrid stroke="rgba(255,255,255,.08)" />
            <XAxis dataKey="km" {...axis} unit=" km" />
            <YAxis {...axis} unit=" Wh" />
            <Tooltip contentStyle={{ background: 'rgba(16,21,52,.95)', border: '1px solid rgba(255,255,255,.13)', borderRadius: 12 }} />
            <Area isAnimationActive={MOTION} type="monotone" dataKey="wh" name="Wh/km" stroke="#A99BFF" fill="#7B6BFF55" />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      <h2>{t('Prędkość i bateria')}</h2>
      <div className="card chart">
        <ResponsiveContainer>
          <LineChart data={series}>
            <CartesianGrid stroke="rgba(255,255,255,.08)" />
            <XAxis dataKey="min" {...axis} type="number" tickFormatter={(v) => `${Math.round(v)} min`} />
            <YAxis yAxisId="s" {...axis} unit=" km/h" />
            <YAxis yAxisId="b" orientation="right" {...axis} unit="%" domain={[0, 100]} />
            <Tooltip contentStyle={{ background: 'rgba(16,21,52,.95)', border: '1px solid rgba(255,255,255,.13)', borderRadius: 12 }} labelFormatter={(v) => `${Number(v).toFixed(1)} min`} />
            <Line isAnimationActive={MOTION} yAxisId="s" dataKey="speed" name={t('km/h')} stroke="#6EE7FF" dot={false} />
            <Line isAnimationActive={MOTION} yAxisId="b" dataKey="soc" name={t('Bateria %')} stroke="#4BE3A0" dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      </section>
      </div>
      )}
    </>
  );
}
