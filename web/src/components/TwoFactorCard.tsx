import { useState } from 'react';
import { api } from '../api';
import { useApi } from '../hooks';

interface Status { enabled: boolean; backupCodesLeft: number }
interface Setup { secret: string; otpauthUrl: string; qrSvg: string }

/** Ustawienia → Moje konto: włączanie i wyłączanie weryfikacji dwuetapowej oraz kody zapasowe. */
export default function TwoFactorCard({ onChange }: { onChange: () => void }) {
  const { data: status, reload } = useApi<Status>('/api/account/2fa');
  const [mode, setMode] = useState<'idle' | 'password' | 'scan' | 'disable' | 'regen'>('idle');
  const [setup, setSetup] = useState<Setup | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [f, setF] = useState({ password: '', code: '' });
  const [msg, setMsg] = useState<string | null>(null);

  const reset = () => { setMode('idle'); setSetup(null); setF({ password: '', code: '' }); setMsg(null); };
  const run = async (fn: () => Promise<void>) => {
    setMsg(null);
    try { await fn(); } catch (e) { setMsg((e as Error).message); setF((x) => ({ ...x, code: '' })); }
  };
  const done = (backup: string[]) => { reset(); setCodes(backup); reload(); onChange(); };

  const start = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    setSetup(await api<Setup>('/api/account/2fa/setup', { method: 'POST', body: { current: f.password } }));
    setF({ password: '', code: '' });
    setMode('scan');
  }); };
  const confirm = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    done((await api<{ backupCodes: string[] }>('/api/account/2fa/enable', { method: 'POST', body: { code: f.code } })).backupCodes);
  }); };
  const disable = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    await api('/api/account/2fa/disable', { method: 'POST', body: { current: f.password, code: f.code } });
    reset(); setCodes(null); reload(); onChange();
  }); };
  const regen = (e: React.FormEvent) => { e.preventDefault(); run(async () => {
    done((await api<{ backupCodes: string[] }>('/api/account/2fa/backup-codes', { method: 'POST', body: { code: f.code } })).backupCodes);
  }); };

  const codeInput = (placeholder = 'Kod z aplikacji (6 cyfr)') => (
    <input inputMode="numeric" autoComplete="one-time-code" placeholder={placeholder} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} />
  );
  const cancel = <button type="button" className="ghost" onClick={reset}>Anuluj</button>;
  if (!status) return null;

  return (
    <>
      <div className="row between" style={{ marginBottom: 8 }}>
        <span className={`pill ${status.enabled ? 'on' : 'off'}`} style={{ padding: '4px 10px' }}>{status.enabled ? 'Włączona' : 'Wyłączona'}</span>
        {status.enabled && <span className="muted" style={{ fontSize: 13 }}>Kody zapasowe: {status.backupCodesLeft} z 10</span>}
      </div>

      {codes && (
        <div className="card" style={{ margin: '12px 0', background: 'rgba(124,92,255,.10)' }}>
          <h3>Twoje kody zapasowe</h3>
          <p className="muted" style={{ fontSize: 13 }}>Zapisz je w bezpiecznym miejscu (np. w menedżerze haseł). Każdy działa jeden raz, gdy nie masz przy sobie telefonu. Widać je tylko teraz.</p>
          <div className="backup-codes">{codes.map((c) => <span key={c}>{c}</span>)}</div>
          <div className="row">
            <button type="button" onClick={() => navigator.clipboard?.writeText(`Iskra – kody zapasowe\n${codes.join('\n')}`)}>Kopiuj kody</button>
            <button type="button" className="ghost" onClick={() => setCodes(null)}>Zapisałem, ukryj</button>
          </div>
        </div>
      )}

      {mode === 'idle' && !status.enabled && (
        <>
          <p className="muted" style={{ fontSize: 14 }}>Przy logowaniu oprócz hasła wpiszesz 6-cyfrowy kod z aplikacji na telefonie (Google Authenticator, Microsoft Authenticator, 1Password i inne). Nikt nie zaloguje się samym hasłem.</p>
          <button onClick={() => setMode('password')}>Włącz weryfikację dwuetapową</button>
        </>
      )}

      {mode === 'password' && (
        <form className="stack-form" onSubmit={start}>
          <p className="muted" style={{ fontSize: 14, margin: 0 }}>Potwierdź hasłem, że to Ty.</p>
          <input type="password" autoComplete="current-password" placeholder="Obecne hasło" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoFocus />
          {msg && <div className="error">{msg}</div>}
          <div className="row"><button type="submit">Dalej</button>{cancel}</div>
        </form>
      )}

      {mode === 'scan' && setup && (
        <form onSubmit={confirm}>
          <div className="twofa-setup">
            <div className="twofa-qr" dangerouslySetInnerHTML={{ __html: setup.qrSvg }} aria-label="Kod QR do aplikacji uwierzytelniającej" />
            <div className="stack-form">
              <ol className="twofa-steps">
                <li>Otwórz aplikację uwierzytelniającą na telefonie i dodaj nowe konto.</li>
                <li>Zeskanuj kod QR. Na telefonie możesz też <a href={setup.otpauthUrl}>otworzyć ten link</a> albo wpisać klucz ręcznie.</li>
                <li>Wpisz 6-cyfrowy kod, który pokaże aplikacja.</li>
              </ol>
              <span className="secret" style={{ fontSize: 14, wordBreak: 'break-all' }}>{setup.secret.match(/.{1,4}/g)?.join(' ')}</span>
              {codeInput()}
              {msg && <div className="error">{msg}</div>}
              <div className="row"><button type="submit">Włącz</button>{cancel}</div>
            </div>
          </div>
        </form>
      )}

      {mode === 'idle' && status.enabled && (
        <div className="row">
          <button className="ghost" onClick={() => setMode('regen')}>Nowe kody zapasowe</button>
          <button className="ghost" onClick={() => setMode('disable')}>Wyłącz</button>
        </div>
      )}

      {mode === 'regen' && (
        <form className="stack-form" onSubmit={regen}>
          <p className="muted" style={{ fontSize: 14, margin: 0 }}>Dotychczasowe kody zapasowe przestaną działać.</p>
          {codeInput()}
          {msg && <div className="error">{msg}</div>}
          <div className="row"><button type="submit">Wygeneruj</button>{cancel}</div>
        </form>
      )}

      {mode === 'disable' && (
        <form className="stack-form" onSubmit={disable}>
          <input type="password" autoComplete="current-password" placeholder="Obecne hasło" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoFocus />
          {codeInput('Kod z aplikacji albo kod zapasowy')}
          {msg && <div className="error">{msg}</div>}
          <div className="row"><button type="submit">Wyłącz weryfikację</button>{cancel}</div>
        </form>
      )}
    </>
  );
}
