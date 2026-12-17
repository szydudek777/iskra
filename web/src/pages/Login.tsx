import { useState } from 'react';
import { api, type ApiError } from '../api';
import Logo from '../components/Logo';
import Wordmark from '../components/Wordmark';
import SparkField from '../components/SparkField';
import { IDLE_MINUTES, resetIdle, takeIdleFlag } from '../idle';

/** Ekran logowania i pierwszego hasła: animowana sieć iskier w tle, po lewej logo z hasłem, po prawej formularz. */
export function AuthScreen({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth">
      <SparkField />
      <div className="auth-glow" aria-hidden="true" />
      <section className="auth-hero">
        <div className="auth-mark"><Logo className="auth-logo" /></div>
        <h1 className="auth-wordmark"><Wordmark /></h1>
        <p className="auth-tagline">Twoja Tesla w liczbach. Na żywo.</p>
        <ul className="auth-points">
          <li><span />Jazdy, trasy i zużycie na mapie</li>
          <li><span />Ładowania i koszty w złotówkach</li>
          <li><span />Stan baterii i powiadomienia</li>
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
          <div><h2>Zaloguj się</h2><p className="muted">Wpisz e-mail i hasło do EVoke</p></div>
        </div>
        <label className="field"><span>E-mail (login)</span>
          <input type="text" inputMode="email" autoComplete="username" autoCapitalize="none" placeholder="ty@example.com lub admin" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
        </label>
        <label className="field"><span>Hasło</span>
          <input type="password" autoComplete="current-password" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {idle && !error && <div className="auth-info">Wylogowano po {IDLE_MINUTES} minutach bez aktywności. Zaloguj się ponownie.</div>}
        {error && <div className="error">{error}</div>}
        <button type="submit" className="auth-submit" disabled={busy}>{busy ? 'Logowanie…' : 'Zaloguj'}</button>
        <p className="muted auth-note">Konto zakłada administrator aplikacji.</p>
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
          ? `Użyto kodu zapasowego. Zostały Ci ${r.backupCodesLeft}. Wygeneruj nowe w Ustawieniach → Moje konto.`
          : 'Użyto ostatniego kodu zapasowego. Wygeneruj nowe w Ustawieniach → Moje konto.');
        setBusy(false);
        return;
      }
      onLogin();
    } catch (err) {
      const e = err as ApiError;
      setError(e.message);
      setCode('');
      setBusy(false);
      if (e.status === 401 && /wygasła/.test(e.message)) setTimeout(onBack, 1500);
    }
  };
  const submit = (e: React.FormEvent) => { e.preventDefault(); if (code.trim()) send(code); };
  if (notice) {
    return (
      <AuthScreen>
        <div className="auth-card">
          <div className="auth-card-head"><Logo className="logo" /><div><h2>Zalogowano</h2></div></div>
          <div className="auth-info">{notice}</div>
          <button className="auth-submit" onClick={onLogin}>Dalej</button>
        </div>
      </AuthScreen>
    );
  }
  return (
    <AuthScreen>
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-card-head">
          <Logo className="logo" />
          <div><h2>Weryfikacja dwuetapowa</h2><p className="muted">{backup ? 'Wpisz jeden z kodów zapasowych' : 'Wpisz 6-cyfrowy kod z aplikacji uwierzytelniającej'}</p></div>
        </div>
        {backup ? (
          <label className="field"><span>Kod zapasowy</span>
            <input key="backup" type="text" autoComplete="one-time-code" autoCapitalize="none" placeholder="xxxx-xxxx" value={code} onChange={(e) => setCode(e.target.value)} autoFocus />
          </label>
        ) : (
          <label className="field"><span>Kod z aplikacji</span>
            <input key="totp" className="otp-input" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]*" maxLength={7} placeholder="123456" value={code} autoFocus
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, '').slice(0, 6);
                setCode(v);
                if (v.length === 6 && !busy) send(v);
              }} />
          </label>
        )}
        <label className="switch-row" style={{ fontSize: 14 }}><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />Zapamiętaj to urządzenie na 30 dni</label>
        {error && <div className="error">{error}</div>}
        <button type="submit" className="auth-submit" disabled={busy || !code.trim()}>{busy ? 'Sprawdzanie…' : 'Potwierdź'}</button>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <button type="button" className="link-btn" onClick={() => { setBackup(!backup); setCode(''); setError(null); }}>{backup ? 'Użyj kodu z aplikacji' : 'Nie mam telefonu: użyj kodu zapasowego'}</button>
          <button type="button" className="link-btn" onClick={onBack}>Wróć</button>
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
      setMsg({ ok: true, text: 'Zapisano. Od teraz logujesz się tym adresem.' });
      onDone();
    } catch (err) { setMsg({ ok: false, text: (err as Error).message }); }
  };
  return (
    <form className="stack-form" onSubmit={submit}>
      <input type="email" autoComplete="email" placeholder="Nowy e-mail" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
      <input type="password" autoComplete="current-password" placeholder="Obecne hasło" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
      {msg && <div className={msg.ok ? 'muted' : 'error'}>{msg.text}</div>}
      <button type="submit">Zmień e-mail</button>
    </form>
  );
}

/** Zmiana hasła: wymuszona po pierwszym logowaniu (hasło startowe) albo z Ustawień. */
export function ChangePassword({ forced, onDone }: { forced?: boolean; onDone: () => void }) {
  const [f, setF] = useState({ current: '', password: '', repeat: '' });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (f.password !== f.repeat) return setMsg({ ok: false, text: 'Nowe hasła się różnią' });
    try {
      await api('/api/account/password', { method: 'POST', body: { current: f.current, password: f.password } });
      setF({ current: '', password: '', repeat: '' });
      setMsg({ ok: true, text: 'Hasło zmienione. Inne urządzenia zostały wylogowane.' });
      onDone();
    } catch (err) { setMsg({ ok: false, text: (err as Error).message }); }
  };
  const form = (
    <>
      <input type="password" autoComplete="current-password" placeholder={forced ? 'Hasło startowe' : 'Obecne hasło'} value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} />
      <input type="password" autoComplete="new-password" placeholder="Nowe hasło (min. 8 znaków)" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
      <input type="password" autoComplete="new-password" placeholder="Powtórz nowe hasło" value={f.repeat} onChange={(e) => setF({ ...f, repeat: e.target.value })} />
      {msg && <div className={msg.ok ? 'muted' : 'error'}>{msg.text}</div>}
      <button type="submit">Ustaw hasło</button>
    </>
  );
  if (forced) {
    return (
      <AuthScreen>
        <form className="auth-card" onSubmit={submit}>
          <div className="auth-card-head">
            <Logo className="logo" />
            <div><h2>Witaj w EVoke!</h2><p className="muted">Ustaw własne hasło, którym będziesz się logować.</p></div>
          </div>
          {form}
          <button type="button" className="ghost" onClick={async () => { await api('/api/logout', { method: 'POST' }); onDone(); }}>Wyloguj</button>
        </form>
      </AuthScreen>
    );
  }
  return <form className="stack-form" onSubmit={submit}>{form}</form>;
}
