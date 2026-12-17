import { useState } from 'react';
import { api } from '../api';
import { fmtDate } from '../format';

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

  const check = async () => {
    setBusy(true); setMsg(null);
    try { setS(await api<Setup>(`/api/vehicles/${vin}/setup`)); } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  };
  const enable = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await api<{ ok: boolean; skipped: string[] }>(`/api/vehicles/${vin}/telemetry`, { method: 'POST' });
      setMsg(r.ok ? 'Wysłano konfigurację. Auto pobierze ją, gdy się obudzi (zwykle w ciągu kilku minut).'
        : r.skipped.includes('missing_key') ? 'Auto nie ma jeszcze klucza EVoke. Dodaj go najpierw (krok 1).'
        : `Tesla pominęła to auto${r.skipped.length ? ` (${r.skipped.join(', ')})` : ''}.`);
      await check();
    } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  };

  const t = s?.telemetry;
  return (
    <div className="setup-steps">
      <div className="row">
        <span>1. Klucz:</span>
        {s && <span className={`pill ${s.keyPaired ? 'on' : 'off'}`} style={{ padding: '2px 8px' }}>{s.keyPaired ? 'dodany' : s.keyPaired === false ? 'brak' : 'nieznany'}</span>}
        <a href={s?.keyUrl ?? keyUrl} target="_blank" rel="noreferrer"><button className="ghost" type="button">Dodaj klucz</button></a>
      </div>
      <div className="row">
        <span>2. Telemetria:</span>
        {t && <span className={`pill ${t.configured && t.synced ? 'on' : 'off'}`} style={{ padding: '2px 8px' }}>
          {t.configured ? (t.synced ? 'działa' : 'czeka na auto') : 'wyłączona'}</span>}
        <button type="button" onClick={enable} disabled={busy || (s !== null && !s.telemetryReady)}>Włącz telemetrię</button>
        <button type="button" className="ghost" onClick={check} disabled={busy}>Sprawdź</button>
      </div>
      {t?.expiresAt && <span className="muted">Konfiguracja ważna do {fmtDate(t.expiresAt)}</span>}
      {t?.errors.length ? <span className="error">Błędy telemetrii: {t.errors.join('; ')}</span> : null}
      {s && !s.telemetryReady && <span className="muted">Serwer nie ma ustawionego TELEMETRY_HOSTNAME / TELEMETRY_CA_FILE.</span>}
      {(msg || s?.error) && <span className="muted">{msg ?? s?.error}</span>}
    </div>
  );
}
