/**
 * Wizualizacja konkretnego auta z serwera obrazków konfiguratora Tesli (jak w aplikacji Tesli i w Tessie).
 * Kody opcji (lakier, felgi, wersja, wnętrze) bierzemy z Fleet API, a z nich budujemy adresy obrazka.
 * To nieoficjalny adres Tesli: przeglądarka próbuje kolejnych adresów, a gdy żaden nie zadziała,
 * pokazuje zdjęcie z Wikimedia Commons.
 */
import { query } from '../db.js';
import { fleet } from './tesla.js';

export const COMPOSITOR = 'https://static-assets.tesla.com/configurator/compositor';

export interface OptionCode { code: string; name: string | null }
export type VehicleConfig = Record<string, unknown>;
type Model = 'm3' | 'my' | 'ms' | 'mx';

const norm = (c: string) => (c.startsWith('$') ? c : `$${c}`).toUpperCase();

/** Odpowiedź /api/1/dx/vehicles/options → lista aktywnych kodów. Tesla nie opisuje dokładnie kształtu, więc czytamy kilka wariantów. */
export function parseOptions(data: unknown): OptionCode[] {
  const d = data as Record<string, unknown> | unknown[] | null;
  const inner = (d && !Array.isArray(d) && 'response' in d ? (d as { response: unknown }).response : d) as Record<string, unknown> | unknown[] | null;
  const list = Array.isArray(inner) ? inner : Array.isArray((inner as { codes?: unknown })?.codes) ? (inner as { codes: unknown[] }).codes : [];
  const out: OptionCode[] = [];
  for (const it of list) {
    if (typeof it === 'string') { if (it.trim()) out.push({ code: norm(it.trim()), name: null }); continue; }
    const o = it as { code?: unknown; displayName?: unknown; display_name?: unknown; name?: unknown; isActive?: unknown; is_active?: unknown };
    if (typeof o?.code !== 'string' || !o.code.trim()) continue;
    if (o.isActive === false || o.is_active === false) continue;
    const name = [o.displayName, o.display_name, o.name].find((x) => typeof x === 'string' && x.trim()) as string | undefined;
    out.push({ code: norm(o.code.trim()), name: name?.trim() ?? null });
  }
  return out;
}

const isTrim = (c: string) => /^\$MT[0-9A-Z]{2,4}$/.test(c);
// Lakiery: stare kody literowe (PPSW, PMNG, PBSB…) i nowe z cyframi (PN01, PR01, PX02, PB02…)
const isPaint = (c: string) => /^\$P[PMB][A-Z]{2}$/.test(c) || /^\$P[NRXBW]\d{2}$/.test(c);
const isWheel = (c: string) => /^\$W(?!W|T|R)[A-Z0-9]{2,4}$/.test(c);
const isInterior = (c: string) => /^\$I[A-Z0-9]{2,5}$/.test(c);

/** Model z kodów, z vehicle_config albo z VIN (4. znak). */
export function modelOf(codes: string[], cfg: VehicleConfig | null, vin: string): Model {
  const has = (re: RegExp) => codes.some((c) => re.test(c));
  if (has(/^\$MDL3$/) || has(/^\$MT3/)) return 'm3';
  if (has(/^\$MDLY$/) || has(/^\$MTY/)) return 'my';
  if (has(/^\$MDLS$/) || has(/^\$MTS/)) return 'ms';
  if (has(/^\$MDLX$/) || has(/^\$MTX/)) return 'mx';
  const t = String(cfg?.car_type ?? '').toLowerCase();
  if (t.includes('modely') || t === 'y') return 'my';
  if (t.includes('models') || t === 's') return 'ms';
  if (t.includes('modelx') || t === 'x') return 'mx';
  if (t.includes('model3') || t === '3') return 'm3';
  const c = vin.toUpperCase()[3];
  return c === 'Y' ? 'my' : c === 'S' ? 'ms' : c === 'X' ? 'mx' : 'm3';
}

