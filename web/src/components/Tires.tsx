import type { Summary } from '../api';
import { fmt } from '../format';
import { t } from '../i18n';

/** Zalecane ciśnienie dla Modelu 3 i Y (felgi 18–20") to ok. 2,9 bar. */
const LOW = 2.6;
const SPREAD = 0.3;

export function tireStatus(tr: Summary['tires']): { level: 'ok' | 'warn' | 'bad' | 'none'; text: string } {
  const v = [tr.fl, tr.fr, tr.rl, tr.rr].filter((x): x is number => x !== null);
  if (!v.length) return { level: 'none', text: t('Brak danych z czujników') };
  if (tr.hardWarning || v.some((x) => x < LOW)) return { level: 'bad', text: t('Za niskie ciśnienie, sprawdź opony') };
  if (tr.softWarning || Math.max(...v) - Math.min(...v) > SPREAD) return { level: 'warn', text: t('Nierówne ciśnienie w oponach') };
  return { level: 'ok', text: t('Ciśnienie w normie') };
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
        {cell(tires.fl, t('lewa przednia'))}
        <div className="tires-car" aria-hidden />
        {cell(tires.fr, t('prawa przednia'))}
        {cell(tires.rl, t('lewa tylna'))}
        {cell(tires.rr, t('prawa tylna'))}
      </div>
      <div className={`tires-status ${st.level}`}>{st.text}{vals.length ? <span className="muted">{' '}{t('(w barach, zalecane ok. 2,9)')}</span> : null}</div>
    </>
  );
}
