import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { MOTION } from '../motion';
import { monthName } from '../format';

export interface Month { month: string; wh_per_km: number | null; distance_km?: number | null }

/** Panel na ultraszerokim ekranie: kilometry i zużycie w kolejnych miesiącach. */
export default function MonthsChart({ months }: { months: Month[] }) {
  return (
    <ResponsiveContainer>
      <ComposedChart data={[...months].reverse().map((m) => ({ label: monthName(m.month), km: m.distance_km == null ? null : Math.round(m.distance_km), wh: m.wh_per_km == null ? null : Math.round(m.wh_per_km) }))}>
        <CartesianGrid stroke="rgba(255,255,255,.08)" vertical={false} />
        <XAxis dataKey="label" stroke="#A8AEDA" fontSize={12} />
        <YAxis yAxisId="km" stroke="#A8AEDA" fontSize={12} unit=" km" width={70} />
        <YAxis yAxisId="wh" orientation="right" stroke="#A8AEDA" fontSize={12} unit=" Wh" />
        <Tooltip contentStyle={{ background: 'rgba(16,21,52,.95)', border: '1px solid rgba(255,255,255,.13)', borderRadius: 12 }} />
        <Bar isAnimationActive={MOTION} yAxisId="km" dataKey="km" name="km" fill="#7B6BFF" radius={[6, 6, 0, 0]} />
        <Line isAnimationActive={MOTION} yAxisId="wh" dataKey="wh" name="Wh/km" stroke="#6EE7FF" dot connectNulls />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
