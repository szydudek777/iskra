import { useEffect, useState } from 'react';
import { api, type FuelSettings, type NotifySettings } from '../api';
import { useApi } from '../hooks';
import { currentSubscription, pushSupported, subscribePush, unsubscribePush } from '../push';
import { fmt, fmtDate } from '../format';
import { t, tServer } from '../i18n';

/** Porównanie z autem spalinowym: cena paliwa i spalanie. */
export function FuelSettingsCard() {
  const { data, reload } = useApi<FuelSettings>('/api/settings/fuel');
  const [f, setF] = useState({ price: '', l: '' });
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { if (data) setF({ price: String(data.pricePerL).replace('.', ','), l: String(data.lPer100km).replace('.', ',') }); }, [data]);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/settings/fuel', { method: 'PUT', body: { pricePerL: Number(f.price.replace(',', '.')), lPer100km: Number(f.l.replace(',', '.')) } });
      setMsg(t('Zapisano')); reload();
    } catch (err) { setMsg((err as Error).message); }
  };
  return (
    <div className="card">
      <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>{t('Do porównania kosztów w jazdach, ładowaniach i analizie: ile kosztowałby ten sam dystans autem spalinowym (np. Twoim poprzednim).')}{data && <>{' '}{t('Teraz: {v} za 100 km.', { v: fmt(data.lPer100km * data.pricePerL, 2, 'zł') })}</>}
      </p>
      <form className="row" onSubmit={save}>
        <label className="muted" style={{ fontSize: 13 }}>{t('Cena paliwa (zł/l)')}<input style={{ maxWidth: 130 }} inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></label>
        <label className="muted" style={{ fontSize: 13 }}>{t('Spalanie (l/100 km)')}<input style={{ maxWidth: 130 }} inputMode="decimal" value={f.l} onChange={(e) => setF({ ...f, l: e.target.value })} /></label>
        <button type="submit" style={{ alignSelf: 'flex-end' }}>{t('Zapisz')}</button>
        {msg && <span className="muted" style={{ alignSelf: 'flex-end' }}>{msg}</span>}
      </form>
    </div>
  );
}

interface LogRow { id: number; kind: string; title: string; body: string; sent_at: string }

/** Powiadomienia push: włączenie na tym urządzeniu, wybór rodzajów i ostatnio wysłane. */
export function NotificationsCard() {
  const { data: cfg, reload } = useApi<NotifySettings>('/api/settings/notifications');
  const { data: log, reload: reloadLog } = useApi<LogRow[]>('/api/notifications');
  const { data: devices, reload: reloadDevices } = useApi<unknown[]>('/api/push/devices');
  const [subscribed, setSubscribed] = useState<boolean | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { currentSubscription().then((s) => setSubscribed(!!s)); }, []);

  const set = async (patch: Partial<NotifySettings>) => { await api('/api/settings/notifications', { method: 'PUT', body: patch }); reload(); };
  const toggleDevice = async () => {
    setMsg(null);
    try {
      if (subscribed) { await unsubscribePush(); setSubscribed(false); setMsg(t('Wyłączono na tym urządzeniu.')); }
      else { await subscribePush(); setSubscribed(true); setMsg(t('Włączono. Wysłałem powiadomienie testowe.')); await api('/api/push/test', { method: 'POST' }); }
      reloadDevices();
    } catch (e) { setMsg((e as Error).message); }
  };
  const test = async () => {
    const r = await api<{ sent: number; failed: number }>('/api/push/test', { method: 'POST' });
    setMsg(r.sent ? t('Wysłano na {n} urządz.', { n: r.sent }) : t('Brak urządzeń z włączonymi powiadomieniami.')); reloadLog();
  };

  return (
    <div className="card">
      <div className="row">
        <button onClick={toggleDevice} disabled={subscribed === null}>{subscribed ? t('Wyłącz na tym urządzeniu') : t('Włącz na tym urządzeniu')}</button>
        <button className="ghost" onClick={test}>{t('Wyślij test')}</button>
        <span className="muted" style={{ fontSize: 13 }}>{t('Urządzenia:')}{' '}{devices?.length ?? 0}</span>
      </div>
      {msg && <p className="muted" style={{ fontSize: 13 }}>{msg}</p>}
      {!pushSupported() && <p className="muted" style={{ fontSize: 13 }}>{t('Ta przeglądarka nie obsługuje powiadomień. Na iPhonie dodaj aplikację Mileva do ekranu początkowego (Udostępnij → Do ekranu początkowego) i włącz je w otwartej stamtąd aplikacji.')}</p>}
      {cfg && (
        <div style={{ marginTop: 10 }}>
          <label className="switch-row"><input type="checkbox" checked={cfg.unlocked} onChange={(e) => set({ unlocked: e.target.checked })} />{t('Auto stoi niezamknięte dłużej niż')}<input style={{ width: 70, padding: '6px 8px' }} inputMode="numeric" defaultValue={cfg.unlockedMinutes}
              onBlur={(e) => { const n = Number(e.target.value); if (n >= 1 && n <= 240) set({ unlockedMinutes: n }); }} /> min</label>
          <label className="switch-row"><input type="checkbox" checked={cfg.rain} onChange={(e) => set({ rain: e.target.checked })} />{t('Pada deszcz, a szyby są otwarte')}</label>
          <label className="switch-row"><input type="checkbox" checked={cfg.update} onChange={(e) => set({ update: e.target.checked })} />{t('Dostępna nowa aktualizacja oprogramowania')}</label>
        </div>
      )}
      <p className="muted" style={{ fontSize: 13 }}>{t('Pogodę sprawdzamy w serwisie Open-Meteo tylko wtedy, gdy auto stoi z otwartymi szybami (wysyłana jest wtedy przybliżona lokalizacja auta).')}</p>
      {log && log.length > 0 && (
        <>
          <h3 style={{ marginTop: 14 }}>{t('Ostatnie powiadomienia')}</h3>
          <ul style={{ paddingLeft: 18, margin: 0, fontSize: 13 }}>
            {log.slice(0, 8).map((l) => <li key={l.id}><span className="muted">{fmtDate(l.sent_at)}</span> · <b>{tServer(l.title)}</b> {tServer(l.body)}</li>)}
          </ul>
        </>
      )}
    </div>
  );
}
