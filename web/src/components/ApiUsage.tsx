import { useMemo, useState } from 'react';
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApi } from '../hooks';
import { fmt, fmtDate, zl } from '../format';
import Stat from './Stat';
import { locale, t, tServer } from '../i18n';

interface UsageReport {
  from: string; to: string;
  totals: { calls: number; errors: number; data: number; command: number; wake: number; auth: number; partner: number; signals: number;
    cost: { data: number; command: number; wake: number; signals: number; total: number } };
  days: { day: string; calls: number; errors: number; signals: number; cost: number }[];
  users: { user_id: number | null; email: string | null; name: string | null; calls: number; errors: number; data: number; command: number; wake: number; auth: number; signals: number; last_call: string | null; cost: number }[];
  endpoints: { method: string; endpoint: string; kind: string; calls: number; errors: number; avg_ms: number | null; cost: number }[];
  groups: { key: string; label: string; signals: number; requests: number; cost: number; fields: { field: string; signals: number; cost: number }[] }[];
  month: { month: string; cost: number; discount: number; net: number };
  /** Kurs USD→PLN (średni NBP); koszty z serwera są w dolarach */
  fx: { rate: number; date: string; source: string };
}

const pct = (part: number, all: number) => (all > 0 ? `${fmt((part / all) * 100, 0)}%` : '–');

const KIND: Record<string, string> = { data: 'dane', command: 'komenda', wake: 'wybudzenie', auth: 'token', partner: 'aplikacja' };

/** Data w czasie polskim jako RRRR-MM-DD. */
const iso = (d: Date) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Warsaw' });
const daysAgo = (n: number) => iso(new Date(Date.now() - n * 86_400_000));

const PRESETS: { key: string; label: string; range: () => { from: string; to: string } }[] = [
  { key: '1', label: 'Dziś', range: () => ({ from: daysAgo(0), to: daysAgo(0) }) },
  { key: '7', label: '7 dni', range: () => ({ from: daysAgo(6), to: daysAgo(0) }) },
  { key: '30', label: '30 dni', range: () => ({ from: daysAgo(29), to: daysAgo(0) }) },
  { key: 'month', label: 'Ten miesiąc', range: () => ({ from: `${daysAgo(0).slice(0, 7)}-01`, to: daysAgo(0) }) },
  { key: 'prev', label: 'Poprzedni miesiąc', range: () => {
    const [y, m] = daysAgo(0).split('-').map(Number);
    const first = new Date(Date.UTC(y, m - 2, 1));
    const last = new Date(Date.UTC(y, m - 1, 0));
    return { from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) };
  } },
  { key: '90', label: '90 dni', range: () => ({ from: daysAgo(89), to: daysAgo(0) }) },
];

const axis = { stroke: '#A8AEDA', fontSize: 12 };
const dayLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });

/**
 * Statystyki zapytań do Tesli w panelu administratora: ile zapytań Fleet API w wybranym okresie,
 * kto je wygenerował i do jakich adresów, plus sygnały telemetrii z aut.
 */
