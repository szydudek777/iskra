import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useApi } from '../hooks';
import { fmt, fmtDate, zl } from '../format';
import ApiUsage from '../components/ApiUsage';
import { getLang, LANGS, t, type Lang } from '../i18n';

interface AdminUser {
  id: number; email: string; name: string | null; is_admin: boolean; disabled: boolean; must_change_password: boolean; totp_enabled: boolean;
  created_at: string; last_login_at: string | null; tesla_connected: boolean;
  /** Zapytania do Fleet API: od początku liczenia i z ostatnich 30 dni */
  api_calls: number; api_calls_month: number;
  /** Szacowany koszt Fleet API w bieżącym miesiącu, w złotych */
  api_cost_month_pln: number;
  vehicles: { vin: string; name: string | null; online: boolean | null; updated_at: string | null }[];
}

const TABS = [
  { path: '/admin', label: 'Konta' },
  { path: '/admin/api', label: 'Zapytania do Tesli' },
];

/** Panel administratora w dwóch zakładkach: konta użytkowników oraz statystyki i koszty zapytań do Tesli. */
export default function Admin({ myId }: { myId: number }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const tab = pathname.startsWith('/admin/api') ? '/admin/api' : '/admin';
  return (
    <>
      <h1>{t('Użytkownicy')}</h1>
      <div className="seg" role="tablist" style={{ marginBottom: 6 }}>
        {TABS.map((x) => (
          <button key={x.path} type="button" role="tab" aria-selected={tab === x.path} className={tab === x.path ? 'on' : ''}
            onClick={() => navigate(x.path)}>{t(x.label)}</button>
        ))}
      </div>
      {tab === '/admin/api' ? <ApiUsage /> : <Accounts myId={myId} />}
    </>
  );
}

