import { useState } from 'react';
import { api, type Me } from '../api';
import { zl } from '../format';
import { t } from '../i18n';
import ConfirmDialog from './ConfirmDialog';

/** Cennik dla firm: opis progu, np. „Od 1 do 2 aut”. */
export const fleetTier = (tiers: { from: number }[], i: number) => (tiers[i + 1]
  ? t('Od {a} do {b} aut', { a: tiers[i].from, b: tiers[i + 1].from - 1 }) : t('Od {a} aut', { a: tiers[i].from }));

/** Włączenie floty na własnym koncie: zmienia cennik abonamentu, więc najpierw pokazujemy ceny. */
export default function FleetSelf({ me, onChange }: { me: Me; onChange: () => Promise<unknown> | void }) {
  const [asking, setAsking] = useState(false);
  const on = !!me.user!.fleet, tiers = me.user!.fleetSelf!.tiers;
  return (
    <>
      <h2>{t('Flota')}</h2>
      <label className="card between switch-card">
        <div>
          <div>{t('Zarządzam flotą')}</div>
          <p id="fleet-self" className="muted" style={{ fontSize: 13, margin: '6px 0 0' }}>{t('Zakładka „Flota” pokazuje wybrane auta w jednym widoku, z raportami i dostępem dla osób z firmy. Auta, które już masz na koncie, będą tam od razu.')}</p>
        </div>
        <input type="checkbox" role="switch" className="switch" aria-describedby="fleet-self" checked={on} onChange={() => setAsking(true)} />
      </label>
      {asking && (
        <ConfirmDialog title={on ? t('Wyłączyć flotę?') : t('Włączyć flotę?')} confirm={on ? t('Wyłącz') : t('Włącz')} onClose={() => setAsking(false)}
          onConfirm={async () => { await api('/api/account/fleet', { method: 'PUT', body: { enabled: !on } }); await onChange(); }}>
          {on ? <p>{t('Zakładka „Flota” zniknie, a osoby z firmy stracą dostęp. Auta i ich historia zostaną na koncie, a abonament wróci do zwykłych cen.')}</p> : (
            <>
              <p>{t('Abonament za wszystkie auta na koncie policzymy według cennika dla firm:')}</p>
              <ul style={{ paddingLeft: 20, margin: 0 }}>
                {tiers.map((x, i) => <li key={x.from}>{fleetTier(tiers, i)}: {t('{price} netto za auto miesięcznie', { price: zl(x.grosz / 100) })}</li>)}
              </ul>
            </>
          )}
        </ConfirmDialog>
      )}
    </>
  );
}
