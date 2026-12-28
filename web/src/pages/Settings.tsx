import { trialText } from '../trial';
import { useEffect, useState } from 'react';
import { NOTIFICATIONS_ENABLED } from '../push';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { USER_RELEASES } from '../changelog';
import { APP_VERSION } from '../version';
import CarPhoto, { PHOTOS, autoLook, carLook, teslaRenders } from '../components/CarPhoto';
import { api, type Me, type Place, type Vehicle } from '../api';
import FleetSelf from '../components/FleetSelf';
import { roleLabel } from '../components/FleetTeam';
import ConfirmDialog from '../components/ConfirmDialog';
import { SaleNotice, SoldCars, SoldDialog } from '../components/CarSale';
import VehicleSetup from '../components/VehicleSetup';
import GuideVideo from '../components/GuideVideo';
import { TourButton, useTour } from '../components/Tour';
import TwoFactorCard from '../components/TwoFactorCard';
import ApiKeysCard from '../components/ApiKeysCard';
import ImportCard from '../components/ImportCard';
import { PrivacyCard } from '../components/Privacy';
import { ChangeEmail, ChangePassword } from './Login';
import { useVehicle } from '../vehicle';
import { useApi } from '../hooks';
import { fmt } from '../format';
import { FuelSettingsCard, MailAlertsSection, NotificationsCard } from '../components/SettingsExtras';
import { getLang, LangSwitch, t } from '../i18n';

function LanguageCard() {
  return (
    <>
      <h2>{t('Język aplikacji')}</h2>
      <div className="card row between" style={{ display: 'flex' }}>
        <p className="muted" style={{ fontSize: 13, margin: 0, flex: 1, minWidth: 200 }}>{t('Język interfejsu wybieramy automatycznie według języka przeglądarki. Tutaj możesz go zmienić; wybór zapamiętamy na tym urządzeniu.')}</p>
        <LangSwitch />
      </div>
    </>
  );
}

function VersionCard() {
  return (
    <>
      <h2>{t('Wersja aplikacji')}</h2>
      <Link to="/changelog" className="card between" style={{ display: 'flex' }}>
        <div>
          <div className="row" style={{ gap: 10 }}><span className="version-chip big">v{APP_VERSION}</span><span className="muted" style={{ fontSize: 13 }}>{t('Co nowego')}</span></div>
          <p className="muted" style={{ fontSize: 13, margin: '10px 0 0' }}>{(getLang() === 'pl' && USER_RELEASES[0]?.sections[0]?.items[0]) || t('Historia zmian aplikacji')}</p>
        </div>
        <span aria-hidden style={{ fontSize: 22, color: 'var(--muted)' }}>›</span>
      </Link>
    </>
  );
}

function AccountCard({ me, onLogout }: { me: Me; onLogout: () => void }) {
  return (
    <>
      <h2 id="account">{t('Moje konto')}</h2>
      <div className="card">
        <div className="row between">
          <p style={{ margin: 0, minWidth: 0, overflowWrap: 'anywhere' }}>{t('Zalogowano jako')}{' '}<b>{me.user?.name ?? me.user?.email}</b>{me.user?.name && <span className="muted"> ({me.user.email})</span>}</p>
          <button className="ghost" onClick={async () => { await api('/api/logout', { method: 'POST' }); onLogout(); }}>{t('Wyloguj')}</button>
        </div>
        {trialText(me) && <p style={{ margin: '10px 0 0' }}>{trialText(me)}</p>}
        {me.subscription?.available && <p style={{ margin: '10px 0 0' }}><Link to="/subscription" className="text-link">{t('Abonament i płatności')}</Link></p>}
        {me.user && !me.user.email.includes('@') && <p className="error" style={{ fontSize: 13 }}>{t('Logujesz się loginem „')}{me.user.email}{t('”. Ustaw poniżej swój adres e-mail, który będzie loginem.')}</p>}
        <div className="account-grid">
          <section>
            <h3>{t('E-mail (login)')}</h3>
            <ChangeEmail current={me.user?.email ?? ''} onDone={onLogout} />
          </section>
          <section>
            <h3>{t('Zmiana hasła')}</h3>
            <ChangePassword onDone={() => undefined} />
          </section>
          <section className="wide">
            <TwoFactorCard onChange={() => undefined} />
          </section>
        </div>
      </div>
    </>
  );
}

