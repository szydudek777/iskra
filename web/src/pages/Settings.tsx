import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { APP_VERSION, releasesFor } from '../changelog';
import CarPhoto, { PHOTOS, autoLook, carLook, teslaRenders } from '../components/CarPhoto';
import { api, type Me, type Place } from '../api';
import VehicleSetup from '../components/VehicleSetup';
import GuideVideo from '../components/GuideVideo';
import TwoFactorCard from '../components/TwoFactorCard';
import ApiKeysCard from '../components/ApiKeysCard';
import { PrivacyCard } from '../components/Privacy';
import { ChangeEmail, ChangePassword } from './Login';
import { useVehicle } from '../vehicle';
import { useApi } from '../hooks';
import { fmt } from '../format';
import { FuelSettingsCard, NotificationsCard } from '../components/SettingsExtras';

export default function Settings({ me, onLogout }: { me: Me; onLogout: () => void }) {
  const [params] = useSearchParams();
  const { vehicles, vehicle, reload: reloadVehicles } = useVehicle();
  const { data: places, reload: reloadPlaces } = useApi<Place[]>('/api/places');
  const { data: cfg } = useApi<{ defaultPricePerKwh: number; defaultFastPricePerKwh: number }>('/api/config');
  const [msg, setMsg] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', coords: '', price: '' });

  const sync = async () => {
    try {
      const r = await api<{ vehicles: { taken: boolean }[] }>('/api/vehicles/sync', { method: 'POST' });
      const taken = r.vehicles.filter((v) => v.taken).length;
      setMsg(`Znaleziono aut: ${r.vehicles.length}.${taken ? ` ${taken} z nich jest już przypisanych do innego konta w EVoke i nie zostały dodane.` : ''}`);
      reloadVehicles();
    }
    catch (e) { setMsg((e as Error).message); }
  };

  const addPlace = async (e: React.FormEvent) => {
    e.preventDefault();
    const [lat, lon] = form.coords.split(',').map((x) => Number(x.trim()));
    if (!form.name || Number.isNaN(lat) || Number.isNaN(lon)) return setMsg('Podaj nazwę i współrzędne w formacie "52.2297, 21.0122"');
    await api('/api/places', { method: 'POST', body: { name: form.name, lat, lon, price_per_kwh: form.price ? Number(form.price.replace(',', '.')) : null } });
    setForm({ name: '', coords: '', price: '' });
    reloadPlaces();
  };

  const useCurrent = () => {
    const loc = vehicle?.summary.location;
    if (loc) setForm((f) => ({ ...f, coords: `${loc.lat.toFixed(5)}, ${loc.lon.toFixed(5)}` }));
  };

  const saveBattery = async (vin: string, value: string) => {
    const n = Number(value.replace(',', '.'));
    if (n > 0) { await api(`/api/vehicles/${vin}`, { method: 'PATCH', body: { battery_kwh: n } }); reloadVehicles(); }
  };
  // „tesla” = wizualizacja z Tesli (wybrane wcześniej zdjęcie zostaje jako zapas), inne = zdjęcie
  const saveLook = async (vin: string, look: string) => {
    const body = look === 'tesla' ? { tesla_image: true } : { look, tesla_image: false };
    await api(`/api/vehicles/${vin}`, { method: 'PATCH', body }); reloadVehicles();
  };
  const refreshLook = async (vin: string) => {
    try {
      const r = await api<{ codes: number; config: boolean }>(`/api/vehicles/${vin}/look`, { method: 'POST' });
      setMsg(r.codes || r.config ? 'Pobrano kolor, felgi i wersję auta z Tesli.'
        : 'Tesla nie podała jeszcze wyglądu auta. Spróbuj, gdy auto będzie online (EVoke ponawia próbę automatycznie).');
      reloadVehicles();
    } catch (e) { setMsg((e as Error).message); }
  };
  const saveName = async (vin: string, name: string) => {
    if (name.trim()) { await api(`/api/vehicles/${vin}`, { method: 'PATCH', body: { name: name.trim() } }); reloadVehicles(); }
  };

  return (
    <>
      <h1>Ustawienia</h1>
      {params.get('tesla') === 'ok' && <p className="pill on">Konto Tesli połączone</p>}
      {params.get('taken') && <p className="muted">Auta przypisane już do innego konta w EVoke: {params.get('taken')}. Nie zostały dodane.</p>}
      {params.get('tesla_error') && <p className="error">Błąd logowania do Tesli: {params.get('tesla_error')}</p>}
      {msg && <p className="muted">{msg}</p>}

      <h2>Konto Tesli</h2>
      <div className="card">
        {!me.teslaConfigured ? (
          <p className="muted">Brak danych aplikacji Tesla (TESLA_CLIENT_ID / TESLA_CLIENT_SECRET) w pliku .env na serwerze.</p>
        ) : (
          <div className="row">
            <span className={`pill ${me.teslaConnected ? 'on' : 'off'}`}>{me.teslaConnected ? 'połączone' : 'niepołączone'}</span>
            <a href="/auth/tesla"><button>{me.teslaConnected ? 'Połącz ponownie' : 'Połącz z Teslą'}</button></a>
            {me.teslaConnected && <button className="ghost" onClick={sync}>Odśwież listę aut</button>}
            {me.teslaConnected && <button className="ghost" onClick={async () => {
              if (!confirm('Odłączyć konto Tesli? Auta przestaną wysyłać dane do EVoke do czasu ponownego połączenia i włączenia telemetrii.')) return;
              const wipe = confirm('Usunąć też całą historię aut (jazdy, ładowania, baterię)?\n\nOK = usuń historię, Anuluj = zostaw historię.');
              await api(`/api/tesla${wipe ? '?deleteHistory=1' : ''}`, { method: 'DELETE' }); onLogout();
            }}>Odłącz</button>}
          </div>
        )}
        <p className="muted" style={{ fontSize: 13 }}>Logujesz się na stronie Tesli. Aplikacja nie widzi Twojego hasła, dostaje tylko token z wybranymi uprawnieniami.</p>
      </div>

      <h2>Auta</h2>
      <div className="card">
        <table className="cards"><thead><tr><th>Nazwa</th><th>VIN</th><th>Pojemność nowej baterii (kWh)</th><th>Wygląd</th></tr></thead><tbody>
          {vehicles?.map((v) => (
            <tr key={v.vin}>
              <td data-label="Nazwa"><input style={{ maxWidth: 220 }} defaultValue={v.name ?? ''} placeholder="np. Model 3" onBlur={(e) => saveName(v.vin, e.target.value)} /></td>
              <td data-label="VIN" className="muted">{v.vin}</td>
              <td data-label="Pojemność (kWh)"><input style={{ maxWidth: 120 }} inputMode="decimal" defaultValue={v.battery_kwh ?? ''} placeholder="np. 75" onBlur={(e) => saveBattery(v.vin, e.target.value)} /></td>
              <td data-label="Wygląd">
                <div className="paint-pick">
                  <div className="paint-preview"><CarPhoto look={carLook(v)} renders={teslaRenders(v)} credit={false} /></div>
                  <div className="stack">
                    <select value={teslaRenders(v).length ? 'tesla' : v.look ?? ''} onChange={(e) => saveLook(v.vin, e.target.value)}>
                      {!!v.tesla_images?.length && <option value="tesla">Z Tesli: {v.paint_name ?? 'Twój kolor i felgi'}</option>}
                      <option value="">Zdjęcie: automatycznie ({PHOTOS[autoLook(v)].label})</option>
                      {Object.entries(PHOTOS).map(([k, p]) => <option key={k} value={k}>Zdjęcie: {p.label}</option>)}
                    </select>
                    {me.teslaConnected && <button className="ghost small" onClick={() => refreshLook(v.vin)}>Pobierz wygląd z Tesli</button>}
                  </div>
                </div>
              </td></tr>
          ))}
        </tbody></table>
        <h3 style={{ marginTop: 18 }}>Klucz i telemetria</h3>
        {vehicles?.map((v) => (
          <div key={v.vin} className="row" style={{ alignItems: 'flex-start', padding: '8px 0', borderTop: '1px solid var(--glass-line)' }}>
            <div style={{ minWidth: 160 }}><b>{v.name ?? v.vin}</b><div className="muted" style={{ fontSize: 12 }}>{v.vin}</div></div>
            <VehicleSetup vin={v.vin} keyUrl={me.keyUrl ?? ''} />
          </div>
        ))}
        <p className="muted" style={{ fontSize: 13 }}>
          Nowe auto: najpierw na telefonie z aplikacją Tesla otwórz „Dodaj klucz” i zatwierdź klucz EVoke w aucie, potem kliknij „Włącz telemetrię”.
        </p>
        <details className="guide-details">
          <summary>Obejrzyj film: pierwsze kroki z EVoke (2 min)</summary>
          <GuideVideo compact />
        </details>
        <p className="muted" style={{ fontSize: 13 }}>Pojemność nowej baterii służy do liczenia degradacji i szacowania zużycia, gdy auto nie raportuje energii w kWh.</p>
      </div>

      <h2>Miejsca i ceny prądu</h2>
      <div className="card">
        <p className="muted" style={{ fontSize: 13 }}>
          Nazwane miejsca grupują trasy (np. Dom → Praca) i ustalają cenę ładowania. Poza nimi: {fmt(cfg?.defaultPricePerKwh, 2, 'zł/kWh')} (AC), {fmt(cfg?.defaultFastPricePerKwh, 2, 'zł/kWh')} (DC).
        </p>
        <table className="cards"><thead><tr><th>Nazwa</th><th>Współrzędne</th><th>Cena</th><th /></tr></thead><tbody>
          {places?.map((p) => (
            <tr key={p.id}><td className="title">{p.name}</td><td data-label="Współrzędne" className="muted">{p.lat.toFixed(4)}, {p.lon.toFixed(4)}</td><td data-label="Cena">{fmt(p.price_per_kwh, 2, 'zł/kWh')}</td>
              <td><button className="ghost" onClick={async () => { await api(`/api/places/${p.id}`, { method: 'DELETE' }); reloadPlaces(); }}>Usuń</button></td></tr>
          ))}
        </tbody></table>
        <form className="row" style={{ marginTop: 12 }} onSubmit={addPlace}>
          <input style={{ maxWidth: 160 }} placeholder="Nazwa, np. Dom" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input style={{ maxWidth: 220 }} placeholder="52.2297, 21.0122" value={form.coords} onChange={(e) => setForm({ ...form, coords: e.target.value })} />
          <input style={{ maxWidth: 130 }} placeholder="zł/kWh" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
          <button type="button" className="ghost" onClick={useCurrent}>Pozycja wybranego auta</button>
          <button type="submit">Dodaj</button>
        </form>
      </div>

      <h2>Porównanie z autem spalinowym</h2>
      <FuelSettingsCard />

      <h2>Powiadomienia</h2>
      <NotificationsCard />

      {me.user?.isAdmin && (
        <>
          <h2>Administracja</h2>
          <Link to="/admin" className="card between" style={{ display: 'flex' }}>
            <div>
              <div>Użytkownicy</div>
              <p className="muted" style={{ fontSize: 13, margin: '6px 0 0' }}>Zakładanie kont, nowe hasła, blokowanie i usuwanie</p>
            </div>
            <span aria-hidden style={{ fontSize: 22, color: 'var(--muted)' }}>›</span>
          </Link>
          <Link to="/admin/api" className="card between" style={{ display: 'flex', marginTop: 10 }}>
            <div>
              <div>Zapytania do Tesli</div>
              <p className="muted" style={{ fontSize: 13, margin: '6px 0 0' }}>Liczba zapytań, sygnały telemetrii i szacowany koszt Fleet API</p>
            </div>
            <span aria-hidden style={{ fontSize: 22, color: 'var(--muted)' }}>›</span>
          </Link>
        </>
      )}

      <h2>Klucze API</h2>
      <ApiKeysCard />

      <h2>Wersja aplikacji</h2>
      <Link to="/changelog" className="card between" style={{ display: 'flex' }}>
        <div>
          <div className="row" style={{ gap: 10 }}><span className="version-chip big">v{APP_VERSION}</span><span className="muted" style={{ fontSize: 13 }}>Co nowego</span></div>
          <p className="muted" style={{ fontSize: 13, margin: '10px 0 0' }}>{releasesFor(!!me.user?.isAdmin)[0]?.sections[0]?.items[0] ?? 'Historia zmian aplikacji'}</p>
        </div>
        <span aria-hidden style={{ fontSize: 22, color: 'var(--muted)' }}>›</span>
      </Link>

      <h2>Prywatność i dane</h2>
      <PrivacyCard me={me} onChange={onLogout} onDeleted={onLogout} />
      <p className="muted" style={{ fontSize: 13 }}>Zasady przetwarzania danych opisuje polityka prywatności EVoke.</p>

      <h2>Moje konto</h2>
      <div className="card">
        <p style={{ marginTop: 0 }}>Zalogowano jako <b>{me.user?.name ?? me.user?.email}</b>{me.user?.name && <span className="muted"> ({me.user.email})</span>}</p>
        {me.user && !me.user.email.includes('@') && <p className="error" style={{ fontSize: 13 }}>Logujesz się loginem „{me.user.email}”. Ustaw poniżej swój adres e-mail, który będzie loginem.</p>}
        <h3>E-mail (login)</h3>
        <ChangeEmail current={me.user?.email ?? ''} onDone={onLogout} />
        <h3>Zmiana hasła</h3>
        <ChangePassword onDone={() => undefined} />
        <h3 style={{ marginTop: 18 }}>Weryfikacja dwuetapowa</h3>
        <TwoFactorCard onChange={() => undefined} />
        <div className="row" style={{ marginTop: 16 }}>
          <button className="ghost" onClick={async () => { await api('/api/logout', { method: 'POST' }); onLogout(); }}>Wyloguj</button>
        </div>
      </div>
    </>
  );
}
