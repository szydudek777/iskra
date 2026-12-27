import { useState } from 'react';
import { api } from '../api';
import { t } from '../i18n';
import { useVehicle, vehicleName } from '../vehicle';

/** Wybór aut należących do floty. Pozostałe widzi tylko właściciel konta. */
export default function FleetCars({ onChange }: { onChange: () => void }) {
  const { vehicles, reload } = useVehicle();
  const [busy, setBusy] = useState<string | null>(null);
  // Lista aut odświeża się w tle, więc do tego czasu pokazujemy zapisany wybór
  const [saved, setSaved] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  if (!vehicles?.length) return null;
  const toggle = async (vin: string, in_fleet: boolean) => {
    setBusy(vin); setError(null);
    try { await api(`/api/fleet/vehicles/${vin}`, { method: 'PUT', body: { in_fleet } }); setSaved((s) => ({ ...s, [vin]: in_fleet })); reload(); onChange(); } catch (e) { setError((e as Error).message); }
    setBusy(null);
  };
  return (
    <>
      <h2>{t('Auta we flocie')}</h2>
      <div className="card">
        <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>{t('Odznaczone auto znika z panelu i raportów, a osoby z firmy go nie widzą. Ty nadal masz je na koncie. Nowe auta trafiają do floty same.')}</p>
        {vehicles.map((v) => (
          <label key={v.vin} className="switch-row"><input type="checkbox" checked={saved[v.vin] ?? v.in_fleet} disabled={busy !== null} onChange={(e) => toggle(v.vin, e.target.checked)} />{vehicleName(v) || v.vin}</label>
        ))}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </>
  );
}
