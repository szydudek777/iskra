import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, ApiError, type SuperchargerHistory, type SuperchargerSession } from '../api';
import { useApi } from '../hooks';
import { useVehicle } from '../vehicle';
import { useVinPath } from '../vehicle';
import { fmt, fmtDate } from '../format';
import { periodQuery } from '../periods';
import { plural, t, tServer } from '../i18n';

/** Kwota w walucie rachunku (złotówki jak w reszcie aplikacji). */
export const money = (v: number | null, currency: string | null) => fmt(v, 2, !currency || currency === 'PLN' ? 'zł' : currency);

/** Przyciski pobierania faktur PDF; błąd Tesli pokazujemy obok, zamiast otwierać pustą stronę. */
export function InvoiceLinks({ s }: { s: SuperchargerSession }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const download = async (id: string) => {
    setBusy(id); setErr(null);
    try {
      const res = await fetch(`/api/superchargers/${s.id}/invoices/${encodeURIComponent(id)}`, { credentials: 'same-origin' });
      if (!res.ok) throw new Error(tServer((await res.json().catch(() => ({}))).error ?? res.statusText));
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? 'tesla.pdf';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) { setErr((e as Error).message); }
    setBusy(null);
  };
  if (!s.invoices.length) return <span className="muted">–</span>;
  return (
    <span className="stack" style={{ gap: 4 }}>
      <span className="row" style={{ gap: 6 }}>
        {s.invoices.map((i, n) => (
          <button key={i.id} type="button" className="ghost small" disabled={busy !== null} onClick={() => download(i.id)}>
            {busy === i.id ? t('Pobieram…') : s.invoices.length > 1 ? t('Faktura {n}', { n: n + 1 }) : t('Faktura PDF')}
          </button>
        ))}
      </span>
      {err && <span className="error" style={{ fontSize: 12, whiteSpace: 'normal' }}>{err}</span>}
    </span>
  );
}

