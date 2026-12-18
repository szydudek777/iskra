import { useState } from 'react';
import { api, type Me } from '../api';
import Logo from './Logo';
import { AuthScreen } from '../pages/Login';
import { t } from '../i18n';

/**
 * Ekran zgody na zapis lokalizacji, pokazywany raz po zalogowaniu (RODO, umowa Tesla Fleet API §9.3.5).
 * Do czasu decyzji Iskra nie zapisuje położenia aut.
 */
export function LocationConsentScreen({ onDone }: { onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const decide = async (consent: boolean) => {
    setBusy(true); setErr(null);
    try { await api('/api/account/location-consent', { method: 'PUT', body: { consent } }); onDone(); }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  return (
    <AuthScreen>
      <div className="auth-card">
        <div className="auth-card-head">
          <Logo className="logo" />
          <div><h2>{t('Lokalizacja auta')}</h2><p className="muted">{t('Zdecyduj, czy Mileva może zapisywać, gdzie jest Twoje auto.')}</p></div>
        </div>
        <p style={{ margin: 0 }}>{t('Za Twoją zgodą Mileva zapisuje położenie aut, żeby pokazać:')}</p>
        <ul className="consent-list">
          <li>{t('trasy jazd na mapie i powtarzające się przejazdy,')}</li>
          <li>{t('miejsca ładowania i ich koszt (np. Dom, Praca),')}</li>
          <li>{t('pozycję auta na panelu i powiadomienie o deszczu przy otwartych szybach.')}</li>
        </ul>
        <p className="muted" style={{ fontSize: 13, margin: 0 }}>{t('Bez zgody Mileva nadal pokazuje baterię, ładowania, przebieg i zużycie energii, ale bez map i miejsc. Jeśli z auta korzystają inne osoby, ich trasy też będą zapisywane: powiedz im o tym. Zgodę możesz wycofać w każdej chwili w Ustawieniach → Prywatność i dane.')}</p>
        {err && <div className="error">{err}</div>}
        <button disabled={busy} onClick={() => decide(true)}>{t('Zgadzam się na zapis lokalizacji')}</button>
        <button className="ghost" disabled={busy} onClick={() => decide(false)}>{t('Nie zgadzam się')}</button>
      </div>
    </AuthScreen>
  );
}

/** Ustawienia → Prywatność i dane: zgoda na lokalizację, eksport danych, usunięcie konta. */
export function PrivacyCard({ me, onChange, onDeleted }: { me: Me; onChange: () => void; onDeleted: () => void }) {
  const consent = me.user?.locationConsent === true;
  const [withdraw, setWithdraw] = useState(false);
  const [wipe, setWipe] = useState(false);
  const [del, setDel] = useState(false);
  const [f, setF] = useState({ password: '', code: '' });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const setConsent = async (value: boolean, deleteHistory = false) => {
    setMsg(null);
    try {
      await api('/api/account/location-consent', { method: 'PUT', body: { consent: value, deleteHistory } });
      setWithdraw(false); setWipe(false);
      setMsg({ ok: true, text: value ? t('Mileva zapisuje lokalizację aut.') : deleteHistory ? t('Zgoda wycofana, historia położenia usunięta.') : t('Zgoda wycofana. Nowe położenia nie są zapisywane.') });
      onChange();
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  };

  const deleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirm(t('Na pewno usunąć konto? Auta, cała historia i ustawienia znikną bezpowrotnie (z kopii zapasowych najpóźniej po 14 dniach).'))) return;
    setMsg(null);
    try {
      await api('/api/account/delete', { method: 'POST', body: { current: f.password, code: f.code } });
      onDeleted();
    } catch (err) { setMsg({ ok: false, text: (err as Error).message }); setF((x) => ({ ...x, code: '' })); }
  };

  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>{t('Lokalizacja aut')}</h3>
      <div className="row between" style={{ marginBottom: 8 }}>
        <span className={`pill ${consent ? 'on' : 'off'}`} style={{ padding: '4px 10px' }}>{consent ? t('Zapisywana') : t('Nie zapisywana')}</span>
      </div>
      {consent ? (
        !withdraw ? (
          <button className="ghost" onClick={() => setWithdraw(true)}>{t('Wycofaj zgodę')}</button>
        ) : (
          <div className="stack-form">
            <p className="muted" style={{ fontSize: 14, margin: 0 }}>{t('Mileva przestanie zapisywać położenie aut. Trasy na mapach, miejsca i powiadomienia o deszczu przestaną działać.')}</p>
            <label className="switch-row"><input type="checkbox" checked={wipe} onChange={(e) => setWipe(e.target.checked)} />{t('Usuń też zapisaną historię położenia (trasy, współrzędne jazd i ładowań, miejsca). Statystyki jazd zostaną.')}</label>
            <div className="row">
              <button onClick={() => setConsent(false, wipe)}>{t('Wycofaj zgodę')}</button>
              <button className="ghost" onClick={() => { setWithdraw(false); setWipe(false); }}>{t('Anuluj')}</button>
            </div>
          </div>
        )
      ) : (
        <>
          <p className="muted" style={{ fontSize: 14 }}>{t('Za zgodą Mileva zapisuje położenie aut: trasy na mapie, miejsca ładowania, pozycję na panelu.')}</p>
          <button onClick={() => setConsent(true)}>{t('Zgadzam się na zapis lokalizacji')}</button>
        </>
      )}

      <h3 style={{ marginTop: 24 }}>{t('Moje dane')}</h3>
      <p className="muted" style={{ fontSize: 14 }}>{t('Pobierz wszystkie dane swojego konta i aut w jednym pliku (JSON). Hasła i klucze dostępu nie są w nim zapisywane.')}</p>
      <a href="/api/account/export" download><button className="ghost" type="button">{t('Pobierz moje dane')}</button></a>

      <h3 style={{ marginTop: 24 }}>{t('Usunięcie konta')}</h3>
      {!del ? (
        <>
          <p className="muted" style={{ fontSize: 14 }}>{t('Usuwa konto, auta i całą ich historię. Auta przestają wysyłać dane do Milevy. Tego nie da się cofnąć.')}</p>
          <p className="muted" style={{ fontSize: 14 }}>{t('Dane usuwamy od razu. Z kopii zapasowych serwera znikają najpóźniej po 14 dniach.')}</p>
          <button className="ghost danger" onClick={() => setDel(true)}>{t('Usuń konto')}</button>
        </>
      ) : (
        <form className="stack-form" onSubmit={deleteAccount}>
          <p className="muted" style={{ fontSize: 14, margin: 0 }}>{me.user?.twoFactor ? t('Potwierdź hasłem i kodem z aplikacji. Jeśli chcesz zachować dane, najpierw je pobierz.') : t('Potwierdź hasłem. Jeśli chcesz zachować dane, najpierw je pobierz.')}</p>
          <input type="password" autoComplete="current-password" placeholder={t('Obecne hasło')} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoFocus />
          {me.user?.twoFactor && (
            <input inputMode="numeric" autoComplete="one-time-code" placeholder={t('Kod z aplikacji lub kod zapasowy')} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} />
          )}
          <div className="row">
            <button type="submit" className="danger">{t('Usuń konto na zawsze')}</button>
            <button type="button" className="ghost" onClick={() => { setDel(false); setF({ password: '', code: '' }); }}>{t('Anuluj')}</button>
          </div>
        </form>
      )}
      {msg && <p className={msg.ok ? 'muted' : 'error'} style={{ fontSize: 14 }}>{msg.text}</p>}
    </div>
  );
}
