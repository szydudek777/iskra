import { useMemo, useState } from 'react';
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApi } from '../hooks';
import { fmt, fmtDate, zl } from '../format';
import Stat from './Stat';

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
const dayLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' });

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
  const t = data?.totals;
  const nDays = data?.days.length || 1;
  // Koszty przychodzą w dolarach (cennik Tesli); pokazujemy je w złotych po kursie NBP
  const usd = (v: number) => zl(v * (data?.fx.rate ?? 0));

  return (
    <>
      <h2>Zapytania do API Tesli</h2>
      <div className="filters card">
        <div className="chips">{PRESETS.map((p) => <button key={p.key} type="button" className={`chip ${preset === p.key ? 'active' : ''}`} onClick={() => pick(p)}>{p.label}</button>)}</div>
        <label>Od<input type="date" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} /></label>
        <label>Do<input type="date" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} /></label>
        <button type="button" onClick={() => { setPreset(null); setRange(draft); }}>Pokaż</button>
      </div>
      {error && <p className="error">{error}</p>}
      {data && t && (
        <>
          <div className="grid" style={{ marginBottom: 14 }}>
            <Stat label="Zapytania Fleet API" value={fmt(t.calls)}
              sub={`średnio ${fmt(t.calls / nDays, t.calls / nDays < 10 ? 1 : 0)} dziennie · dane ${fmt(t.data)} · komendy ${fmt(t.command)} · wybudzenia ${fmt(t.wake)}`} />
            <Stat label="Błędy" value={fmt(t.errors)} sub={t.calls ? `${fmt((t.errors / t.calls) * 100, 1)}% zapytań` : 'brak zapytań'} />
            <Stat label="Sygnały telemetrii" value={fmt(t.signals)} sub={`średnio ${fmt(t.signals / nDays)} dziennie`} />
            <Stat label="Szacowany koszt" value={usd(t.cost.total)}
              sub={`telemetria ${usd(t.cost.signals)} · dane ${usd(t.cost.data)} · komendy ${usd(t.cost.command)} · wybudzenia ${usd(t.cost.wake)}`} />
            <Stat label={`Do zapłaty za ${data.month.month}`} value={usd(data.month.net)}
              sub={`koszt ${usd(data.month.cost)} minus rabat Tesli ${usd(data.month.discount)} miesięcznie`} />
          </div>

          {t.calls + t.signals > 0 && (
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
                  <Bar yAxisId="calls" dataKey="calls" name="Zapytania" fill="url(#g-api)" radius={[6, 6, 0, 0]} />
                  <Bar yAxisId="calls" dataKey="errors" name="Błędy" fill="#FF6B8B" radius={[6, 6, 0, 0]} />
                  <Line yAxisId="signals" dataKey="signals" name="Sygnały telemetrii" stroke="#5FE3C0" strokeWidth={2} dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}

          {data.groups.length > 0 && (
            <>
              <h3 style={{ margin: '22px 0 10px' }}>Według rodzaju danych</h3>
              <div className="card">
                <table className="cards"><thead><tr><th>Dane w Iskrze</th><th>Telemetria</th><th>Zapytania</th><th>Koszt</th><th>Udział</th></tr></thead><tbody>
                  {data.groups.map((g) => (
                    <tr key={g.key}>
                      <td className="title">
                        <div>{g.label}</div>
                        {g.fields.length > 0 && <div className="muted" style={{ fontSize: 12 }} title="Najczęściej wysyłane pola telemetrii">
                          {g.fields.slice(0, 4).map((f) => `${f.field} ${fmt(f.signals)}`).join(' · ')}{g.fields.length > 4 ? ' …' : ''}
                        </div>}
                      </td>
                      <td data-label="Telemetria">{g.signals ? <>{fmt(g.signals)} <span className="muted" style={{ fontSize: 13 }}>sygnałów</span></> : <span className="muted">—</span>}</td>
                      <td data-label="Zapytania">{g.requests ? fmt(g.requests) : <span className="muted">—</span>}</td>
                      <td data-label="Koszt"><b>{usd(g.cost)}</b></td>
                      <td data-label="Udział" className="muted">{pct(g.cost, t.cost.total)}</td>
                    </tr>
                  ))}
                </tbody></table>
              </div>
            </>
          )}

          <h3 style={{ margin: '22px 0 10px' }}>Według użytkowników</h3>
          <div className="card">
            {!data.users.length ? <p className="muted">Brak zapytań w tym okresie.</p> : (
              <table className="cards"><thead><tr><th>Użytkownik</th><th>Zapytania</th><th>Rodzaje</th><th>Błędy</th><th>Telemetria</th><th>Koszt</th><th>Ostatnie</th></tr></thead><tbody>
                {data.users.map((u) => (
                  <tr key={u.user_id ?? 'deleted'}>
                    <td className="title">
                      <div>{u.user_id === null ? 'Usunięte konta' : u.name ?? u.email}</div>
                      {u.name && u.email && <div className="muted" style={{ fontSize: 13 }}>{u.email}</div>}
                    </td>
                    <td data-label="Zapytania">
                      <b>{fmt(u.calls)}</b>
                      {t.calls > 0 && <span className="muted" style={{ fontSize: 13 }}> · {fmt((u.calls / t.calls) * 100, 0)}%</span>}
                    </td>
                    <td data-label="Rodzaje" className="muted" style={{ fontSize: 13 }}>
                      dane {fmt(u.data)} · komendy {fmt(u.command)} · wybudzenia {fmt(u.wake)} · tokeny {fmt(u.auth)}
                    </td>
                    <td data-label="Błędy" className={u.errors ? 'error' : 'muted'}>{fmt(u.errors)}</td>
                    <td data-label="Telemetria">{fmt(u.signals)} <span className="muted" style={{ fontSize: 13 }}>sygnałów</span></td>
                    <td data-label="Koszt"><b>{usd(u.cost)}</b> <span className="muted" style={{ fontSize: 13 }}>· {pct(u.cost, t.cost.total)}</span></td>
                    <td data-label="Ostatnie" className="muted">{fmtDate(u.last_call)}</td>
                  </tr>
                ))}
              </tbody></table>
            )}
          </div>

          {data.endpoints.length > 0 && (
            <>
              <h3 style={{ margin: '22px 0 10px' }}>Najczęstsze adresy</h3>
              <div className="card">
                <table className="cards"><thead><tr><th>Adres</th><th>Rodzaj</th><th>Zapytania</th><th>Błędy</th><th>Koszt</th><th>Średni czas</th></tr></thead><tbody>
                  {data.endpoints.map((e) => (
                    <tr key={`${e.method} ${e.endpoint}`}>
                      <td className="title"><code style={{ fontSize: 13, wordBreak: 'break-all' }}>{e.method} {e.endpoint}</code></td>
                      <td data-label="Rodzaj" className="muted">{KIND[e.kind] ?? e.kind}</td>
                      <td data-label="Zapytania">{fmt(e.calls)}</td>
                      <td data-label="Błędy" className={e.errors ? 'error' : 'muted'}>{fmt(e.errors)}</td>
                      <td data-label="Koszt">{usd(e.cost)}</td>
                      <td data-label="Średni czas" className="muted">{fmt(e.avg_ms, 0, 'ms')}</td>
                    </tr>
                  ))}
                </tbody></table>
              </div>
            </>
          )}
          <p className="muted" style={{ fontSize: 13 }}>
            Liczymy każde zapytanie Iskry do Fleet API Tesli (od wersji 0.16.0) i każdy sygnał telemetrii wysłany przez auto.
            Koszt to szacunek według cennika Tesli: sygnały telemetrii $1 za 150 000, zapytania o dane $1 za 500, komendy $1 za 1000,
            wybudzenia $1 za 50. Płatne są zapytania zakończone kodem poniżej 500; odświeżeń tokenów nie ma w cenniku. Tesla odejmuje
            $10 rabatu miesięcznie od całego konta deweloperskiego. Kwoty w złotych po kursie {data.fx.source === 'nbp' ? 'średnim NBP' : data.fx.source === 'stały' ? 'ustawionym na serwerze' : 'zapasowym NBP'}
            {data.fx.date ? ` z ${data.fx.date}` : ''}: 1 USD = {fmt(data.fx.rate, 4)} zł. Dokładną kwotę pokazuje rozliczenie w panelu dewelopera Tesli.
            Zapytania usuniętych kont zostają w sumach jako „Usunięte konta”. Historia jest przechowywana przez 400 dni.
          </p>
        </>
      )}
    </>
  );
}
