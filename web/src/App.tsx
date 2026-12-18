import { useCallback, useEffect, useState } from 'react';
import { NavLink, Route, Routes, Link } from 'react-router-dom';
import ScrollToTop from './components/ScrollToTop';
import { api, type Me } from './api';
import { VehicleProvider } from './vehicle';
import Icon from './components/Icon';
import Logo, { Aurora } from './components/Logo';
import Wordmark from './components/Wordmark';
import VehicleSwitcher from './components/VehicleSwitcher';
import Login, { ChangePassword } from './pages/Login';
import { LocationConsentScreen } from './components/Privacy';
import Admin from './pages/Admin';
import Dashboard from './pages/Dashboard';
import Drives from './pages/Drives';
import DriveDetail from './pages/DriveDetail';
import Charges from './pages/Charges';
import ChargeDetail from './pages/ChargeDetail';
import Analysis from './pages/Analysis';
import Battery from './pages/Battery';
import Settings from './pages/Settings';
import Changelog from './pages/Changelog';
import Activity from './pages/Activity';
import Software from './pages/Software';
import Details from './pages/Details';
import { APP_VERSION } from './changelog';
import { useIdleLogout } from './idle';
import { LangSwitch, t } from './i18n';



// Etykiety po polsku; tłumaczy je t() przy rysowaniu
const NAV = [
  { to: '/', label: 'Panel', icon: 'gauge', end: true },
  { to: '/drives', label: 'Jazdy', icon: 'route' },
  { to: '/battery', label: 'Bateria', icon: 'battery' },
  { to: '/charges', label: 'Ładowania', icon: 'plug' },
  { to: '/analysis', label: 'Analiza', icon: 'chart' },
];

// Dodatkowe pozycje tylko w bocznym menu (na telefonie są pod linkami w Analizie i na Panelu)
const SIDE_EXTRA = [
  { to: '/activity', label: 'Aktywność', icon: 'clock' },
  { to: '/software', label: 'Oprogramowanie', icon: 'chip' },
];

export default function App() {
  const [me, setMe] = useState<Me | null>(null);
  const refresh = () => api<Me>('/api/me').then(setMe).catch(() => setMe({ loggedIn: false, teslaConfigured: false }));
  useEffect(() => { refresh(); }, []);
  const onIdle = useCallback(() => setMe({ loggedIn: false, teslaConfigured: false }), []);
  useIdleLogout(!!me?.loggedIn, onIdle);

  if (!me) return null;
  if (!me.loggedIn) return <Login onLogin={refresh} />;
  if (me.user?.mustChangePassword) return <ChangePassword forced onDone={refresh} />;
  if (me.user && me.user.locationConsent == null) return <LocationConsentScreen onDone={refresh} />;
  const isAdmin = !!me.user?.isAdmin;

  return (
    <VehicleProvider>
      <ScrollToTop />
      <Aurora />
      <div className="layout">
        {/* Komputer i tablet: boczne menu z wyborem auta */}
        <aside className="sidebar">
          <Link to="/" className="brand" aria-label={`Mileva – ${t('Panel')}`} title={t('Panel')}><Logo /><span className="brand-word"><Wordmark /></span></Link>
          <div className="sidebar-switcher"><VehicleSwitcher /></div>
          <nav>
            {[...NAV, ...SIDE_EXTRA, ...(isAdmin ? [{ to: '/admin', label: 'Użytkownicy', icon: 'users' }] : []), { to: '/settings', label: 'Ustawienia', icon: 'gear' }].map((n) => (
              <NavLink key={n.to} to={n.to} end={'end' in n ? Boolean(n.end) : false}><Icon name={n.icon} /><span>{t(n.label)}</span></NavLink>
            ))}
          </nav>
          <div className="sidebar-foot">
            <Link to="/changelog" className="app-version" title={t('Co nowego')}>v{APP_VERSION}</Link>
            <LangSwitch />
          </div>
        </aside>

        <div className="content">
          {/* Telefon i tablet: górny pasek z wyborem auta */}
          <header className="topbar">
            <Link to="/" className="brand" aria-label={`Mileva – ${t('Panel')}`} title={t('Panel')}><Logo /></Link>
            <VehicleSwitcher />
            <Link to="/settings" className="icon-btn" aria-label={t('Ustawienia')}><Icon name="gear" /></Link>
          </header>
          <main className="main">
            <Routes>
              <Route path="/" element={<Dashboard teslaConnected={!!me.teslaConnected} />} />
              <Route path="/drives" element={<Drives />} />
              <Route path="/drives/:id" element={<DriveDetail />} />
              <Route path="/battery" element={<Battery />} />
              <Route path="/charges" element={<Charges />} />
              <Route path="/charges/:id" element={<ChargeDetail />} />
              <Route path="/analysis" element={<Analysis />} />
              <Route path="/settings" element={<Settings me={me} onLogout={refresh} />} />
              <Route path="/changelog" element={<Changelog isAdmin={isAdmin} />} />
              {isAdmin && <Route path="/admin/*" element={<Admin myId={me.user!.id} />} />}
              <Route path="/activity" element={<Activity />} />
              <Route path="/software" element={<Software />} />
              <Route path="/details" element={<Details />} />
            </Routes>
          </main>
        </div>

        {/* Telefon: dolny pasek zakładek */}
        <nav className="tabbar">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end}><Icon name={n.icon} /><span>{t(n.label)}</span></NavLink>
          ))}
        </nav>
      </div>
    </VehicleProvider>
  );
}
