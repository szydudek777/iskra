import { useState } from 'react';
import { api } from '../api';
import Logo from '../components/Logo';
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
        <h1 className="auth-title">Iskra</h1>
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
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try { await api('/api/login', { method: 'POST', body: { email, password } }); resetIdle(); onLogin(); }
    catch (err) { setError((err as Error).message); setBusy(false); }
  };
  return (
    <AuthScreen>
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-card-head">
          <Logo className="logo" />
          <div><h2>Zaloguj się</h2><p className="muted">Wpisz e-mail i hasło do Iskry</p></div>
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
            <div><h2>Witaj w Iskrze!</h2><p className="muted">Ustaw własne hasło, którym będziesz się logować.</p></div>
          </div>
          {form}
          <button type="button" className="ghost" onClick={async () => { await api('/api/logout', { method: 'POST' }); onDone(); }}>Wyloguj</button>
        </form>
      </AuthScreen>
    );
  }
  return <form className="stack-form" onSubmit={submit}>{form}</form>;
}
