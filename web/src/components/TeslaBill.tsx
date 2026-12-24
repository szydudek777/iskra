import { zl } from '../format';
import { t } from '../i18n';

/** Rachunek za bieżący miesiąc w złotych, po miesięcznej zniżce Tesli */
export interface MonthBill { month: string; cost_pln: number; discount_pln: number; discount_left_pln: number; due_pln: number }

/** Kwota z dwoma miejscami po przecinku; drobne kwoty i tak mieszczą się w zniżce. */
const money = (v: number) => zl(Math.round(v * 100) / 100);

/** Pasek „ile z darmowych 40 zł od Tesli już poszło w tym miesiącu” z kwotą do zapłaty. */
export default function TeslaBill({ bill }: { bill: MonthBill }) {
  const used = Math.min(bill.cost_pln, bill.discount_pln);
  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span>{t('Darmowe {disc} od Tesli w tym miesiącu: wykorzystane {used}', { disc: money(bill.discount_pln), used: money(used) })}</span>
        <b>{t('do zapłaty {due}', { due: money(bill.due_pln) })}</b>
      </div>
      <div className="meter" style={{ margin: '10px 0 8px' }}><div style={{ width: `${(used / bill.discount_pln) * 100}%` }} /></div>
      <div className="muted" style={{ fontSize: 13 }}>{t('Koszt wszystkich kont: {cost} · zostało {left} za darmo', { cost: money(bill.cost_pln), left: money(bill.discount_left_pln) })}</div>
    </div>
  );
}
