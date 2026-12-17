import { readFileSync, existsSync } from 'node:fs';
import { Agent, fetch } from 'undici';
import { config } from '../config.js';
import { query } from '../db.js';
import { seal, unseal } from './secrets.js';
import { classify, normalizeEndpoint, recordApiCall } from './apiUsage.js';

/** Adres logowania Tesli (OAuth Authorization Code). Hasło wpisuje się wyłącznie na stronie Tesli. */
export function authorizeUrl(state: string): string {
  const u = new URL(config.tesla.authUrl);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('client_id', config.tesla.clientId);
  u.searchParams.set('redirect_uri', `${config.publicUrl}/auth/tesla/callback`);
  u.searchParams.set('scope', config.tesla.scopes);
  u.searchParams.set('state', state);
  u.searchParams.set('locale', 'pl-PL');
  u.searchParams.set('prompt_missing_scopes', 'true');
  return u.toString();
}

interface TokenResponse { access_token: string; refresh_token: string; expires_in: number }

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
    await recordApiCall({ userId, kind: body.grant_type === 'client_credentials' ? 'partner' : 'auth', method: 'POST',
      endpoint: `token:${body.grant_type}`, status, durationMs: performance.now() - started });
  }
  if (!res.ok) throw new Error(`Tesla token ${res.status}: ${await res.text()}`);
  return (await res.json()) as TokenResponse;
}

async function saveTokens(userId: number, t: TokenResponse) {
  await query(
    `INSERT INTO tesla_accounts (user_id, access_token, refresh_token, expires_at, updated_at)
     VALUES ($1, $2, $3, now() + make_interval(secs => $4), now())
     ON CONFLICT (user_id) DO UPDATE SET access_token=EXCLUDED.access_token, refresh_token=EXCLUDED.refresh_token,
       expires_at=EXCLUDED.expires_at, updated_at=now()`,
    [userId, seal(t.access_token), seal(t.refresh_token), t.expires_in],
  );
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
  await saveTokens(userId, t);
}

/** Token partnera (client_credentials) – potrzebny tylko do rejestracji w regionie. */
export async function partnerToken(): Promise<string> {
  const t = await tokenRequest({
    grant_type: 'client_credentials',
    client_id: config.tesla.clientId,
    client_secret: config.tesla.clientSecret,
    scope: 'openid vehicle_device_data vehicle_cmds vehicle_charging_cmds',
    audience: config.tesla.audience,
  });
  return t.access_token;
}

export async function hasTeslaAccount(userId: number): Promise<boolean> {
  const r = await query('SELECT 1 FROM tesla_accounts WHERE user_id=$1', [userId]);
  return (r.rowCount ?? 0) > 0;
}

export async function disconnectTesla(userId: number) {
  await query('DELETE FROM tesla_accounts WHERE user_id=$1', [userId]);
}

// Odświeżenie tokenu robimy raz naraz dla danego użytkownika (Tesla unieważnia stary refresh token)
const refreshing = new Map<number, Promise<string>>();

/** Ważny token dostępu Tesli danego użytkownika (odświeżany, gdy wygasa). */
export async function accessToken(userId: number): Promise<string> {
  const r = await query<{ access_token: string; refresh_token: string; expires_at: Date }>('SELECT * FROM tesla_accounts WHERE user_id=$1', [userId]);
  const row = r.rows[0];
  if (!row) throw new Error('Konto Tesli nie jest połączone');
  if (row.expires_at.getTime() - Date.now() > 5 * 60_000) return unseal(row.access_token);
  let p = refreshing.get(userId);
  if (!p) {
    p = (async () => {
      const t = await tokenRequest({ grant_type: 'refresh_token', client_id: config.tesla.clientId, refresh_token: unseal(row.refresh_token) }, userId);
      await saveTokens(userId, t);
      return t.access_token;
    })().finally(() => refreshing.delete(userId));
    refreshing.set(userId, p);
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
export async function fleet<T = any>(path: string, init: { method?: string; body?: unknown; via?: 'api' | 'proxy'; token?: string; userId?: number } = {}): Promise<T> {
  const base = init.via === 'proxy' ? config.tesla.proxyUrl : config.tesla.apiBase;
  if (!init.token && init.userId === undefined) throw new Error('fleet(): brak tokenu i użytkownika');
  const token = init.token ?? (await accessToken(init.userId!));
  const method = init.method ?? 'GET';
  const endpoint = normalizeEndpoint(path);
  const started = performance.now();
  let status: number | null = null;
  let res;
  let text: string;
  try {
    res = await fetch(base + path, {
      method,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      dispatcher: init.via === 'proxy' ? getProxyAgent() : undefined,
    });
    status = res.status;
    text = await res.text();
  } finally {
    // Statystyki dla panelu administratora: kto ile odpytuje Teslę (wywołania partnera bez użytkownika)
    await recordApiCall({ userId: init.userId ?? null, kind: classify(method, endpoint, { partner: init.userId === undefined }),
      method, endpoint, status, durationMs: performance.now() - started });
  }
  if (!res.ok) throw new Error(`Fleet API ${init.method ?? 'GET'} ${path} -> ${res.status}: ${text}`);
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