export default function ApiUsage() {
  const [preset, setPreset] = useState<string | null>('30');
  const [range, setRange] = useState(PRESETS[2].range());
  const [draft, setDraft] = useState(range);
  const { data, error } = useApi<UsageReport>(`/api/admin/api-usage?from=${range.from}&to=${range.to}`);

  const pick = (p: typeof PRESETS[number]) => { const r = p.range(); setPreset(p.key); setRange(r); setDraft(r); };
  const chart = useMemo(() => (data?.days ?? []).map((d) => ({ label: dayLabel(d.day), calls: d.calls, errors: d.errors, signals: d.signals })), [data]);
  const tot = data?.totals;
  const nDays = data?.days.length || 1;
  // Koszty przychodzą w dolarach (cennik Tesli); pokazujemy je w złotych po kursie NBP
  const usd = (v: number) => zl(v * (data?.fx.rate ?? 0));

  return (
    <>
      <h2>{t('Okres')}</h2>
      <div className="filters card">
        <div className="chips">{PRESETS.map((p) => <button key={p.key} type="button" className={`chip ${preset === p.key ? 'active' : ''}`} onClick={() => pick(p)}>{t(p.label)}</button>)}</div>
        <label>{t('Od')}<input type="date" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} /></label>
        <label>{t('Do')}<input type="date" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} /></label>
        <button type="button" onClick={() => { setPreset(null); setRange(draft); }}>{t('Pokaż')}</button>
      </div>
      {error && <p className="error">{error}</p>}
      {data && tot && (
        <>
          <div className="grid" style={{ marginBottom: 14 }}>
            <Stat label={t('Zapytania Fleet API')} value={fmt(tot.calls)}
              sub={t('średnio {avg} dziennie · dane {data} · komendy {cmd} · wybudzenia {wake}', { avg: fmt(tot.calls / nDays, tot.calls / nDays < 10 ? 1 : 0), data: fmt(tot.data), cmd: fmt(tot.command), wake: fmt(tot.wake) })} />
            <Stat label={t('Błędy')} value={fmt(tot.errors)} sub={tot.calls ? t('{p}% zapytań', { p: fmt((tot.errors / tot.calls) * 100, 1) }) : t('brak zapytań')} />
            <Stat label={t('Sygnały telemetrii')} value={fmt(tot.signals)} sub={t('średnio {avg} dziennie', { avg: fmt(tot.signals / nDays) })} />
            <Stat label={t('Szacowany koszt')} value={usd(tot.cost.total)}
              sub={t('telemetria {tel} · dane {data} · komendy {cmd} · wybudzenia {wake}', { tel: usd(tot.cost.signals), data: usd(tot.cost.data), cmd: usd(tot.cost.command), wake: usd(tot.cost.wake) })} />
            <Stat label={t('Do zapłaty za {m}', { m: data.month.month })} value={usd(data.month.net)}
              sub={t('koszt {cost} minus rabat Tesli {disc} miesięcznie', { cost: usd(data.month.cost), disc: usd(data.month.discount) })} />
          </div>

          {tot.calls + tot.signals > 0 && (
            <div className="card chart">
              <ResponsiveContainer>
                <ComposedChart data={chart}>
                  <defs><linearGradient id="g-api" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8E7BFF" /><stop offset="1" stopColor="#4F6BFF" /></linearGradient></defs>
                  <CartesianGrid stroke="rgba(255,255,255,.08)" vertical={false} />
                  <XAxis dataKey="label" {...axis} minTickGap={16} />
                  <YAxis yAxisId="calls" {...axis} allowDecimals={false} />
                  <YAxis yAxisId="signals" orientation="right" {...axis} allowDecimals={false} />
                  <Tooltip contentStyle={{ background: 'rgba(16,21,52,.95)', border: '1px solid rgba(255,255,255,.13)', borderRadius: 12 }} />
                  <Legend />
                  <Bar yAxisId="calls" dataKey="calls" name={t('Zapytania')} fill="url(#g-api)" radius={[6, 6, 0, 0]} />
                  <Bar yAxisId="calls" dataKey="errors" name={t('Błędy')} fill="#FF6B8B" radius={[6, 6, 0, 0]} />
                  <Line yAxisId="signals" dataKey="signals" name={t('Sygnały telemetrii')} stroke="#5FE3C0" strokeWidth={2} dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}

          {data.groups.length > 0 && (
            <>
              <h3 style={{ margin: '22px 0 10px' }}>{t('Według rodzaju danych')}</h3>
              <div className="card">
                <table className="cards"><thead><tr><th>{t('Dane w Milevie')}</th><th>{t('Telemetria')}</th><th>{t('Zapytania')}</th><th>{t('Koszt')}</th><th>{t('Udział')}</th></tr></thead><tbody>
                  {data.groups.map((g) => (
                    <tr key={g.key}>
                      <td className="title wrap">
                        <div>{tServer(g.label)}</div>
                        {g.fields.length > 0 && <div className="muted" style={{ fontSize: 12, overflowWrap: 'anywhere' }} title={t('Najczęściej wysyłane pola telemetrii')}>
                          {g.fields.slice(0, 4).map((f) => `${f.field} ${fmt(f.signals)}`).join(' · ')}{g.fields.length > 4 ? ' …' : ''}
                        </div>}
                      </td>
                      <td data-label={t('Telemetria')}>{g.signals ? <>{fmt(g.signals)} <span className="muted" style={{ fontSize: 13 }}>{t('sygnałów')}</span></> : <span className="muted">—</span>}</td>
                      <td data-label={t('Zapytania')}>{g.requests ? fmt(g.requests) : <span className="muted">—</span>}</td>
                      <td data-label={t('Koszt')}><b>{usd(g.cost)}</b></td>
                      <td data-label={t('Udział')} className="muted">{pct(g.cost, tot.cost.total)}</td>
                    </tr>
                  ))}
                </tbody></table>
              </div>
            </>
          )}

          <h3 style={{ margin: '22px 0 10px' }}>{t('Według użytkowników')}</h3>
          <div className="card">
            {!data.users.length ? <p className="muted">{t('Brak zapytań w tym okresie.')}</p> : (
              <table className="cards"><thead><tr><th>{t('Użytkownik')}</th><th>{t('Zapytania')}</th><th>{t('Rodzaje')}</th><th>{t('Błędy')}</th><th>{t('Telemetria')}</th><th>{t('Koszt')}</th><th>{t('Ostatnie')}</th></tr></thead><tbody>
                {data.users.map((u) => (
                  <tr key={u.user_id ?? 'deleted'}>
                    <td className="title">
                      <div>{u.user_id === null ? t('Usunięte konta') : u.name ?? u.email}</div>
                      {u.name && u.email && <div className="muted" style={{ fontSize: 13 }}>{u.email}</div>}
                    </td>
                    <td data-label={t('Zapytania')}>
                      <b>{fmt(u.calls)}</b>
                      {tot.calls > 0 && <span className="muted" style={{ fontSize: 13 }}> · {fmt((u.calls / tot.calls) * 100, 0)}%</span>}
                    </td>
                    <td data-label={t('Rodzaje')} className="muted" style={{ fontSize: 13 }}>{t('dane {a} · komendy {b} · wybudzenia {c} · tokeny {d}', { a: fmt(u.data), b: fmt(u.command), c: fmt(u.wake), d: fmt(u.auth) })}
                    </td>
                    <td data-label={t('Błędy')} className={u.errors ? 'error' : 'muted'}>{fmt(u.errors)}</td>
                    <td data-label={t('Telemetria')}>{fmt(u.signals)} <span className="muted" style={{ fontSize: 13 }}>{t('sygnałów')}</span></td>
                    <td data-label={t('Koszt')}><b>{usd(u.cost)}</b> <span className="muted" style={{ fontSize: 13 }}>· {pct(u.cost, tot.cost.total)}</span></td>
                    <td data-label={t('Ostatnie')} className="muted">{fmtDate(u.last_call)}</td>
                  </tr>
                ))}
              </tbody></table>
            )}
          </div>

          {data.endpoints.length > 0 && (
            <>
              <h3 style={{ margin: '22px 0 10px' }}>{t('Najczęstsze adresy')}</h3>
              <div className="card">
                <table className="cards"><thead><tr><th>{t('Adres')}</th><th>{t('Rodzaj')}</th><th>{t('Zapytania')}</th><th>{t('Błędy')}</th><th>{t('Koszt')}</th><th>{t('Średni czas')}</th></tr></thead><tbody>
                  {data.endpoints.map((e) => (
                    <tr key={`${e.method} ${e.endpoint}`}>
                      <td className="title"><code style={{ fontSize: 13, wordBreak: 'break-all' }}>{e.method} {e.endpoint}</code></td>
                      <td data-label={t('Rodzaj')} className="muted">{KIND[e.kind] ? t(KIND[e.kind]) : e.kind}</td>
                      <td data-label={t('Zapytania')}>{fmt(e.calls)}</td>
                      <td data-label={t('Błędy')} className={e.errors ? 'error' : 'muted'}>{fmt(e.errors)}</td>
                      <td data-label={t('Koszt')}>{usd(e.cost)}</td>
                      <td data-label={t('Średni czas')} className="muted">{fmt(e.avg_ms, 0, 'ms')}</td>
                    </tr>
                  ))}
                </tbody></table>
              </div>
            </>
          )}
          <p className="muted" style={{ fontSize: 13 }}>{t('Liczymy każde zapytanie Milevy do Fleet API Tesli (od wersji 0.16.0) i każdy sygnał telemetrii wysłany przez auto. Koszt to szacunek według cennika Tesli: sygnały telemetrii $1 za 150 000, zapytania o dane $1 za 500, komendy $1 za 1000, wybudzenia $1 za 50. Płatne są zapytania zakończone kodem poniżej 500; odświeżeń tokenów nie ma w cenniku. Tesla odejmuje $10 rabatu miesięcznie od całego konta deweloperskiego.')}{' '}{t('Kwoty w złotych po kursie {kind}{date}: 1 USD = {rate} zł.', { kind: data.fx.source === 'nbp' ? t('średnim NBP') : data.fx.source === 'stały' ? t('ustawionym na serwerze') : t('zapasowym NBP'), date: data.fx.date ? ` ${t('z')} ${data.fx.date}` : '', rate: fmt(data.fx.rate, 4) })}{' '}{t('Dokładną kwotę pokazuje rozliczenie w panelu dewelopera Tesli. Zapytania usuniętych kont zostają w sumach jako „Usunięte konta”. Historia jest przechowywana przez 400 dni.')}</p>
        </>
      )}
    </>
  );
}
