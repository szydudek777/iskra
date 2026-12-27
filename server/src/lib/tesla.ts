import { readFileSync, existsSync } from 'node:fs';
import { Agent, fetch } from 'undici';
import { config } from '../config.js';
import { query } from '../db.js';
import { assertNotPaused } from './pause.js';
import { seal, unseal } from './secrets.js';
import { classify, normalizeEndpoint, recordApiCall } from './apiUsage.js';

/**
 * Zakres z historią i kosztami Superchargerów. Tesla łączy go ze sterowaniem ładowaniem, więc nie ma go wśród
 * podstawowych zakresów: prosimy o niego tylko, gdy użytkownik sam włączy historię Superchargerów.
 */
export const CHARGING_SCOPE = 'vehicle_charging_cmds';

/** Zakresy zapisane w tokenie dostępu Tesli (JWT, pole scp); null, gdy nie da się ich odczytać. */
export function tokenScopes(stored: string): string[] | null {
  try {
    const p = JSON.parse(Buffer.from(unseal(stored).split('.')[1], 'base64url').toString()) as { scp?: unknown; scope?: unknown };
    if (Array.isArray(p.scp)) return p.scp.map(String);
    const s = p.scp ?? p.scope;
    return typeof s === 'string' ? s.split(' ') : null;
  } catch {
    return null;
  }
}

/** Czy obecne połączenie z Teslą obejmuje historię Superchargerów. */
export async function hasChargingScope(userId: number): Promise<boolean> {
  const r = await query<{ access_token: string }>('SELECT access_token FROM tesla_accounts WHERE user_id=$1', [userId]);
  return !!r.rows[0] && !!tokenScopes(r.rows[0].access_token)?.includes(CHARGING_SCOPE);
}

/** Czy użytkownik sam włączył historię Superchargerów. Zakres w tokenie to za mało: mógł go dać przy starszym połączeniu. */
export async function hasChargingConsent(userId: number): Promise<boolean> {
  return !!(await query('SELECT 1 FROM tesla_accounts WHERE user_id=$1 AND charging_consent_at IS NOT NULL', [userId])).rowCount;
}

export async function giveChargingConsent(userId: number) {
  await query('UPDATE tesla_accounts SET charging_consent_at=coalesce(charging_consent_at, now()) WHERE user_id=$1', [userId]);
}

/** Błąd Fleet API z kodem odpowiedzi. */
export class FleetError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Adres logowania Tesli (OAuth Authorization Code). Hasło wpisuje się wyłącznie na stronie Tesli. */
export function authorizeUrl(state: string, opts: { charging?: boolean } = {}): string {
  const u = new URL(config.tesla.authUrl);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('client_id', config.tesla.clientId);
  u.searchParams.set('redirect_uri', `${config.publicUrl}/auth/tesla/callback`);
  const scopes = config.tesla.scopes.split(/\s+/).filter(Boolean);
  if (opts.charging && !scopes.includes(CHARGING_SCOPE)) scopes.push(CHARGING_SCOPE);
  u.searchParams.set('scope', scopes.join(' '));
  u.searchParams.set('state', state);
  u.searchParams.set('locale', 'pl-PL');
  u.searchParams.set('prompt_missing_scopes', 'true');
  return u.toString();
}

interface TokenResponse { access_token: string; /** Brak przy tokenie firmowym i partnera */ refresh_token?: string; expires_in: number }

/** Odmowa wydania tokenu: 4xx to zły albo cofnięty kod, reszta to chwilowy kłopot Tesli. */
export class TokenError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function tokenRequest(body: Record<string, string>, userId: number | null = null): Promise<TokenResponse> {
  const started = performance.now();
  let status: number | null = null;
  let res;
  try {
    res = await fetch(config.tesla.tokenUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(body).toString(),
    });
    status = res.status;
  } finally {
    await recordApiCall({ userId, kind: body.grant_type === 'client_credentials' && !body.auth_code ? 'partner' : 'auth', method: 'POST',
      endpoint: `token:${body.grant_type}`, status, durationMs: performance.now() - started });
  }
  if (!res.ok) throw new TokenError(res.status, `Tesla token ${res.status}: ${await res.text()}`);
  return (await res.json()) as TokenResponse;
}

/** tesla_accounts = obecne połączenie; tesla_accounts_previous = tokeny poprzedniej aplikacji Tesli (zob. migracja 021). */
type TokenTable = 'tesla_accounts' | 'tesla_accounts_previous';

