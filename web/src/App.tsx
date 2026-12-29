import { Suspense, useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Navigate, NavLink, Route, Routes, Link, useLocation, useNavigate } from 'react-router-dom';
import ScrollToTop from './components/ScrollToTop';
import { api, ApiError, type Me } from './api';
import { VehicleProvider, VehiclesReady } from './vehicle';
import Icon from './components/Icon';
import Logo, { Aurora } from './components/Logo';
import Wordmark from './components/Wordmark';
import { TourProvider } from './components/Tour';
import VehicleSwitcher from './components/VehicleSwitcher';
import AccountMenu from './components/AccountMenu';
import Login, { ChangePassword, RequestLink, SetPassword } from './pages/Login';
import { LocationConsentScreen } from './components/Privacy';
import { APP_VERSION } from './version';
import { LoadErrors } from './loadErrors';
import { LoadError, PageLoading } from './components/Loading';
import { lazyPage, PageBoundary } from './lazyPage';
import { pathTitle, usePageTitle } from './pageTitle';
import { useIdleLogout } from './idle';
import { getLang, LangSwitch, t } from './i18n';


// Każdy ekran jest w osobnym pliku i pobiera się przy pierwszym wejściu
const Admin = lazyPage(() => import('./pages/Admin'));
const Dashboard = lazyPage(() => import('./pages/Dashboard'));
const Drives = lazyPage(() => import('./pages/Drives'));
const DriveDetail = lazyPage(() => import('./pages/DriveDetail'));
const Charges = lazyPage(() => import('./pages/Charges'));
const ChargeDetail = lazyPage(() => import('./pages/ChargeDetail'));
const Analysis = lazyPage(() => import('./pages/Analysis'));
const Battery = lazyPage(() => import('./pages/Battery'));
const Settings = lazyPage(() => import('./pages/Settings'));
const Changelog = lazyPage(() => import('./pages/Changelog'));
const Activity = lazyPage(() => import('./pages/Activity'));
const Software = lazyPage(() => import('./pages/Software'));
const Details = lazyPage(() => import('./pages/Details'));
const Fleet = lazyPage(() => import('./pages/Fleet'));
const Subscription = lazyPage(() => import('./pages/Subscription'));
// Start na Panelu: jego kod pobieramy od razu, równolegle ze sprawdzeniem logowania, a nie dopiero po nim
if (window.location.pathname === '/') Dashboard.preload();
const PRELOAD = [Dashboard, Drives, DriveDetail, Battery, Charges, ChargeDetail, Analysis, Activity, Software, Settings, Details];

// Etykiety po polsku; tłumaczy je t() przy rysowaniu
type NavItem = { to: string; label: string; icon: string; end?: boolean };

// Główne zakładki: w bocznym menu i w dolnym pasku na telefonie
const NAV: NavItem[] = [
  { to: '/', label: 'Panel', icon: 'gauge', end: true },
  { to: '/drives', label: 'Jazdy', icon: 'route' },
  { to: '/battery', label: 'Bateria', icon: 'battery' },
  { to: '/charges', label: 'Ładowania', icon: 'plug' },
  { to: '/analysis', label: 'Analiza', icon: 'chart' },
];

// Pozostałe funkcje użytkownika: w bocznym menu pod głównymi, na telefonie w „Więcej”
const SIDE_EXTRA: NavItem[] = [
  { to: '/activity', label: 'Aktywność', icon: 'clock' },
  { to: '/software', label: 'Oprogramowanie', icon: 'chip' },
  { to: '/settings', label: 'Ustawienia', icon: 'gear' },
];

// Wersja dla firm: tylko konta z włączoną flotą
const FLEET_NAV: NavItem = { to: '/fleet', label: 'Flota', icon: 'car' };

// Osoba z firmy z rolą „Podgląd”
const VIEWER_NAV: NavItem[] = [FLEET_NAV, { to: '/settings', label: 'Ustawienia', icon: 'gear' }];

// Funkcje tylko dla administratora: osobna sekcja na dole menu
const ADMIN_NAV: NavItem[] = [
  { to: '/admin', label: 'Użytkownicy', icon: 'users', end: true },
  { to: '/admin/api', label: 'Zapytania do Tesli', icon: 'cloud' },
];

// Na telefonie dolny pasek mieści 4 zakładki i „Więcej”; reszta trafia do arkusza
const TAB_MAIN = NAV.filter((n) => n.to !== '/battery');
const MORE_USER = [NAV.find((n) => n.to === '/battery')!, ...SIDE_EXTRA, { to: '/changelog', label: 'Co nowego', icon: 'sparkle' }];

const navLinks = (items: NavItem[], onClick?: () => void) => items.map((n) => (
  <NavLink key={n.to} data-tour={`nav:${n.to}`} to={n.to} end={!!n.end} onClick={onClick}><Icon name={n.icon} /><span>{t(n.label)}</span></NavLink>
));

