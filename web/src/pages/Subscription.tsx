import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api';
import { zl } from '../format';
import { fleetTier } from '../components/FleetSelf';
import { Pending, SkelRows } from '../components/Loading';
import { useApi } from '../hooks';
import { getLang, plural, t } from '../i18n';
import { trialDate } from '../trial';
import { LEGAL } from './Login';

interface Order { id: number; status: 'new' | 'failed' | 'paid' | 'refunded'; test: boolean; cars: number; amountGrosz: number; from: string | null; to: string | null; paidAt: string | null }
type Method = 'p24' | 'transfer';
interface Transfer { id: number; recipient: string; address: string; account: string; title: string; amountGrosz: number }
interface Sub {
  methods: Method[]; test: boolean; graceUntil: string | null; pending: Transfer | null; status: 'none' | 'active' | 'expired'; paidUntil: string | null;
  tiers: { from: number; grosz: number }[];
  quote: { cars: number; listGrosz: number; amountGrosz: number; /** Netto w cenniku dla firm; null = osoba prywatna */ netGrosz: number | null; from: string; to: string; tooEarly: boolean; discountTo: string | null;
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

/** Zamówienie czeka na przelew: dane do wpłaty z kopiowaniem i anulowanie. */
function TransferCard({ pending: p, graceUntil, onChange }: { pending: Transfer; graceUntil: string | null; onChange: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const cancel = async () => {
    if (!confirm(t('Anulować zamówienie? Jeśli przelew jest już wysłany, nie anuluj.'))) return;
    setError(null);
    try { await api(`/api/subscription/orders/${p.id}/cancel`, { method: 'POST' }); onChange(); } catch (e) { setError((e as Error).message); }
  };
  const row = (label: string, value: string, copy?: string) => (
    <div className="between" style={{ padding: '8px 0', flexWrap: 'wrap' }}>
      <span className="muted">{label}</span>
      <span className="row" style={{ gap: 10 }}><b style={{ overflowWrap: 'anywhere' }}>{value}</b>
        {copy && <button type="button" className="ghost" style={{ padding: '6px 12px', minHeight: 34, fontSize: 13 }}
          onClick={() => navigator.clipboard?.writeText(copy).then(() => setCopied(label))}>{copied === label ? t('Skopiowane') : t('Kopiuj')}</button>}</span>
    </div>
  );
  return (
    <div className="card">
      <p style={{ marginTop: 0 }}><b>{t('Czekamy na Twój przelew')}</b></p>
      {row(t('Kwota'), price(p.amountGrosz), (p.amountGrosz / 100).toFixed(2).replace('.', ','))}
      {row(t('Numer konta'), getLang() === 'en' ? `PL${p.account}` : p.account, p.account.replace(/ /g, ''))}
      {row(t('Tytuł przelewu'), p.title, p.title)}
      {row(t('Odbiorca'), `${p.recipient}, ${p.address}`, p.recipient)}
      <p className="muted" style={{ fontSize: 13 }}>{t('Gdy przelew dotrze, włączymy opłacony miesiąc i napiszemy do Ciebie. Zwykle trwa to 1–2 dni robocze. Te dane wysłaliśmy też mailem.')}{graceUntil && <> {t('Do tego czasu zapisujemy dane z auta, najdłużej do {day}.', { day: trialDate(graceUntil) })}</>}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" className="ghost" onClick={cancel}>{t('Anuluj zamówienie')}</button>
    </div>
  );
}

function OrderForm({ sub, onStale, onOrdered }: { sub: Sub; onStale: () => void; onOrdered: () => void }) {
  const q = sub.quote;
  const [chosen, setMethod] = useState<Method>(sub.methods[0]);
  const method = sub.methods.includes(chosen) ? chosen : sub.methods[0];
  const [terms, setTerms] = useState(false);
  const [startNow, setStartNow] = useState(false);
  const fleet = q.netGrosz !== null;
  const [wantsInvoice, setCompany] = useState(false);
  const company = fleet || wantsInvoice;
  const [inv, setInv] = useState({ nip: '', name: '', address: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const legal = LEGAL[getLang()];
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const { url } = await api<{ url: string | null }>('/api/subscription/order', { method: 'POST',
        body: { amount: q.amountGrosz, method, acceptTerms: terms, startNow, invoice: company ? inv : null, lang: getLang() } });
      if (url) window.location.assign(url); else onOrdered();
    } catch (err) { setError((err as Error).message); setBusy(false); onStale(); }
  };
  const field = (key: keyof typeof inv, label: string) => (
    <label className="field"><span>{label}</span><input value={inv[key]} maxLength={300} onChange={(e) => setInv({ ...inv, [key]: e.target.value })} required /></label>
  );
  return (
    <form onSubmit={submit}>
      {sub.methods.length > 1 && (
        <div role="radiogroup" aria-label={t('Sposób płatności')}>
          {sub.methods.map((m) => (
            <label key={m} className="switch-row"><input type="radio" name="method" style={{ width: 20, height: 20, flex: 'none', accentColor: '#8E7BFF' }} checked={method === m} onChange={() => setMethod(m)} />
              {m === 'p24' ? t('Przelewy24: BLIK, karta albo szybki przelew') : t('Zwykły przelew na konto')}</label>
          ))}
        </div>
      )}
      {!fleet && <label className="switch-row"><input type="checkbox" checked={company} onChange={(e) => setCompany(e.target.checked)} />{t('Chcę fakturę na firmę')}</label>}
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
      <button type="submit" disabled={busy} style={{ marginTop: 10 }}>{busy ? (method === 'p24' ? t('Przechodzimy do płatności…') : t('Zapisujemy zamówienie…')) : t('Zamawiam z obowiązkiem zapłaty: {price}', { price: price(q.amountGrosz) })}</button>
      <p className="muted" style={{ fontSize: 13, margin: '10px 0 0' }}>{method === 'p24' ? t('Zapłacisz w serwisie Przelewy24: BLIKIEM, kartą albo przelewem.') : t('Zapłacisz zwykłym przelewem. Dane do przelewu pokażemy po zamówieniu i wyślemy mailem.')} {t('Płatność jest jednorazowa i nie odnawia się sama. Przypomnimy Ci mailem przed końcem okresu.')}</p>
    </form>
  );
}

/** Abonament: cena za auta na koncie, kupon, zamówienie miesiąca i historia płatności. */
export default function Subscription({ onChange }: { onChange: () => void }) {
  const [params] = useSearchParams();
  const { data: sub, reload, ...state } = useApi<Sub>(`/api/subscription?lang=${getLang()}`);
  const refresh = () => { reload(); onChange(); };
  const orderId = params.get('order');
  const q = sub?.quote;
  const c = q?.coupon;
  const discounted = !!q && q.amountGrosz < q.listGrosz;
  return (
    <>
      <div className="page-head"><h1>{t('Abonament')}</h1><Link to="/settings" className="muted">{t('← Ustawienia')}</Link></div>
      {orderId && <PaymentResult key={orderId} id={orderId} onPaid={refresh} />}
      {!sub && <Pending of={state}><SkelRows n={4} /></Pending>}
      {sub && q && (
        <>
          {sub.test && <p className="pill">{t('Tryb testowy: płatności są na niby')}</p>}
          <div className="card">
            {sub.status !== 'none' && <p style={{ marginTop: 0 }}><b>{sub.status === 'active' ? t('Dostęp opłacony do {day}', { day: trialDate(sub.paidUntil!) }) : t('Opłacony dostęp się skończył {day}', { day: trialDate(sub.paidUntil!) })}</b></p>}
            {q.cars === 0 ? <p style={{ margin: 0 }}>{t('Najpierw połącz konto Tesli i dodaj auto w Ustawieniach. Cena zależy od liczby aut.')}</p> : (
              <>
                <div className="between"><span>{t('Miesiąc dostępu, {cars}', { cars: carsText(q.cars) })}</span>
                  <span style={{ whiteSpace: 'nowrap' }}>{discounted && <s className="muted" style={{ marginRight: 8 }}>{price(q.listGrosz)}</s>}<b style={{ fontSize: 22 }}>{price(q.amountGrosz)}</b></span></div>
                <p className="muted" style={{ margin: '6px 0 0', fontSize: 13 }}>{q.netGrosz !== null && <>{t('{price} netto + 23% VAT.', { price: price(q.netGrosz) })} </>}{t('Cena brutto. Okres od {from} do {to}.', { from: trialDate(q.from), to: trialDate(q.to) })} {t('Auto dodane w trakcie miesiąca nie wymaga dopłaty.')}</p>
                {discounted && <p style={{ margin: '10px 0 0' }}>{t('Kupon {code}: {percent}% taniej do {day}, jeśli płacisz bez przerwy. Potem {price} za miesiąc.', { code: c!.code, percent: c!.percent!, day: trialDate(q.discountTo!), price: price(q.listGrosz) })}</p>}
                {c?.kind === 'free' && <p style={{ margin: '10px 0 0' }}>{t('Kupon {code}: dodaliśmy darmowe miesiące ({n}).', { code: c.code, n: c.months })}</p>}
              </>
            )}
          </div>

          {sub.pending && <><h2>{t('Zamówienie nr {id}', { id: sub.pending.id })}</h2><TransferCard pending={sub.pending} graceUntil={sub.graceUntil} onChange={refresh} /></>}

          {!c && !sub.pending && q.cars > 0 && <><h2>{t('Kupon')}</h2><div className="card"><CouponForm onDone={refresh} /></div></>}

          {q.cars > 0 && !sub.pending && (
            <>
              <h2>{t('Zamówienie')}</h2>
              <div className="card">
                {!sub.methods.length ? <p style={{ margin: 0 }}>{t('Płatności uruchomimy wkrótce. Napiszemy do Ciebie przed końcem okresu próbnego.')}</p>
                  : q.tooEarly ? <p style={{ margin: 0 }}>{t('Kolejny miesiąc jest już opłacony. Następny zamówisz bliżej końca okresu.')}</p>
                    : <OrderForm sub={sub} onStale={reload} onOrdered={refresh} />}
              </div>
            </>
          )}

          <h2>{t('Cennik')}</h2>
          <div className="card">
            {sub.tiers.map((x, i) => (
              <div key={x.from} className="between" style={{ padding: '6px 0', gap: 12 }}>
                <span style={{ flex: 'none' }}>{q.netGrosz !== null ? fleetTier(sub.tiers, i) : i === 0 ? t('Pierwsze auto') : sub.tiers[i + 1] ? t('Auta od {a}. do {b}.', { a: x.from, b: sub.tiers[i + 1].from - 1 }) : t('Każde auto od {a}.', { a: x.from })}</span>
                <span style={{ textAlign: 'right' }}>{q.netGrosz !== null ? t('{price} netto za auto miesięcznie', { price: price(x.grosz) }) : t('{price} za miesiąc', { price: price(x.grosz) })}</span>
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
