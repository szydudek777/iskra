import type { Summary } from '../api';
import { fmt } from '../format';

/** Zalecane ciśnienie dla Modelu 3 i Y (felgi 18–20") to ok. 2,9 bar. */
const LOW = 2.6;
const SPREAD = 0.3;

export function tireStatus(t: Summary['tires']): { level: 'ok' | 'warn' | 'bad' | 'none'; text: string } {
  const v = [t.fl, t.fr, t.rl, t.rr].filter((x): x is number => x !== null);
  if (!v.length) return { level: 'none', text: 'Brak danych z czujników' };
  if (t.hardWarning || v.some((x) => x < LOW)) return { level: 'bad', text: 'Za niskie ciśnienie, sprawdź opony' };
  if (t.softWarning || Math.max(...v) - Math.min(...v) > SPREAD) return { level: 'warn', text: 'Nierówne ciśnienie w oponach' };
  return { level: 'ok', text: 'Ciśnienie w normie' };
}

const color = (v: number | null, max: number) =>
  v === null ? 'var(--muted)' : v < LOW ? '#FF6B8A' : max - v > SPREAD ? '#FFC857' : '#4BE3A0';

/** Ciśnienie w czterech oponach na schemacie auta (widok z góry). */
export default function Tires({ tires }: { tires: Summary['tires'] }) {
  const vals = [tires.fl, tires.fr, tires.rl, tires.rr].filter((x): x is number => x !== null);
  const max = vals.length ? Math.max(...vals) : 0;
  const st = tireStatus(tires);
  const cell = (v: number | null, label: string) => (
    <div className="tire" title={label}><b style={{ color: color(v, max) }}>{fmt(v, 1)}</b><small>{label}</small></div>
  );
  return (
    <>
      <div className="tires">
        {cell(tires.fl, 'lewa przednia')}
        <div className="tires-car" aria-hidden />
        {cell(tires.fr, 'prawa przednia')}
        {cell(tires.rl, 'lewa tylna')}
        {cell(tires.rr, 'prawa tylna')}
      </div>
      <div className={`tires-status ${st.level}`}>{st.text}{vals.length ? <span className="muted"> (w barach, zalecane ok. 2,9)</span> : null}</div>
    </>
  );
}
