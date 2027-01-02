import { MOTION } from '../motion';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import BarLabels from './BarLabels';
import { Pending, SkelSection } from './Loading';
import { useApi } from '../hooks';
import { useVinPath } from '../vehicle';
import { fmt, monthName, gr } from '../format';
import { periodQuery } from '../periods';
import { locale, plural, t } from '../i18n';

interface Point { start: string; charges: number; energy_added_kwh: number; dc_kwh: number; cost_pln: number }
interface Series { bucket: 'day' | 'month'; data: Point[] }

const axis = { stroke: '#A8AEDA', fontSize: 12 };
const dayName = (d: string, long = false) =>
  new Date(`${d}T12:00:00`).toLocaleDateString(locale(), long ? { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'short' });

/**
 * Wykres ładowań w wybranym okresie: słupki z dodaną energią i kosztem, wartości wypisane na słupkach.
 * Okres do 62 dni pokazujemy dzień po dniu, dłuższy miesiąc po miesiącu (decyduje serwer).
 * Kliknięcie słupka wybiera ten dzień albo miesiąc (`onPick` dostaje klucz okresu).
 */
export default function ChargesChart({ period, onPick, table = false }: { period: string; onPick?: (period: string) => void; table?: boolean }) {
  const { data, ...state } = useApi<Series>(useVinPath(`/api/charges/series?${periodQuery(period)}`));
  if (!data) return <Pending of={state}><SkelSection /></Pending>;
  const daily = data.bucket === 'day';
  const narrow = typeof window !== 'undefined' && window.innerWidth < 700;
  const rows = data.data.map((p) => ({
    ...p, label: daily ? dayName(p.start) : monthName(p.start), kwh: Math.round(p.energy_added_kwh), pln: gr(p.cost_pln),
  }));
  const any = rows.some((r) => r.charges > 0);
  // Na wąskim ekranie przy wielu słupkach liczby by się nakładały: wtedy wartości są w dymku po dotknięciu
  const labels = !narrow || rows.filter((r) => r.charges > 0).length <= 8;
  const keyOf = (start: string) => (daily ? `${start}..${start}` : start);
  const pick = onPick ? (p: { payload?: { start: string } }) => { if (p?.payload) onPick(keyOf(p.payload.start)); } : undefined;
  const long = (start: string) => (daily ? dayName(start, true) : monthName(start, true));

  return (
    <>
      <h2>{daily ? t('Ładowania dzień po dniu') : t('Ładowania miesiąc po miesiącu')}</h2>
      {!any && <p className="muted">{t('Brak ładowań w wybranym okresie.')}</p>}
      {any && (
        <div className="card chart">
          <ResponsiveContainer>
            <BarChart data={rows} margin={{ top: 30, right: 4, left: 0, bottom: 0 }} barGap={daily ? 1 : 3}>
              <defs><linearGradient id="g-kwh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8E7BFF" /><stop offset="1" stopColor="#4F6BFF" /></linearGradient></defs>
              <CartesianGrid stroke="rgba(255,255,255,.08)" vertical={false} />
              <XAxis dataKey="label" {...axis} interval="preserveStartEnd" minTickGap={8} />
              <YAxis yAxisId="kwh" {...axis} unit=" kWh" width={70} hide={narrow} />
              <YAxis yAxisId="pln" orientation="right" {...axis} unit=" zł" width={60} hide={narrow} tickFormatter={(v: number) => fmt(v, Number.isInteger(v) ? 0 : 2)} />
              <Tooltip cursor={{ fill: 'rgba(255,255,255,.05)' }} contentStyle={{ background: 'rgba(16,21,52,.95)', border: '1px solid rgba(255,255,255,.13)', borderRadius: 12 }}
                formatter={(v, _n, item) => fmt(Number(v), item.dataKey === 'pln' ? 2 : 0)}
                labelFormatter={(_l, p) => (p?.[0] ? `${long(p[0].payload.start)} · ${p[0].payload.charges} ${plural(p[0].payload.charges, ['ładowanie', 'ładowania', 'ładowań'], ['charge', 'charges'])}` : '')} />
              <Bar isAnimationActive={MOTION} yAxisId="kwh" dataKey="kwh" name={t('Dodana energia (kWh)')} fill="url(#g-kwh)" radius={[6, 6, 0, 0]}
                onClick={pick} style={onPick ? { cursor: 'pointer' } : undefined} />
              <Bar isAnimationActive={MOTION} yAxisId="pln" dataKey="pln" name={t('Koszt (zł)')} fill="#6EE7FF" radius={[6, 6, 0, 0]}
                onClick={pick} style={onPick ? { cursor: 'pointer' } : undefined} />
              {labels && <BarLabels rows={rows} gap={daily ? 1 : 3} fontSize={narrow || daily ? 10 : 11}
                series={[{ key: 'kwh', axis: 'kwh', fill: '#E6E9FF' }, { key: 'pln', axis: 'pln', fill: '#6EE7FF', money: true }]} />}
              <Legend wrapperStyle={{ fontSize: 13 }} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      {any && onPick && <p className="muted" style={{ fontSize: 13 }}>{daily ? t('Kliknij słupek, żeby zobaczyć ładowania z tego dnia.') : t('Kliknij słupek, żeby zobaczyć ładowania z tego miesiąca.')}</p>}

      {any && table && (
        <div className="card flush" style={{ marginTop: 14 }}>
          <table className="cards">
            <thead><tr><th>{daily ? t('Dzień') : t('Miesiąc')}</th><th>{t('Ładowania')}</th><th>{t('Dodana energia')}</th><th>{t('W tym DC')}</th><th>{t('Koszt')}</th><th>{t('Średnia cena')}</th></tr></thead>
            <tbody>
              {[...data.data].reverse().filter((m) => m.charges > 0).map((m) => (
                <tr key={m.start} className={onPick ? 'click' : undefined} onClick={onPick ? () => onPick(keyOf(m.start)) : undefined}>
                  {/* Kliknięcie przycisku obsługuje wiersz; przycisk daje dostęp z klawiatury */}
                  <td className="title">{onPick ? <button type="button" className="row-btn">{long(m.start)}</button> : long(m.start)}</td>
                  <td data-label={t('Ładowania')}>{m.charges}</td>
                  <td data-label={t('Dodana energia')}><b>{fmt(m.energy_added_kwh, 0, 'kWh')}</b></td>
                  <td data-label={t('W tym DC')}>{m.dc_kwh ? fmt(m.dc_kwh, 0, 'kWh') : '–'}</td>
                  <td data-label={t('Koszt')}>{fmt(m.cost_pln, 2, 'zł')}</td>
                  <td data-label={t('Średnia cena')}>{m.energy_added_kwh > 0 ? fmt(m.cost_pln / m.energy_added_kwh, 2, 'zł/kWh') : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
