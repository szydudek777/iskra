import { SCOPES } from './apiKeys.js';
import { TAG_ORDER, APP_VERSION } from './openapi.js';

/**
 * Strona /api/docs: pełna instrukcja publicznego API, generowana z dokumentu OpenAPI
 * (opisy tras i pól pochodzą z tych samych schematów, które sprawdzają zapytania i formatują odpowiedzi).
 * Czysty HTML bez skryptów (zgodny z CSP).
 */
type Doc = ReturnType<typeof import('./openapi.js')['buildOpenApi']>;
type Limits = { perMinute: number; streams: number; failedPerMinute: number };

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
/** `kod` w opisach jako <code>. */
const md = (s: unknown) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>');

function typeOf(s: Record<string, any>): string {
  const t = Array.isArray(s.type) ? s.type : [s.type];
  const nullable = t.includes('null');
  let base = t.filter((x: string) => x !== 'null').join(' | ') || 'any';
  if (base === 'array' && s.items) base = `${typeOf(s.items).replace(' | null', '')}[]`;
  if (s.format === 'date-time') base = 'string (ISO 8601)';
  return nullable ? `${base} | null` : base;
}

/** Spłaszcza schemat odpowiedzi do listy pól z kropkami (np. state.charging.power_kw). */
function fields(s: Record<string, any>, prefix = ''): { name: string; type: string; description: string }[] {
  const out: { name: string; type: string; description: string }[] = [];
  for (const [k, v] of Object.entries<Record<string, any>>(s.properties ?? {})) {
    const name = prefix + k;
    out.push({ name, type: typeOf(v), description: v.description ?? '' });
    if (v.properties) out.push(...fields(v, `${name}.`));
    else if (v.items?.properties) out.push(...fields(v.items, `${name}[].`));
  }
  return out;
}

const table = (head: string[], rows: string[][]) =>
  `<table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

const pre = (code: string, lang = '') => `<pre${lang ? ` data-lang="${lang}"` : ''}><code>${esc(code.trim())}</code></pre>`;

export function renderDocs(doc: Doc, base: string, limits: Limits): string {
  const ops: { path: string; method: string; op: Record<string, any> }[] = [];
  for (const [p, methods] of Object.entries(doc.paths)) for (const [m, op] of Object.entries<Record<string, any>>(methods as Record<string, any>)) ops.push({ path: p, method: m, op });
  const byTag = TAG_ORDER.map((tag) => ({ tag, ops: ops.filter((o) => o.op.tags?.[0] === tag) })).filter((t) => t.ops.length);
  const anchor = (o: { op: Record<string, any> }) => o.op.operationId;
  const v1 = `${base}/api/v1`;

  const endpoint = (o: { path: string; method: string; op: Record<string, any> }) => {
    const params = (o.op.parameters ?? []) as Record<string, any>[];
    const ok = o.op.responses?.[200]?.content;
    const json = ok?.['application/json']?.schema;
    const examplePath = o.path.replace('{vin}', 'LRW3E7FS0RC000000').replace('{id}', '123').replace('{invoice}', 'e32ec779-78ee-490c-bce6-000000000000');
    return `<section class="ep" id="${anchor(o)}">
      <h3><span class="m">${o.method.toUpperCase()}</span> <code>/api/v1${esc(o.path.replace('/api/v1', ''))}</code></h3>
      <p class="sum"><strong>${esc(o.op.summary)}</strong>${o.op['x-scope'] ? ` <span class="scope">${esc(o.op['x-scope'])}</span>` : ''}</p>
      <p>${md(o.op.description?.split('\n\n')[0])}</p>
      ${params.length ? `<h4>Parametry</h4>${table(['Nazwa', 'Gdzie', 'Typ', 'Opis'], params.map((p) => [
        `<code>${esc(p.name)}</code>${p.required ? ' <span class="req">wymagany</span>' : ''}`,
        p.in === 'path' ? 'ścieżka' : 'zapytanie',
        esc(typeOf(p.schema)) + (p.schema.default !== undefined ? `<br><span class="muted">domyślnie ${esc(p.schema.default)}</span>` : ''),
        md(p.description),
      ]))}` : ''}
      ${json ? `<h4>Odpowiedź 200</h4>${table(['Pole', 'Typ', 'Opis'], fields(json).map((f) => [`<code>${esc(f.name)}</code>`, esc(f.type), md(f.description)]))}` : ''}
      <h4>Przykład</h4>
      ${pre(`curl ${o.path.endsWith('/stream') ? '-N ' : ''}-H "Authorization: Bearer $MILEVA_KEY" "${base}${examplePath}"`, 'bash')}
    </section>`;
  };

  return `<!doctype html>