/** Historia Superchargerów z konta Tesli: prawdziwe kwoty i faktury. Wymaga osobnej zgody na stronie Tesli. */
export default function Superchargers({ period, onSynced }: { period: string; onSynced: () => void }) {
  const [params] = useSearchParams();
  const back = params.get('superchargers');
  const { data, reload } = useApi<SuperchargerHistory>(useVinPath(`/api/superchargers?${periodQuery(period)}`));
  const { readOnly } = useVehicle();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const syncing = !!data?.access.syncing;

  // Pierwsze pobranie trwa w tle: odświeżamy co 3 s, a po nim także listę ładowań z nowymi kosztami
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !syncing) onSynced();
    was.current = syncing;
    if (!syncing) return;
    const timer = setInterval(reload, 3000);
    return () => clearInterval(timer);
  }, [syncing]); // eslint-disable-line react-hooks/exhaustive-deps

  // Po powrocie ze strony Tesli od razu pokaż tę sekcję
  const ready = !!data;
  useEffect(() => { if (back && ready) box.current?.scrollIntoView({ block: 'start' }); }, [back, ready]);

  if (!data || !data.access.teslaConnected || (readOnly && !data.access.granted)) return null;
  const { access } = data;

  const refresh = async () => {
    setBusy(true); setErr(null);
    try { await api('/api/superchargers/sync', { method: 'POST' }); onSynced(); } catch (e) { setErr((e as ApiError).message); }
    reload(); setBusy(false);
  };

  return (
    <div ref={box} style={{ scrollMarginTop: 80 }}>
      <div className="between" style={{ flexWrap: 'wrap' }}>
        <h2>{t('Superchargery')}</h2>
        {access.granted && (
          <div className="row">
            <span className="muted" style={{ fontSize: 13 }}>{syncing ? t('Pobieram historię z Tesli…') : access.lastSyncAt ? t('Pobrano {d}', { d: fmtDate(access.lastSyncAt) }) : ''}</span>
            {!readOnly && <button type="button" className="ghost small" disabled={busy || syncing} onClick={refresh}>{t('Odśwież')}</button>}
          </div>
        )}
      </div>
      {err && <p className="error">{err}</p>}
      {back === 'account' && <p className="error">{t('Na tym koncie Tesli nie ma żadnego z Twoich aut, więc zostało poprzednie połączenie. Wyloguj się z Tesli w przeglądarce albo użyj okna prywatnego i zaloguj się na konto, na którym są auta.')}</p>}

      {!access.granted ? (
        <div className="card">
          {back === 'denied' && <p className="error" style={{ marginTop: 0 }}>{t('Tesla nie przekazała zgody na historię ładowań. Spróbuj ponownie i zostaw zaznaczone uprawnienie do zarządzania ładowaniem.')}</p>}
          <p style={{ marginTop: 0 }}>{t('Połącz historię Superchargerów, żeby zamiast szacunku widzieć kwoty z rachunków Tesli i pobierać faktury PDF. Pojawią się też ładowania sprzed dodania auta do Milevy.')}</p>
          <p className="muted" style={{ fontSize: 13 }}>{t('Tesla łączy tę historię z uprawnieniem do zarządzania ładowaniem i nie daje węższego. Mileva tylko odczytuje dane: nie włącza ani nie zatrzymuje ładowania. Zgodę cofniesz w każdej chwili na koncie Tesli.')}</p>
          <a href="/auth/tesla?superchargers=1" className="btn">{t('Połącz historię Superchargerów')}</a>
        </div>
      ) : (
        <>
          {access.error && !syncing && <p className="error">{access.error === 'business'
            ? t('Połączone konto Tesli jest firmowe, a Tesla nie udostępnia mu tej historii. Jeśli Twoje auta są na innym koncie, połącz je ponownie w Ustawieniach.')
            : t('Ostatnia próba pobrania historii z Tesli się nie udała. Mileva spróbuje ponownie za kilka godzin.')}</p>}
          {!data.data.length && !syncing && !access.error && <p className="muted">{t('Brak ładowań na Superchargerach w wybranym okresie.')}</p>}
          {data.data.length > 0 && (
            <>
              <p className="muted" style={{ fontSize: 13 }}>
                {`${data.sessions} ${plural(data.sessions, ['ładowanie', 'ładowania', 'ładowań'], ['charge', 'charges'])} · ${fmt(data.energy_kwh, 0, 'kWh')} · ${fmt(data.cost_pln, 2, 'zł')}`}
                {data.other_cost_pln > 0 && ` · ${t('w tym opłaty dodatkowe {v}', { v: fmt(data.other_cost_pln, 2, 'zł') })}`}
              </p>
              <div className="card flush">
                <table className="cards">
                  <thead><tr><th>{t('Start')}</th><th>{t('Miejsce')}</th><th>{t('Energia')}</th><th>{t('Cena za kWh')}</th><th>{t('Koszt')}</th><th>{t('Faktura')}</th></tr></thead>
                  <tbody>
                    {data.data.map((s) => (
                      <tr key={s.id}>
                        <td className="title">{s.charge_id ? <Link to={`/charges/${s.charge_id}`}>{fmtDate(s.started_at)}</Link> : fmtDate(s.started_at)}</td>
                        <td data-label={t('Miejsce')} className="wrap">{s.site ?? '–'}</td>
                        <td data-label={t('Energia')}>{fmt(s.energy_kwh, 1, 'kWh')}</td>
                        <td data-label={t('Cena za kWh')}>{money(s.price_per_kwh, s.currency)}</td>
                        <td data-label={t('Koszt')}>
                          {/* Jeden element, żeby na telefonie szczegóły były pod kwotą, a nie obok */}
                          <div>
                            {money(s.total_cost, s.currency)}
                            {s.currency !== 'PLN' && s.cost_pln !== null && <span className="muted"> · {fmt(s.cost_pln, 2, 'zł')}</span>}
                            {!!s.other_cost && <div className="muted" style={{ fontSize: 12 }}>{t('w tym opłaty dodatkowe {v}', { v: money(s.other_cost, s.currency) })}</div>}
                          </div>
                        </td>
                        <td data-label={t('Faktura')}><InvoiceLinks s={s} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="muted" style={{ fontSize: 13 }}>{t('Opłaty dodatkowe to np. postój po naładowaniu. Kwoty w innej walucie przeliczamy po średnim kursie NBP z dnia ładowania. Ładowania sprzed dodania auta do Milevy są tylko na tej liście i nie wchodzą do podsumowania u góry.')}</p>
            </>
          )}
        </>
      )}
    </div>
  );
}
