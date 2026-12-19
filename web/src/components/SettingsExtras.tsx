import { useEffect, useState } from 'react';
import { api, type FuelPriceMonth, type FuelSettings, type NotifySettings } from '../api';
import { useApi } from '../hooks';
import { currentSubscription, pushSupported, subscribePush, unsubscribePush } from '../push';
import { fmt, fmtDate, monthName } from '../format';
import { locale, t, tServer } from '../i18n';

/** Kraje z Biuletynu Naftowego KE (EU = średnia Unii); kolejność jak na liście w Ustawieniach. */
const FUEL_COUNTRIES = ['PL', 'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT',
  'LV', 'LT', 'LU', 'MT', 'NL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE', 'EU'];

const countryName = (code: string) => {
  if (code === 'EU') return t('Średnia Unii Europejskiej');
  try { return new Intl.DisplayNames([locale()], { type: 'region' }).of(code) ?? code; } catch { return code; }
};

/** Porównanie z autem spalinowym: spalanie oraz średnia cena paliwa z kraju (co miesiąc) albo cena wpisana ręcznie. */
export function FuelSettingsCard() {
  const { data, reload } = useApi<FuelSettings>('/api/settings/fuel');
  const [f, setF] = useState({ source: 'auto' as FuelSettings['source'], country: 'PL', fuelType: 'petrol' as FuelSettings['fuelType'], price: '', l: '' });
  const [msg, setMsg] = useState<string | null>(null);
  const { data: prices } = useApi<FuelPriceMonth[]>(`/api/fuel-prices?country=${f.country}&fuel=${f.fuelType}&months=12`);
  useEffect(() => {
    if (data) setF({ source: data.source, country: data.country, fuelType: data.fuelType, price: String(data.pricePerL).replace('.', ','), l: String(data.lPer100km).replace('.', ',') });
  }, [data]);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/api/settings/fuel', { method: 'PUT', body: {
        source: f.source, country: f.country, fuelType: f.fuelType,
        pricePerL: Number(f.price.replace(',', '.')), lPer100km: Number(f.l.replace(',', '.')),
      } });
      setMsg(t('Zapisano')); reload();
    } catch (err) { setMsg(tServer((err as Error).message)); }
  };
  const cur = data?.current;
  const label = { fontSize: 13, display: 'flex', flexDirection: 'column' as const, gap: 4 };
  return (
    <div className="card">
      <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
        {t('Do porównania kosztów w jazdach, ładowaniach i analizie: ile kosztowałby ten sam dystans autem spalinowym (np. Twoim poprzednim).')}
        {' '}{t('Podaj tylko średnie spalanie. Cenę paliwa aplikacja pobiera raz w miesiącu: to średnia cena w wybranym kraju, a każdy miesiąc w historii liczy się po cenie z tamtego miesiąca.')}
      </p>
      {cur && (
        <p style={{ fontSize: 14 }}>
          {t('Teraz: {p} za litr, {v} za 100 km.', { p: fmt(cur.pricePerL, 2, 'zł'), v: fmt(cur.per100km, 2, 'zł') })}{' '}
          <span className="muted">
            {cur.priceKind === 'manual' ? t('Cena wpisana ręcznie.')
              : cur.priceKind === 'estimate' && cur.priceMonth ? t('Miesiąc jeszcze trwa, więc liczymy go po średniej z: {m}.', { m: monthName(cur.priceMonth, true) })
              : cur.priceMonth ? t('Średnia z: {m}.', { m: monthName(cur.priceMonth, true) }) : null}
          </span>
        </p>
      )}
      <form className="row" onSubmit={save} style={{ alignItems: 'flex-end' }}>
        <label className="muted" style={label}>{t('Spalanie (l/100 km)')}<input style={{ maxWidth: 130 }} inputMode="decimal" value={f.l} onChange={(e) => setF({ ...f, l: e.target.value })} /></label>
        <label className="muted" style={label}>{t('Cena paliwa')}
          <select value={f.source} onChange={(e) => setF({ ...f, source: e.target.value as FuelSettings['source'] })}>
            <option value="auto">{t('Średnia z kraju, co miesiąc')}</option>
            <option value="manual">{t('Wpisana ręcznie')}</option>
          </select>
        </label>
        <label className="muted" style={label}>{t('Paliwo')}
          <select value={f.fuelType} onChange={(e) => setF({ ...f, fuelType: e.target.value as FuelSettings['fuelType'] })}>
            <option value="petrol">{t('Benzyna 95')}</option>
            <option value="diesel">{t('Diesel')}</option>
          </select>
        </label>
        {f.source === 'auto' ? (
          <label className="muted" style={label}>{t('Kraj')}
            <select value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })}>
              {FUEL_COUNTRIES.map((c) => <option key={c} value={c}>{countryName(c)}</option>)}
            </select>
          </label>
        ) : (
          <label className="muted" style={label}>{t('Cena paliwa (zł/l)')}<input style={{ maxWidth: 130 }} inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></label>
        )}
        <button type="submit">{t('Zapisz')}</button>
        {msg && <span className="muted">{msg}</span>}
      </form>
      {f.source === 'auto' && prices && (
        prices.length ? (
          <details style={{ marginTop: 12 }}>
            <summary className="muted" style={{ fontSize: 13, cursor: 'pointer' }}>{t('Średnie ceny w ostatnich miesiącach')}</summary>
            <table style={{ marginTop: 8 }}><thead><tr><th>{t('Miesiąc')}</th><th>{t('zł/l')}</th><th>{t('€/l')}</th></tr></thead>
              <tbody>{prices.map((p) => (
                <tr key={p.month}><td>{monthName(p.month, true)}</td><td>{fmt(p.plnPerL, 2)}</td><td>{fmt(p.eurPerL, 3)}</td></tr>
              ))}</tbody>
            </table>
            <p className="muted" style={{ fontSize: 12 }}>{t('Źródło: {s} (ceny z podatkami, przeliczone na złote po kursie z biuletynu).', { s: data?.sourceName ?? 'Weekly Oil Bulletin' })}</p>
          </details>
        ) : (
          <p className="muted" style={{ fontSize: 13 }}>{t('Ceny z kraju jeszcze się nie pobrały. Do tego czasu liczymy po cenie {p} zł/l.', { p: f.price || '–' })}</p>
        )
      )}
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
