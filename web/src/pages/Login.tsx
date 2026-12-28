import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type ApiError } from '../api';
import AccountUse from '../components/AccountUse';
import Logo from '../components/Logo';
import Wordmark from '../components/Wordmark';
import SparkField from '../components/SparkField';
import { IDLE_MINUTES, resetIdle, takeIdleFlag } from '../idle';
import { getLang, LangSwitch, t } from '../i18n';

/** Ekran logowania i pierwszego hasła: animowana sieć iskier w tle, po lewej logo z hasłem, po prawej formularz. */
export function AuthScreen({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth">
      <SparkField />
      <LangSwitch className="auth-lang" />
      <div className="auth-glow" aria-hidden="true" />
      <section className="auth-hero">
        <div className="auth-mark"><Logo className="auth-logo" /></div>
        <h1 className="auth-wordmark"><Wordmark /></h1>
        <p className="auth-tagline">{t('Twoja Tesla w liczbach. Na żywo.')}</p>
        <ul className="auth-points">
          <li><span />{t('Jazdy, trasy i zużycie na mapie')}</li>
          <li><span />{t('Ładowania i koszty w złotówkach')}</li>
          <li><span />{t('Kondycja baterii i ubytek na postoju')}</li>
        </ul>
      </section>
      <div className="auth-card-wrap">{children}</div>
    </div>
  );
}

export default function Login({ onLogin }: { onLogin: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [idle] = useState(takeIdleFlag);
  const [step, setStep] = useState<'password' | 'code'>('password');
  const opts = useAuthOptions();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api<{ ok: boolean; twoFactor?: boolean }>('/api/login', { method: 'POST', body: { email, password } });
      if (r.twoFactor) { setPassword(''); setError(null); setStep('code'); setBusy(false); return; }
      resetIdle(); onLogin();
    } catch (err) { setError((err as Error).message); setBusy(false); }
  };
  if (step === 'code') return <TwoFactorStep onLogin={onLogin} onBack={() => { setStep('password'); setError(null); }} />;
  return (
    <AuthScreen>
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-card-head">
          <Logo className="logo" />
          <div><h2>{t('Zaloguj się')}</h2><p className="muted">{t('Wpisz e-mail i hasło do Milevy')}</p></div>
        </div>
        <label className="field"><span>{t('E-mail (login)')}</span>
          <input type="text" inputMode="email" autoComplete="username" autoCapitalize="none" placeholder={t('ty@example.com lub admin')} value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
        </label>
        <label className="field"><span>{t('Hasło')}</span>
          <input type="password" autoComplete="current-password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {idle && !error && <div className="auth-info">{t('Wylogowano po {n} minutach bez aktywności. Zaloguj się ponownie.', { n: IDLE_MINUTES })}</div>}
        {error && <div className="error">{error}</div>}
        <button type="submit" className="auth-submit" disabled={busy}>{busy ? t('Logowanie…') : t('Zaloguj')}</button>
        {opts?.passwordReset && <Link to="/forgot-password" className="auth-link">{t('Nie pamiętam hasła')}</Link>}
        {opts?.signup
          ? <p className="muted auth-note">{t('Nie masz konta?')} <Link to="/signup">{t('Załóż konto')}</Link></p>
          : <p className="muted auth-note">{t('Konto zakłada administrator aplikacji.')}</p>}
      </form>
    </AuthScreen>
  );
}

interface AuthOptions { signup: boolean; passwordReset: boolean; /** Rejestracja pyta, czy konto jest dla firmy */ fleet?: boolean }

/** Czy pokazać rejestrację i „Nie pamiętam hasła” (serwer wyłącza je, gdy nie może wysyłać maili). */
function useAuthOptions() {
  const [opts, setOpts] = useState<AuthOptions | null>(null);
  useEffect(() => { api<AuthOptions>('/api/auth-options').then(setOpts).catch(() => setOpts({ signup: false, passwordReset: false })); }, []);
  return opts;
}

export const LEGAL = {
  pl: { terms: 'https://mileva-app.com/regulamin/', privacy: 'https://mileva-app.com/polityka-prywatnosci/' },
  en: { terms: 'https://mileva-app.com/en/terms/', privacy: 'https://mileva-app.com/en/privacy/' },
};