/** Lakiery: nazwy z vehicle_config → kody konfiguratora. */
const PAINTS: [RegExp, string][] = [
  [/pearl|white/, '$PPSW'],
  [/stealth/, '$PN01'],
  [/quicksilver/, '$PN00'],
  [/ultra ?red/, '$PR01'],
  [/diamond/, '$PX02'],
  [/marine/, '$PB02'],
  [/glacier|coastal/, '$PB03'],
  [/deep ?blue|blue/, '$PPSB'],
  [/cherry/, '$PR00'],
  [/midnight ?silver|silver|grey|gray/, '$PMNG'],
  [/red/, '$PPMR'],
  [/black/, '$PBSB'],
];
/** Felgi: nazwy z vehicle_config → kody konfiguratora (osobno dla Model 3 i Model Y). */
const WHEELS: Record<'m3' | 'my', [RegExp, string][]> = {
  m3: [[/photon/, '$W38A'], [/nova|19.*(highland|new)/, '$W39D'], [/pinwheel|aero ?18|18/, '$W38B'], [/stiletto ?19|sport ?19|19/, '$W39B'], [/20|uberturbine|überturbine|stiletto ?20|performance/, '$W32P']],
  my: [[/crossflow/, '$WY19P'], [/helix/, '$WY20A'], [/arachnid|21.*perf/, '$WY21A'], [/photon|18/, '$WY18P'], [/gemini|19/, '$WY19B'], [/induction|20/, '$WY20P'], [/uberturbine|überturbine|21/, '$WY21P']],
};

/** Rok modelowy z VIN (10. znak): R=2024, S=2025, T=2026… */
const yearCode = (vin: string) => vin.toUpperCase()[9] ?? '';

/** Zapasowy zestaw kodów z vehicle_config, gdy Fleet API nie podało listy opcji. */
export function codesFromConfig(cfg: VehicleConfig, model: Model, vin: string): string[] {
  const color = String(cfg.exterior_color ?? '').toLowerCase().replace(/([a-z])([A-Z])/g, '$1 $2');
  const wheel = String(cfg.wheel_type ?? '').toLowerCase();
  const paint = PAINTS.find(([re]) => re.test(color.replace(/[_-]/g, ' ')))?.[1];
  // Zestawy sprawdzone w konfiguratorze (inne połączenia wersji, wnętrza i felg Tesla odrzuca błędem 412)
  const out: string[] = [];
  if (model === 'm3') {
    const highland = 'RSTVWXY'.includes(yearCode(vin));
    const w = WHEELS.m3.find(([re]) => re.test(wheel))?.[1];
    if (highland) out.push('$MT369', '$IPB11', w === '$W39D' || /19/.test(wheel) ? '$W39D' : '$W38A');
    else out.push('$MT337', '$IBB1', w === '$W38B' || !w ? '$W38B' : '$W39B');
  } else if (model === 'my') {
    const juniper = 'STVWXY'.includes(yearCode(vin));
    const w = WHEELS.my.find(([re]) => re.test(wheel))?.[1];
    if (juniper && w === '$WY21A') out.push('$MTY53', '$IPB14', '$WY21A');
    else if (juniper) out.push('$MTY90', '$IPB12', w === '$WY20A' || /20/.test(wheel) ? '$WY20B' : '$WY19P');
    else out.push('$MTY13', '$INPB0', w === '$WY20P' || w === '$WY21P' ? '$WY20P' : '$WY19B');
  }
  if (paint) out.push(paint);
  return out;
}

export function compositorUrl(model: string, codes: string[], view = 'FRONT34', size = 1200) {
  // Kody zostawiamy z „$” – tak, jak wysyła je konfigurator Tesli
  return `${COMPOSITOR}?context=design_studio_2&options=${codes.join(',')}&view=${view}&model=${model}&size=${size}&bkba_opt=1&crop=0,0,0,0&overlay=0`;
}

/**
 * Adresy obrazka w kolejności prób: najpierw wszystkie kody auta, potem tylko te, które wpływają na wygląd,
 * na końcu zestaw złożony z vehicle_config. Pusta lista = brak danych, zostaje zdjęcie.
 */
export function teslaImageUrls(v: { vin: string; option_codes?: OptionCode[] | null; vehicle_config?: VehicleConfig | null }, size = 1200): string[] {
  const all = (v.option_codes ?? []).map((o) => o.code);
  const cfg = v.vehicle_config ?? null;
  const model = modelOf(all, cfg, v.vin);
  const urls: string[] = [];
  if (all.some(isPaint)) {
    urls.push(compositorUrl(model, all, 'FRONT34', size));
    // Starsze auta (np. Model 3 z 2019) Tesla rysuje tylko w widoku STUD_3QTR
    urls.push(compositorUrl(model, all, 'STUD_3QTR', size));
    const core = all.filter((c) => isTrim(c) || isPaint(c) || isWheel(c) || isInterior(c));
    if (core.length && core.length < all.length) urls.push(compositorUrl(model, core, 'FRONT34', size));
    if (core.length) urls.push(compositorUrl(model, core, 'STUD_3QTR', size));
  }
  if (cfg && (model === 'm3' || model === 'my')) {
    const fromCfg = codesFromConfig(cfg, model, v.vin);
    if (fromCfg.some(isPaint)) urls.push(compositorUrl(model, fromCfg, 'FRONT34', size));
  }
  return [...new Set(urls)];
}