/** Konta: zakładanie, reset hasła, blokada i usuwanie. */
function Accounts({ myId }: { myId: number }) {
  const { data: users, reload, error } = useApi<AdminUser[]>('/api/admin/users');
  const { data: mailCfg } = useApi<{ configured: boolean }>('/api/admin/mail');
  const [form, setForm] = useState({ email: '', name: '' });
  const [sendMail, setSendMail] = useState(true);
  const [mailLang, setMailLang] = useState<Lang>(getLang());
  const [busy, setBusy] = useState(false);
  const [secret, setSecret] = useState<{ email: string; password: string; isNew: boolean; mail?: 'sent' | 'failed' | 'off' } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setMsg(null);
    try { await fn(); reload(); } catch (e) { setMsg((e as Error).message); }
  };

  const create = (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    run(async () => {
      const r = await api<{ user: AdminUser; password: string; mail: 'sent' | 'failed' | 'off' }>('/api/admin/users',
        { method: 'POST', body: { ...form, sendMail: !!mailCfg?.configured && sendMail, mailLang } });
      setSecret({ email: r.user.email, password: r.password, isNew: true, mail: r.mail });
      setForm({ email: '', name: '' });
    }).finally(() => setBusy(false));
  };
  const reset = (u: AdminUser) => {
    if (!confirm(t('Ustawić nowe hasło startowe dla {email}? Zostanie wylogowany ze wszystkich urządzeń.', { email: u.email }))) return;
    run(async () => {
      const r = await api<{ password: string }>(`/api/admin/users/${u.id}/reset-password`, { method: 'POST' });
      setSecret({ email: u.email, password: r.password, isNew: false });
    });
  };
  const off2fa = (u: AdminUser) => {
    if (!confirm(t('Wyłączyć weryfikację dwuetapową dla {email}? Zrób to, gdy użytkownik zgubił telefon i kody zapasowe. Potem zaloguje się samym hasłem i może ją włączyć ponownie.', { email: u.email }))) return;
    run(async () => { await api(`/api/admin/users/${u.id}/disable-2fa`, { method: 'POST' }); });
  };
  const toggle = (u: AdminUser) => run(async () => { await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: { disabled: !u.disabled } }); });
  const remove = (u: AdminUser) => {
    const cars = u.vehicles.length ? ' ' + t('Razem z kontem znikną jego auta ({n}) i cała ich historia.', { n: u.vehicles.length }) : '';
    if (!confirm(`${t('Usunąć konto {email}?', { email: u.email })}${cars} ${t('Tego nie da się cofnąć.')}`)) return;
    run(async () => { await api(`/api/admin/users/${u.id}`, { method: 'DELETE' }); });
  };

  const link = `${location.origin}/`;
  const shareText = secret ? `Mileva: ${link}\nLogin: ${secret.email}\n${t('Hasło startowe')}: ${secret.password}\n${t('Po zalogowaniu ustawisz własne hasło, a w Ustawieniach połączysz konto Tesli.')}` : '';

  return (
    <>
      {error && <p className="error">{error}</p>}
      {msg && <p className="error">{msg}</p>}

      {secret && (
        <div className="card" style={{ marginBottom: 18 }}>
          <h3 style={{ marginTop: 0 }}>{secret.isNew ? t('Konto założone') : t('Nowe hasło startowe')}</h3>
          {secret.mail === 'sent' && <p>{t('Mail z danymi do pierwszego logowania wysłany na {email}.', { email: secret.email })}</p>}
          {secret.mail === 'failed' && <p className="error">{t('Konto działa, ale maila nie udało się wysłać. Przekaż dane samodzielnie.')}</p>}
          <p className="muted" style={{ fontSize: 13 }}>{secret.mail === 'sent' ? t('Hasło widać tylko teraz, na wypadek gdyby mail nie dotarł. Po pierwszym logowaniu użytkownik ustawi własne.') : t('Przekaż te dane użytkownikowi. Hasło widać tylko teraz; po pierwszym logowaniu użytkownik ustawi własne.')}</p>
          <div className="row"><span className="muted">{t('Login:')}</span><span className="secret">{secret.email}</span></div>
          <div className="row" style={{ marginTop: 8 }}><span className="muted">{t('Hasło:')}</span><span className="secret">{secret.password}</span></div>
          <div className="row" style={{ marginTop: 12 }}>
            <button onClick={() => navigator.clipboard?.writeText(shareText).then(() => setMsg(null))}>{t('Kopiuj wiadomość dla użytkownika')}</button>
            <button className="ghost" onClick={() => setSecret(null)}>{t('Gotowe')}</button>
          </div>
        </div>
      )}

      <h2>{t('Nowe konto')}</h2>
      <div className="card">
        <form className="row" onSubmit={create}>
          <input style={{ maxWidth: 260 }} type="email" placeholder={t('E-mail')} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          <input style={{ maxWidth: 200 }} placeholder={t('Imię (opcjonalnie)')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <button type="submit" disabled={busy}>{t('Załóż konto')}</button>
        </form>
        {mailCfg?.configured && (
          <div className="row" style={{ marginTop: 12 }}>
            <label className="switch-row"><input type="checkbox" checked={sendMail} onChange={(e) => setSendMail(e.target.checked)} />{t('Wyślij użytkownikowi mail z danymi do pierwszego logowania')}</label>
            {sendMail && (
              <select aria-label={t('Język maila')} value={mailLang} onChange={(e) => setMailLang(e.target.value as Lang)}>
                {LANGS.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
              </select>
            )}
          </div>
        )}
        {mailCfg && !mailCfg.configured && <p className="muted" style={{ fontSize: 13 }}>{t('Mail powitalny jest wyłączony: na serwerze nie ma ustawionej poczty (SMTP).')}</p>}
        <p className="muted" style={{ fontSize: 13 }}>{t('Aplikacja wygeneruje hasło startowe. Użytkownik sam połączy swoje konto Tesli i doda auta; widzi wyłącznie swoje auta. Koszty Fleet API za jego auta idą na Twoje konto deweloperskie Tesli.')}</p>
      </div>

      <h2>{t('Konta')}</h2>
      <div className="card">
        <table className="cards"><thead><tr><th>{t('Użytkownik')}</th><th>Tesla</th><th>{t('Auta')}</th><th>{t('Zapytania API')}</th><th>{t('Koszt w tym miesiącu')}</th><th>{t('Ostatnie logowanie')}</th><th /></tr></thead><tbody>
          {users?.map((u) => (
            <tr key={u.id}>
              <td className="title">
                <div>{u.name ?? u.email}{u.is_admin && <span className="pill on" style={{ marginLeft: 8, padding: '2px 8px' }}>{t('admin')}</span>}{u.totp_enabled && <span className="pill on" style={{ marginLeft: 8, padding: '2px 8px' }} title={t('Weryfikacja dwuetapowa włączona')}>{t('2FA')}</span>}</div>
                {u.name && <div className="muted" style={{ fontSize: 13 }}>{u.email}</div>}
                {u.disabled && <div className="error" style={{ fontSize: 13 }}>{t('zablokowane')}</div>}
                {!u.disabled && u.must_change_password && <div className="muted" style={{ fontSize: 13 }}>{t('czeka na pierwsze logowanie')}</div>}
              </td>
              <td data-label="Tesla"><span className={`pill ${u.tesla_connected ? 'on' : 'off'}`} style={{ padding: '2px 8px' }}>{u.tesla_connected ? t('połączona') : t('brak')}</span></td>
              <td data-label={t('Auta')}>{u.vehicles.length ? u.vehicles.map((v) => (
                <div key={v.vin} style={{ fontSize: 13 }}>{v.name ?? v.vin} <span className={v.online ? 'pill on' : 'muted'} style={v.online ? { padding: '0 6px' } : undefined}>{v.online ? 'online' : v.updated_at ? t('dane {d}', { d: fmtDate(v.updated_at) }) : t('brak danych')}</span></div>
              )) : <span className="muted">—</span>}</td>
              <td data-label={t('Zapytania API')} title={t('Zapytania do Fleet API Tesli wygenerowane przez tego użytkownika')}>
                <b>{fmt(u.api_calls)}</b>
                <div className="muted" style={{ fontSize: 13 }}>{t('w tym miesiącu:')}{' '}{fmt(u.api_calls_month)}</div>
              </td>
              <td data-label={t('Koszt w tym miesiącu')} title={t('Szacowany koszt Fleet API (zapytania i telemetria) od początku bieżącego miesiąca')}>
                <b>{zl(u.api_cost_month_pln)}</b>
              </td>
              <td data-label={t('Logowanie')} className="muted">{u.last_login_at ? fmtDate(u.last_login_at) : t('nigdy')}</td>
              <td>{u.id !== myId && (
                <div className="admin-actions">
                  <button className="ghost" onClick={() => reset(u)}>{t('Nowe hasło')}</button>
                  {u.totp_enabled && <button className="ghost" onClick={() => off2fa(u)}>{t('Wyłącz 2FA')}</button>}
                  <button className="ghost" onClick={() => toggle(u)}>{u.disabled ? t('Odblokuj') : t('Zablokuj')}</button>
                  <button className="ghost" onClick={() => remove(u)}>{t('Usuń')}</button>
                </div>
              )}</td>
            </tr>
          ))}
        </tbody></table>
      </div>
    </>
  );
}