/** Ustawienia osoby z firmy: tylko jej konto. Auta, ceny i integracje ustawia konto firmy. */
function MemberSettings({ me, onLogout }: { me: Me; onLogout: () => void }) {
  const company = me.user!.company!;
  return (
    <>
      <h1>{t('Ustawienia')}</h1>
      <div className="card">
        <p style={{ margin: 0 }}>{company.name ? t('Oglądasz flotę konta {name}. Twoja rola: {role}.', { name: company.name, role: roleLabel(company.role) }) : t('Firma nie ma już dostępu do panelu floty.')}</p>
        <p className="muted" style={{ fontSize: 13, margin: '6px 0 0' }}>{t('Rolę zmienia i konto usuwa osoba, która Cię zaprosiła.')}</p>
      </div>
      <LanguageCard />
      <VersionCard />
      <AccountCard me={me} onLogout={onLogout} />
    </>
  );
}

/** Przełącznik wersji dla firm: do czasu jej ukończenia widzi ją tylko administrator i konta, którym ją włączył. */
function FleetSwitch({ on, onChange }: { on: boolean; onChange: () => Promise<unknown> | void }) {
  const { data: settings, reload } = useApi<{ enabled: boolean; self_service: boolean }>('/api/admin/fleet');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (body: { enabled?: boolean; self_service?: boolean }) => {
    setBusy(true); setError(null);
    try { await api('/api/admin/fleet', { method: 'PUT', body }); reload(); await onChange(); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };
  return (
    <>
    <label className="card between switch-card" style={{ marginBottom: 10 }}>
      <div>
        <div>{t('Flota (wersja dla firm)')}</div>
        <p id="fleet-info" className="muted" style={{ fontSize: 13, margin: '6px 0 0' }}>{t('Włącza zakładkę „Flota” na Twoim koncie. Zwykli użytkownicy jej nie widzą. Wybranemu kontu włączysz ją w Użytkownikach.')}</p>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <input type="checkbox" role="switch" className="switch" aria-describedby="fleet-info" checked={on} disabled={busy} onChange={() => save({ enabled: !on })} />
    </label>
    {on && settings && (
      <label className="card between switch-card" style={{ marginBottom: 10 }}>
        <div>
          <div>{t('Użytkownicy sami włączają flotę')}</div>
          <p id="fleet-self-info" className="muted" style={{ fontSize: 13, margin: '6px 0 0' }}>{t('Każdy zobaczy w Ustawieniach przełącznik „Zarządzam flotą” z cennikiem dla firm. Włącz dopiero wtedy, gdy wersja dla firm będzie gotowa.')}</p>
        </div>
        <input type="checkbox" role="switch" className="switch" aria-describedby="fleet-self-info" checked={settings.self_service} disabled={busy} onChange={() => save({ self_service: !settings.self_service })} />
      </label>
    )}
    </>
  );
}

export default function Settings(props: { me: Me; onLogout: () => void }) {
  return props.me.user?.company ? <MemberSettings {...props} /> : <OwnerSettings {...props} />;
}

function OwnerSettings({ me, onLogout }: { me: Me; onLogout: () => void }) {
  const [params] = useSearchParams();
  const { vehicles, vehicle, reload: reloadVehicles } = useVehicle();
  const { data: places, reload: reloadPlaces } = useApi<Place[]>('/api/places');
  const { data: cfg } = useApi<{ defaultPricePerKwh: number; defaultFastPricePerKwh: number }>('/api/config');
  const { report } = useTour();
  useEffect(() => { if (places) report('place', 'any', places.length > 0); }, [places, report]);
  // Link „Moje konto” z górnego paska (/settings#account): przewijamy po wczytaniu list, bo wydłużają stronę nad tą sekcją
  const { hash, key } = useLocation();
  const loaded = !!vehicles && !!places;
  useEffect(() => { if (loaded && hash === '#account') document.getElementById('account')?.scrollIntoView(); }, [loaded, hash, key]);
  const [msg, setMsg] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', coords: '', price: '' });
  const [removing, setRemoving] = useState<Place | null>(null);
  const [unlinking, setUnlinking] = useState(false);
  const [wipe, setWipe] = useState(false);
  const [selling, setSelling] = useState<Vehicle | null>(null);
  const mine = vehicles?.filter((v) => !v.sold_at);

  const sync = async () => {
    try {
      const r = await api<{ vehicles: { taken: boolean }[] }>('/api/vehicles/sync', { method: 'POST' });
      const taken = r.vehicles.filter((v) => v.taken).length;
      setMsg(t('Znaleziono aut: {n}.', { n: r.vehicles.length }) + (taken ? ' ' + t('{n} z nich jest już przypisanych do innego konta w Milevie i nie zostały dodane.', { n: taken }) : ''));
      reloadVehicles();
    }
    catch (e) { setMsg((e as Error).message); }
  };

  const addPlace = async (e: React.FormEvent) => {
    e.preventDefault();
    const [lat, lon] = form.coords.split(',').map((x) => Number(x.trim()));
    if (!form.name || Number.isNaN(lat) || Number.isNaN(lon)) return setMsg(t('Podaj nazwę i współrzędne w formacie "52.2297, 21.0122"'));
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
      setMsg(r.codes || r.config ? t('Pobrano kolor, felgi i wersję auta z Tesli.')
        : t('Tesla nie podała jeszcze wyglądu auta. Spróbuj, gdy auto będzie online (Mileva ponawia próbę automatycznie).'));
      reloadVehicles();
    } catch (e) { setMsg((e as Error).message); }
  };
  const saveName = async (vin: string, name: string) => {
    if (name.trim()) { await api(`/api/vehicles/${vin}`, { method: 'PATCH', body: { name: name.trim() } }); reloadVehicles(); }
  };

  return (
    <>
      <h1>{t('Ustawienia')}</h1>
      {params.get('tesla') === 'ok' && <p className="pill on">{t('Konto Tesli połączone')}</p>}
      {params.get('tesla') === 'account' && <p className="error">{t('Na tym koncie Tesli nie ma żadnego z Twoich aut, więc zostało poprzednie połączenie. Wyloguj się z Tesli w przeglądarce albo użyj okna prywatnego i zaloguj się na konto, na którym są auta.')}</p>}
      {params.get('taken') && <p className="muted">{t('Auta przypisane już do innego konta w Milevie: {vins}. Nie zostały dodane.', { vins: params.get('taken') ?? '' })}</p>}
      {params.get('tesla_error') && <p className="error">{t('Błąd logowania do Tesli:')}{' '}{params.get('tesla_error')}</p>}
      {msg && <p className="muted">{msg}</p>}

      {removing && (
        <ConfirmDialog title={t('Usunąć miejsce „{name}”?', { name: removing.name })} confirm={t('Usuń miejsce')} danger onClose={() => setRemoving(null)}
          onConfirm={async () => { await api(`/api/places/${removing.id}`, { method: 'DELETE' }); reloadPlaces(); }}>
          <p>{t('Jazdy i ładowania zostaną, ale zamiast nazwy miejsca pokażą adres lub współrzędne.')}</p>
          {removing.price_per_kwh != null && <p>{t('Kolejne ładowania w tym miejscu policzymy po cenie domyślnej, a nie {price}.', { price: fmt(removing.price_per_kwh, 2, 'zł/kWh') })}</p>}
        </ConfirmDialog>
      )}
      {unlinking && (
        <ConfirmDialog title={t('Odłączyć konto Tesli?')} confirm={wipe ? t('Odłącz i usuń historię') : t('Odłącz')} danger={wipe} onClose={() => setUnlinking(false)}
          onConfirm={async () => { await api(`/api/tesla${wipe ? '?deleteHistory=1' : ''}`, { method: 'DELETE' }); onLogout(); }}>
          <p>{t('Auta przestaną wysyłać dane do Milevy do czasu ponownego połączenia i włączenia telemetrii.')}</p>
          <fieldset>
            <legend>{t('Co zrobić z historią aut?')}</legend>
            <label><input type="radio" name="wipe" checked={!wipe} onChange={() => setWipe(false)} /><span>{t('Zostaw historię')}</span></label>
            <label><input type="radio" name="wipe" checked={wipe} onChange={() => setWipe(true)} /><span>{t('Usuń całą historię: jazdy, ładowania i baterię. Tego nie da się cofnąć.')}</span></label>
          </fieldset>
        </ConfirmDialog>
      )}

      {selling && <SoldDialog vehicle={selling} onClose={() => setSelling(null)} onDone={(m) => { setMsg(m); reloadVehicles(); }} />}

      <LanguageCard />

      <h2>{t('Pomoc na start')}</h2>
      <div className="card">
        <div className="row between">
          <p className="muted" style={{ fontSize: 13, margin: 0, flex: 1, minWidth: 200 }}>{t('Samouczek prowadzi po aplikacji krok po kroku: od połączenia Tesli do pierwszych danych.')}</p>
          <div className="row"><TourButton /></div>
        </div>
        <details className="guide-details" style={{ marginBottom: 0 }}>
          <summary>{t('Obejrzyj film: pierwsze kroki z Milevą (4 min)')}</summary>
          <GuideVideo compact />
        </details>
      </div>

      <h2>{t('Konto Tesli')}</h2>
      <div className="card">
        {!me.teslaConfigured ? (
          <p className="muted">{t('Brak danych aplikacji Tesla (TESLA_CLIENT_ID / TESLA_CLIENT_SECRET) w pliku .env na serwerze.')}</p>
        ) : (
          <div className="row" data-tour="tesla">
            <span className={`pill ${me.teslaConnected ? 'on' : 'off'}`}>{me.teslaConnected ? t('połączone') : t('niepołączone')}</span>
            <a href="/auth/tesla" className="btn">{me.teslaConnected ? t('Połącz ponownie') : t('Połącz z Teslą')}</a>
            {me.teslaConnected && <button className="ghost" onClick={sync}>{t('Odśwież listę aut')}</button>}
            {me.teslaConnected && <button className="ghost" onClick={() => { setWipe(false); setUnlinking(true); }}>{t('Odłącz')}</button>}
          </div>
        )}
        {me.teslaReconnect && <p>{t('Mileva ma nową aplikację w Tesli. Kliknij „Połącz ponownie”, a potem przy każdym aucie dodaj klucz i włącz telemetrię. Do tego czasu dane spływają po staremu, a historia zostaje.')}</p>}
        <p className="muted" style={{ fontSize: 13 }}>{t('Logujesz się na stronie Tesli. Aplikacja nie widzi Twojego hasła, dostaje tylko token z wybranymi uprawnieniami.')}</p>
      </div>

      <h2>{t('Auta')}</h2>
      <SaleNotice inSettings />
      <div className="card">
        <table className="cards" data-tour="cars"><thead><tr><th>{t('Nazwa')}</th><th>VIN</th><th>{t('Pojemność nowej baterii (kWh)')}</th><th>{t('Wygląd')}</th></tr></thead><tbody>
          {mine?.map((v) => (
            <tr key={v.vin}>
              <td data-label={t('Nazwa')}><input style={{ maxWidth: 220 }} defaultValue={v.name ?? ''} placeholder={t('np. Model 3')} onBlur={(e) => saveName(v.vin, e.target.value)} /></td>
              <td data-label="VIN"><div className="muted">{v.vin}</div><button type="button" className="ghost small" style={{ marginTop: 6 }} onClick={() => setSelling(v)}>{t('Sprzedałem auto')}</button></td>
              <td data-label={t('Pojemność (kWh)')}><input style={{ maxWidth: 120 }} inputMode="decimal" defaultValue={v.battery_kwh ?? ''} placeholder={t('np. 75')} onBlur={(e) => saveBattery(v.vin, e.target.value)} /></td>
              <td data-label={t('Wygląd')}>
                <div className="paint-pick">
                  <div className="paint-preview"><CarPhoto look={carLook(v)} renders={teslaRenders(v)} credit={false} /></div>
                  <div className="stack">
                    <select value={teslaRenders(v).length ? 'tesla' : v.look ?? ''} onChange={(e) => saveLook(v.vin, e.target.value)}>
                      {!!v.tesla_images?.length && <option value="tesla">{t('Z Tesli: {paint}', { paint: v.paint_name ?? t('Twój kolor i felgi') })}</option>}
                      <option value="">{t('Zdjęcie: automatycznie ({label})', { label: t(PHOTOS[autoLook(v)].label) })}</option>
                      {Object.entries(PHOTOS).map(([k, p]) => <option key={k} value={k}>{t('Zdjęcie: {label}', { label: t(p.label) })}</option>)}
                    </select>
                    {me.teslaConnected && <button className="ghost small" onClick={() => refreshLook(v.vin)}>{t('Pobierz wygląd z Tesli')}</button>}
                  </div>
                </div>
              </td></tr>
          ))}
        </tbody></table>
        <h3 style={{ marginTop: 18 }}>{t('Klucz i telemetria')}</h3>
        {mine?.map((v) => (
          <div key={v.vin} className="row" style={{ alignItems: 'flex-start', padding: '8px 0', borderTop: '1px solid var(--glass-line)' }}>
            <div style={{ minWidth: 160 }}><b>{v.name ?? v.vin}</b><div className="muted" style={{ fontSize: 12 }}>{v.vin}</div></div>
            <VehicleSetup vin={v.vin} keyUrl={me.keyUrl ?? ''} />
          </div>
        ))}
        <p className="muted" style={{ fontSize: 13 }}>{t('Nowe auto: najpierw na telefonie z aplikacją Tesla otwórz „Dodaj klucz” i zatwierdź klucz Milevy w aucie, potem kliknij „Włącz telemetrię”.')}</p>
        <p className="muted" style={{ fontSize: 13 }}>{t('Pojemność nowej baterii służy do liczenia degradacji i szacowania zużycia, gdy auto nie raportuje energii w kWh.')}</p>
      </div>

      <SoldCars onMessage={setMsg} />

      {me.user?.fleetSelf && <FleetSelf me={me} onChange={onLogout} />}

      <h2>{t('Miejsca i ceny prądu')}</h2>
      <div className="card">
        <p className="muted" style={{ fontSize: 13 }}>{t('Nazwane miejsca grupują trasy (np. Dom → Praca) i ustalają cenę ładowania. Poza nimi: {ac} (AC), {dc} (DC).', { ac: fmt(cfg?.defaultPricePerKwh, 2, 'zł/kWh'), dc: fmt(cfg?.defaultFastPricePerKwh, 2, 'zł/kWh') })}</p>
        <table className="cards"><thead><tr><th>{t('Nazwa')}</th><th>{t('Współrzędne')}</th><th>{t('Cena')}</th><th /></tr></thead><tbody>
          {places?.map((p) => (
            <tr key={p.id}><td className="title">{p.name}</td><td data-label={t('Współrzędne')} className="muted">{p.lat.toFixed(4)}, {p.lon.toFixed(4)}</td><td data-label={t('Cena')}>{fmt(p.price_per_kwh, 2, 'zł/kWh')}</td>
              <td><button className="ghost" aria-label={t('Usuń miejsce {name}', { name: p.name })} onClick={() => setRemoving(p)}>{t('Usuń')}</button></td></tr>
          ))}
        </tbody></table>
        <form className="row" data-tour="places" style={{ marginTop: 12 }} onSubmit={addPlace}>
          <input style={{ maxWidth: 160 }} placeholder={t('Nazwa, np. Dom')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input style={{ maxWidth: 220 }} placeholder="52.2297, 21.0122" value={form.coords} onChange={(e) => setForm({ ...form, coords: e.target.value })} />
          <input style={{ maxWidth: 130 }} placeholder={t('zł/kWh')} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
          <button type="button" className="ghost" onClick={useCurrent}>{t('Pozycja wybranego auta')}</button>
          <button type="submit">{t('Dodaj')}</button>
        </form>
      </div>

      <h2 id="import">{t('Import historii z Tessie')}</h2>
      <ImportCard />

      <h2>{t('Porównanie z autem spalinowym')}</h2>
      <FuelSettingsCard />

      <MailAlertsSection />

      {NOTIFICATIONS_ENABLED && (
        <>
          <h2>{t('Powiadomienia')}</h2>
          <NotificationsCard />
        </>
      )}

      {me.user?.isAdmin && (
        <>
          <h2>{t('Administracja')}</h2>
          <FleetSwitch on={!!me.user.fleet} onChange={onLogout} />
          <Link to="/admin" className="card between" style={{ display: 'flex' }}>
            <div>
              <div>{t('Użytkownicy')}</div>
              <p className="muted" style={{ fontSize: 13, margin: '6px 0 0' }}>{t('Zakładanie kont, nowe hasła, blokowanie i usuwanie')}</p>
            </div>
            <span aria-hidden style={{ fontSize: 22, color: 'var(--muted)' }}>›</span>
          </Link>
          <Link to="/admin/api" className="card between" style={{ display: 'flex', marginTop: 10 }}>
            <div>
              <div>{t('Zapytania do Tesli')}</div>
              <p className="muted" style={{ fontSize: 13, margin: '6px 0 0' }}>{t('Liczba zapytań, sygnały telemetrii i szacowany koszt Fleet API')}</p>
            </div>
            <span aria-hidden style={{ fontSize: 22, color: 'var(--muted)' }}>›</span>
          </Link>
        </>
      )}

      <h2>{t('Klucze API')}</h2>
      <ApiKeysCard />

      <VersionCard />

      <h2>{t('Prywatność i dane')}</h2>
      <PrivacyCard me={me} onChange={onLogout} onDeleted={onLogout} />
      <p className="muted" style={{ fontSize: 13 }}>{t('Zasady przetwarzania danych opisuje polityka prywatności Milevy.')}</p>

      <AccountCard me={me} onLogout={onLogout} />
    </>
  );
}
