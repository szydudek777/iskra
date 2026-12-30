import { useEffect, useState } from 'react';
import { realVin } from '../vehicle';
import { useLocation, useNavigate } from 'react-router-dom';
import AccountUse from '../components/AccountUse';
import ConfirmDialog from '../components/ConfirmDialog';
import { roleLabel } from '../components/FleetTeam';
import { api } from '../api';
import { Pending, SkelRows } from '../components/Loading';
import { useApi } from '../hooks';
import { fmt, fmtDate, zl } from '../format';
import AdminBilling from '../components/AdminBilling';
import ApiUsage from '../components/ApiUsage';
import TeslaBill, { type MonthBill } from '../components/TeslaBill';
import { getLang, plural, t } from '../i18n';
import { trialDate } from '../trial';

interface AdminUser {
  id: number; email: string; name: string | null; is_admin: boolean; disabled: boolean; must_change_password: boolean; totp_enabled: boolean;
  created_at: string; last_login_at: string | null; tesla_connected: boolean;
  /** Zapytania do Fleet API: od początku liczenia i z ostatnich 30 dni */
  api_calls: number; api_calls_month: number;
  /** Szacowany koszt Fleet API w bieżącym miesiącu, w złotych */
  api_cost_month_pln: number;
  vehicles: { vin: string; name: string | null; online: boolean | null; updated_at: string | null; sold_at: string | null; missing_since: string | null }[];
  /** Okres próbny: dni do końca (ujemne po końcu, null = nie ruszył); paused = nowe dane się nie zapisują */
  /** Abonament: ostatni opłacony dzień */
  paid_until: string | null; paid_active: boolean;
  /** Wersja dla firm: panel floty */
  /** Połączenie z firmowym kontem Tesli; failed_at = Tesla przestała przyjmować kod zgody */
  tesla_business: boolean; tesla_business_failed_at: string | null;
  fleet: boolean; fleet_role: 'manager' | 'viewer' | null; /** Firma, której auta ogląda ta osoba */ fleet_company: string | null;
  trial_exempt: boolean; trial_last_day: string | null; trial_days_left: number | null; paused: boolean; pause_pending: boolean;
}

const TABS = [
  { path: '/admin', label: 'Konta' },
  { path: '/admin/billing', label: 'Abonament' },
  { path: '/admin/api', label: 'Zapytania do Tesli' },
];

/** Panel administratora w dwóch zakładkach: konta użytkowników oraz statystyki i koszty zapytań do Tesli. */
export default function Admin({ myId }: { myId: number }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const tab = ['/admin/api', '/admin/billing'].find((x) => pathname.startsWith(x)) ?? '/admin';
  return (
    <>
      <h1>{t('Użytkownicy')}</h1>
      <div className="seg" role="tablist" style={{ marginBottom: 6 }}>
        {TABS.map((x) => (
          <button key={x.path} type="button" role="tab" aria-selected={tab === x.path} className={tab === x.path ? 'on' : ''}
            onClick={() => navigate(x.path)}>{t(x.label)}</button>
        ))}
      </div>
      {tab === '/admin/api' ? <ApiUsage /> : tab === '/admin/billing' ? <AdminBilling /> : <Accounts myId={myId} />}
    </>
  );
}

interface SignupState { open: boolean; dailyLimit: number; mailConfigured: boolean; recent: number }