async function updateTokens(table: TokenTable, userId: number, t: TokenResponse) {
  await query(
    `UPDATE ${table} SET access_token=$2, refresh_token=$3, expires_at=now() + make_interval(secs => $4), updated_at=now() WHERE user_id=$1`,
    [userId, seal(t.access_token), seal(t.refresh_token ?? ''), t.expires_in],
  );
}

/**
 * Zapis tokenów po zalogowaniu do Tesli. Gdy poprzednie wydała inna aplikacja (zmienione TESLA_CLIENT_ID),
 * odkładamy je, żeby po włączeniu nowej telemetrii wyłączyć w autach starą.
 */
export async function saveNewTokens(userId: number, t: TokenResponse, businessCode: string | null = null) {
  await query(
    `INSERT INTO tesla_accounts_previous (user_id, client_id, access_token, refresh_token, expires_at, updated_at)
     SELECT user_id, client_id, access_token, refresh_token, expires_at, updated_at FROM tesla_accounts
     WHERE user_id=$1 AND client_id IS NOT NULL AND client_id <> $2 AND business_code IS NULL
     ON CONFLICT (user_id) DO NOTHING`,
    [userId, config.tesla.clientId],
  );
  await query(
    `INSERT INTO tesla_accounts (user_id, access_token, refresh_token, expires_at, updated_at, client_id, business_code)
     VALUES ($1, $2, $3, now() + make_interval(secs => $4), now(), $5, $6)
     ON CONFLICT (user_id) DO UPDATE SET access_token=EXCLUDED.access_token, refresh_token=EXCLUDED.refresh_token,
       expires_at=EXCLUDED.expires_at, client_id=EXCLUDED.client_id, updated_at=now(),
       charging_error=NULL, business_code=EXCLUDED.business_code, business_failed_at=NULL`,
    [userId, seal(t.access_token), seal(t.refresh_token ?? ''), t.expires_in, config.tesla.clientId, businessCode && seal(businessCode)],
  );
}

/** Przy starcie: tokeny sprzed 0.36.0 nie mają zapisanej aplikacji, a wydała je ta ustawiona obecnie w .env. */
export async function tagTeslaClient() {
  if (config.tesla.clientId) await query('UPDATE tesla_accounts SET client_id=$1 WHERE client_id IS NULL', [config.tesla.clientId]);
}

/** Zalogowano się na inne konto Tesli: nie ma na nim żadnego z aut użytkownika. Poprzednie połączenie zostaje. */
export class WrongTeslaAccount extends Error {
  constructor() { super('Na tym koncie Tesli nie ma żadnego z Twoich aut'); }
}

/**
 * Czy nowe logowanie dotyczy innego konta niż to z autami użytkownika (np. przeglądarka pamiętała konto firmowe).
 * Sprawdzamy tylko przy podmianie działającego połączenia; gdy Tesla nie poda listy aut, nie blokujemy.
 */
async function isOtherAccount(userId: number, token: string): Promise<boolean> {
  const own = (await query<{ vin: string }>('SELECT v.vin FROM vehicles v JOIN tesla_accounts a USING (user_id) WHERE v.user_id=$1', [userId])).rows.map((r) => r.vin);
  if (!own.length) return false;
  try {
    const list = (await fleet<{ response: FleetVehicle[] }>('/api/1/vehicles', { userId, token })).response;
    return Array.isArray(list) && !list.some((v) => own.includes(v.vin));
  } catch (e) {
    console.warn('lista aut nowego połączenia', (e as Error).message.slice(0, 300));
    return false;
  }
}

export async function exchangeCode(userId: number, code: string) {
  const t = await tokenRequest({
    grant_type: 'authorization_code',
    client_id: config.tesla.clientId,
    client_secret: config.tesla.clientSecret,
    code,
    audience: config.tesla.audience,
    redirect_uri: `${config.publicUrl}/auth/tesla/callback`,
  }, userId);
  if (await isOtherAccount(userId, t.access_token)) throw new WrongTeslaAccount();
  await saveNewTokens(userId, t);
}

/**
 * Token firmowy (Tesla: „Third-Party Business Tokens”). Zgodę zatwierdza administrator firmy w Tesla for Business, a my dostajemy kod.
 * Tesla nie daje tu refresh tokenu, więc nowy token bierzemy tym samym kodem. Dokumentacja nie mówi, jak długo kod działa.
 */
const businessToken = (userId: number, code: string, clientId = config.tesla.clientId) => tokenRequest({
  grant_type: 'client_credentials',
  client_id: clientId,
  client_secret: config.tesla.clientSecret,
  // Zakresy logowania osoby tu nie pasują: token firmowy nie ma użytkownika
  scope: config.tesla.scopes.split(/\s+/).filter((s) => s && s !== 'openid' && s !== 'offline_access').join(' '),
  audience: config.tesla.audience,
  auth_code: code,
}, userId);

