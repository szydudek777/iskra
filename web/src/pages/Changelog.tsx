import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { USER_RELEASES, parseChangelog } from '../changelog';
import { APP_VERSION } from '../version';
import { Pending, SkelRows } from '../components/Loading';
import { useApi } from '../hooks';
import { getLang, locale, t } from '../i18n';

const fmtDate = (d: string | null) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' }) : '');

/**
 * Co nowego. Użytkownicy widzą krótką historię (CHANGELOG.users.md); administrator ma przełącznik
 * między pełną historią z serwera a dokładnie tym, co widzą użytkownicy.
 */
export default function Changelog({ isAdmin }: { isAdmin: boolean }) {
  const [params, setParams] = useSearchParams();
  const full = isAdmin && params.get('view') !== 'users';
  const { data, ...state } = useApi<{ markdown: string }>(full ? '/api/admin/changelog' : null);
  const fullReleases = useMemo(() => (data ? parseChangelog(data.markdown) : []), [data]);
  const releases = full ? fullReleases : USER_RELEASES;
  return (
    <>
      <div className="page-head">
        <h1>{t('Co nowego')}</h1>
        <Link to="/settings" className="muted">{t('← Ustawienia')}</Link>
      </div>
      {isAdmin && (
        <div className="seg" role="tablist" style={{ marginBottom: 6 }}>
          {[{ on: full, label: 'Pełna', view: null }, { on: !full, label: 'Dla użytkowników', view: 'users' }].map((x) => (
            <button key={x.label} type="button" role="tab" aria-selected={x.on} className={x.on ? 'on' : ''}
              onClick={() => setParams(x.view ? { view: x.view } : {}, { replace: true })}>{t(x.label)}</button>
          ))}
        </div>
      )}
      <p className="muted">{t('Na serwerze działa wersja')}{' '}<span className="version-chip">v{APP_VERSION}</span></p>
      {isAdmin && !full && <p className="muted" style={{ fontSize: 13 }}>{t('Tak „Co nowego” widzą użytkownicy.')}</p>}
      {getLang() !== 'pl' && <p className="muted" style={{ fontSize: 13 }}>{t('Opisy zmian są dostępne tylko po polsku.')}</p>}
      {full && !data && <Pending of={state}><SkelRows n={6} /></Pending>}

      <div className="releases">
        {releases.map((r, i) => (
          <section key={r.version} className={`card release${r.version === APP_VERSION ? ' current' : ''}`} style={{ animationDelay: `${i * 60}ms` }}>
            <header>
              <span className="version-chip big">v{r.version}</span>
              {r.version === APP_VERSION && <span className="pill on">{t('aktualna')}</span>}
              <span className="muted release-date">{fmtDate(r.date)}</span>
            </header>
            {r.sections.map((s) => (
              <div key={s.title} className="release-section">
                <h3 className={s.title.toLowerCase().startsWith('popraw') ? 'fix' : 'new'}>{t(s.title)}</h3>
                <ul>{s.items.map((it) => <li key={it}>{it}</li>)}</ul>
              </div>
            ))}
          </section>
        ))}
      </div>
    </>
  );
}
