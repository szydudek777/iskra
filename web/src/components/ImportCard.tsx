import { useRef, useState } from 'react';
import { api } from '../api';
import { useApi } from '../hooks';
import { fmt, fmtDate, place } from '../format';
import { locale, t, tServer } from '../i18n';
import { useVehicle, vehicleName } from '../vehicle';
import Stat from './Stat';

interface Preview {
  kind: 'drives' | 'charges'; unit: 'km' | 'mi'; total: number; ready: number; duplicates: number;
  error_count: number; errors: { line: number; reason: string }[]; first_at: string | null; last_at: string | null;
  distance_km: number | null; energy_kwh: number; file_cost: number | null; location: boolean;
  sample: { started_at: string; ended_at: string; from: string | null; to: string | null; distance_km: number | null; energy_kwh: number | null; cost: number | null }[];
}
interface ImportRow { id: number; vin: string; kind: 'drives' | 'charges'; file_name: string | null; rows: number; first_at: string | null; last_at: string | null; created_at: string }

const MAX_BYTES = 20 * 1024 * 1024;
const day = (s: string | null) => (s ? new Date(s).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }) : '–');
const browserZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Warsaw'; } catch { return 'Europe/Warsaw'; } };
const zones = (own: string): string[] => {
  const all = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  return [...new Set([own, 'Europe/Warsaw', 'UTC', ...all])];
};

