import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, type Me } from '../api';
import { t } from '../i18n';
import { trialText } from '../trial';
import Icon from './Icon';

/** Inicjały na awatar: z imienia i nazwiska, a bez nich z adresu e-mail. */
const initials = (name: string) => {
  const parts = name.split('@')[0].split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts[1]?.[0] ?? '')).toUpperCase();
};

/** Zalogowane konto w prawym górnym rogu: kto jest zalogowany, ustawienia konta i wylogowanie. */
export default function AccountMenu({ me, onLogout }: { me: Me; onLogout: () => void }) {
  const user = me.user!;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const { key } = useLocation();
  useEffect(() => { setOpen(false); }, [key]);
  useEffect(() => {
    if (!open) return;
    setError('');
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus(); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const logout = async () => {
    setBusy(true); setError('');
    try { await api('/api/logout', { method: 'POST' }); onLogout(); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  };

  const label = user.name || user.email;
  return (
    <div className="account" ref={ref}>
      <button ref={btn} type="button" className="account-btn" aria-expanded={open} aria-controls={menuId}
        aria-label={t('Moje konto: {name}', { name: label })} title={label} onClick={() => setOpen((o) => !o)}>
        <span className="avatar" aria-hidden>{initials(label)}</span>
        <span className="account-name">{label}</span>
        <Icon name="chevron" size={16} />
      </button>
      {open && (
        <div className="account-menu" id={menuId}>
          <div className="account-who">
            <small>{t('Zalogowano jako')}</small>
            <b>{label}</b>
            {user.name && <span>{user.email}</span>}
            {trialText(me) && <span className="account-trial">{trialText(me)}</span>}
          </div>
          <Link to="/settings#account" onClick={() => setOpen(false)}><Icon name="user" size={20} />{t('Moje konto')}</Link>
          {me.subscription?.available && <Link to="/subscription" onClick={() => setOpen(false)}><Icon name="card" size={20} />{t('Abonament')}</Link>}
          <button type="button" disabled={busy} onClick={logout}><Icon name="logout" size={20} />{t('Wyloguj')}</button>
          {error && <p className="error" role="alert">{error}</p>}
        </div>
      )}
    </div>
  );
}