/** Telefon: przycisk „Więcej” w dolnym pasku i arkusz z resztą zakładek; funkcje administratora w osobnej sekcji na dole. */
function MoreMenu({ isAdmin, fleet }: { isAdmin: boolean; fleet: boolean }) {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  const items = fleet ? [FLEET_NAV, ...MORE_USER] : MORE_USER;
  const inMore = [...items, ...(isAdmin ? ADMIN_NAV : [])].some((n) => pathname === n.to || pathname.startsWith(n.to + '/'));
  const close = () => setOpen(false);
  return (
    <>
      <button type="button" data-tour="more" className={`tab-more${inMore || open ? ' active' : ''}`} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((o) => !o)}>
        <Icon name="more" /><span>{t('Więcej')}</span>
      </button>
      {/* Arkusz nad dolnym paskiem; pasek zostaje widoczny i „Więcej” zamyka arkusz */}
      {open && createPortal(
        <div className="more-backdrop" onClick={close}>
          <div className="more-sheet" role="dialog" aria-label={t('Więcej')} onClick={(e) => e.stopPropagation()}>
            <nav className="more-list">{navLinks(items, close)}</nav>
            {isAdmin && (
              <>
                <div className="nav-section">{t('Administrator')}</div>
                <nav className="more-list admin">{navLinks(ADMIN_NAV, close)}</nav>
              </>
            )}
            <div className="more-foot"><span className="app-version">v{APP_VERSION}</span><LangSwitch /></div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}

export default function App() {
  const [me, setMe] = useState<Me | null>(null);
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const [failure, setFailure] = useState<{ message: string; status: number } | null>(null);
  const refresh = () => {
    setFailure(null);
    return api<Me>(`/api/me?lang=${getLang()}`).then(setMe).catch((e) => {
      setFailure({ message: String(e.message ?? e), status: e instanceof ApiError ? e.status : 0 });
      setMe((m) => m && { loggedIn: false, teslaConfigured: false });
    });
  };
  useEffect(() => { refresh(); }, []);
  const onIdle = useCallback(() => setMe({ loggedIn: false, teslaConfigured: false }), []);
  useIdleLogout(!!me?.loggedIn, onIdle);
  // Dokumentacja API jest stroną serwera: niezalogowany trafia stamtąd na logowanie (/?next=/api/docs) i po nim wraca.
  // Porównujemy z jednym stałym adresem, więc link nie może przekierować gdzie indziej.
  const toDocs = !!me?.loggedIn && !me.user?.mustChangePassword && me.user?.locationConsent != null
    && new URLSearchParams(search).get('next') === '/api/docs';
  useEffect(() => { if (toDocs) window.location.replace('/api/docs'); }, [toDocs]);

  // Gdy pierwszy ekran już stoi, w tle pobieramy resztę: kolejne zakładki otwierają się od razu, także po wdrożeniu nowej wersji
  const inApp = !!me?.loggedIn;
  useEffect(() => {
    if (!inApp || (navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
    const timer = setTimeout(() => PRELOAD.forEach((p) => p.preload()), 3000);
    return () => clearTimeout(timer);
  }, [inApp]);

  usePageTitle(!me ? null
    : pathname === '/set-password' ? t('Nowe hasło')
    : me.loggedIn ? (me.user?.mustChangePassword ? t('Nowe hasło') : me.user?.locationConsent == null ? t('Lokalizacja auta') : pathTitle(pathname))
    : pathname === '/signup' ? t('Załóż konto') : pathname === '/forgot-password' ? t('Nie pamiętam hasła') : t('Logowanie'));

  // Awaria serwera przy starcie to nie wylogowanie: zamiast ekranu logowania pokazujemy błąd
  if (!me) return <><Aurora /><div className="boot">{failure ? <LoadError {...failure} onRetry={refresh} /> : <Logo />}</div></>;
  // Link z maila działa także wtedy, gdy na tym urządzeniu ktoś jest już zalogowany
  if (pathname === '/set-password') return <SetPassword onDone={() => { navigate('/', { replace: true }); refresh(); }} />;
  if (!me.loggedIn && pathname === '/signup') return <RequestLink key="signup" kind="signup" />;
  if (!me.loggedIn && pathname === '/forgot-password') return <RequestLink key="reset" kind="reset" />;
  if (!me.loggedIn) return <Login onLogin={refresh} />;
  if (me.user?.mustChangePassword) return <ChangePassword forced onDone={refresh} />;
  if (me.user && me.user.locationConsent == null && !me.user.company) return <LocationConsentScreen onDone={refresh} />;
  if (toDocs) return null;
  const isAdmin = !!me.user?.isAdmin;
  const fleet = !!me.user?.fleet;
  // Osoba z firmy: podgląd widzi tylko panel floty, manager także ekrany aut (do odczytu)
  const role = me.user?.company?.role ?? null;
  const viewer = role === 'viewer';

  return (
    <VehicleProvider role={role}>
      <TourProvider me={me}>
      <ScrollToTop />
      <Aurora />
      <a href="#main" className="btn skip-link" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>{t('Przejdź do treści')}</a>
      <div className="layout">
        {/* Komputer i tablet: boczne menu z wyborem auta */}
        <aside className="sidebar">
          <Link to="/" className="brand" aria-label={`Mileva – ${t('Panel')}`} title={t('Panel')}><Logo /><span className="brand-word"><Wordmark /></span></Link>
          {!viewer && <div className="sidebar-switcher"><VehicleSwitcher /></div>}
          <nav className="side-nav">{navLinks(viewer ? VIEWER_NAV : [NAV[0], ...(fleet ? [FLEET_NAV] : []), ...NAV.slice(1), ...SIDE_EXTRA])}</nav>
          {/* Funkcje administratora oddzielone od funkcji użytkownika, na dole menu */}
          {isAdmin && (
            <div className="side-admin">
              <div className="nav-section" title={t('Administrator')}><span>{t('Administrator')}</span></div>
              <nav className="side-nav">{navLinks(ADMIN_NAV)}</nav>
            </div>
          )}
          <div className="sidebar-foot">
            <Link to="/changelog" className="app-version" title={t('Co nowego')}>v{APP_VERSION}</Link>
            <LangSwitch />
          </div>
        </aside>

        <div className="content">
          {/* Telefon i tablet: górny pasek z wyborem auta i kontem */}
          <header className="topbar">
            <Link to="/" className="brand" aria-label={`Mileva – ${t('Panel')}`} title={t('Panel')}><Logo /></Link>
            {viewer ? <span className="topbar-gap" /> : <VehicleSwitcher />}
            <Link to="/settings" data-tour="nav:/settings" className="icon-btn" aria-label={t('Ustawienia')}><Icon name="gear" /></Link>
            {me.user && <AccountMenu me={me} onLogout={refresh} />}
          </header>
          <main id="main" className="main" tabIndex={-1}>
            {/* Komputer: konto w prawym rogu na wysokości tytułu strony, bez osobnego paska */}
            {me.user && <AccountMenu me={me} onLogout={refresh} />}
            {/* Klucz z adresu: nowy ekran od razu pokazuje zarys, zamiast czekać na starym, aż pobierze się jego kod */}
            <LoadErrors>
              <VehiclesReady>
                <PageBoundary key={pathname}>
                  <Suspense fallback={<PageLoading />}>
                    <Routes>
                      {viewer ? <Route path="/" element={<Navigate to="/fleet" replace />} /> : <Route path="/" element={<Dashboard teslaConnected={!!me.teslaConnected} teslaReconnect={!!me.teslaReconnect} paused={!!me.trial?.paused} subscription={me.subscription} />} />}
                      {(fleet || role) && <Route path="/fleet" element={<Fleet role={role} />} />}
                      {!viewer && <>
                      <Route path="/drives" element={<Drives />} />
                      <Route path="/drives/:id" element={<DriveDetail />} />
                      <Route path="/battery" element={<Battery />} />
                      <Route path="/charges" element={<Charges />} />
                      <Route path="/charges/:id" element={<ChargeDetail />} />
                      <Route path="/analysis" element={<Analysis />} />
                      </>}
                      <Route path="/settings" element={<Settings me={me} onLogout={refresh} />} />
                      <Route path="/changelog" element={<Changelog isAdmin={isAdmin} />} />
                      {isAdmin && <Route path="/admin/*" element={<Admin myId={me.user!.id} />} />}
                      {!viewer && <>
                      <Route path="/activity" element={<Activity />} />
                      <Route path="/software" element={<Software />} />
                      <Route path="/details" element={<Details />} />
                      </>}
                      {me.subscription?.available && <Route path="/subscription" element={<Subscription onChange={refresh} />} />}
                      {viewer && <Route path="*" element={<Navigate to="/fleet" replace />} />}
                      {/* Ekrany dla niezalogowanych: zalogowana osoba trafia na Panel */}
                      <Route path="/signup" element={<Navigate to="/" replace />} />
                      <Route path="/forgot-password" element={<Navigate to="/" replace />} />
                    </Routes>
                  </Suspense>
                </PageBoundary>
              </VehiclesReady>
            </LoadErrors>
          </main>
        </div>

        {/* Telefon: dolny pasek zakładek */}
        <nav className="tabbar">
          {navLinks(viewer ? VIEWER_NAV : TAB_MAIN)}
          {!viewer && <MoreMenu isAdmin={isAdmin} fleet={fleet} />}
        </nav>
      </div>
      </TourProvider>
    </VehicleProvider>
  );
}
