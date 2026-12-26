import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { zl } from '../format';
import { useApi } from '../hooks';
import { getLang, plural, t } from '../i18n';
import { trialDate } from '../trial';
import { LEGAL } from './Login';

interface Order { id: number; status: 'new' | 'failed' | 'paid' | 'refunded'; test: boolean; cars: number; amountGrosz: number; from: string | null; to: string | null; paidAt: string | null }
interface Sub {
  canPay: boolean; test: boolean; status: 'none' | 'active' | 'expired'; paidUntil: string | null;
  tiers: { from: number; grosz: number }[];
  quote: { cars: number; listGrosz: number; amountGrosz: number; from: string; to: string; tooEarly: boolean; discountTo: string | null;
    coupon: { code: string; kind: 'percent' | 'free'; percent: number | null; months: number; monthsLeft: number } | null };
  orders: Order[];
}

const price = (grosz: number) => zl(grosz / 100);
const carsText = (n: number) => `${n} ${plural(n, ['auto', 'auta', 'aut'], ['car', 'cars'])}`;

/** Po powrocie z Przelewy24: potwierdzenie wpłaty przychodzi osobno, więc przez chwilę o nie pytamy. */
function PaymentResult({ id, onPaid }: { id: string; onPaid: () => void }) {
  const [state, setState] = useState<'wait' | 'paid' | 'late'>('wait');
  useEffect(() => {
    let alive = true, tries = 0, timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      const o = await api<Order>(`/api/subscription/orders/${encodeURIComponent(id)}`).catch(() => null);
      if (!alive) return;
      if (o?.status === 'paid') { setState('paid'); onPaid(); return; }
      if (++tries >= 20) { setState('late'); return; }
      timer = setTimeout(check, 3000);
    };
    check();
    return () => { alive = false; clearTimeout(timer); };
  }, [id]);
  return (
    <div className="card" role="status" style={{ marginBottom: 16 }}>
      <b>{state === 'paid' ? t('Dziękujemy, płatność dotarła') : state === 'wait' ? t('Czekamy na potwierdzenie płatności…') : t('Nie mamy jeszcze potwierdzenia płatności')}</b>
      {state === 'paid' && <p className="muted" style={{ margin: '6px 0 0' }}>{t('Potwierdzenie wysłaliśmy mailem.')}</p>}
      {state === 'late' && <p className="muted" style={{ margin: '6px 0 0' }}>{t('Jeśli płatność się udała, dostęp włączy się sam, a my wyślemy maila. Przelew może iść dłużej. Jeśli płatność została przerwana, zamów jeszcze raz.')}</p>}
    </div>
  );
}

function CouponForm({ onDone }: { onDone: () => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try { await api('/api/subscription/coupon', { method: 'POST', body: { code } }); onDone(); } catch (err) { setError((err as Error).message); }
    setBusy(false);
  };
  return (
    <form onSubmit={submit}>
      <div className="row">
        <input style={{ maxWidth: 220 }} aria-label={t('Kod kuponu')} placeholder={t('Kod kuponu')} autoCapitalize="characters" maxLength={40} value={code} onChange={(e) => setCode(e.target.value)} required />
        <button type="submit" className="ghost" disabled={busy}>{t('Użyj kuponu')}</button>
      </div>
      <p className="muted" style={{ fontSize: 13, margin: '8px 0 0' }}>{t('Na jednym koncie można użyć jednego kuponu.')}</p>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}

function OrderForm({ sub, onStale }: { sub: Sub; onStale: () => void }) {
  const q = sub.quote;
  const [terms, setTerms] = useState(false);
  const [startNow, setStartNow] = useState(false);
  const [company, setCompany] = useState(false);
  const [inv, setInv] = useState({ nip: '', name: '', address: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const legal = LEGAL[getLang()];
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const { url } = await api<{ url: string }>('/api/subscription/order', { method: 'POST',
        body: { amount: q.amountGrosz, acceptTerms: terms, startNow, invoice: company ? inv : null, lang: getLang() } });
      window.location.assign(url);
    } catch (err) { setError((err as Error).message); setBusy(false); onStale(); }
  };
  const field = (key: keyof typeof inv, label: string) => (
    <label className="field"><span>{label}</span><input value={inv[key]} maxLength={300} onChange={(e) => setInv({ ...inv, [key]: e.target.value })} required /></label>
  );
  return (
    <form onSubmit={submit}>
      <label className="switch-row"><input type="checkbox" checked={company} onChange={(e) => setCompany(e.target.checked)} />{t('Chcę fakturę na firmę')}</label>
      {company && <div className="stack-form" style={{ margin: '4px 0 10px' }}>{field('nip', t('NIP'))}{field('name', t('Nazwa firmy'))}{field('address', t('Adres firmy'))}</div>}
      <label className="switch-row">
        <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} required />
        <span>{t('Akceptuję')} <a className="text-link" href={legal.terms} target="_blank" rel="noreferrer">{t('regulamin')}</a>. {t('Zasady przetwarzania danych opisuje')} <a className="text-link" href={legal.privacy} target="_blank" rel="noreferrer">{t('polityka prywatności')}</a>.</span>
      </label>
      <label className="switch-row">
        <input type="checkbox" checked={startNow} onChange={(e) => setStartNow(e.target.checked)} required />
        <span>{t('Chcę, żeby usługa zaczęła się przed upływem 14 dni na odstąpienie od umowy. Jeśli odstąpię, zapłacę za wykorzystane dni.')}</span>
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="submit" disabled={busy} style={{ marginTop: 10 }}>{busy ? t('Przechodzimy do płatności…') : t('Zamawiam z obowiązkiem zapłaty: {price}', { price: price(q.amountGrosz) })}</button>
      <p className="muted" style={{ fontSize: 13, margin: '10px 0 0' }}>{t('Zapłacisz w serwisie Przelewy24: BLIKIEM, kartą albo przelewem. Płatność jest jednorazowa i nie odnawia się sama. Przypomnimy Ci mailem przed końcem okresu.')}</p>
    </form>
  );
}