/** Rejestracja („signup”) albo „Nie pamiętam hasła” („reset”): podajesz e-mail, a link do ustawienia hasła przychodzi mailem. */
export function RequestLink({ kind }: { kind: 'signup' | 'reset' }) {
  const opts = useAuthOptions();
  const [email, setEmail] = useState('');
  const [terms, setTerms] = useState(false);
  // Strona „Dla firm” prowadzi tu z ?dla=firma
  const [fleet, setFleet] = useState<boolean | null>(() => (new URLSearchParams(location.search).get('dla') === 'firma' ? true : null));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const signup = kind === 'signup';
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      await api(signup ? '/api/signup' : '/api/password-reset', { method: 'POST', body: { email, lang: getLang(), ...(signup ? { acceptTerms: terms, fleet: !!opts?.fleet && fleet === true } : {}) } });
      setSent(true);
    } catch (err) { setError((err as Error).message); }
    setBusy(false);
  };
  if (!opts) return <AuthScreen>{null}</AuthScreen>;
  const back = <p className="muted auth-note"><Link to="/">{t('Wróć do logowania')}</Link></p>;
  const head = (title: string, text: string) => (
    <div className="auth-card-head"><Logo className="logo" /><div><h2>{title}</h2><p className="muted">{text}</p></div></div>
  );
  if (signup ? !opts.signup : !opts.passwordReset) {
    return (
      <AuthScreen>
        <div className="auth-card">
          {head(signup ? t('Załóż konto') : t('Nie pamiętam hasła'), signup ? t('Rejestracja jest teraz wyłączona') : t('Wysyłka maili jest wyłączona. Napisz do administratora.'))}
          {back}
        </div>
      </AuthScreen>
    );
  }
  if (sent) {
    return (
      <AuthScreen>
        <div className="auth-card" role="status">
          {head(t('Sprawdź pocztę'), email)}
          <p style={{ margin: 0 }}>{signup
            ? t('Wysłaliśmy wiadomość na ten adres. Kliknij link w mailu, żeby ustawić hasło i wejść do Milevy. Link działa 24 godziny.')
            : t('Jeśli ten adres ma konto w Milevie, za chwilę przyjdzie mail z linkiem do ustawienia nowego hasła. Link działa godzinę.')}</p>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>{t('Nie ma maila po kilku minutach? Zajrzyj do spamu albo sprawdź, czy adres jest poprawny.')}</p>
          <button type="button" className="ghost" onClick={() => setSent(false)}>{t('Podaj adres jeszcze raz')}</button>
          {back}
        </div>
      </AuthScreen>
    );
  }
  const legal = LEGAL[getLang()];
  return (
    <AuthScreen>
      <form className="auth-card" onSubmit={submit}>
        {signup ? head(t('Załóż konto'), t('Podaj e-mail. Wyślemy link, którym ustawisz hasło.')) : head(t('Nie pamiętam hasła'), t('Podaj e-mail konta. Wyślemy link do ustawienia nowego hasła.'))}
        <label className="field"><span>{t('E-mail')}</span>
          <input type="email" autoComplete="email" autoCapitalize="none" placeholder={t('ty@example.com')} value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        </label>
        {signup && opts.fleet && <AccountUse value={fleet} onChange={setFleet} />}
        {signup && (
          <label className="switch-row auth-terms">
            <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} required />
            <span>{t('Akceptuję')} <a href={legal.terms} target="_blank" rel="noreferrer">{t('regulamin')}</a>. {t('Zasady przetwarzania danych opisuje')} <a href={legal.privacy} target="_blank" rel="noreferrer">{t('polityka prywatności')}</a>.</span>
          </label>
        )}
        {error && <div className="error" role="alert">{error}</div>}
        <button type="submit" className="auth-submit" disabled={busy}>{busy ? t('Wysyłanie…') : t('Wyślij link')}</button>
        {back}
      </form>
    </AuthScreen>
  );
}