/** Ustawienia → Import historii z Tessie: plik CSV, podgląd, zapis i cofnięcie importu. */
export default function ImportCard() {
  const { vehicles, vin: selected, reload: reloadVehicles } = useVehicle();
  const { data: imports, reload } = useApi<ImportRow[]>('/api/imports');
  const [vin, setVin] = useState<string | null>(null);
  const [tz, setTz] = useState(browserZone);
  const [allZones] = useState(() => zones(browserZone()));
  const [file, setFile] = useState<{ name: string; csv: string } | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [costs, setCosts] = useState<'file' | 'mileva'>('file');
  const [busy, setBusy] = useState<'read' | 'import' | null>(null);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // Odpowiedź na starsze zapytanie (np. sprzed zmiany strefy) nie może nadpisać nowszego podglądu
  const latest = useRef(0);
  const car = vin ?? selected;

  const check = async (f: { name: string; csv: string }, v: string, zone: string) => {
    const no = ++latest.current;
    setBusy('read'); setMsg(null); setPreview(null);
    try {
      const p = await api<Preview>('/api/imports/preview', { method: 'POST', body: { vin: v, tz: zone, csv: f.csv } });
      if (no !== latest.current) return;
      setPreview(p);
      setCosts(p.file_cost ? 'file' : 'mileva');
    } catch (e) { if (no === latest.current) setMsg({ text: (e as Error).message, error: true }); }
    if (no === latest.current) setBusy(null);
  };
  const pick = async (f: File | undefined) => {
    if (input.current) input.current.value = '';
    if (!f || !car) return;
    if (f.size > MAX_BYTES) { setFile(null); setPreview(null); setMsg({ text: t('Plik jest za duży (limit 20 MB).'), error: true }); return; }
    const next = { name: f.name, csv: await f.text() };
    setFile(next);
    await check(next, car, tz);
  };
  const run = async () => {
    if (!file || !car || !preview) return;
    setBusy('import'); setMsg(null);
    try {
      const r = await api<{ kind: string; imported: number }>('/api/imports', { method: 'POST', body: { vin: car, tz, csv: file.csv, file_name: file.name, costs } });
      setMsg({ text: r.kind === 'drives' ? t('Zaimportowano: {n}. Zobaczysz je na liście jazd.', { n: r.imported })
        : t('Zaimportowano: {n}. Zobaczysz je na liście ładowań po wybraniu okresu.', { n: r.imported }) });
      setFile(null); setPreview(null);
      reload(); reloadVehicles();
    } catch (e) { setMsg({ text: (e as Error).message, error: true }); }
    setBusy(null);
  };
  const undo = async (i: ImportRow) => {
    if (!confirm(t('Cofnąć ten import? Usuniemy z Milevy pozycje, które dodał: {n}. Reszta historii zostaje.', { n: i.rows }))) return;
    try { await api(`/api/imports/${i.id}`, { method: 'DELETE' }); setMsg({ text: t('Import cofnięty.') }); }
    catch (e) { setMsg({ text: (e as Error).message, error: true }); }
    reload();
  };

  if (!vehicles) return null;
  if (!vehicles.length || !car) return <div className="card muted">{t('Najpierw połącz konto Tesli, żeby w Milevie było auto, do którego przypiszemy historię.')}</div>;
  const carName = (v: string) => vehicleName(vehicles.find((x) => x.vin === v)) || v;

  return (
    <div className="card import-card">
      <p className="muted" style={{ marginTop: 0, fontSize: 14 }}>{t('Przenieś do Milevy jazdy i ładowania zapisane w Tessie. Najpierw zobaczysz podgląd, a każdy import możesz cofnąć.')}</p>
      <details className="guide-details">
        <summary>{t('Jak pobrać pliki z Tessie')}</summary>
        <ol className="muted" style={{ fontSize: 14, paddingLeft: 20, display: 'grid', gap: 6 }}>
          <li>{t('W Tessie otwórz Drives, wybierz Select, potem Select All i Export. Zapisz plik CSV.')}</li>
          <li>{t('Zrób to samo w Charges.')}</li>
          <li>{t('Wczytaj tutaj oba pliki, jeden po drugim.')}</li>
        </ol>
        <p className="muted" style={{ fontSize: 13 }}>{t('Pliki nie zawierają przebiegu tras, krzywych ładowania ani postojów, więc te dane się nie przeniosą.')}</p>
      </details>

      <div className="filters" style={{ marginTop: 12 }}>
        {vehicles.length > 1 && (
          <label>{t('Auto, którego dotyczy plik')}<select value={car} disabled={busy !== null} onChange={(e) => { setVin(e.target.value); if (file) check(file, e.target.value, tz); }}>
              {vehicles.map((v) => <option key={v.vin} value={v.vin}>{vehicleName(v)}</option>)}
            </select>
          </label>
        )}
        <label>{t('Strefa czasowa godzin w pliku')}<select style={{ maxWidth: 240 }} value={tz} disabled={busy !== null} onChange={(e) => { setTz(e.target.value); if (file) check(file, car, e.target.value); }}>
            {allZones.map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}
          </select>
        </label>
        <input ref={input} type="file" accept=".csv,text/csv" hidden onChange={(e) => pick(e.target.files?.[0])} />
        <button type="button" className={preview ? 'ghost' : ''} disabled={busy !== null} onClick={() => input.current?.click()}>{preview ? t('Wybierz inny plik') : t('Wybierz plik CSV')}</button>
      </div>

      {busy === 'read' && <p className="muted">{t('Czytam plik…')}</p>}
      {msg && <p className={msg.error ? 'error' : 'saved'} role="status">{msg.text}</p>}

      {preview && file && (
        <section>
          <h3>{preview.kind === 'drives' ? t('Podgląd: jazdy') : t('Podgląd: ładowania')} <span className="muted" style={{ fontWeight: 400, fontSize: 13, overflowWrap: 'anywhere' }}>{file.name}</span></h3>
          <div className="grid">
            <Stat label={t('Do zaimportowania')} value={fmt(preview.ready)} sub={t('z {n} w pliku', { n: preview.total })} />
            {preview.duplicates > 0 && <Stat label={t('Już w Milevie')} value={fmt(preview.duplicates)} sub={t('pomijamy, nic się nie zdubluje')} />}
            {preview.error_count > 0 && <Stat label={t('Nieczytelne')} value={fmt(preview.error_count)} sub={t('tych wierszy nie wczytamy')} />}
            {preview.ready > 0 && <Stat label={t('Okres')} value={day(preview.first_at)} sub={`– ${day(preview.last_at)}`} />}
            {preview.ready > 0 && (preview.kind === 'drives'
              ? <Stat label={t('Dystans')} value={fmt(preview.distance_km, 0, 'km')} sub={fmt(preview.energy_kwh, 0, 'kWh')} />
              : <Stat label={t('Dodana energia')} value={fmt(preview.energy_kwh, 0, 'kWh')} />)}
          </div>

          {preview.sample.length > 0 && (
            <>
              <h4 style={{ marginBottom: 4 }}>{t('Ostatnie pozycje z pliku')}</h4>
              <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>{t('Sprawdź, czy godziny się zgadzają. Jeśli nie, zmień strefę czasową.')}</p>
              <ul className="import-sample">
                {preview.sample.map((s, i) => (
                  <li key={i}>
                    <b>{fmtDate(s.started_at)}</b>{' '}
                    <span>{place(null, null, null, s.from)}{preview.kind === 'drives' && ` → ${place(null, null, null, s.to)}`}</span>{' '}
                    <span className="muted">{[s.distance_km !== null && fmt(s.distance_km, 1, 'km'), s.energy_kwh !== null && fmt(s.energy_kwh, 1, 'kWh')].filter(Boolean).join(' · ')}</span>
                  </li>
                ))}
              </ul>
            </>
          )}

          {preview.errors.length > 0 && (
            <details className="guide-details">
              <summary>{t('Wiersze, których nie wczytamy')}</summary>
              <ul className="muted" style={{ fontSize: 13 }}>
                {preview.errors.map((e) => <li key={e.line}>{t('linia {n}: {reason}', { n: e.line, reason: tServer(e.reason) })}</li>)}
                {preview.error_count > preview.errors.length && <li>{t('i {n} więcej', { n: preview.error_count - preview.errors.length })}</li>}
              </ul>
            </details>
          )}

          {preview.ready > 0 && preview.kind === 'charges' && (preview.file_cost ? (
            <fieldset className="import-costs">
              <legend>{t('Koszty ładowań')}</legend>
              <label className="switch-row"><input type="radio" name="import-costs" checked={costs === 'file'} onChange={() => setCosts('file')} />{t('Z pliku: {sum} zł razem (kwoty w pliku są w złotych)', { sum: fmt(preview.file_cost, 2) })}</label>
              <label className="switch-row"><input type="radio" name="import-costs" checked={costs === 'mileva'} onChange={() => setCosts('mileva')} />{t('Policz według cen z Milevy (Miejsca i ceny prądu)')}</label>
            </fieldset>
          ) : <p className="muted" style={{ fontSize: 13 }}>{t('W pliku nie ma kosztów, więc policzymy je według cen z Milevy.')}</p>)}
          {preview.ready > 0 && !preview.location && <p className="muted" style={{ fontSize: 13 }}>{t('Bez Twojej zgody na zapis lokalizacji pominiemy adresy i współrzędne z pliku. Zgodę włączysz niżej, w sekcji Prywatność i dane.')}</p>}

          {preview.ready > 0 ? (
            <div className="row" style={{ marginTop: 14 }}>
              <button type="button" disabled={busy !== null} onClick={run}>{busy === 'import' ? t('Importuję…') : t('Importuj ({n})', { n: preview.ready })}</button>
              <button type="button" className="ghost" disabled={busy !== null} onClick={() => { setFile(null); setPreview(null); }}>{t('Anuluj')}</button>
            </div>
          ) : preview.duplicates > 0 && <p>{t('Wszystko z tego pliku jest już w Milevie.')}</p>}
        </section>
      )}

      {!!imports?.length && (
        <section>
          <h3>{t('Wykonane importy')}</h3>
          {imports.map((i) => (
            <div key={i.id} className="row between import-row">
              <div style={{ minWidth: 0 }}>
                <div><b>{i.kind === 'drives' ? t('Jazdy') : t('Ładowania')}: {fmt(i.rows)}</b>{vehicles.length > 1 && <span className="muted"> · {carName(i.vin)}</span>}</div>
                <div className="muted" style={{ fontSize: 12, marginTop: 2, overflowWrap: 'anywhere' }}>{day(i.first_at)} – {day(i.last_at)}{i.file_name && ` · ${i.file_name}`}</div>
              </div>
              <button type="button" className="ghost" onClick={() => undo(i)}>{t('Cofnij import')}</button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