/** Abonament: cena za auta na koncie, kupon, zamówienie miesiąca i historia płatności. */
export default function Subscription({ onChange }: { onChange: () => void }) {
  const [params] = useSearchParams();
  const { data: sub, error, reload } = useApi<Sub>('/api/subscription');
  const refresh = () => { reload(); onChange(); };
  const orderId = params.get('order');
  const q = sub?.quote;
  const c = q?.coupon;
  const discounted = !!q && q.amountGrosz < q.listGrosz;
  return (
    <>
      <div className="page-head"><h1>{t('Abonament')}</h1><Link to="/settings" className="muted">{t('← Ustawienia')}</Link></div>
      {orderId && <PaymentResult key={orderId} id={orderId} onPaid={refresh} />}
      {error && <p className="error">{error}</p>}
      {sub && q && (
        <>
          {sub.test && <p className="pill">{t('Tryb testowy: płatności są na niby')}</p>}
          <div className="card">
            {sub.status !== 'none' && <p style={{ marginTop: 0 }}><b>{sub.status === 'active' ? t('Dostęp opłacony do {day}', { day: trialDate(sub.paidUntil!) }) : t('Opłacony dostęp się skończył {day}', { day: trialDate(sub.paidUntil!) })}</b></p>}
            {q.cars === 0 ? <p style={{ margin: 0 }}>{t('Najpierw połącz konto Tesli i dodaj auto w Ustawieniach. Cena zależy od liczby aut.')}</p> : (
              <>
                <div className="between"><span>{t('Miesiąc dostępu, {cars}', { cars: carsText(q.cars) })}</span>
                  <span style={{ whiteSpace: 'nowrap' }}>{discounted && <s className="muted" style={{ marginRight: 8 }}>{price(q.listGrosz)}</s>}<b style={{ fontSize: 22 }}>{price(q.amountGrosz)}</b></span></div>
                <p className="muted" style={{ margin: '6px 0 0', fontSize: 13 }}>{t('Cena brutto. Okres od {from} do {to}.', { from: trialDate(q.from), to: trialDate(q.to) })} {t('Auto dodane w trakcie miesiąca nie wymaga dopłaty.')}</p>
                {discounted && <p style={{ margin: '10px 0 0' }}>{t('Kupon {code}: {percent}% taniej do {day}, jeśli płacisz bez przerwy. Potem {price} za miesiąc.', { code: c!.code, percent: c!.percent!, day: trialDate(q.discountTo!), price: price(q.listGrosz) })}</p>}
                {c?.kind === 'free' && <p style={{ margin: '10px 0 0' }}>{t('Kupon {code}: dodaliśmy darmowe miesiące ({n}).', { code: c.code, n: c.months })}</p>}
              </>
            )}
          </div>

          {!c && q.cars > 0 && <><h2>{t('Kupon')}</h2><div className="card"><CouponForm onDone={refresh} /></div></>}

          {q.cars > 0 && (
            <>
              <h2>{t('Zamówienie')}</h2>
              <div className="card">
                {!sub.canPay ? <p style={{ margin: 0 }}>{t('Płatności uruchomimy wkrótce. Napiszemy do Ciebie przed końcem okresu próbnego.')}</p>
                  : q.tooEarly ? <p style={{ margin: 0 }}>{t('Kolejny miesiąc jest już opłacony. Następny zamówisz bliżej końca okresu.')}</p>
                    : <OrderForm sub={sub} onStale={reload} />}
              </div>
            </>
          )}

          <h2>{t('Cennik')}</h2>
          <div className="card">
            {sub.tiers.map((x, i) => (
              <div key={x.from} className="between" style={{ padding: '6px 0' }}>
                <span>{i === 0 ? t('Pierwsze auto') : sub.tiers[i + 1] ? t('Auta od {a}. do {b}.', { a: x.from, b: sub.tiers[i + 1].from - 1 }) : t('Każde auto od {a}.', { a: x.from })}</span>
                <span>{t('{price} za miesiąc', { price: price(x.grosz) })}</span>
              </div>
            ))}
          </div>

          {sub.orders.length > 0 && (
            <>
              <h2>{t('Twoje płatności')}</h2>
              <div className="card">
                <table className="cards"><thead><tr><th>{t('Zamówienie')}</th><th>{t('Okres')}</th><th>{t('Auta')}</th><th>{t('Kwota')}</th></tr></thead><tbody>
                  {sub.orders.map((o) => (
                    <tr key={o.id}>
                      <td className="title">{t('Nr {id}', { id: o.id })}{o.status === 'refunded' && <span className="muted"> ({t('zwrócone')})</span>}</td>
                      <td data-label={t('Okres')}>{o.from && o.to ? `${trialDate(o.from)} – ${trialDate(o.to)}` : '—'}</td>
                      <td data-label={t('Auta')}>{o.cars}</td>
                      <td data-label={t('Kwota')}>{price(o.amountGrosz)}</td>
                    </tr>
                  ))}
                </tbody></table>
              </div>
            </>
          )}
        </>
      )}
    </>
  );
}
