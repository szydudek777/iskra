import { useState } from 'react';
import { api } from '../api';
import { fmtDate } from '../format';
import { useApi } from '../hooks';
import { getLang, t } from '../i18n';
import ConfirmDialog from './ConfirmDialog';

type Role = 'manager' | 'viewer';
interface Member { id: number; email: string; name: string | null; role: Role; disabled: boolean; last_login_at: string | null }
interface Invite { id: string; email: string; role: Role; expires_at: string }
interface Team { members: Member[]; invites: Invite[]; max: number; mailConfigured: boolean }

export const roleLabel = (r: Role) => (r === 'manager' ? t('Manager') : t('Podgląd'));

function RoleSelect({ value, onChange, disabled, label }: { value: Role; onChange: (r: Role) => void; disabled?: boolean; label: string }) {
  return (
    <select value={value} disabled={disabled} aria-label={label} onChange={(e) => onChange(e.target.value as Role)}>
      <option value="viewer">{roleLabel('viewer')}</option>
      <option value="manager">{roleLabel('manager')}</option>
    </select>
  );
}

/** Osoby w firmie: zaproszenia, role i usuwanie. Widzi to tylko konto firmy. */
export default function FleetTeam() {
  const { data, reload } = useApi<Team>('/api/fleet/team');
  const [form, setForm] = useState<{ email: string; role: Role }>({ email: '', role: 'viewer' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Member | null>(null);
  if (!data) return null;

  const run = async (f: () => Promise<unknown>) => {
    setBusy(true); setError(null); setSent(null);
    try { await f(); } catch (e) { setError((e as Error).message); }
    reload(); setBusy(false);
  };
  const invite = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await api('/api/fleet/team/invites', { method: 'POST', body: { ...form, lang: getLang() } });
      setSent(form.email); setForm({ email: '', role: form.role });
    });
  };

  return (
    <>
      <h2>{t('Osoby z dostępem')}</h2>
      <div className="card">
        <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>{t('Podgląd widzi panel floty i raporty, bez tras i lokalizacji. Manager widzi też jazdy, trasy i ładowania każdego auta. Nikt z nich nie zmienia danych ani ustawień.')}</p>
        {(data.members.length > 0 || data.invites.length > 0) && (
          <table className="cards"><thead><tr><th>{t('Osoba')}</th><th>{t('Rola')}</th><th>{t('Ostatnie logowanie')}</th><th /></tr></thead><tbody>
            {data.members.map((m) => (
              <tr key={m.id}>
                <td className="title">{m.name ?? m.email}{m.name && <div className="muted" style={{ fontSize: 13 }}>{m.email}</div>}{m.disabled && <div className="error" style={{ fontSize: 13 }}>{t('zablokowane')}</div>}</td>
                <td data-label={t('Rola')}><RoleSelect value={m.role} disabled={busy} label={t('Rola: {name}', { name: m.name ?? m.email })} onChange={(role) => run(() => api(`/api/fleet/team/${m.id}`, { method: 'PATCH', body: { role } }))} /></td>
                <td data-label={t('Logowanie')} className="muted">{m.last_login_at ? fmtDate(m.last_login_at) : t('nigdy')}</td>
                <td><button type="button" className="ghost" disabled={busy} aria-label={t('Usuń: {name}', { name: m.name ?? m.email })} onClick={() => setRemoving(m)}>{t('Usuń')}</button></td>
              </tr>
            ))}
            {data.invites.map((i) => (
              <tr key={i.id}>
                <td className="title">{i.email}</td>
                <td data-label={t('Rola')}>{roleLabel(i.role)}</td>
                <td data-label={t('Zaproszenie')} className="muted">{t('zaproszenie ważne do {d}', { d: fmtDate(i.expires_at) })}</td>
                <td><button type="button" className="ghost" disabled={busy} aria-label={t('Cofnij zaproszenie: {name}', { name: i.email })} onClick={() => run(() => api(`/api/fleet/team/invites/${i.id}`, { method: 'DELETE' }))}>{t('Cofnij')}</button></td>
              </tr>
            ))}
          </tbody></table>
        )}
        {data.mailConfigured ? (
          <form className="row" style={{ marginTop: 14 }} onSubmit={invite}>
            <input type="email" required maxLength={254} style={{ maxWidth: 280 }} autoComplete="off" aria-label={t('Adres e-mail osoby')} placeholder={t('Adres e-mail osoby')} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <RoleSelect value={form.role} label={t('Rola')} onChange={(role) => setForm({ ...form, role })} />
            <button type="submit" disabled={busy}>{busy ? t('Wysyłanie…') : t('Zaproś')}</button>
          </form>
        ) : <p className="muted" style={{ marginBottom: 0 }}>{t('Zaproszenia wymagają poczty (SMTP) ustawionej na serwerze.')}</p>}
        <div aria-live="polite">
          {sent && <p style={{ marginBottom: 0 }}>{t('Wysłaliśmy zaproszenie na {email}. Link działa 7 dni.', { email: sent })}</p>}
          {error && <p className="error" role="alert" style={{ marginBottom: 0 }}>{error}</p>}
        </div>
      </div>
      {removing && (
        <ConfirmDialog title={t('Usunąć dostęp osoby {name}?', { name: removing.name ?? removing.email })} confirm={t('Usuń dostęp')} danger onClose={() => setRemoving(null)}
          onConfirm={async () => { await api(`/api/fleet/team/${removing.id}`, { method: 'DELETE' }); reload(); }}>
          <p>{t('Konto tej osoby zniknie i od razu przestanie działać. Danych aut to nie zmieni. Możesz zaprosić ją ponownie.')}</p>
        </ConfirmDialog>
      )}
    </>
  );
}
