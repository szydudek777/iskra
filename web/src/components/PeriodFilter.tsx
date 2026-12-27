import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { monthName } from '../format';
import { t } from '../i18n';
import {
  DEFAULT_PERIOD, QUICK_PERIODS, isMonthKey, isPeriodKey, isQuickKey, isRangeKey, lastMonths, lastQuarters, lastYears, periodLabel, todayKey,
} from '../periods';

/**
 * Wybrany okres raportu trzymany w adresie strony (?period=…), domyślnie „Ten miesiąc”.
 * Dzięki temu można wrócić do okresu, dodać go do zakładek albo podlinkować z innego widoku.
 */
export function usePeriod(): [string, (k: string) => void] {
  const [params, setParams] = useSearchParams();
  const raw = params.get('period');
  const period = isPeriodKey(raw) ? raw : DEFAULT_PERIOD;
  const set = (k: string) => setParams((p) => {
    const n = new URLSearchParams(p);
    if (k === DEFAULT_PERIOD) n.delete('period'); else n.set('period', k);
    return n;
  }, { replace: true });
  return [period, set];
}

/**
 * Filtr okresu dla widoków raportowych: szybkie wybory (ten miesiąc, kwartał, półrocze, rok)
 * i lista „Konkretny okres” z wyborem miesiąca, kwartału, roku albo dowolnego zakresu dat.
 */
export default function PeriodFilter({ value, onChange }: { value: string; onChange: (k: string) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const [from, to] = isRangeKey(value) ? value.split('..') : ['', ''];
  const [a, setA] = useState(from);
  const [b, setB] = useState(to);
  const specific = !isQuickKey(value);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); more.current?.focus(); } };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  const pick = (k: string) => { if (k) { onChange(k); setOpen(false); } };
  const quarter = /^\d{4}-Q[1-4]$/.test(value) ? value : '';
  const year = /^\d{4}$/.test(value) ? value : '';
  const today = todayKey();
  const rangeOk = !!a && !!b && a <= b;

  return (
    <div className="chips period-chips period-filter" ref={box}>
      {QUICK_PERIODS.map((p) => (
        <button key={p.key} type="button" className={`chip ${value === p.key ? 'active' : ''}`} onClick={() => pick(p.key)}>{t(p.l)}</button>
      ))}
      <button ref={more} type="button" className={`chip period-more ${specific ? 'active' : ''}`} aria-haspopup="dialog" aria-expanded={open}
        onClick={() => { setA(from); setB(to); setOpen(!open); }}>
        {specific ? periodLabel(value) : t('Konkretny okres')} <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="period-menu" role="dialog" aria-label={t('Konkretny okres')}>
          <label>{t('Miesiąc')}
            <select value={isMonthKey(value) ? value : ''} onChange={(e) => pick(e.target.value)}>
              <option value="">{t('Wybierz…')}</option>
              {lastMonths(36).map((m) => <option key={m} value={m}>{monthName(m, true)}</option>)}
            </select>
          </label>
          <label>{t('Kwartał')}
            <select value={quarter} onChange={(e) => pick(e.target.value)}>
              <option value="">{t('Wybierz…')}</option>
              {lastQuarters(12).map((q) => <option key={q} value={q}>{periodLabel(q)}</option>)}
            </select>
          </label>
          <label>{t('Rok')}
            <select value={year} onChange={(e) => pick(e.target.value)}>
              <option value="">{t('Wybierz…')}</option>
              {lastYears(6).map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </label>
          <form className="period-range" onSubmit={(e) => { e.preventDefault(); if (rangeOk) pick(`${a}..${b}`); }}>
            <span className="label">{t('Dowolny zakres dat')}</span>
            <div className="period-range-row">
              <input type="date" aria-label={t('Od')} value={a} max={b || today} onChange={(e) => setA(e.target.value)} />
              <span className="muted">–</span>
              <input type="date" aria-label={t('Do')} value={b} min={a || undefined} max={today} onChange={(e) => setB(e.target.value)} />
            </div>
            <button type="submit" disabled={!rangeOk}>{t('Pokaż')}</button>
          </form>
        </div>
      )}
    </div>
  );
}
