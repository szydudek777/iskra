import { MOTION } from '../motion';
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApi } from '../hooks';
import { useVinPath } from '../vehicle';
import { effColor, fmt, fmtDuration } from '../format';

interface Month {
  month: string; drives: number; distance_km: number; odometer_km: number | null; hours: number | null;
  energy_kwh: number | null; wh_per_km: number | null; avg_speed_kmh: number | null; longest_km: number | null;
  max_speed_kmh: number | null; avg_outside_temp: number | null; driving_days: number;
  charges: number; energy_added_kwh: number | null; dc_kwh: number | null; cost_pln: number | null; cost_per_100km_pln: number | null;
  fuel_cost_pln: number | null; saved_pln: number | null;
}

const axis = { stroke: '#A8AEDA', fontSize: 12 };
const monthName = (m: string, long = false) => {
  const [y, mm] = m.split('-').map(Number);
  const s = new Date(y, mm - 1, 1).toLocaleDateString('pl-PL', long ? { month: 'long', year: 'numeric' } : { month: 'short', year: '2-digit' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** Zestawienie miesięczne: ile km przejechano w każdym miesiącu i z jakimi parametrami. */
export default function MonthlyStats() {
  const { data } = useApi<Month[]>(useVinPath('/api/stats/monthly?months=24'));
  if (!data) return null;

  const chart = [...data].reverse().map((m) => ({
    label: monthName(m.month), km: Math.round(m.distance_km), odo: m.odometer_km === null ? null : Math.round(m.odometer_km),
    wh: m.wh_per_km === null ? null : Math.round(m.wh_per_km),
  }));
  const year = new Date().getFullYear().toString();
  const ytd = data.filter((m) => m.month.startsWith(year));
  const sum = (f: (m: Month) => number | null) => ytd.reduce((a, m) => a + (f(m) ?? 0), 0);
  const ytdKm = sum((m) => m.distance_km);
  const ytdKwh = sum((m) => m.energy_kwh);

  return (
    <>
      <h2>Kilometry w kolejnych miesiącach</h2>
      {!data.length && <p className="muted">Zestawienie pojawi się po pierwszych zarejestrowanych jazdach.</p>}
      {data.length > 0 && (
        <>
          <div className="grid" style={{ marginBottom: 14 }}>
            <div className="card stat"><div className="label">Od początku {year}</div><div className="value">{fmt(ytdKm, 0, 'km')}</div>
              <div className="sub">{sum((m) => m.drives)} jazd · {fmt(ytdKm ? (ytdKwh * 1000) / ytdKm : null, 0, 'Wh/km')}</div></div>
            <div className="card stat"><div className="label">Średnio na miesiąc</div><div className="value">{fmt(ytd.length ? ytdKm / ytd.length : null, 0, 'km')}</div>
              <div className="sub">{fmt(sum((m) => m.cost_pln), 0, 'zł')} za prąd w {year}</div></div>
            <div className="card stat"><div className="label">Oszczędność vs paliwo w {year}</div><div className="value saved">{fmt(sum((m) => m.saved_pln), 0, 'zł')}</div>
              <div className="sub">paliwo kosztowałoby {fmt(sum((m) => m.fuel_cost_pln), 0, 'zł')} (Ustawienia → porównanie)</div></div>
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
                <Bar isAnimationActive={MOTION} yAxisId="km" dataKey="km" name="km (zarejestrowane jazdy)" fill="url(#g-bar)" radius={[6, 6, 0, 0]} />
                <Line isAnimationActive={MOTION} yAxisId="wh" dataKey="wh" name="Wh/km" stroke="#6EE7FF" dot connectNulls />
                <Legend />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <div className="card flush" style={{ marginTop: 14 }}>
            <table className="cards">
              <thead><tr>
                <th>Miesiąc</th><th>Kilometry</th><th>Wg licznika</th><th>Jazdy</th><th>Dni z jazdą</th><th>Czas jazdy</th>
                <th>Zużycie</th><th>Energia</th><th>Śr. prędkość</th><th>Najdłuższa</th><th>Temp.</th>
                <th>Ładowania</th><th>Naładowano</th><th>Koszt</th><th>Zł / 100 km</th><th>Paliwo</th><th>Oszczędność</th>
              </tr></thead>
              <tbody>
                {data.map((m) => (
                  <tr key={m.month}>
                    <td className="title">{monthName(m.month, true)}</td>
                    <td data-label="Kilometry"><b>{fmt(m.distance_km, 0, 'km')}</b></td>
                    <td data-label="Wg licznika">{fmt(m.odometer_km, 0, 'km')}</td>
                    <td data-label="Jazdy">{m.drives}</td>
                    <td data-label="Dni z jazdą">{m.driving_days}</td>
                    <td data-label="Czas jazdy">{fmtDuration(m.hours === null ? null : m.hours * 60)}</td>
                    <td data-label="Zużycie"><span className="eff" style={{ background: effColor(m.wh_per_km) }} />{fmt(m.wh_per_km, 0, 'Wh/km')}</td>
                    <td data-label="Energia">{fmt(m.energy_kwh, 0, 'kWh')}</td>
                    <td data-label="Śr. prędkość">{fmt(m.avg_speed_kmh, 0, 'km/h')}</td>
                    <td data-label="Najdłuższa">{fmt(m.longest_km, 0, 'km')}</td>
                    <td data-label="Temp.">{fmt(m.avg_outside_temp, 0, '°C')}</td>
                    <td data-label="Ładowania">{m.charges}</td>
                    <td data-label="Naładowano">{fmt(m.energy_added_kwh, 0, 'kWh')}{m.dc_kwh ? <span className="muted"> (DC {fmt(m.dc_kwh, 0)})</span> : null}</td>
                    <td data-label="Koszt">{fmt(m.cost_pln, 0, 'zł')}</td>
                    <td data-label="Zł / 100 km">{fmt(m.cost_per_100km_pln, 2, 'zł')}</td>
                    <td data-label="Paliwo">{fmt(m.fuel_cost_pln, 0, 'zł')}</td>
                    <td data-label="Oszczędność" className={m.saved_pln && m.saved_pln > 0 ? 'saved' : ''}>{fmt(m.saved_pln, 0, 'zł')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ fontSize: 13 }}>„Kilometry” to suma zarejestrowanych jazd, a „wg licznika” to przyrost przebiegu w danym miesiącu. Duża różnica oznacza jazdy, których aplikacja nie zarejestrowała, np. gdy telemetria była wyłączona.</p>
        </>
      )}
    </>
  );
}
