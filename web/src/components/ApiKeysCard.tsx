import { useEffect, useState } from 'react';
import { api } from '../api';
import { useApi } from '../hooks';
import { locale, t, tServer } from '../i18n';

interface ApiKey { id: number; name: string; prefix: string; scopes: string[]; created_at: string; expires_at: string | null; last_used_at: string | null }
interface KeysResponse { keys: ApiKey[]; scopes: Record<string, string>; maxKeys: number; expiryDays: number[] }

const SCOPE_LABEL: Record<string, string> = {
  'vehicles:read': 'Auta i stan na żywo',
  'history:read': 'Jazdy, ładowania i statystyki',
  'location:read': 'Położenie i zapisane miejsca',
};

const day = (s: string | null) => (s ? new Date(s).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }) : null);

/** Ustawienia → Klucze API: klucze do publicznego API (integracje, skrypty, Home Assistant). */
export default function ApiKeysCard() {
  const { data, reload } = useApi<KeysResponse>('/api/account/api-keys');
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: '', scopes: ['vehicles:read', 'history:read'] as string[], expires: '', password: '' });
  const [created, setCreated] = useState<{ key: string; name: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  // Link z dokumentacji API (/settings#api-keys) przewija do tej karty po wczytaniu listy
  const loaded = !!data;
  useEffect(() => {
    if (loaded && window.location.hash === '#api-keys') document.getElementById('api-keys')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [loaded]);

  const toggle = (s: string) => setF((x) => ({ ...x, scopes: x.scopes.includes(s) ? x.scopes.filter((y) => y !== s) : [...x.scopes, s] }));
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      const r = await api<{ key: string; name: string }>('/api/account/api-keys', {
        method: 'POST', body: { name: f.name, scopes: f.scopes, expires_days: f.expires ? Number(f.expires) : null, current: f.password },
      });
      setCreated(r); setCopied(false); setOpen(false);
      setF({ name: '', scopes: ['vehicles:read', 'history:read'], expires: '', password: '' });
      reload();
    } catch (err) { setMsg((err as Error).message); setF((x) => ({ ...x, password: '' })); }
  };
  const revoke = async (k: ApiKey) => {
    if (!confirm(t('Unieważnić klucz „{name}”? Integracje, które go używają, przestaną działać.', { name: k.name }))) return;
    await api(`/api/account/api-keys/${k.id}`, { method: 'DELETE' });
    reload();
  };

  if (!data) return null;
  return (
    <div className="card" id="api-keys">
      <p className="muted" style={{ marginTop: 0, fontSize: 14 }}>{t('Klucz API pozwala pobierać dane Twoich aut do własnych aplikacji i integracji (np. Home Assistant, skrypty, arkusze). Klucz daje dostęp tylko do odczytu i tylko do Twoich aut.')}{' '}
        <a href="/api/docs" target="_blank" rel="noreferrer">{t('Dokumentacja API')}</a>
      </p>

      {created && (
        <div className="card" style={{ margin: '12px 0', background: 'rgba(124,92,255,.10)' }}>
          <h3 style={{ marginTop: 0 }}>{t('Nowy klucz „{name}”', { name: created.name })}</h3>
          <p className="muted" style={{ fontSize: 13 }}>{t('Skopiuj go teraz i zapisz w bezpiecznym miejscu. Później nie da się go już wyświetlić.')}</p>
          <div className="secret" style={{ wordBreak: 'break-all', fontSize: 14 }}>{created.key}</div>
          <div className="row" style={{ marginTop: 10 }}>
            <button type="button" onClick={() => { navigator.clipboard?.writeText(created.key); setCopied(true); }}>{copied ? t('Skopiowano') : t('Kopiuj klucz')}</button>
            <button type="button" className="ghost" onClick={() => setCreated(null)}>{t('Zapisałem, ukryj')}</button>
          </div>
        </div>
      )}

      {data.keys.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, margin: '10px 0' }}>
          {data.keys.map((k) => {
            const expired = k.expires_at !== null && new Date(k.expires_at) < new Date();
            return (
              <div key={k.id} className="row between" style={{ gap: 12, padding: '10px 0', borderBottom: '1px solid rgba(255,255,255,.08)' }}>
                <div style={{ minWidth: 0 }}>
                  <div><b>{k.name}</b> <code className="muted" style={{ fontSize: 12 }}>{k.prefix}…</code></div>
                  <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                    {k.scopes.map((s) => (SCOPE_LABEL[s] ? t(SCOPE_LABEL[s]) : s)).join(' · ')}
                  </div>
                  <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>{t('Utworzony')}{' '}{day(k.created_at)} · {k.last_used_at ? t('ostatnio użyty {when}', { when: new Date(k.last_used_at).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) }) : t('jeszcze nieużywany')}
                    {' · '}{k.expires_at ? (expired ? <span className="error">{t('wygasł')}{' '}{day(k.expires_at)}</span> : t('ważny do {d}', { d: day(k.expires_at) ?? '' })) : t('bez daty ważności')}
                  </div>
                </div>
                <button className="ghost" style={{ padding: '6px 12px', minHeight: 34, fontSize: 13 }} onClick={() => revoke(k)}>{t('Unieważnij')}</button>
              </div>
            );
          })}
        </div>
      ) : !open && <p className="muted" style={{ fontSize: 13 }}>{t('Nie masz jeszcze żadnego klucza.')}</p>}

      {open ? (
        <form className="stack-form" onSubmit={create} style={{ maxWidth: 460 }}>
          <input placeholder={t('Nazwa, np. Home Assistant')} maxLength={60} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus />
          <div>
            <div className="muted" style={{ fontSize: 13 }}>{t('Co klucz może czytać')}</div>
            {Object.entries(data.scopes).map(([s, desc]) => (
              <label key={s} className="switch-row" style={{ alignItems: 'flex-start' }}>
                <input type="checkbox" checked={f.scopes.includes(s)} onChange={() => toggle(s)} />
                <span>{SCOPE_LABEL[s] ? t(SCOPE_LABEL[s]) : s}<br /><span className="muted" style={{ fontSize: 12 }}>{tServer(desc)}</span></span>
              </label>
            ))}
          </div>
          <label className="muted" style={{ fontSize: 13, display: 'flex', flexDirection: 'column', gap: 4 }}>{t('Ważność')}<select value={f.expires} onChange={(e) => setF({ ...f, expires: e.target.value })}>
              <option value="">{t('Bez daty ważności')}</option>
              {data.expiryDays.map((d) => <option key={d} value={d}>{t('{n} dni', { n: d })}</option>)}
            </select>
          </label>
          <input type="password" autoComplete="current-password" placeholder={t('Twoje hasło (potwierdzenie)')} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
          {msg && <div className="error">{msg}</div>}
          <div className="row">
            <button type="submit" disabled={!f.name.trim() || !f.scopes.length || !f.password}>{t('Utwórz klucz')}</button>
            <button type="button" className="ghost" onClick={() => { setOpen(false); setMsg(null); }}>{t('Anuluj')}</button>
          </div>
        </form>
      ) : data.keys.length < data.maxKeys && <button onClick={() => setOpen(true)}>{t('Nowy klucz API')}</button>}
    </div>
  );
}