/** Podłącza konto Milevy do firmowego konta Tesli kodem zgody. Poprzednie połączenie znika dopiero, gdy nowe działa. */
export async function connectBusiness(userId: number, code: string) {
  const t = await businessToken(userId, code);
  if (await isOtherAccount(userId, t.access_token)) throw new WrongTeslaAccount();
  await saveNewTokens(userId, t, code);
}

/** Zakres specyfikacji auta: działa tylko z tokenem partnera i musi być zaznaczony dla aplikacji („Vehicle Specs”) w Tesla Developer. */
export const SPECS_SCOPE = 'openid vehicle_specs';

/** Token partnera (client_credentials) – rejestracja w regionie i dane aut według Tesli. Bez zakresów komend. */
export async function partnerToken(scope = 'openid vehicle_device_data vehicle_location'): Promise<string> {
  const t = await tokenRequest({
    grant_type: 'client_credentials',
    client_id: config.tesla.clientId,
    client_secret: config.tesla.clientSecret,
    scope,
    audience: config.tesla.audience,
  });
  return t.access_token;
}

export async function hasTeslaAccount(userId: number): Promise<boolean> {
  const r = await query('SELECT 1 FROM tesla_accounts WHERE user_id=$1', [userId]);
  return (r.rowCount ?? 0) > 0;
}

/** Konto połączone jeszcze przez poprzednią aplikację Tesli: działa dalej, ale trzeba je połączyć ponownie. */
export async function needsReconnect(userId: number): Promise<boolean> {
  const r = await query('SELECT 1 FROM tesla_accounts WHERE user_id=$1 AND client_id IS NOT NULL AND client_id <> $2', [userId, config.tesla.clientId]);
  return (r.rowCount ?? 0) > 0;
}

export async function disconnectTesla(userId: number) {
  await query('DELETE FROM tesla_accounts_previous WHERE user_id=$1', [userId]);
  await query('DELETE FROM tesla_accounts WHERE user_id=$1', [userId]);
}

// Odświeżenie tokenu robimy raz naraz dla danego użytkownika (Tesla unieważnia stary refresh token)
const refreshing = new Map<string, Promise<string>>();

/** Ważny token dostępu Tesli danego użytkownika (odświeżany, gdy wygasa). */
export async function accessToken(userId: number, table: TokenTable = 'tesla_accounts'): Promise<string> {
  const r = await query<{ access_token: string; refresh_token: string; expires_at: Date; client_id: string | null; business_code?: string | null }>(`SELECT * FROM ${table} WHERE user_id=$1`, [userId]);
  const row = r.rows[0];
  if (!row) throw new Error('Konto Tesli nie jest połączone');
  if (row.expires_at.getTime() - Date.now() > 5 * 60_000) return unseal(row.access_token);
  const key = `${table}:${userId}`;
  let p = refreshing.get(key);
  if (!p) {
    p = (async () => {
      let t: TokenResponse;
      if (row.business_code) {
        try {
          t = await businessToken(userId, unseal(row.business_code), row.client_id ?? undefined);
        } catch (e) {
          // Administrator zobaczy przy koncie, że potrzebny jest nowy kod
          if (e instanceof TokenError && e.status < 500 && e.status !== 429) await query('UPDATE tesla_accounts SET business_failed_at=coalesce(business_failed_at, now()) WHERE user_id=$1', [userId]);
          throw e;
        }
        await query('UPDATE tesla_accounts SET business_failed_at=NULL WHERE user_id=$1 AND business_failed_at IS NOT NULL', [userId]);
      } else {
        t = await tokenRequest({ grant_type: 'refresh_token', client_id: row.client_id ?? config.tesla.clientId, refresh_token: unseal(row.refresh_token) }, userId);
      }
      await updateTokens(table, userId, t);
      return t.access_token;
    })().finally(() => refreshing.delete(key));
    refreshing.set(key, p);
  }
  return p;
}

let proxyAgent: Agent | undefined;
function getProxyAgent(): Agent | undefined {
  if (proxyAgent) return proxyAgent;
  if (!existsSync(config.tesla.proxyCaFile)) return undefined;
  // Proxy używa własnego, samopodpisanego certyfikatu – ufamy tylko jemu
  proxyAgent = new Agent({ connect: { ca: readFileSync(config.tesla.proxyCaFile), rejectUnauthorized: true, servername: 'tesla-proxy' } });
  return proxyAgent;
}

