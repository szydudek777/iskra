import { useState } from 'react';
import { api } from '../api';
import Logo from '../components/Logo';

export default function Login({ onLogin }: { onLogin: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await api('/api/login', { method: 'POST', body: { email, password } }); onLogin(); }
    catch (err) { setError((err as Error).message); }
  };
  return (
    <form className="login card" onSubmit={submit}>
      <div className="brand"><Logo /><span>Iskra</span></div>
      <input type="text" inputMode="email" autoComplete="username" autoCapitalize="none" placeholder="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
      <input type="password" autoComplete="current-password" placeholder="Hasło" value={password} onChange={(e) => setPassword(e.target.value)} />
      {error && <div className="error">{error}</div>}
      <button type="submit">Zaloguj</button>
      <p className="muted" style={{ fontSize: 13, margin: 0 }}>Konto zakłada administrator aplikacji.</p>
    </form>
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
      <form className="login card" onSubmit={submit}>
        <div className="brand"><Logo /><span>Iskra</span></div>
        <p style={{ margin: 0 }}>Witaj! Ustaw własne hasło, którym będziesz się logować.</p>
        {form}
        <button type="button" className="ghost" onClick={async () => { await api('/api/logout', { method: 'POST' }); onDone(); }}>Wyloguj</button>
      </form>
    );
  }
  return <form className="stack-form" onSubmit={submit}>{form}</form>;
}
