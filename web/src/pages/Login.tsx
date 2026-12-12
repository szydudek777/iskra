import { useState } from 'react';
import { api } from '../api';

export default function Login({ onLogin }: { onLogin: () => void }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await api('/api/login', { method: 'POST', body: { password } }); onLogin(); }
    catch (err) { setError((err as Error).message); }
  };
  return (
    <form className="login card" onSubmit={submit}>
      <h1>Iskra</h1>
      <input type="password" placeholder="Hasło do aplikacji" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
      {error && <div className="error">{error}</div>}
      <button type="submit">Zaloguj</button>
    </form>
  );
}
