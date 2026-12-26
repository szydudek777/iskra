import { useEffect, useState } from 'react';
import { api } from '../api';
import { fmtDate, zl } from '../format';
import { useApi } from '../hooks';
import { t } from '../i18n';
import { trialDate } from '../trial';

interface Billing { open: boolean; configured: boolean; test: boolean; account: string }
interface Coupon { id: number; code: string; kind: 'percent' | 'free'; percent: number | null; months: number; validTo: string; maxUses: number; uses: number; active: boolean; expired: boolean; note: string | null }
interface Order { id: number; status: 'new' | 'cancelled' | 'paid' | 'refunded'; method: 'p24' | 'transfer'; createdAt: string; test: boolean; email: string; cars: number; listGrosz: number; amountGrosz: number; coupon: string | null;
  from: string | null; to: string | null; p24OrderId: number | null; paidAt: string | null; nip: string | null; company: string | null; address: string | null }

const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });

/** Panel administratora: włącznik sprzedaży, kupony i opłacone zamówienia. */
export default function AdminBilling() {
  const billing = useApi<Billing>('/api/admin/billing');
  const coupons = useApi<Coupon[]>('/api/admin/coupons');
  const orders = useApi<Order[]>('/api/admin/orders');
  const empty = { code: '', kind: 'percent', percent: '20', months: '3', validTo: inDays(60), maxUses: '100', note: '' };
  const [form, setForm] = useState(empty);
  const [account, setAccount] = useState('');
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try { await fn(); } catch (e) { setError((e as Error).message); return; }
    billing.reload(); coupons.reload(); orders.reload();
  };
  const b = billing.data;
  useEffect(() => { if (b) setAccount(b.account.replace(/^(..)|(....)/g, '$& ').trim()); }, [b?.account]);
  const toggle = () => {
    if (!b!.open && !confirm(t('Włączyć abonament? Klienci zobaczą cennik i kupony, a po uruchomieniu płatności także zamówienie.'))) return;
    run(() => api('/api/admin/billing', { method: 'PUT', body: { open: !b!.open } }));
  };
  const create = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api('/api/admin/coupons', { method: 'POST', body: { ...form, percent: form.kind === 'percent' ? Number(form.percent) : undefined, months: Number(form.months), maxUses: Number(form.maxUses) } });
      setForm(empty);
    });
  };
  const num = (key: 'percent' | 'months' | 'maxUses', label: string, min: number, max: number) => (
    <label className="field" style={{ width: 130 }}><span>{label}</span><input type="number" min={min} max={max} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} required /></label>
  );
  return (
    <>
      {error && <p className="error" role="alert">{error}</p>}
      <h2>{t('Sprzedaż')}</h2>
      {b && (
        <div className="card">
          <label className="switch-row"><input type="checkbox" checked={b.open} onChange={toggle} />{t('Klienci widzą abonament i kupony')}</label>
          <p className="muted" style={{ fontSize: 13 }}>{!b.configured ? t('Przelewy24 nie jest jeszcze ustawione na serwerze (P24_* w pliku .env).')
            : b.test ? t('Przelewy24 działa w trybie testowym. Płatność na niby zrobisz na swoim koncie administratora, klienci nie mogą jeszcze płacić przez Przelewy24.')
              : t('Przelewy24 przyjmuje prawdziwe płatności.')}</p>
          <form className="row" style={{ alignItems: 'flex-end' }} onSubmit={(e) => { e.preventDefault(); run(() => api('/api/admin/billing', { method: 'PUT', body: { account } })); }}>
            <label className="field" style={{ width: 340, maxWidth: '100%' }}><span>{t('Konto firmy do przelewów')}</span><input inputMode="numeric" value={account} maxLength={40} placeholder="00 0000 0000 0000 0000 0000 0000" onChange={(e) => setAccount(e.target.value)} /></label>
            <button type="submit" className="ghost">{t('Zapisz')}</button>
          </form>
          <p className="muted" style={{ fontSize: 13 }}>{b.account ? t('Klienci mogą płacić przelewem na to konto. Puste pole wyłącza przelewy.') : t('Bez numeru konta klienci nie mogą płacić przelewem.')}</p>
        </div>
      )}

      <h2>{t('Kupony')}</h2>
      <div className="card">
        <form className="row" style={{ alignItems: 'flex-end' }} onSubmit={create}>
          <label className="field" style={{ width: 170 }}><span>{t('Kod')}</span><input value={form.code} maxLength={30} autoCapitalize="characters" onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} required /></label>
          <label className="field"><span>{t('Rodzaj')}</span>
            <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}><option value="percent">{t('Rabat procentowy')}</option><option value="free">{t('Darmowe miesiące')}</option></select></label>
          {form.kind === 'percent' && num('percent', t('Rabat (%)'), 1, 90)}
          {num('months', t('Ile miesięcy'), 1, 12)}
          <label className="field" style={{ width: 170 }}><span>{t('Ważny do')}</span><input type="date" value={form.validTo} onChange={(e) => setForm({ ...form, validTo: e.target.value })} required /></label>
          {num('maxUses', t('Limit użyć'), 1, 100000)}
          <label className="field" style={{ width: 200 }}><span>{t('Notatka (dla Ciebie)')}</span><input value={form.note} maxLength={100} onChange={(e) => setForm({ ...form, note: e.target.value })} /></label>
          <button type="submit">{t('Dodaj kupon')}</button>
        </form>
        <p className="muted" style={{ fontSize: 13 }}>{t('Jedno konto może użyć jednego kuponu. Rabat obejmuje tyle opłaconych miesięcy, ile wpiszesz. Darmowe miesiące działają od razu, bez płatności, i raz na auto.')}</p>
        {!!coupons.data?.length && (
          <table className="cards"><thead><tr><th>{t('Kod')}</th><th>{t('Co daje')}</th><th>{t('Ważny do')}</th><th>{t('Użycia')}</th><th /></tr></thead><tbody>
            {coupons.data.map((c) => (
              <tr key={c.id}>
                <td className="title"><div>{c.code}</div>{c.note && <div className="muted" style={{ fontSize: 13 }}>{c.note}</div>}</td>
                <td data-label={t('Co daje')}>{c.kind === 'percent' ? t('{p}% taniej, miesiące: {n}', { p: c.percent!, n: c.months }) : t('darmowe miesiące: {n}', { n: c.months })}</td>
                <td data-label={t('Ważny do')}>{trialDate(c.validTo)}{c.expired && <span className="error"> ({t('wygasł')})</span>}</td>
                <td data-label={t('Użycia')}>{c.uses} / {c.maxUses}</td>
                <td><div className="admin-actions"><button className="ghost" onClick={() => run(() => api(`/api/admin/coupons/${c.id}`, { method: 'PATCH', body: { active: !c.active } }))}>{c.active ? t('Wyłącz') : t('Włącz')}</button></div></td>
              </tr>
            ))}
          </tbody></table>
        )}
      </div>

      <h2>{t('Zamówienia')}</h2>
      <div className="card">
        {!orders.data?.length ? <p className="muted" style={{ margin: 0 }}>{t('Nie ma jeszcze zamówień.')}</p> : (
          <table className="cards"><thead><tr><th>{t('Zamówienie')}</th><th>{t('Klient')}</th><th>{t('Okres')}</th><th>{t('Kwota')}</th><th>{t('Faktura')}</th><th /></tr></thead><tbody>
            {orders.data.map((o) => (
              <tr key={o.id}>
                <td className="title"><div>{t('Nr {id}', { id: o.id })}{o.test && <span className="pill" style={{ marginLeft: 8, padding: '2px 8px' }}>{t('testowe')}</span>}</div>
                  <div className="muted" style={{ fontSize: 13 }}>{fmtDate(o.paidAt ?? o.createdAt)} · {o.method === 'transfer' ? t('przelew') : `P24 ${o.p24OrderId ?? ''}`}</div></td>
                <td data-label={t('Klient')} style={{ overflowWrap: 'anywhere' }}>{o.email}</td>
                <td data-label={t('Okres')}>{o.from && o.to ? `${trialDate(o.from)} – ${trialDate(o.to)}` : '—'}</td>
                <td data-label={t('Kwota')}><b>{zl(o.amountGrosz / 100)}</b>{o.coupon && <span className="muted"> {o.coupon}</span>}</td>
                <td data-label={t('Faktura')} style={{ whiteSpace: 'normal' }}>{o.nip ? <span style={{ fontSize: 13 }}>{o.company}<br />{o.address}<br />{t('NIP')} {o.nip}</span> : <span className="muted">{t('osoba prywatna')}</span>}</td>
                <td>{o.status === 'new' || o.status === 'cancelled' ? (
                  <div className="admin-actions">
                    <span className={o.status === 'new' ? 'pill' : 'muted'} style={{ fontSize: 13 }}>{o.status === 'new' ? t('czeka na przelew') : t('anulowane')}</span>
                    <button className={o.status === 'new' ? '' : 'ghost'} onClick={() => {
                      if (confirm(t('Czy {amount} od {email} jest już na koncie firmy? Włączymy opłacony miesiąc i wyślemy potwierdzenie.', { amount: zl(o.amountGrosz / 100), email: o.email }))) run(() => api(`/api/admin/orders/${o.id}/paid`, { method: 'POST' }));
                    }}>{t('Oznacz jako opłacone')}</button>
                  </div>) : o.status === 'refunded' ? <span className="muted">{t('zwrócone')}</span> : (
                  <div className="admin-actions"><button className="ghost" onClick={() => {
                    if (confirm(t('Oznaczyć jako zwrócone? Pieniądze zwracasz osobno, w panelu Przelewy24 albo przelewem. Tu skrócimy dostęp klienta o ten okres.'))) run(() => api(`/api/admin/orders/${o.id}/refunded`, { method: 'POST' }));
                  }}>{t('Oznacz zwrot')}</button></div>)}</td>
              </tr>
            ))}
          </tbody></table>
        )}
      </div>
    </>
  );
}