<html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Mileva API v1 – dokumentacja</title>
<style>
  :root { color-scheme: dark; --bg:#0b0d1a; --card:#141833; --line:#262b52; --text:#e7e9ff; --muted:#9aa0c8; --acc:#8b7bff; --acc2:#4cc9f0; }
  * { box-sizing: border-box; }
  body { margin:0; background: radial-gradient(1200px 600px at 10% -10%, #2a1f6b55, transparent), var(--bg); color:var(--text); font: 15px/1.6 system-ui, -apple-system, Segoe UI, Roboto, sans-serif; }
  .wrap { display:grid; grid-template-columns: 250px minmax(0,1fr); gap:32px; max-width:1200px; margin:0 auto; padding:24px; }
  nav { position:sticky; top:16px; align-self:start; max-height:calc(100vh - 32px); overflow:auto; font-size:14px; }
  nav a { display:block; color:var(--muted); text-decoration:none; padding:3px 0; }
  nav a:hover { color:var(--text); }
  nav .grp { margin-top:14px; color:var(--text); font-weight:600; }
  h1 { font-size:30px; margin:0 0 4px; background: linear-gradient(90deg, var(--acc), var(--acc2)); -webkit-background-clip:text; background-clip:text; color:transparent; }
  h2 { margin-top:48px; padding-top:8px; border-top:1px solid var(--line); }
  h3 { margin:0 0 6px; font-size:18px; }
  h4 { margin:18px 0 6px; font-size:14px; color:var(--muted); text-transform:uppercase; letter-spacing:.04em; }
  a { color:var(--acc2); }
  code { font: 13px ui-monospace, SFMono-Regular, Menlo, monospace; background:#ffffff10; padding:1px 5px; border-radius:5px; }
  pre { background:#070915; border:1px solid var(--line); border-radius:10px; padding:14px; overflow:auto; }
  pre code { background:none; padding:0; }
  table { width:100%; border-collapse:collapse; font-size:14px; margin:6px 0; }
  th, td { text-align:left; vertical-align:top; padding:6px 8px; border-bottom:1px solid var(--line); }
  th { color:var(--muted); font-weight:500; }
  .ep { background:var(--card); border:1px solid var(--line); border-radius:14px; padding:18px 20px; margin:18px 0; }
  .m { display:inline-block; font:600 12px ui-monospace, monospace; background:#4cc9f022; color:var(--acc2); padding:2px 8px; border-radius:6px; vertical-align:middle; }
  .scope { font:12px ui-monospace, monospace; background:#8b7bff22; color:#c7bfff; padding:2px 8px; border-radius:6px; }
  .req { font-size:12px; color:#ffb4a8; }
  .muted, .lead { color:var(--muted); }
  .note { background:#8b7bff14; border-left:3px solid var(--acc); padding:10px 14px; border-radius:6px; }
  @media (max-width: 820px) { .wrap { grid-template-columns: 1fr; } nav { position:static; max-height:none; } }
</style></head>
<body><div class="wrap">
<nav>
  <a href="#start" class="grp">Mileva API v1</a>
  <a href="#start">Szybki start</a><a href="#auth">Klucze i zakresy</a><a href="#limits">Limity</a><a href="#errors">Błędy</a>
  <a href="#paging">Stronicowanie</a><a href="#formats">Formaty i jednostki</a><a href="#privacy">Prywatność</a><a href="#stability">Wersje i stabilność</a>
  <a href="#examples">Przykłady</a>
  ${byTag.map((t) => `<div class="grp">${esc(t.tag)}</div>${t.ops.map((o) => `<a href="#${anchor(o)}">${esc(o.op.summary)}</a>`).join('')}`).join('')}
  <div class="grp">Pliki</div><a href="/api/v1/openapi.json">openapi.json</a>
</nav>
<main>
  <h1>Mileva API v1</h1>
  <p class="lead">Dane Twoich aut z Milevy we własnych aplikacjach, skryptach i integracjach (np. Home Assistant, Skróty na iPhonie, arkusze). Wersja aplikacji: ${esc(APP_VERSION)}.</p>

  <h2 id="start">Szybki start</h2>
  <ol>
    <li>W Milevie otwórz <a href="/settings#api-keys">Ustawienia → Klucze API</a> i utwórz klucz. Wybierz zakresy, czyli to, co klucz może czytać.</li>
    <li>Skopiuj klucz (zaczyna się od <code>mlv_</code>). Mileva pokazuje go tylko raz.</li>
    <li>Wysyłaj go w nagłówku <code>Authorization</code>:</li>
  </ol>
  ${pre(`export MILEVA_KEY="mlv_…"
curl -H "Authorization: Bearer $MILEVA_KEY" ${v1}/vehicles`, 'bash')}
  <p>Adres bazowy: <code>${esc(v1)}</code>. Wszystkie odpowiedzi to JSON w UTF-8. Opis maszynowy (OpenAPI 3.1) do zaimportowania w Postmanie, Insomni albo generatorze klientów: <a href="/api/v1/openapi.json"><code>/api/v1/openapi.json</code></a>. Plik otworzysz w przeglądarce po zalogowaniu do Milevy, a narzędzia pobiorą go z dowolnym kluczem API w nagłówku <code>Authorization</code>.</p>

  <h2 id="auth">Klucze i zakresy</h2>
  <p>Każdy użytkownik tworzy własne klucze i widzi przez nie wyłącznie swoje auta. Klucz działa do unieważnienia albo do wybranej daty ważności (30, 90 lub 365 dni). Do utworzenia klucza trzeba podać hasło do konta. Mileva przechowuje tylko skrót klucza, więc zgubionego klucza nie da się odzyskać: unieważnij go i utwórz nowy. Klucz przestaje działać także po ustawieniu nowego hasła przez „Nie pamiętam hasła” oraz po zablokowaniu albo usunięciu konta.</p>
  <p>Klucz daje dostęp tylko do odczytu danych. Nie pozwala zmienić hasła, ustawień konta, 2FA ani wejść do panelu administratora.</p>
  ${table(['Zakres', 'Co daje'], Object.entries(SCOPES).map(([k, v]) => [`<code>${k}</code>`, esc(v)]))}
  <p>Zapytanie do trasy, do której klucz nie ma zakresu, kończy się kodem 403 <code>insufficient_scope</code>.</p>

  <h2 id="limits">Limity</h2>
  <ul>
    <li><strong>${limits.perMinute} zapytań na minutę</strong> na klucz. Każda odpowiedź ma nagłówki <code>RateLimit-Limit</code>, <code>RateLimit-Remaining</code> i <code>RateLimit-Reset</code> (sekundy do odnowienia limitu).</li>
    <li>Po przekroczeniu: kod 429 <code>rate_limited</code> i nagłówek <code>Retry-After</code> (w sekundach).</li>
    <li>Najwyżej <strong>${limits.streams}</strong> równoczesne strumienie na żywo (<code>/stream</code>) na klucz.</li>
    <li>${limits.failedPerMinute} nieudanych prób z błędnym kluczem na minutę z jednego adresu IP; potem adres czeka minutę.</li>
  </ul>
  <p class="note">Dane z auta przychodzą z telemetrii na bieżąco, więc nie ma potrzeby odpytywać częściej niż co 30–60 sekund. Do śledzenia zmian na żywo użyj <a href="#get_stream">strumienia</a>. Zapytania do Milevy nie wybudzają auta i nie generują kosztów po stronie Tesli.</p>

  <h2 id="errors">Błędy</h2>
  <p>Błąd ma zawsze ten sam kształt, a <code>code</code> się nie zmienia (komunikat może):</p>
  ${pre(`{ "error": { "code": "insufficient_scope", "message": "Ten klucz nie ma zakresu location:read" } }`, 'json')}
  ${table(['HTTP', 'code', 'Kiedy'], [
    ['400', '<code>bad_request</code>', 'Nieprawidłowy parametr (np. limit poza zakresem, zła data, zły kursor)'],
    ['401', '<code>unauthorized</code>', 'Brak nagłówka Authorization'],
    ['401', '<code>invalid_key</code>', 'Klucz nieznany, unieważniony, wygasły albo konto zablokowane'],
    ['403', '<code>insufficient_scope</code>', 'Klucz nie ma zakresu wymaganego przez trasę'],
    ['404', '<code>not_found</code>', 'Nie ma takiego auta, jazdy, ładowania albo adresu (cudze dane też dają 404)'],
    ['429', '<code>rate_limited</code>', 'Przekroczony limit; poczekaj tyle sekund, ile podaje Retry-After'],
    ['500', '<code>server_error</code>', 'Błąd po stronie Milevy; spróbuj ponownie później'],
  ])}

  <h2 id="paging">Stronicowanie</h2>
  <p>Listy jazd i ładowań są posortowane od najnowszych i zwracają <code>{ "data": [...], "next_cursor": "…" }</code>. Żeby pobrać kolejną stronę, wyślij to samo zapytanie z <code>cursor=&lt;next_cursor&gt;</code>. Gdy <code>next_cursor</code> jest <code>null</code>, to ostatnia strona. Parametr <code>limit</code> (1–200, domyślnie 50) ustala rozmiar strony, a <code>from</code> i <code>to</code> zawężają okres.</p>

  <h2 id="formats">Formaty i jednostki</h2>
  <ul>
    <li>Daty i godziny w ISO 8601 w UTC, np. <code>2026-12-17T18:05:00.000Z</code>. Zestawienie miesięczne liczy miesiące w czasie polskim.</li>
    <li>Jednostka jest w nazwie pola: <code>_km</code>, <code>_kmh</code>, <code>_kwh</code>, <code>_kw</code>, <code>_pct</code> (procenty), <code>_c</code> (°C), <code>_bar</code>, <code>_mv</code>, <code>_min</code> (minuty), <code>_pln</code> (złote). <code>soc</code> to poziom baterii w procentach.</li>
    <li><code>null</code> znaczy „brak danych” (np. auto nie przysłało jeszcze tej wartości).</li>
    <li>Koszty w złotych liczone są tak samo jak w aplikacji: z cen prądu w zapisanych miejscach i z porównania z autem spalinowym z Ustawień. Cena paliwa to średnia z miesiąca, w którym była jazda (Biuletyn Naftowy Komisji Europejskiej, kraj i paliwo z Ustawień), albo cena wpisana ręcznie; trasa <code>/fuel-prices</code> pokazuje użyte ceny.</li>
  </ul>

  <h2 id="privacy">Prywatność</h2>
  <p>Współrzędne (pozycja auta, start i cel jazd, miejsca ładowań, punkty tras, zapisane miejsca) wymagają osobnego zakresu <code>location:read</code>. Bez niego pola położenia mają wartość <code>null</code>, a pozostałe dane przychodzą normalnie. Jeśli właściciel nie zgodził się w Mileva na zapis lokalizacji, położenia nie ma w ogóle, niezależnie od zakresu klucza.</p>

  <h2 id="stability">Wersje i stabilność</h2>
  <ul>
    <li>W ramach <code>/api/v1</code> nie usuwamy pól ani tras, nie zmieniamy ich nazw, typów ani jednostek.</li>
    <li>Możemy <strong>dodawać</strong> nowe pola i trasy, więc klient powinien ignorować pola, których nie zna.</li>
    <li>Zmiany niezgodne wstecz trafią do nowej wersji (<code>/api/v2</code>), a <code>v1</code> będzie działać równolegle przez okres przejściowy ogłoszony w „Co nowego”.</li>
    <li>Każda nowa funkcja Milevy dostępna przez API pojawia się od razu w tej dokumentacji.</li>
  </ul>

  <h2 id="examples">Przykłady</h2>
  <h4>JavaScript (Node 18+ albo przeglądarka): wszystkie jazdy z ostatniego miesiąca</h4>
  ${pre(`const KEY = process.env.MILEVA_KEY;
const from = new Date(Date.now() - 30 * 86400e3).toISOString();
let cursor = null, drives = [];
do {
  const url = new URL('${v1}/drives');
  url.searchParams.set('from', from);
  url.searchParams.set('limit', '200');
  if (cursor) url.searchParams.set('cursor', cursor);
  const res = await fetch(url, { headers: { Authorization: \`Bearer \${KEY}\` } });
  if (!res.ok) throw new Error((await res.json()).error.message);
  const page = await res.json();
  drives.push(...page.data);
  cursor = page.next_cursor;
} while (cursor);
console.log(drives.length, 'jazd,', drives.reduce((s, d) => s + (d.distance_km ?? 0), 0).toFixed(0), 'km');`, 'js')}
  <h4>Python</h4>
  ${pre(`import os, requests
s = requests.Session()
s.headers["Authorization"] = f"Bearer {os.environ['MILEVA_KEY']}"
for car in s.get("${v1}/vehicles").json()["data"]:
    st = car["state"]
    print(car["name"], st["soc"], "%", round(st["range_km"] or 0), "km", st["charging"]["status"])`, 'python')}
  <h4>Home Assistant (configuration.yaml)</h4>
  ${pre(`rest:
  - resource: ${v1}/vehicles/TWOJ_VIN
    headers:
      Authorization: !secret iskra_auth   # w secrets.yaml: iskra_auth: "Bearer mlv_…"
    scan_interval: 60
    sensor:
      - name: "Tesla bateria"
        value_template: "{{ value_json.state.soc }}"
        unit_of_measurement: "%"
        device_class: battery
      - name: "Tesla zasięg"
        value_template: "{{ value_json.state.range_km | round(0) }}"
        unit_of_measurement: "km"
      - name: "Tesla ładowanie"
        value_template: "{{ value_json.state.charging.status }}"`, 'yaml')}
  <h4>Strumień na żywo</h4>
  ${pre(`curl -N -H "Authorization: Bearer $MILEVA_KEY" ${v1}/stream
# event: state
# data: {"vin":"LRW…","soc":81,"range_km":402.5,"charging":{"status":"charging",…},…}`, 'bash')}
  <p class="muted">Przeglądarkowy <code>EventSource</code> nie wysyła nagłówka Authorization, więc w przeglądarce czytaj strumień przez <code>fetch</code> i <code>response.body.getReader()</code>.</p>

  ${byTag.map((t) => `<h2 id="tag-${esc(t.tag)}">${esc(t.tag)}</h2>${t.ops.map(endpoint).join('')}`).join('')}
  <p class="muted" style="margin-top:48px">Mileva ${esc(APP_VERSION)} · <a href="/api/v1/openapi.json">openapi.json</a></p>
</main></div></body></html>`;
}