/** Samodzielna rejestracja: włącznik i dzienny limit nowych kont. */
function SignupCard() {
  const { data, reload } = useApi<SignupState>('/api/admin/signup');
  const [limit, setLimit] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (data) setLimit(String(data.dailyLimit)); }, [data?.dailyLimit]);
  if (!data) return null;
  const save = async (open: boolean, dailyLimit: number) => {
    setError(null);
    try { await api('/api/admin/signup', { method: 'PUT', body: { open, dailyLimit } }); } catch (e) { setError((e as Error).message); }
    reload();
  };
  const toggle = () => {
    if (!data.open && !confirm(t('Otworzyć rejestrację? Od teraz każdy będzie mógł założyć konto, a koszty Fleet API za nowe auta idą na Twoje konto.'))) return;
    save(!data.open, data.dailyLimit);
  };
  return (
    <>
      <h2>{t('Rejestracja')}</h2>
      <div className="card">
        <label className="switch-row">
          <input type="checkbox" checked={data.open} disabled={!data.open && !data.mailConfigured} onChange={toggle} />
          {t('Klienci mogą sami zakładać konta')}
        </label>
        <form className="row" onSubmit={(e) => { e.preventDefault(); save(data.open, Number(limit)); }}>
          <label className="row" style={{ gap: 10 }}>{t('Najwięcej nowych kont na dobę')}
            <input type="number" min={1} max={1000} style={{ width: 90 }} value={limit} onChange={(e) => setLimit(e.target.value)} required />
          </label>
          {limit !== String(data.dailyLimit) && <button type="submit">{t('Zapisz')}</button>}
          <span className="muted" style={{ fontSize: 13 }}>{t('W ostatnich 24 godzinach: {n}', { n: data.recent })}</span>
        </form>
        {error && <p className="error">{error}</p>}
        <p className="muted" style={{ fontSize: 13 }}>{data.mailConfigured
          ? t('Klient podaje e-mail, dostaje link i sam ustawia hasło. Adres formularza: {url}', { url: `${location.origin}/signup` })
          : t('Na serwerze nie ma ustawionej poczty (SMTP). Bez niej rejestracja i „Nie pamiętam hasła” są wyłączone.')}</p>
      </div>
    </>
  );
}

/** Okres próbny: co dzieje się z kontem po 14 dniach. */
function TrialCard({ onChange }: { onChange: () => void }) {
  const { data, reload } = useApi<{ afterEnd: 'pause' | 'free' }>('/api/admin/trial');
  const [error, setError] = useState<string | null>(null);
  if (!data) return null;
  const toggle = async () => {
    const pause = data.afterEnd === 'pause';
    if (!confirm(pause ? t('Wznowić zbieranie danych na wszystkich kontach po okresie próbnym? Koszty Fleet API idą na Twoje konto.')
      : t('Wstrzymać zbieranie danych na wszystkich kontach po okresie próbnym?'))) return;
    setError(null);
    try { await api('/api/admin/trial', { method: 'PUT', body: { afterEnd: pause ? 'free' : 'pause' } }); } catch (e) { setError((e as Error).message); }
    reload(); onChange();
  };
  return (
    <>
      <h2>{t('Okres próbny')}</h2>
      <div className="card">
        <label className="switch-row">
          <input type="checkbox" checked={data.afterEnd === 'pause'} onChange={toggle} />
          {t('Po 14 dniach przestań zbierać nowe dane')}
        </label>
        {error && <p className="error">{error}</p>}
        <p className="muted" style={{ fontSize: 13 }}>{t('Klient nadal się loguje i widzi swoją historię. Okres liczy się od pierwszego połączenia konta Tesli. Przypomnienia idą mailem 3 dni i 1 dzień przed końcem. Konta sprzed wersji 0.53.0 i administratorzy nie mają limitu.')}</p>
      </div>
    </>
  );
}

/** Okres próbny konta w tabeli administratora. */
function trialLabel(u: AdminUser): string {
  if (u.trial_exempt) return t('bez limitu');
  if (u.paid_active) return t('opłacone do {day}', { day: trialDate(u.paid_until!) });
  if (u.trial_days_left === null || !u.trial_last_day) return t('próbny: czeka na połączenie Tesli');
  if (u.trial_days_left < 0) return u.paused ? t('próbny zakończony {day}, dane wstrzymane', { day: trialDate(u.trial_last_day) }) : t('próbny zakończony {day}', { day: trialDate(u.trial_last_day) });
  return t('próbny do {day}', { day: trialDate(u.trial_last_day) });
}

/** Podłączenie auta firmy: kod zgody z Tesla for Business zamiast logowania klienta do Tesli. */
function BusinessTesla({ user, onClose, onDone }: { user: AdminUser; onClose: () => void; onDone: () => void }) {
  const [code, setCode] = useState('');
  return (
    <ConfirmDialog title={t('Tesla firmowa: {name}', { name: user.name ?? user.email })} confirm={t('Połącz')} onClose={onClose}
      onConfirm={async () => {
        const r = await api<{ cars: number | null; taken: number }>(`/api/admin/users/${user.id}/tesla-business`, { method: 'POST', body: { code } });
        onDone();
        if (r.taken) alert(t('Połączono. Aut na koncie: {n}. Zajęte przez inne konta w Milevie: {m}.', { n: r.cars ?? 0, m: r.taken }));
      }}>
      <ol style={{ paddingLeft: 20, margin: 0 }}>
        <li>{t('Zaloguj się do Tesla for Business jako administrator deweloperski i otwórz Account → Consent Management.')}</li>
        <li>{t('Wybierz „Request Consent”, aplikację Milevy i e-mail administratora w firmie klienta.')}</li>
        <li>{t('Gdy firma zatwierdzi zgodę, skopiuj stamtąd kod i wklej go tutaj.')}</li>
      </ol>
      <label className="field" style={{ marginTop: 14 }}><span>{t('Kod zgody')}</span>
        <input value={code} autoComplete="off" spellCheck={false} onChange={(e) => setCode(e.target.value)} />
      </label>
      {user.tesla_connected && <p className="muted" style={{ fontSize: 13 }}>{t('Zastąpi obecne połączenie z Teslą na tym koncie.')}</p>}
    </ConfirmDialog>
  );
}

