import { useState } from 'react';
import { api } from '../api';
import { fmtDate } from '../format';
import { t, tServer } from '../i18n';
import { useTour } from './Tour';

interface Setup {
  keyUrl: string; keyPaired: boolean | null; telemetryReady: boolean; error: string | null;
  telemetry: { configured: boolean; synced: boolean | null; expiresAt: string | null; errors: string[] } | null;
}

/**
 * Konfiguracja auta w dwóch krokach: wirtualny klucz Iskry (w aplikacji Tesla na telefonie)
 * i włączenie telemetrii. Stan sprawdzamy na żądanie, bo każde zapytanie do Fleet API jest płatne.
 */
export default function VehicleSetup({ vin, keyUrl }: { vin: string; keyUrl: string }) {
  const [s, setS] = useState<Setup | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const { report } = useTour();

  const check = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await api<Setup>(`/api/vehicles/${vin}/setup`);
      setS(r);
      report('key', vin, r.keyPaired === true);
      report('telemetry', vin, !!r.telemetry?.configured);
    } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  };
  const enable = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await api<{ ok: boolean; skipped: string[] }>(`/api/vehicles/${vin}/telemetry`, { method: 'POST' });
      setMsg(r.ok ? t('Wysłano konfigurację. Auto pobierze ją, gdy się obudzi (zwykle w ciągu kilku minut).')
        : r.skipped.includes('missing_key') ? t('Auto nie ma jeszcze klucza Milevy. Dodaj go najpierw (krok 1).')
        : t('Tesla pominęła to auto{why}.', { why: r.skipped.length ? ` (${r.skipped.join(', ')})` : '' }));
      await check();
    } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  };

  const tel = s?.telemetry;
  return (
    <div className="setup-steps">
      <div className="row" data-tour="key">
        <span>{t('1. Klucz:')}</span>
        {s && <span className={`pill ${s.keyPaired ? 'on' : 'off'}`} style={{ padding: '2px 8px' }}>{s.keyPaired ? t('dodany') : s.keyPaired === false ? t('brak') : t('nieznany')}</span>}
        <a href={s?.keyUrl ?? keyUrl} target="_blank" rel="noreferrer"><button className="ghost" type="button">{t('Dodaj klucz')}</button></a>
      </div>
      <div className="row" data-tour="telemetry">
        <span>{t('2. Telemetria:')}</span>
        {tel && <span className={`pill ${tel.configured && tel.synced ? 'on' : 'off'}`} style={{ padding: '2px 8px' }}>
          {tel.configured ? (tel.synced ? t('działa') : t('czeka na auto')) : t('wyłączona')}</span>}
        <button type="button" onClick={enable} disabled={busy || (s !== null && !s.telemetryReady)}>{t('Włącz telemetrię')}</button>
        <button type="button" className="ghost" data-tour="check" onClick={check} disabled={busy}>{t('Sprawdź')}</button>
      </div>
      {tel?.expiresAt && <span className="muted">{t('Konfiguracja ważna do')}{' '}{fmtDate(tel.expiresAt)}</span>}
      {tel?.errors.length ? <span className="error">{t('Błędy telemetrii:')}{' '}{tel.errors.join('; ')}</span> : null}
      {s && !s.telemetryReady && <span className="muted">{t('Serwer nie ma ustawionego TELEMETRY_HOSTNAME / TELEMETRY_CA_FILE.')}</span>}
      {(msg || s?.error) && <span className="muted">{msg ?? tServer(s?.error)}</span>}
    </div>
  );
}