/** Nazwa lakieru z listy opcji (np. „Stealth Grey”), do podpisu w Ustawieniach. */
export function paintName(v: { option_codes?: OptionCode[] | null; vehicle_config?: VehicleConfig | null }): string | null {
  const p = (v.option_codes ?? []).find((o) => isPaint(o.code));
  if (p) return p.name ?? p.code.slice(1);
  const c = v.vehicle_config?.exterior_color;
  return typeof c === 'string' && c ? c.replace(/([a-z])([A-Z])/g, '$1 $2') : null;
}

/**
 * Pyta Teslę o wygląd auta. Lista opcji nie budzi auta. vehicle_config wymaga auta online,
 * więc o niego pytamy tylko wtedy, gdy lista opcji nic nie dała, a auto jest właśnie połączone.
 */
export async function refreshLook(userId: number, vin: string, online = false): Promise<{ codes: number; config: boolean }> {
  let codes: OptionCode[] = [];
  try {
    codes = parseOptions(await fleet(`/api/1/dx/vehicles/options?vin=${encodeURIComponent(vin)}`, { userId }));
  } catch (e) { console.warn('opcje auta', vin, (e as Error).message); }
  let cfg: VehicleConfig | null = null;
  if (!codes.some((c) => isPaint(c.code)) && online) {
    try {
      const r = await fleet<{ response?: { vehicle_config?: VehicleConfig } }>(`/api/1/vehicles/${encodeURIComponent(vin)}/vehicle_data?endpoints=vehicle_config`, { userId });
      cfg = r.response?.vehicle_config ?? null;
    } catch (e) { console.warn('vehicle_config', vin, (e as Error).message); }
  }
  await query(
    `UPDATE vehicles SET option_codes = COALESCE($2::jsonb, option_codes), vehicle_config = COALESCE($3::jsonb, vehicle_config), look_checked_at = now() WHERE vin=$1`,
    [vin, codes.some((c) => isPaint(c.code)) ? JSON.stringify(codes) : null, cfg ? JSON.stringify(cfg) : null],
  );
  return { codes: codes.length, config: !!cfg };
}

/**
 * Co pół godziny: auta bez wyglądu sprawdzamy co 6 godzin, a gdy są online, przy każdym przebiegu (aż się uda).
 * Pozostałe raz na 30 dni
 * (np. po zmianie felg w serwisie). Pojedyncze wywołania Fleet API kosztują ułamki centa.
 */
export async function refreshLooksDue() {
  const r = await query<{ vin: string; user_id: number; online: boolean | null }>(
    `SELECT v.vin, v.user_id, s.online FROM vehicles v
     JOIN tesla_accounts t ON t.user_id = v.user_id
     JOIN users u ON u.id = v.user_id AND NOT u.paused
     LEFT JOIN vehicle_state s USING (vin)
     WHERE v.sold_at IS NULL AND v.missing_since IS NULL AND (v.look_checked_at IS NULL
        OR v.look_checked_at < now() - CASE
             WHEN v.option_codes IS NULL AND v.vehicle_config IS NULL AND s.online THEN interval '25 minutes'
             WHEN v.option_codes IS NULL AND v.vehicle_config IS NULL THEN interval '6 hours'
             ELSE interval '30 days' END)`,
  );
  for (const v of r.rows) {
    try { await refreshLook(v.user_id, v.vin, !!v.online); } catch (e) { console.warn('wygląd auta', v.vin, (e as Error).message); }
  }
}

export function startLookRefresh() {
  const run = () => refreshLooksDue().catch((e) => console.error('wygląd aut', e));
  const first = setTimeout(run, 20_000);
  const timer = setInterval(run, 30 * 60_000);
  return () => { clearTimeout(first); clearInterval(timer); };
}
