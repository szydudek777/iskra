import { readFileSync, existsSync } from 'node:fs';
import { Agent, fetch } from 'undici';
import { config } from '../config.js';
import { query } from '../db.js';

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

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch(config.tesla.tokenUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body).toString(),
  });
  if (!res.ok) throw new Error(`Tesla token ${res.status}: ${await res.text()}`);
  return (await res.json()) as TokenResponse;
}

async function saveTokens(t: TokenResponse) {
  await query(
    `INSERT INTO tesla_tokens (id, access_token, refresh_token, expires_at, updated_at)
     VALUES (1, $1, $2, now() + make_interval(secs => $3), now())
     ON CONFLICT (id) DO UPDATE SET access_token=EXCLUDED.access_token, refresh_token=EXCLUDED.refresh_token,
       expires_at=EXCLUDED.expires_at, updated_at=now()`,
    [t.access_token, t.refresh_token, t.expires_in],
  );
}

export async function exchangeCode(code: string) {
  const t = await tokenRequest({
    grant_type: 'authorization_code',
    client_id: config.tesla.clientId,
    client_secret: config.tesla.clientSecret,
    code,
    audience: config.tesla.audience,
    redirect_uri: `${config.publicUrl}/auth/tesla/callback`,
  });
  await saveTokens(t);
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

export async function hasTeslaAccount(): Promise<boolean> {
  const r = await query('SELECT 1 FROM tesla_tokens WHERE id=1');
  return (r.rowCount ?? 0) > 0;
}

export async function accessToken(): Promise<string> {
  const r = await query<{ access_token: string; refresh_token: string; expires_at: Date }>('SELECT * FROM tesla_tokens WHERE id=1');
  const row = r.rows[0];
  if (!row) throw new Error('Konto Tesli nie jest połączone');
  if (row.expires_at.getTime() - Date.now() > 5 * 60_000) return row.access_token;
  const t = await tokenRequest({ grant_type: 'refresh_token', client_id: config.tesla.clientId, refresh_token: row.refresh_token });
  await saveTokens(t);
  return t.access_token;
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
export async function fleet<T = any>(path: string, init: { method?: string; body?: unknown; via?: 'api' | 'proxy'; token?: string } = {}): Promise<T> {
  const base = init.via === 'proxy' ? config.tesla.proxyUrl : config.tesla.apiBase;
  const token = init.token ?? (await accessToken());
  const res = await fetch(base + path, {
    method: init.method ?? 'GET',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    dispatcher: init.via === 'proxy' ? getProxyAgent() : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Fleet API ${init.method ?? 'GET'} ${path} -> ${res.status}: ${text}`);
  return (text ? JSON.parse(text) : {}) as T;
}

interface FleetVehicle { vin: string; display_name?: string; state?: string }

/** Pobiera listę aut z konta i zapisuje w bazie. */
export async function syncVehicles() {
  const data = await fleet<{ response: FleetVehicle[] }>('/api/1/vehicles');
  for (const v of data.response) {
    await query(
      `INSERT INTO vehicles (vin, name) VALUES ($1, $2)
       ON CONFLICT (vin) DO UPDATE SET name = COALESCE(EXCLUDED.name, vehicles.name)`,
      [v.vin, v.display_name ?? null],
    );
    await query('INSERT INTO vehicle_state (vin) VALUES ($1) ON CONFLICT DO NOTHING', [v.vin]);
  }
  return data.response;
}
