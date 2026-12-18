import { MOTION } from '../motion';
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApi } from '../hooks';
import { useVinPath } from '../vehicle';
import { fmt, monthName } from '../format';
import { lastMonths } from '../periods';
import { plural, t } from '../i18n';

interface Month {
  month: string; charges: number; energy_added_kwh: number | null; dc_kwh: number | null; cost_pln: number | null;
}

const axis = { stroke: '#A8AEDA', fontSize: 12 };
const label = (digits: number) => (v: unknown) => (Number(v) > 0 ? fmt(Number(v), digits) : '');

/**
 * Ładowania miesiąc po miesiącu: słupki z dodaną energią i kosztem, wartości wypisane na słupkach.
 * Kliknięcie słupka wybiera ten miesiąc (`onPick`), a `selected` wyróżnia wybrany miesiąc.
 */
export default function ChargesMonthly({ selected, onPick, table = false }: { selected?: string; onPick?: (month: string) => void; table?: boolean }) {
  const { data } = useApi<Month[]>(useVinPath('/api/stats/monthly?months=12'));
  if (!data) return null;
  const narrow = typeof window !== 'undefined' && window.innerWidth < 700;
  const byMonth = new Map(data.map((m) => [m.month, m]));
  const months = lastMonths(narrow ? 6 : 12);
  const rows = [...months].reverse().map((m) => {
    const x = byMonth.get(m);
    return { month: m, label: monthName(m), kwh: Math.round(Number(x?.energy_added_kwh ?? 0)), pln: Math.round(Number(x?.cost_pln ?? 0)), charges: x?.charges ?? 0 };
  });
  const any = rows.some((r) => r.charges > 0);
  const dim = (m: string) => (selected && /^\d{4}-\d{2}$/.test(selected) && selected !== m ? 0.35 : 1);
  const pick = onPick ? (p: { payload?: { month: string } }) => { if (p?.payload) onPick(p.payload.month); } : undefined;

  return (
    <>
      <h2>{t('Ładowania w kolejnych miesiącach')}</h2>
      {!any && <p className="muted">{t('Wykres pojawi się po pierwszych zakończonych ładowaniach.')}</p>}
      {any && (
        <div className="card chart">
          <ResponsiveContainer>
            <BarChart data={rows} margin={{ top: 22, right: 4, left: 0, bottom: 0 }} barGap={3}>
              <defs><linearGradient id="g-kwh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8E7BFF" /><stop offset="1" stopColor="#4F6BFF" /></linearGradient></defs>
              <CartesianGrid stroke="rgba(255,255,255,.08)" vertical={false} />
              <XAxis dataKey="label" {...axis} />
              <YAxis yAxisId="kwh" {...axis} unit=" kWh" width={70} hide={narrow} />
              <YAxis yAxisId="pln" orientation="right" {...axis} unit=" zł" width={60} hide={narrow} />
              <Tooltip cursor={{ fill: 'rgba(255,255,255,.05)' }} contentStyle={{ background: 'rgba(16,21,52,.95)', border: '1px solid rgba(255,255,255,.13)', borderRadius: 12 }}
                labelFormatter={(_l, p) => (p?.[0] ? `${monthName(p[0].payload.month, true)} · ${p[0].payload.charges} ${plural(p[0].payload.charges, ['ładowanie', 'ładowania', 'ładowań'], ['charge', 'charges'])}` : '')} />
              <Bar isAnimationActive={MOTION} yAxisId="kwh" dataKey="kwh" name={t('Dodana energia (kWh)')} fill="url(#g-kwh)" radius={[6, 6, 0, 0]}
                onClick={pick} style={onPick ? { cursor: 'pointer' } : undefined}>
                {rows.map((r) => <Cell key={r.month} fill="url(#g-kwh)" fillOpacity={dim(r.month)} />)}
                <LabelList dataKey="kwh" position="top" fill="#E6E9FF" fontSize={narrow ? 10 : 11} formatter={label(0)} />
              </Bar>
              <Bar isAnimationActive={MOTION} yAxisId="pln" dataKey="pln" name={t('Koszt (zł)')} fill="#6EE7FF" radius={[6, 6, 0, 0]}
                onClick={pick} style={onPick ? { cursor: 'pointer' } : undefined}>
                {rows.map((r) => <Cell key={r.month} fill="#6EE7FF" fillOpacity={dim(r.month)} />)}
                <LabelList dataKey="pln" position="top" fill="#6EE7FF" fontSize={narrow ? 10 : 11} formatter={label(0)} />
              </Bar>
              <Legend wrapperStyle={{ fontSize: 13 }} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      {any && onPick && <p className="muted" style={{ fontSize: 13 }}>{t('Kliknij słupek, żeby zobaczyć ładowania z tego miesiąca.')}</p>}

      {any && table && (
        <div className="card flush" style={{ marginTop: 14 }}>
          <table className="cards">
            <thead><tr><th>{t('Miesiąc')}</th><th>{t('Ładowania')}</th><th>{t('Dodana energia')}</th><th>{t('W tym DC')}</th><th>{t('Koszt')}</th><th>{t('Średnia cena')}</th></tr></thead>
            <tbody>
              {data.filter((m) => m.charges > 0).map((m) => {
                const kwh = Number(m.energy_added_kwh ?? 0);
                return (
                  <tr key={m.month} className={onPick ? 'click' : undefined} onClick={onPick ? () => onPick(m.month) : undefined}>
                    <td className="title">{monthName(m.month, true)}</td>
                    <td data-label={t('Ładowania')}>{m.charges}</td>
                    <td data-label={t('Dodana energia')}><b>{fmt(m.energy_added_kwh, 0, 'kWh')}</b></td>
                    <td data-label={t('W tym DC')}>{m.dc_kwh ? fmt(m.dc_kwh, 0, 'kWh') : '–'}</td>
                    <td data-label={t('Koszt')}>{fmt(m.cost_pln, 0, 'zł')}</td>
                    <td data-label={t('Średnia cena')}>{kwh > 0 && m.cost_pln !== null ? fmt(Number(m.cost_pln) / kwh, 2, 'zł/kWh') : '–'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
