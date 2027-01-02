import { MOTION } from '../motion';
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Pending, SkelSection } from './Loading';
import { useApi } from '../hooks';
import { useVinPath } from '../vehicle';
import { effColor, fmt, fmtDuration, monthName, saving } from '../format';
import { plural, t } from '../i18n';
import { periodQuery } from '../periods';

interface Month {
  month: string; drives: number; distance_km: number; odometer_km: number | null; hours: number | null;
  energy_kwh: number | null; wh_per_km: number | null; avg_speed_kmh: number | null; longest_km: number | null;
  max_speed_kmh: number | null; avg_outside_temp: number | null; driving_days: number;
  charges: number; energy_added_kwh: number | null; dc_kwh: number | null; cost_pln: number | null; cost_per_100km_pln: number | null;
  fuel_cost_pln: number | null; saved_pln: number | null;
}

const axis = { stroke: '#A8AEDA', fontSize: 12 };
/** Zestawienie miesięczne: ile km przejechano w każdym miesiącu i z jakimi parametrami. */
export default function MonthlyStats({ period }: { period: string }) {
  const { data, ...state } = useApi<Month[]>(useVinPath(`/api/stats/monthly?${periodQuery(period)}`));
  if (!data) return <Pending of={state}><SkelSection /></Pending>;

  const chart = [...data].reverse().map((m) => ({
    label: monthName(m.month), km: Math.round(m.distance_km), odo: m.odometer_km === null ? null : Math.round(m.odometer_km),
    wh: m.wh_per_km === null ? null : Math.round(m.wh_per_km),
  }));
  // Sumy z miesięcy wybranego okresu
  const ytd = data;
  const sum = (f: (m: Month) => number | null) => ytd.reduce((a, m) => a + (f(m) ?? 0), 0);
  const saved = (m: Month) => (m.saved_pln === null ? null : saving(m.fuel_cost_pln, m.cost_pln));
  // Sumy liczymy z dokładnych kwot, tak jak w pozostałych zakładkach
  const savedSum = saving(sum((m) => (m.saved_pln === null ? 0 : m.fuel_cost_pln)), sum((m) => (m.saved_pln === null ? 0 : m.cost_pln)));
  const ytdKm = sum((m) => m.distance_km);
  const ytdKwh = sum((m) => m.energy_kwh);

  return (
    <>
      <h2>{t('Kilometry w kolejnych miesiącach')}</h2>
      {!data.length && <p className="muted">{t('Brak jazd w wybranym okresie.')}</p>}
      {data.length > 0 && (
        <>
          <div className="grid" style={{ marginBottom: 14 }}>
            <div className="card stat"><div className="label">{t('W wybranym okresie')}</div><div className="value">{fmt(ytdKm, 0, 'km')}</div>
              <div className="sub">{sum((m) => m.drives)} {plural(sum((m) => m.drives), ['jazda', 'jazdy', 'jazd'], ['drive', 'drives'])} · {fmt(ytdKm ? (ytdKwh * 1000) / ytdKm : null, 0, 'Wh/km')}</div></div>
            <div className="card stat"><div className="label">{t('Średnio na miesiąc')}</div><div className="value">{fmt(ytd.length ? ytdKm / ytd.length : null, 0, 'km')}</div>
              <div className="sub">{t('{v} za prąd w tym okresie', { v: fmt(sum((m) => m.cost_pln), 2, 'zł') })}</div></div>
            <div className="card stat"><div className="label">{t('Oszczędność vs paliwo')}</div><div className="value saved">{fmt(savedSum, 2, 'zł')}</div>
              <div className="sub">{t('paliwo kosztowałoby {v} (Ustawienia → porównanie)', { v: fmt(sum((m) => m.fuel_cost_pln), 2, 'zł') })}</div></div>
          </div>

          <div className="card chart">
            <ResponsiveContainer>
              <ComposedChart data={chart}>
                <defs><linearGradient id="g-bar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8E7BFF" /><stop offset="1" stopColor="#4F6BFF" /></linearGradient></defs>
                <CartesianGrid stroke="rgba(255,255,255,.08)" vertical={false} />
                <XAxis dataKey="label" {...axis} />
                <YAxis yAxisId="km" {...axis} unit=" km" />
                <YAxis yAxisId="wh" orientation="right" {...axis} unit=" Wh" />
                <Tooltip contentStyle={{ background: 'rgba(16,21,52,.95)', border: '1px solid rgba(255,255,255,.13)', borderRadius: 12 }} />
                <Bar isAnimationActive={MOTION} yAxisId="km" dataKey="km" name={t('km (zarejestrowane jazdy)')} fill="url(#g-bar)" radius={[6, 6, 0, 0]} />
                <Line isAnimationActive={MOTION} yAxisId="wh" dataKey="wh" name="Wh/km" stroke="#6EE7FF" dot connectNulls />
                <Legend />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <div className="card flush" style={{ marginTop: 14 }}>
            <table className="cards">
              <thead><tr>
                <th>{t('Miesiąc')}</th><th>{t('Kilometry')}</th><th>{t('Wg licznika')}</th><th>{t('Jazdy')}</th><th>{t('Dni z jazdą')}</th><th>{t('Czas jazdy')}</th>
                <th>{t('Zużycie')}</th><th>{t('Energia')}</th><th>{t('Śr. prędkość')}</th><th>{t('Najdłuższa')}</th><th>{t('Temp.')}</th>
                <th>{t('Ładowania')}</th><th>{t('Naładowano')}</th><th>{t('Koszt')}</th><th>{t('Zł / 100 km')}</th><th>{t('Paliwo')}</th><th>{t('Oszczędność')}</th>
              </tr></thead>
              <tbody>
                {data.map((m) => (
                  <tr key={m.month}>
                    <td className="title">{monthName(m.month, true)}</td>
                    <td data-label={t('Kilometry')}><b>{fmt(m.distance_km, 0, 'km')}</b></td>
                    <td data-label={t('Wg licznika')}>{fmt(m.odometer_km, 0, 'km')}</td>
                    <td data-label={t('Jazdy')}>{m.drives}</td>
                    <td data-label={t('Dni z jazdą')}>{m.driving_days}</td>
                    <td data-label={t('Czas jazdy')}>{fmtDuration(m.hours === null ? null : m.hours * 60)}</td>
                    <td data-label={t('Zużycie')}><span className="eff" style={{ background: effColor(m.wh_per_km) }} />{fmt(m.wh_per_km, 0, 'Wh/km')}</td>
                    <td data-label={t('Energia')}>{fmt(m.energy_kwh, 0, 'kWh')}</td>
                    <td data-label={t('Śr. prędkość')}>{fmt(m.avg_speed_kmh, 0, 'km/h')}</td>
                    <td data-label={t('Najdłuższa')}>{fmt(m.longest_km, 0, 'km')}</td>
                    <td data-label={t('Temp.')}>{fmt(m.avg_outside_temp, 0, '°C')}</td>
                    <td data-label={t('Ładowania')}>{m.charges}</td>
                    <td data-label={t('Naładowano')}>{fmt(m.energy_added_kwh, 0, 'kWh')}{m.dc_kwh ? <span className="muted"> (DC {fmt(m.dc_kwh, 0)})</span> : null}</td>
                    <td data-label={t('Koszt')}>{fmt(m.cost_pln, 2, 'zł')}</td>
                    <td data-label={t('Zł / 100 km')}>{fmt(m.cost_per_100km_pln, 2, 'zł')}</td>
                    <td data-label={t('Paliwo')}>{fmt(m.fuel_cost_pln, 2, 'zł')}</td>
                    <td data-label={t('Oszczędność')} className={(saved(m) ?? 0) > 0 ? 'saved' : ''}>{fmt(saved(m), 2, 'zł')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ fontSize: 13 }}>{t('„Kilometry” to suma zarejestrowanych jazd, a „wg licznika” to przyrost przebiegu w danym miesiącu. Duża różnica oznacza jazdy, których aplikacja nie zarejestrowała, np. gdy telemetria była wyłączona.')}</p>
        </>
      )}
    </>
  );
}