/** Hasło startowe widoczne raz, po założeniu konta albo resecie. canMail = można wysłać mail powitalny */
interface Secret { id: number; email: string; password: string; canMail: boolean; isNew: boolean }

/** Mail do nowego użytkownika: login i link, którym sam ustawi hasło. */
function WelcomeMail({ user }: { user: Secret }) {
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    setState('busy'); setError(null);
    try {
      await api(`/api/admin/users/${user.id}/welcome-mail`, { method: 'POST', body: { lang: getLang() } });
      setState('sent');
    } catch (e) { setError((e as Error).message); setState('idle'); }
  };
  return (
    <>
      <p className={error ? 'error' : 'muted'} role="status" style={{ fontSize: 13, margin: 0, flexBasis: '100%' }}>
        {error ?? (state === 'sent' ? t('Mail wysłany na {email}. Link do ustawienia hasła działa 7 dni.', { email: user.email })
          : t('W mailu jest login i link, którym użytkownik sam ustawi hasło. Hasła startowego nie wysyłamy.'))}
      </p>
      <button className={state === 'sent' ? 'ghost' : undefined} onClick={send} disabled={state !== 'idle'}>{state === 'busy' ? t('Wysyłanie…') : state === 'sent' ? t('Wysłano') : t('Wyślij mail do użytkownika')}</button>
    </>
  );
}