/** Ekran z linku w mailu: ustawienie hasła przy zakładaniu konta albo po „Nie pamiętam hasła”. Token jest w adresie po #. */
export function SetPassword({ onDone }: { onDone: () => void }) {
  const [token] = useState(() => location.hash.slice(1));
  const [link, setLink] = useState<{ kind: 'signup' | 'reset' | 'invite' | 'welcome'; email: string } | null>(null);
  const [f, setF] = useState({ password: '', repeat: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState(false);
  const [terms, setTerms] = useState(false);
  const legal = LEGAL[getLang()];
  useEffect(() => {
    api<{ kind: 'signup' | 'reset' | 'invite' | 'welcome'; email: string }>('/api/account-link', { method: 'POST', body: { token } })
      .then(setLink).catch((e) => setError((e as Error).message));
  }, [token]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (f.password !== f.repeat) return setError(t('Hasła się różnią'));
    setBusy(true); setError(null);
    try {
      const r = await api<{ ok: boolean; twoFactor?: boolean }>('/api/account-link/password', { method: 'POST', body: { token, password: f.password, lang: getLang(), ...(link?.kind === 'invite' ? { acceptTerms: terms } : {}) } });
      if (r.twoFactor) { setCode(true); return; }
      resetIdle(); onDone();
    } catch (err) { setError((err as Error).message); setBusy(false); }
  };
  if (code) return <TwoFactorStep onLogin={onDone} onBack={onDone} />;
  if (!link) {
    return (
      <AuthScreen>
        {error && (
          <div className="auth-card">
            <div className="auth-card-head"><Logo className="logo" /><div><h2>{t('Link nie działa')}</h2><p className="muted">{error}</p></div></div>
            <p style={{ margin: 0 }}>{t('Każdy link działa tylko raz i przez ograniczony czas. Poproś o nowy.')}</p>
            <p className="muted auth-note"><Link to="/forgot-password">{t('Nie pamiętam hasła')}</Link> · <Link to="/signup">{t('Załóż konto')}</Link> · <Link to="/">{t('Zaloguj się')}</Link></p>
          </div>
        )}
      </AuthScreen>
    );
  }
  return (
    <AuthScreen>
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-card-head">
          <Logo className="logo" />
          <div><h2>{link.kind === 'reset' ? t('Nowe hasło') : t('Witaj w Milevie!')}</h2><p className="muted">{link.kind === 'reset' ? t('Ustaw nowe hasło do konta. Inne urządzenia zostaną wylogowane, a klucze API przestaną działać.') : t('Adres potwierdzony. Ustaw hasło, którym będziesz się logować.')}</p></div>
        </div>
        <label className="field"><span>{t('E-mail (login)')}</span><input type="email" autoComplete="username" value={link.email} readOnly /></label>
        <label className="field"><span>{t('Hasło (min. 8 znaków)')}</span>
          <input type="password" autoComplete="new-password" minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required autoFocus />
        </label>
        <label className="field"><span>{t('Powtórz hasło')}</span>
          <input type="password" autoComplete="new-password" value={f.repeat} onChange={(e) => setF({ ...f, repeat: e.target.value })} required />
        </label>
        {link.kind === 'invite' && (
          <label className="switch-row auth-terms">
            <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} required />
            <span>{t('Akceptuję')} <a href={legal.terms} target="_blank" rel="noreferrer">{t('regulamin')}</a>. {t('Zasady przetwarzania danych opisuje')} <a href={legal.privacy} target="_blank" rel="noreferrer">{t('polityka prywatności')}</a>.</span>
          </label>
        )}
        {error && <div className="error" role="alert">{error}</div>}
        <button type="submit" className="auth-submit" disabled={busy}>{busy ? t('Zapisywanie…') : link.kind === 'reset' || link.kind === 'welcome' ? t('Ustaw hasło') : link.kind === 'invite' ? t('Dołącz do floty') : t('Załóż konto')}</button>
      </form>
    </AuthScreen>
  );
}

/** Drugi krok logowania: 6 cyfr z aplikacji uwierzytelniającej albo kod zapasowy. */
function TwoFactorStep({ onLogin, onBack }: { onLogin: () => void; onBack: () => void }) {
  const [code, setCode] = useState('');
  const [backup, setBackup] = useState(false);
  const [remember, setRemember] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const send = async (value: string) => {
    setBusy(true);
    try {
      const r = await api<{ usedBackupCode: boolean; backupCodesLeft: number }>('/api/login/2fa', { method: 'POST', body: { code: value, remember } });
      resetIdle();
      if (r.usedBackupCode && r.backupCodesLeft <= 3) {
        setNotice(r.backupCodesLeft
          ? t('Użyto kodu zapasowego. Zostały Ci {n}. Wygeneruj nowe w Ustawieniach → Moje konto.', { n: r.backupCodesLeft })
          : t('Użyto ostatniego kodu zapasowego. Wygeneruj nowe w Ustawieniach → Moje konto.'));
        setBusy(false);
        return;
      }
      onLogin();
    } catch (err) {
      const e = err as ApiError;
      setError(e.message);
      setCode('');
      setBusy(false);
      if (e.status === 401 && (e.data?.expired || /wygasła/.test(e.raw))) setTimeout(onBack, 1500);
    }
  };
  const submit = (e: React.FormEvent) => { e.preventDefault(); if (code.trim()) send(code); };
  if (notice) {
    return (
      <AuthScreen>
        <div className="auth-card">
          <div className="auth-card-head"><Logo className="logo" /><div><h2>{t('Zalogowano')}</h2></div></div>
          <div className="auth-info">{notice}</div>
          <button className="auth-submit" onClick={onLogin}>{t('Dalej')}</button>
        </div>
      </AuthScreen>
    );
  }
  return (
    <AuthScreen>
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-card-head">
          <Logo className="logo" />
          <div><h2>{t('Weryfikacja dwuetapowa')}</h2><p className="muted">{backup ? t('Wpisz jeden z kodów zapasowych') : t('Wpisz 6-cyfrowy kod z aplikacji uwierzytelniającej')}</p></div>
        </div>
        {backup ? (
          <label className="field"><span>{t('Kod zapasowy')}</span>
            <input key="backup" type="text" autoComplete="one-time-code" autoCapitalize="none" placeholder={t('xxxx-xxxx')} value={code} onChange={(e) => setCode(e.target.value)} autoFocus />
          </label>
        ) : (
          <label className="field"><span>{t('Kod z aplikacji')}</span>
            <input key="totp" className="otp-input" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]*" maxLength={7} placeholder="123456" value={code} autoFocus
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, '').slice(0, 6);
                setCode(v);
                if (v.length === 6 && !busy) send(v);
              }} />
          </label>
        )}
        <label className="switch-row" style={{ fontSize: 14 }}><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />{t('Zapamiętaj to urządzenie na 30 dni')}</label>
        {error && <div className="error">{error}</div>}
        <button type="submit" className="auth-submit" disabled={busy || !code.trim()}>{busy ? t('Sprawdzanie…') : t('Potwierdź')}</button>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <button type="button" className="link-btn" onClick={() => { setBackup(!backup); setCode(''); setError(null); }}>{backup ? t('Użyj kodu z aplikacji') : t('Nie mam telefonu: użyj kodu zapasowego')}</button>
          <button type="button" className="link-btn" onClick={onBack}>{t('Wróć')}</button>
        </div>
      </form>
    </AuthScreen>
  );
}

