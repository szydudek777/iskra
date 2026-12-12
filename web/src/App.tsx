import { useEffect, useState } from 'react';
import { NavLink, Route, Routes } from 'react-router-dom';
import { api } from './api';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Drives from './pages/Drives';
import DriveDetail from './pages/DriveDetail';
import Charges from './pages/Charges';
import Analysis from './pages/Analysis';
import Settings from './pages/Settings';

interface Me { loggedIn: boolean; teslaConnected?: boolean; teslaConfigured: boolean }

const Logo = () => (
  <svg viewBox="0 0 64 64"><path d="M36 6 14 36h14l-4 22 24-32H34z" fill="#f5b041" /></svg>
);

export default function App() {
  const [me, setMe] = useState<Me | null>(null);
  const refresh = () => api<Me>('/api/me').then(setMe).catch(() => setMe({ loggedIn: false, teslaConfigured: false }));
  useEffect(() => { refresh(); }, []);

  if (!me) return null;
  if (!me.loggedIn) return <Login onLogin={refresh} />;

  return (
    <div className="layout">
      <nav className="nav">
        <div className="brand"><Logo /> Iskra</div>
        <NavLink to="/" end>Auto</NavLink>
        <NavLink to="/drives">Jazdy</NavLink>
        <NavLink to="/charges">Ładowania</NavLink>
        <NavLink to="/analysis">Analiza</NavLink>
        <NavLink to="/settings">Ustawienia</NavLink>
      </nav>
      <main className="main">
        <Routes>
          <Route path="/" element={<Dashboard teslaConnected={!!me.teslaConnected} />} />
          <Route path="/drives" element={<Drives />} />
          <Route path="/drives/:id" element={<DriveDetail />} />
          <Route path="/charges" element={<Charges />} />
          <Route path="/analysis" element={<Analysis />} />
          <Route path="/settings" element={<Settings me={me} onLogout={refresh} />} />
        </Routes>
      </main>
    </div>
  );
}
