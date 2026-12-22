import { useState } from 'react';
import { api } from '../api';
import { useApi } from '../hooks';
import { t } from '../i18n';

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

  const codeInput = (placeholder = t('Kod z aplikacji (6 cyfr)')) => (
    <input inputMode="numeric" autoComplete="one-time-code" placeholder={placeholder} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} />
  );
  const cancel = <button type="button" className="ghost" onClick={reset}>{t('Anuluj')}</button>;
  if (!status) return <h3>{t('Weryfikacja dwuetapowa')}</h3>;

  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}>
        <h3 style={{ margin: 0 }}>{t('Weryfikacja dwuetapowa')}</h3>
        <span className={`pill ${status.enabled ? 'on' : 'off'}`} style={{ padding: '4px 10px' }}>{status.enabled ? t('Włączona') : t('Wyłączona')}</span>
        {status.enabled && <span className="muted" style={{ fontSize: 13 }}>{t('Kody zapasowe: {n} z 10', { n: status.backupCodesLeft })}</span>}
      </div>

      {codes && (
        <div className="card" style={{ margin: '12px 0', background: 'rgba(124,92,255,.10)' }}>
          <h3>{t('Twoje kody zapasowe')}</h3>
          <p className="muted" style={{ fontSize: 13 }}>{t('Zapisz je w bezpiecznym miejscu (np. w menedżerze haseł). Każdy działa jeden raz, gdy nie masz przy sobie telefonu. Widać je tylko teraz.')}</p>
          <div className="backup-codes">{codes.map((c) => <span key={c}>{c}</span>)}</div>
          <div className="row">
            <button type="button" onClick={() => navigator.clipboard?.writeText(`${t('Mileva – kody zapasowe')}\n${codes.join('\n')}`)}>{t('Kopiuj kody')}</button>
            <button type="button" className="ghost" onClick={() => setCodes(null)}>{t('Zapisałem, ukryj')}</button>
          </div>
        </div>
      )}

      {mode === 'idle' && !status.enabled && (
        <div className="twofa-intro">
          <p className="muted">{t('Przy logowaniu oprócz hasła wpiszesz 6-cyfrowy kod z aplikacji na telefonie (Google Authenticator, Microsoft Authenticator, 1Password i inne). Nikt nie zaloguje się samym hasłem.')}</p>
          <button onClick={() => setMode('password')}>{t('Włącz weryfikację dwuetapową')}</button>
        </div>
      )}

      {mode === 'password' && (
        <form className="stack-form" onSubmit={start}>
          <p className="muted" style={{ fontSize: 14, margin: 0 }}>{t('Potwierdź hasłem, że to Ty.')}</p>
          <input type="password" autoComplete="current-password" placeholder={t('Obecne hasło')} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoFocus />
          {msg && <div className="error">{msg}</div>}
          <div className="row"><button type="submit">{t('Dalej')}</button>{cancel}</div>
        </form>
      )}

      {mode === 'scan' && setup && (
        <form onSubmit={confirm}>
          <div className="twofa-setup">
            <div className="twofa-qr" dangerouslySetInnerHTML={{ __html: setup.qrSvg }} aria-label={t('Kod QR do aplikacji uwierzytelniającej')} />
            <div className="stack-form">
              <ol className="twofa-steps">
                <li>{t('Otwórz aplikację uwierzytelniającą na telefonie i dodaj nowe konto.')}</li>
                <li>{t('Zeskanuj kod QR. Na telefonie możesz też')}{' '}<a href={setup.otpauthUrl}>{t('otworzyć ten link')}</a>{' '}{t('albo wpisać klucz ręcznie.')}</li>
                <li>{t('Wpisz 6-cyfrowy kod, który pokaże aplikacja.')}</li>
              </ol>
              <span className="secret" style={{ fontSize: 14, wordBreak: 'break-all' }}>{setup.secret.match(/.{1,4}/g)?.join(' ')}</span>
              {codeInput()}
              {msg && <div className="error">{msg}</div>}
              <div className="row"><button type="submit">{t('Włącz')}</button>{cancel}</div>
            </div>
          </div>
        </form>
      )}

      {mode === 'idle' && status.enabled && (
        <div className="row">
          <button className="ghost" onClick={() => setMode('regen')}>{t('Nowe kody zapasowe')}</button>
          <button className="ghost" onClick={() => setMode('disable')}>{t('Wyłącz')}</button>
        </div>
      )}

      {mode === 'regen' && (
        <form className="stack-form" onSubmit={regen}>
          <p className="muted" style={{ fontSize: 14, margin: 0 }}>{t('Dotychczasowe kody zapasowe przestaną działać.')}</p>
          {codeInput()}
          {msg && <div className="error">{msg}</div>}
          <div className="row"><button type="submit">{t('Wygeneruj')}</button>{cancel}</div>
        </form>
      )}

      {mode === 'disable' && (
        <form className="stack-form" onSubmit={disable}>
          <input type="password" autoComplete="current-password" placeholder={t('Obecne hasło')} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoFocus />
          {codeInput(t('Kod z aplikacji albo kod zapasowy'))}
          {msg && <div className="error">{msg}</div>}
          <div className="row"><button type="submit">{t('Wyłącz weryfikację')}</button>{cancel}</div>
        </form>
      )}
    </>
  );
}
