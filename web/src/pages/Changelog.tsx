import { Link } from 'react-router-dom';
import { APP_VERSION, releasesFor } from '../changelog';

const fmtDate = (d: string | null) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' }) : '');

export default function Changelog({ isAdmin }: { isAdmin: boolean }) {
  const releases = releasesFor(isAdmin);
  return (
    <>
      <div className="page-head">
        <h1>Co nowego</h1>
        <Link to="/settings" className="muted">← Ustawienia</Link>
      </div>
      <p className="muted">Na serwerze działa wersja <span className="version-chip">v{APP_VERSION}</span></p>

      <div className="releases">
        {releases.map((r, i) => (
          <section key={r.version} className={`card release${r.version === APP_VERSION ? ' current' : ''}`} style={{ animationDelay: `${i * 60}ms` }}>
            <header>
              <span className="version-chip big">v{r.version}</span>
              {r.version === APP_VERSION && <span className="pill on">aktualna</span>}
              <span className="muted release-date">{fmtDate(r.date)}</span>
            </header>
            {r.sections.map((s) => (
              <div key={s.title} className="release-section">
                <h3 className={s.title.toLowerCase().startsWith('popraw') ? 'fix' : 'new'}>{s.title}</h3>
                <ul>{s.items.map((it) => <li key={it}>{it}</li>)}</ul>
              </div>
            ))}
          </section>
        ))}
      </div>
    </>
  );
}