/** Wywołanie Fleet API. via='proxy' kieruje żądanie przez vehicle-command proxy (podpisane komendy/konfiguracja). */
export async function fleet<T = any>(path: string, init: { method?: string; body?: unknown; via?: 'api' | 'proxy'; token?: string; userId?: number;
  /** Odpowiedź jako Buffer (np. PDF) zamiast JSON */ binary?: boolean;
  /** Wywołanie dozwolone także dla konta wstrzymanego po okresie próbnym (wyłączanie telemetrii) */ allowPaused?: boolean } = {}): Promise<T> {
  const base = init.via === 'proxy' ? config.tesla.proxyUrl : config.tesla.apiBase;
  if (!init.token && init.userId === undefined) throw new Error('fleet(): brak tokenu i użytkownika');
  if (!init.token && !init.allowPaused) await assertNotPaused(init.userId!);
  const token = init.token ?? (await accessToken(init.userId!));
  const method = init.method ?? 'GET';
  const endpoint = normalizeEndpoint(path);
  const started = performance.now();
  let status: number | null = null;
  let res;
  let raw: Buffer;
  try {
    res = await fetch(base + path, {
      method,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      dispatcher: init.via === 'proxy' ? getProxyAgent() : undefined,
    });
    status = res.status;
    raw = Buffer.from(await res.arrayBuffer());
  } finally {
    // Statystyki dla panelu administratora: kto ile odpytuje Teslę (wywołania partnera bez użytkownika)
    await recordApiCall({ userId: init.userId ?? null, kind: classify(method, endpoint, { partner: init.userId === undefined }),
      method, endpoint, status, durationMs: performance.now() - started });
  }
  if (res.ok && init.binary) return raw as T;
  const text = raw.toString('utf8');
  if (!res.ok) throw new FleetError(res.status, `Fleet API ${init.method ?? 'GET'} ${path} -> ${res.status}: ${text}`);
  return (text ? JSON.parse(text) : {}) as T;
}

interface FleetVehicle { vin: string; display_name?: string; state?: string }
export interface SyncedVehicle { vin: string; name: string | null; taken: boolean }

/**
 * Pobiera listę aut z konta Tesli użytkownika i przypisuje je do niego.
 * Auto, które ma już innego właściciela w Iskrze, zostaje u niego (taken = true).
 */
export async function syncVehicles(userId: number): Promise<SyncedVehicle[]> {
  const data = await fleet<{ response: FleetVehicle[] }>('/api/1/vehicles', { userId });
  const out: SyncedVehicle[] = [];
  for (const v of data.response) {
    const r = await query<{ user_id: number | null }>(
      `INSERT INTO vehicles (vin, name, user_id) VALUES ($1, $2, $3)
       ON CONFLICT (vin) DO UPDATE SET
         name = CASE WHEN vehicles.user_id IS NULL OR vehicles.user_id = EXCLUDED.user_id THEN COALESCE(EXCLUDED.name, vehicles.name) ELSE vehicles.name END,
         user_id = COALESCE(vehicles.user_id, EXCLUDED.user_id)
       RETURNING user_id`,
      [v.vin, v.display_name?.trim() || null, userId],
    );
    await query('INSERT INTO vehicle_state (vin) VALUES ($1) ON CONFLICT DO NOTHING', [v.vin]);
    out.push({ vin: v.vin, name: v.display_name?.trim() || null, taken: r.rows[0].user_id !== userId });
  }
  return out;
}

/** Domena aplikacji, pod którą wisi klucz publiczny (do linku z wirtualnym kluczem). */
export const keyDomain = () => config.tesla.keyDomain || new URL(config.publicUrl).hostname;

/** Link otwierany na telefonie z aplikacją Tesla: dodaje wirtualny klucz Iskry do auta. */
export const virtualKeyUrl = (vin?: string) => `https://tesla.com/_ak/${keyDomain()}${vin ? `?vin=${encodeURIComponent(vin)}` : ''}`;

/** Które auta mają już dodany klucz Iskry (Fleet API: fleet_status). */
export async function keyStatus(userId: number, vins: string[]): Promise<Record<string, boolean | null>> {
  if (!vins.length) return {};
  const r = await fleet<{ response?: { key_paired_vins?: string[]; unpaired_vins?: string[] } }>(
    '/api/1/vehicles/fleet_status', { method: 'POST', body: { vins }, userId });
  const paired = new Set(r.response?.key_paired_vins ?? []);
  const unpaired = new Set(r.response?.unpaired_vins ?? []);
  return Object.fromEntries(vins.map((v) => [v, paired.has(v) ? true : unpaired.has(v) ? false : null]));
}
