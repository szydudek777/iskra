import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useApi } from '../hooks';
import { fmt, fmtDate, zl } from '../format';
import ApiUsage from '../components/ApiUsage';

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
      <h1>Użytkownicy</h1>
      <div className="seg" role="tablist" style={{ marginBottom: 6 }}>
        {TABS.map((t) => (
          <button key={t.path} type="button" role="tab" aria-selected={tab === t.path} className={tab === t.path ? 'on' : ''}
            onClick={() => navigate(t.path)}>{t.label}</button>
        ))}
      </div>
      {tab === '/admin/api' ? <ApiUsage /> : <Accounts myId={myId} />}
    </>
  );
}

/** Konta: zakładanie, reset hasła, blokada i usuwanie. */
function Accounts({ myId }: { myId: number }) {
  const { data: users, reload, error } = useApi<AdminUser[]>('/api/admin/users');
  const [form, setForm] = useState({ email: '', name: '' });
  const [secret, setSecret] = useState<{ email: string; password: string; isNew: boolean } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setMsg(null);
    try { await fn(); reload(); } catch (e) { setMsg((e as Error).message); }
  };

  const create = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const r = await api<{ user: AdminUser; password: string }>('/api/admin/users', { method: 'POST', body: form });
      setSecret({ email: r.user.email, password: r.password, isNew: true });
      setForm({ email: '', name: '' });
    });
  };
  const reset = (u: AdminUser) => {
    if (!confirm(`Ustawić nowe hasło startowe dla ${u.email}? Zostanie wylogowany ze wszystkich urządzeń.`)) return;
    run(async () => {
      const r = await api<{ password: string }>(`/api/admin/users/${u.id}/reset-password`, { method: 'POST' });
      setSecret({ email: u.email, password: r.password, isNew: false });
    });
  };
  const off2fa = (u: AdminUser) => {
    if (!confirm(`Wyłączyć weryfikację dwuetapową dla ${u.email}? Zrób to, gdy użytkownik zgubił telefon i kody zapasowe. Potem zaloguje się samym hasłem i może ją włączyć ponownie.`)) return;
    run(async () => { await api(`/api/admin/users/${u.id}/disable-2fa`, { method: 'POST' }); });
  };
  const toggle = (u: AdminUser) => run(async () => { await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: { disabled: !u.disabled } }); });
  const remove = (u: AdminUser) => {
    const cars = u.vehicles.length ? ` Razem z kontem znikną jego auta (${u.vehicles.length}) i cała ich historia.` : '';
    if (!confirm(`Usunąć konto ${u.email}?${cars} Tego nie da się cofnąć.`)) return;
    run(async () => { await api(`/api/admin/users/${u.id}`, { method: 'DELETE' }); });
  };

  const link = `${location.origin}/`;
  const shareText = secret ? `EVoke: ${link}\nLogin: ${secret.email}\nHasło startowe: ${secret.password}\nPo zalogowaniu ustawisz własne hasło, a w Ustawieniach połączysz konto Tesli.` : '';

  return (
    <>
      {error && <p className="error">{error}</p>}
      {msg && <p className="error">{msg}</p>}

      {secret && (
        <div className="card" style={{ marginBottom: 18 }}>
          <h3 style={{ marginTop: 0 }}>{secret.isNew ? 'Konto założone' : 'Nowe hasło startowe'}</h3>
          <p className="muted" style={{ fontSize: 13 }}>Przekaż te dane użytkownikowi. Hasło widać tylko teraz; po pierwszym logowaniu użytkownik ustawi własne.</p>
          <div className="row"><span className="muted">Login:</span><span className="secret">{secret.email}</span></div>
          <div className="row" style={{ marginTop: 8 }}><span className="muted">Hasło:</span><span className="secret">{secret.password}</span></div>
          <div className="row" style={{ marginTop: 12 }}>
            <button onClick={() => navigator.clipboard?.writeText(shareText).then(() => setMsg(null))}>Kopiuj wiadomość dla użytkownika</button>
            <button className="ghost" onClick={() => setSecret(null)}>Gotowe</button>
          </div>
        </div>
      )}

      <h2>Nowe konto</h2>
      <div className="card">
        <form className="row" onSubmit={create}>
          <input style={{ maxWidth: 260 }} type="email" placeholder="E-mail" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          <input style={{ maxWidth: 200 }} placeholder="Imię (opcjonalnie)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <button type="submit">Załóż konto</button>
        </form>
        <p className="muted" style={{ fontSize: 13 }}>
          Aplikacja wygeneruje hasło startowe. Użytkownik sam połączy swoje konto Tesli i doda auta; widzi wyłącznie swoje auta.
          Koszty Fleet API za jego auta idą na Twoje konto deweloperskie Tesli.
        </p>
      </div>

      <h2>Konta</h2>
      <div className="card">
        <table className="cards"><thead><tr><th>Użytkownik</th><th>Tesla</th><th>Auta</th><th>Zapytania API</th><th>Koszt w tym miesiącu</th><th>Ostatnie logowanie</th><th /></tr></thead><tbody>
          {users?.map((u) => (
            <tr key={u.id}>
              <td className="title">
                <div>{u.name ?? u.email}{u.is_admin && <span className="pill on" style={{ marginLeft: 8, padding: '2px 8px' }}>admin</span>}{u.totp_enabled && <span className="pill on" style={{ marginLeft: 8, padding: '2px 8px' }} title="Weryfikacja dwuetapowa włączona">2FA</span>}</div>
                {u.name && <div className="muted" style={{ fontSize: 13 }}>{u.email}</div>}
                {u.disabled && <div className="error" style={{ fontSize: 13 }}>zablokowane</div>}
                {!u.disabled && u.must_change_password && <div className="muted" style={{ fontSize: 13 }}>czeka na pierwsze logowanie</div>}
              </td>
              <td data-label="Tesla"><span className={`pill ${u.tesla_connected ? 'on' : 'off'}`} style={{ padding: '2px 8px' }}>{u.tesla_connected ? 'połączona' : 'brak'}</span></td>
              <td data-label="Auta">{u.vehicles.length ? u.vehicles.map((v) => (
                <div key={v.vin} style={{ fontSize: 13 }}>{v.name ?? v.vin} <span className={v.online ? 'pill on' : 'muted'} style={v.online ? { padding: '0 6px' } : undefined}>{v.online ? 'online' : v.updated_at ? `dane ${fmtDate(v.updated_at)}` : 'brak danych'}</span></div>
              )) : <span className="muted">—</span>}</td>
              <td data-label="Zapytania API" title="Zapytania do Fleet API Tesli wygenerowane przez tego użytkownika">
                <b>{fmt(u.api_calls)}</b>
                <div className="muted" style={{ fontSize: 13 }}>w tym miesiącu: {fmt(u.api_calls_month)}</div>
              </td>
              <td data-label="Koszt w tym miesiącu" title="Szacowany koszt Fleet API (zapytania i telemetria) od początku bieżącego miesiąca">
                <b>{zl(u.api_cost_month_pln)}</b>
              </td>
              <td data-label="Logowanie" className="muted">{u.last_login_at ? fmtDate(u.last_login_at) : 'nigdy'}</td>
              <td>{u.id !== myId && (
                <div className="admin-actions">
                  <button className="ghost" onClick={() => reset(u)}>Nowe hasło</button>
                  {u.totp_enabled && <button className="ghost" onClick={() => off2fa(u)}>Wyłącz 2FA</button>}
                  <button className="ghost" onClick={() => toggle(u)}>{u.disabled ? 'Odblokuj' : 'Zablokuj'}</button>
                  <button className="ghost" onClick={() => remove(u)}>Usuń</button>
                </div>
              )}</td>
            </tr>
          ))}
        </tbody></table>
      </div>
    </>
  );
}
