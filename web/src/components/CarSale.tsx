import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type Vehicle } from '../api';
import { fmtDate } from '../format';
import { t } from '../i18n';
import { realVin, useVehicle, vehicleName } from '../vehicle';
import ConfirmDialog from './ConfirmDialog';

/** „Sprzedałem auto”: potwierdzenie z wyborem, co zrobić z historią tego jednego auta. */
export function SoldDialog({ vehicle, onClose, onDone }: { vehicle: Vehicle; onClose: () => void; onDone: (message: string) => void }) {
  const [wipe, setWipe] = useState(false);
  const name = vehicleName(vehicle);
  return (
    <ConfirmDialog title={t('Sprzedane: {name}?', { name })} confirm={wipe ? t('Oznacz i usuń historię') : t('Oznacz jako sprzedane')} danger={wipe} onClose={onClose}
      onConfirm={async () => {
        const r = await api<{ telemetryOff: boolean }>(`/api/vehicles/${encodeURIComponent(vehicle.vin)}/sold`, { method: 'POST', body: { deleteHistory: wipe } });
        const done = wipe ? t('Auto i jego historia zostały usunięte z Milevy.') : t('Auto jest oznaczone jako sprzedane. Historia została.');
        onDone(r.telemetryOff ? done : `${done} ${t('Tesla nie potwierdziła wyłączenia wysyłania danych, ale Mileva już ich nie zapisuje. Usuń klucz Milevy na ekranie auta: Sterowanie → Zamki.')}`);
      }}>
      <p>{t('Przestaniemy zapisywać dane tego auta i nie policzymy go w abonamencie. Nowy właściciel będzie mógł dodać je w Milevie, ale nie zobaczy Twojej historii.')}</p>
      <fieldset>
        <legend>{t('Co zrobić z historią tego auta?')}</legend>
        <label><input type="radio" name="sold-wipe" checked={!wipe} onChange={() => setWipe(false)} /><span>{t('Zostaw historię')}</span></label>
        <label><input type="radio" name="sold-wipe" checked={wipe} onChange={() => setWipe(true)} /><span>{t('Usuń historię tego auta. Tego nie da się cofnąć.')}</span></label>
      </fieldset>
      <p className="muted" style={{ fontSize: 13 }}>{t('Oddając auto, usuń też klucz Milevy na jego ekranie: Sterowanie → Zamki.')}</p>
    </ConfirmDialog>
  );
}

/** Informacja o aucie sprzedanym albo takim, którego Tesla nie pokazuje już na koncie. Na Panelu dotyczy wybranego auta, w Ustawieniach wszystkich zaginionych. */
export function SaleNotice({ inSettings }: { inSettings?: boolean }) {
  const { vehicle, vehicles, readOnly, reload } = useVehicle();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const missing = inSettings ? vehicles?.filter((v) => v.missing_since && !v.sold_at) ?? [] : vehicle?.missing_since && !vehicle.sold_at ? [vehicle] : [];

  const check = async (v: Vehicle) => {
    setBusy(true); setMsg(null);
    try {
      const r = await api<{ vehicles: { vin: string }[] }>('/api/vehicles/sync', { method: 'POST' });
      if (!r.vehicles.some((x) => x.vin === v.vin)) setMsg(t('Tesla nadal nie pokazuje tego auta. Jeśli jest na innym koncie Tesli, kliknij w Ustawieniach „Połącz ponownie”.'));
      reload();
    } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  };

  if (!inSettings && vehicle?.sold_at) {
    return (
      <div className="card" style={{ marginBottom: 16 }}>
        <b>{t('Auto sprzedane {d}', { d: fmtDate(vehicle.sold_at) })}</b>
        <p className="muted" style={{ margin: '6px 0 0' }}>{t('To ostatni zapisany stan. Historia zostaje, a nowych danych nie zapisujemy.')}</p>
      </div>
    );
  }
  return missing.map((v) => (
    <div key={v.vin} className="card row between" style={{ marginBottom: 16 }}>
      <div style={{ flex: 1, minWidth: 220 }}>
        <b>{t('{name}: Tesla nie pokazuje tego auta na Twoim koncie', { name: vehicleName(v) })}</b>
        <p className="muted" style={{ margin: '6px 0 0' }}>{t('Od {d} nie zapisujemy jego danych. Historia zostaje.', { d: fmtDate(v.missing_since!) })}</p>
        {msg && <p className="muted" role="status" style={{ margin: '6px 0 0' }}>{msg}</p>}
      </div>
      {!readOnly && (
        <div className="row">
          <button type="button" className="ghost" disabled={busy} onClick={() => check(v)}>{t('Nadal mam to auto')}</button>
          {!inSettings && <Link to="/settings" className="btn">{t('Sprzedałem auto')}</Link>}
        </div>
      )}
    </div>
  ));
}

/** Sprzedane auta w Ustawieniach: cofnięcie pomyłki i usunięcie historii. */
export function SoldCars({ onMessage }: { onMessage: (m: string) => void }) {
  const { vehicles, reload } = useVehicle();
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<Vehicle | null>(null);
  const sold = vehicles?.filter((v) => v.sold_at) ?? [];
  if (!sold.length) return null;

  const path = (v: Vehicle) => `/api/vehicles/${encodeURIComponent(v.vin)}/sold`;
  const undo = async (v: Vehicle) => {
    setBusy(true);
    try {
      const r = await api<{ telemetry: boolean }>(path(v), { method: 'DELETE' });
      onMessage(r.telemetry ? t('Auto wróciło na listę i znowu wysyła dane.') : t('Auto wróciło na listę. Sprawdź przy nim klucz i kliknij „Włącz telemetrię”.'));
      reload();
    } catch (e) { onMessage((e as Error).message); }
    setBusy(false);
    window.scrollTo({ top: 0 });
  };

  return (
    <>
      <h2>{t('Sprzedane auta')}</h2>
      <div className="card">
        {sold.map((v, i) => (
          <div key={v.vin} className="row between" style={{ padding: '8px 0', borderTop: i ? '1px solid var(--glass-line)' : undefined }}>
            <div style={{ minWidth: 160 }}><b>{vehicleName(v)}</b><div className="muted" style={{ fontSize: 13 }}>{realVin(v.vin)} · {t('sprzedane {d}', { d: fmtDate(v.sold_at!) })}</div></div>
            <div className="row">
              <button type="button" className="ghost" disabled={busy} onClick={() => undo(v)}>{t('Cofnij')}</button>
              <button type="button" className="ghost" disabled={busy} onClick={() => setRemoving(v)}>{t('Usuń historię')}</button>
            </div>
          </div>
        ))}
        <p className="muted" style={{ fontSize: 13 }}>{t('Historię sprzedanego auta otworzysz, wybierając je na liście aut. Nie liczy się ono do ceny abonamentu.')}</p>
      </div>
      {removing && (
        <ConfirmDialog title={t('Usunąć historię auta {name}?', { name: vehicleName(removing) })} confirm={t('Usuń historię')} danger onClose={() => setRemoving(null)}
          onConfirm={async () => { await api(path(removing), { method: 'POST', body: { deleteHistory: true } }); reload(); }}>
          <p>{t('Znikną jego jazdy, ładowania i bateria. Tego nie da się cofnąć.')}</p>
        </ConfirmDialog>
      )}
    </>
  );
}