/** Zmiana e-maila, którym się logujesz (wymaga hasła). */
export function ChangeEmail({ current, onDone }: { current: string; onDone: () => void }) {
  const [f, setF] = useState({ email: current.includes('@') ? current : '', password: '' });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/account/email', { method: 'POST', body: { email: f.email, current: f.password } });
      setF({ ...f, password: '' });
      setMsg({ ok: true, text: t('Zapisano. Od teraz logujesz się tym adresem.') });
      onDone();
    } catch (err) { setMsg({ ok: false, text: (err as Error).message }); }
  };
  return (
    <form className="stack-form" onSubmit={submit}>
      <input type="email" autoComplete="email" placeholder={t('Nowy e-mail')} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
      <input type="password" autoComplete="current-password" placeholder={t('Obecne hasło')} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
      {msg && <div className={msg.ok ? 'muted' : 'error'}>{msg.text}</div>}
      <button type="submit">{t('Zmień e-mail')}</button>
    </form>
  );
}

/** Zmiana hasła: wymuszona po pierwszym logowaniu (hasło startowe) albo z Ustawień. */
export function ChangePassword({ forced, onDone }: { forced?: boolean; onDone: () => void }) {
  const [f, setF] = useState({ current: '', password: '', repeat: '' });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (f.password !== f.repeat) return setMsg({ ok: false, text: t('Nowe hasła się różnią') });
    try {
      await api('/api/account/password', { method: 'POST', body: { current: f.current, password: f.password } });
      setF({ current: '', password: '', repeat: '' });
      setMsg({ ok: true, text: t('Hasło zmienione. Inne urządzenia zostały wylogowane.') });
      onDone();
    } catch (err) { setMsg({ ok: false, text: (err as Error).message }); }
  };
  const form = (
    <>
      <input type="password" autoComplete="current-password" placeholder={forced ? t('Hasło startowe') : t('Obecne hasło')} value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} />
      <input type="password" autoComplete="new-password" placeholder={t('Nowe hasło (min. 8 znaków)')} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
      <input type="password" autoComplete="new-password" placeholder={t('Powtórz nowe hasło')} value={f.repeat} onChange={(e) => setF({ ...f, repeat: e.target.value })} />
      {msg && <div className={msg.ok ? 'muted' : 'error'}>{msg.text}</div>}
      <button type="submit">{t('Ustaw hasło')}</button>
    </>
  );
  if (forced) {
    return (
      <AuthScreen>
        <form className="auth-card" onSubmit={submit}>
          <div className="auth-card-head">
            <Logo className="logo" />
            <div><h2>{t('Witaj w Milevie!')}</h2><p className="muted">{t('Ustaw własne hasło, którym będziesz się logować.')}</p></div>
          </div>
          {form}
          <button type="button" className="ghost" onClick={async () => { await api('/api/logout', { method: 'POST' }); onDone(); }}>{t('Wyloguj')}</button>
        </form>
      </AuthScreen>
    );
  }
  return <form className="stack-form" onSubmit={submit}>{form}</form>;
}