/** Konta: zakładanie, reset hasła, blokada i usuwanie. */
function Accounts({ myId }: { myId: number }) {
  const { data: users, reload, ...state } = useApi<AdminUser[]>('/api/admin/users');
  const { data: month } = useApi<{ days: number; elapsed: number }>('/api/admin/month-days');
  const { data: bill } = useApi<MonthBill>('/api/admin/month-bill');
  const monthDays = month && `${month.days} ${plural(month.days, ['dzień', 'dni', 'dni'], ['day', 'days'])}`;
  const [form, setForm] = useState({ email: '', name: '', fleet: false });
  const [secret, setSecret] = useState<Secret | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [business, setBusiness] = useState<AdminUser | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setMsg(null);
    try { await fn(); reload(); } catch (e) { setMsg((e as Error).message); }
  };

  const create = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const r = await api<{ user: AdminUser; password: string; canMail: boolean }>('/api/admin/users', { method: 'POST', body: form });
      setSecret({ id: r.user.id, email: r.user.email, password: r.password, canMail: r.canMail, isNew: true });
      setForm({ email: '', name: '', fleet: false });
    });
  };
  const reset = (u: AdminUser) => {
    if (!confirm(t('Ustawić nowe hasło startowe dla {email}? Zostanie wylogowany ze wszystkich urządzeń.', { email: u.email }))) return;
    run(async () => {
      const r = await api<{ password: string; canMail: boolean }>(`/api/admin/users/${u.id}/reset-password`, { method: 'POST' });
      setSecret({ id: u.id, email: u.email, password: r.password, canMail: r.canMail, isNew: false });
    });
  };
  const off2fa = (u: AdminUser) => {
    if (!confirm(t('Wyłączyć weryfikację dwuetapową dla {email}? Zrób to, gdy użytkownik zgubił telefon i kody zapasowe. Potem zaloguje się samym hasłem i może ją włączyć ponownie.', { email: u.email }))) return;
    run(async () => { await api(`/api/admin/users/${u.id}/disable-2fa`, { method: 'POST' }); });
  };
  const toggle = (u: AdminUser) => run(async () => { await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: { disabled: !u.disabled } }); });
  const fleet = (u: AdminUser) => run(async () => { await api(`/api/admin/users/${u.id}`, { method: 'PATCH', body: { fleet: !u.fleet } }); });
  const extend = (u: AdminUser) => run(async () => { await api(`/api/admin/users/${u.id}/trial`, { method: 'PATCH', body: { addDays: 7 } }); });
  const exempt = (u: AdminUser) => {
    if (u.trial_exempt && !confirm(t('Włączyć okres próbny dla {email}? Ruszy od dziś i potrwa 14 dni.', { email: u.email }))) return;
    run(async () => { await api(`/api/admin/users/${u.id}/trial`, { method: 'PATCH', body: { exempt: !u.trial_exempt } }); });
  };
  const remove = (u: AdminUser) => {
    const cars = u.vehicles.length ? ' ' + t('Razem z kontem znikną jego auta ({n}) i cała ich historia.', { n: u.vehicles.length }) : '';
    if (!confirm(`${t('Usunąć konto {email}?', { email: u.email })}${cars} ${t('Tego nie da się cofnąć.')}`)) return;
    run(async () => { await api(`/api/admin/users/${u.id}`, { method: 'DELETE' }); });
  };

  const link = `${location.origin}/`;
  const shareText = secret ? `Mileva: ${link}\nLogin: ${secret.email}\n${t('Hasło startowe')}: ${secret.password}\n${t('Po zalogowaniu ustawisz własne hasło, a w Ustawieniach połączysz konto Tesli.')}` : '';

  return (
    <>
      {!users && <Pending of={state}><SkelRows n={6} /></Pending>}
      {msg && <p className="error">{msg}</p>}

      {business && <BusinessTesla user={business} onClose={() => setBusiness(null)} onDone={reload} />}

      {secret && (
        <div className="card" style={{ marginBottom: 18 }}>
          <h3 style={{ marginTop: 0 }}>{secret.isNew ? t('Konto założone') : t('Nowe hasło startowe')}</h3>
          <p className="muted" style={{ fontSize: 13 }}>{t('Przekaż te dane użytkownikowi. Hasło widać tylko teraz; po pierwszym logowaniu użytkownik ustawi własne.')}</p>
          <div className="row"><span className="muted">{t('Login:')}</span><span className="secret">{secret.email}</span></div>
          <div className="row" style={{ marginTop: 8 }}><span className="muted">{t('Hasło:')}</span><span className="secret">{secret.password}</span></div>
          <div className="row" style={{ marginTop: 12 }}>
            {secret.canMail && <WelcomeMail key={secret.password} user={secret} />}
            <button className={secret.canMail ? 'ghost' : undefined} onClick={() => navigator.clipboard?.writeText(shareText).then(() => setMsg(null))}>{t('Kopiuj wiadomość dla użytkownika')}</button>
            <button className="ghost" onClick={() => setSecret(null)}>{t('Gotowe')}</button>
          </div>
        </div>
      )}

      <h2>{t('Nowe konto')}</h2>
      <div className="card">
        <form className="row" onSubmit={create}>
          <input style={{ maxWidth: 260 }} type="email" placeholder={t('E-mail')} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
          <input style={{ maxWidth: 200 }} placeholder={t('Imię (opcjonalnie)')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <AccountUse value={form.fleet} onChange={(fleet) => setForm({ ...form, fleet })} />
          <button type="submit">{t('Załóż konto')}</button>
        </form>
        <p className="muted" style={{ fontSize: 13 }}>{t('Aplikacja wygeneruje hasło startowe. Użytkownik sam połączy swoje konto Tesli i doda auta; widzi wyłącznie swoje auta. Koszty Fleet API za jego auta idą na Twoje konto deweloperskie Tesli.')}</p>
      </div>

      <SignupCard />
      <TrialCard onChange={reload} />

      <h2>{t('Konta')}</h2>
      {bill && <TeslaBill bill={bill} />}
      <div className="card">
        <table className="cards"><thead><tr><th>{t('Użytkownik')}</th><th>Tesla</th><th>{t('Auta')}</th><th>{t('Zapytania API')}</th><th>{t('Koszt w tym miesiącu')}{month && <span className="pill th-count" title={t('Dni z danymi w tym miesiącu: {n} z {m}, które już minęły (razem z dzisiejszym)', { n: month.days, m: month.elapsed })}>{monthDays}</span>}</th><th>{t('Ostatnie logowanie')}</th><th /></tr></thead><tbody>
          {users?.map((u) => (
            <tr key={u.id}>
              <td className="title">
                <div>{u.name ?? u.email}{u.is_admin && <span className="pill on" style={{ marginLeft: 8, padding: '2px 8px' }}>{t('admin')}</span>}{u.totp_enabled && <span className="pill on" style={{ marginLeft: 8, padding: '2px 8px' }} title={t('Weryfikacja dwuetapowa włączona')}>{t('2FA')}</span>}</div>
                {u.fleet && <div className="muted" style={{ fontSize: 13 }}>{t('wersja dla firm')}</div>}
                {u.fleet_role && <div className="muted" style={{ fontSize: 13 }}>{t('{role} w firmie {name}', { role: roleLabel(u.fleet_role), name: u.fleet_company ?? '' })}</div>}
                {u.name && <div className="muted" style={{ fontSize: 13 }}>{u.email}</div>}
                {u.disabled && <div className="error" style={{ fontSize: 13 }}>{t('zablokowane')}</div>}
                {!u.disabled && u.must_change_password && <div className="muted" style={{ fontSize: 13 }}>{t('czeka na pierwsze logowanie')}</div>}
                {!u.is_admin && <div className="muted" style={{ fontSize: 13, whiteSpace: 'normal', maxWidth: 190 }}>{trialLabel(u)}</div>}
                {!u.is_admin && u.pause_pending && u.tesla_connected && <div className="muted" style={{ fontSize: 13 }}>{t('telemetria w trakcie zmiany')}</div>}
              </td>
              <td data-label="Tesla"><span className={`pill ${u.tesla_connected ? 'on' : 'off'}`} style={{ padding: '2px 8px' }}>{u.tesla_connected ? t('połączona') : t('brak')}</span>
                {u.tesla_business && <div className="muted" style={{ fontSize: 13 }}>{t('konto firmowe')}</div>}
                {u.tesla_business && u.tesla_business_failed_at && <div className="error" style={{ fontSize: 13 }}>{t('potrzebny nowy kod zgody')}</div>}</td>
              <td data-label={t('Auta')}>{u.vehicles.length ? u.vehicles.map((v) => (
                <div key={v.vin} style={{ fontSize: 13 }}>{v.name ?? realVin(v.vin)}{v.sold_at ? ` (${t('sprzedane')})` : v.missing_since ? ` (${t('nie ma na koncie Tesli')})` : ''} <span className={v.online ? 'pill on' : 'muted'} style={v.online ? { padding: '0 6px' } : undefined}>{v.online ? 'online' : v.updated_at ? t('dane {d}', { d: fmtDate(v.updated_at) }) : t('brak danych')}</span></div>
              )) : <span className="muted">—</span>}</td>
              <td data-label={t('Zapytania API')} title={t('Zapytania do Fleet API Tesli wygenerowane przez tego użytkownika')}>
                <b>{fmt(u.api_calls)}</b>
                <div className="muted" style={{ fontSize: 13 }}>{t('w tym miesiącu:')}{' '}{fmt(u.api_calls_month)}</div>
              </td>
              <td data-label={t('Koszt w tym miesiącu') + (monthDays ? ` (${monthDays})` : '')} title={t('Szacowany koszt Fleet API (zapytania i telemetria) od początku bieżącego miesiąca, przed zniżką Tesli')}>
                <b>{zl(u.api_cost_month_pln)}</b>
              </td>
              <td data-label={t('Logowanie')} className="muted">{u.last_login_at ? fmtDate(u.last_login_at) : t('nigdy')}</td>
              <td>{u.id !== myId && (
                <div className="admin-actions">
                  <button className="ghost" onClick={() => reset(u)}>{t('Nowe hasło')}</button>
                  {u.totp_enabled && <button className="ghost" onClick={() => off2fa(u)}>{t('Wyłącz 2FA')}</button>}
                  {!u.is_admin && !u.trial_exempt && u.trial_last_day && <button className="ghost" onClick={() => extend(u)}>{t('Przedłuż o 7 dni')}</button>}
                  {!u.is_admin && !u.fleet_role && <button className="ghost" onClick={() => exempt(u)}>{u.trial_exempt ? t('Włącz okres próbny') : t('Bez limitu')}</button>}
                  {!u.fleet_role && <button className="ghost" onClick={() => fleet(u)}>{u.fleet ? t('Wyłącz flotę') : t('Włącz flotę')}</button>}
                  {u.fleet && <button className="ghost" onClick={() => setBusiness(u)}>{t('Tesla firmowa')}</button>}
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
