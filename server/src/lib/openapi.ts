import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCOPES, type Scope } from './apiKeys.js';

export interface DocRoute {
  method: string; url: string; scope?: Scope;
  schema: {
    summary: string; description?: string; tags?: string[]; produces?: string[];
    params?: { properties?: Record<string, any>; required?: string[] };
    querystring?: { properties?: Record<string, any>; required?: string[] };
    response?: Record<string, any>;
  };
}

/** Wersja aplikacji z package.json serwera (ta sama co w „Co nowego”). */
export const APP_VERSION: string = (() => {
  try {
    const p = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../package.json');
    return JSON.parse(readFileSync(p, 'utf8')).version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
})();

export const TAGS: Record<string, string> = {
  Konto: 'Właściciel klucza i jego uprawnienia',
  Auta: 'Auta, ich bieżący stan, bateria i strumień na żywo',
  Historia: 'Jazdy i ładowania',
  Statystyki: 'Podsumowania okresów i zestawienia miesięczne',
  Miejsca: 'Zapisane miejsca (np. Dom, Praca)',
};
export const TAG_ORDER = Object.keys(TAGS);

const ERRORS: Record<string, string> = {
  400: 'Nieprawidłowe parametry (bad_request)',
  401: 'Brak klucza albo klucz nieprawidłowy, unieważniony lub wygasły (unauthorized, invalid_key)',
  403: 'Klucz nie ma wymaganego zakresu (insufficient_scope)',
  404: 'Nie ma takiego zasobu albo należy do innego konta (not_found)',
  429: 'Przekroczony limit zapytań (rate_limited); patrz nagłówek Retry-After',
};

/** Dokument OpenAPI 3.1 z tras /api/v1 opisanych schematami. */
export function buildOpenApi(routes: DocRoute[], serverUrl: string) {
  const paths: Record<string, Record<string, unknown>> = {};
  const sorted = [...routes].sort((a, b) => TAG_ORDER.indexOf(a.schema.tags?.[0] ?? '') - TAG_ORDER.indexOf(b.schema.tags?.[0] ?? ''));
  for (const r of sorted) {
    const url = r.url.replace(/:(\w+)/g, '{$1}');
    const params = [
      ...Object.entries(r.schema.params?.properties ?? {}).map(([name, s]) => ({ name, in: 'path', required: true, description: s.description, schema: strip(s) })),
      ...Object.entries(r.schema.querystring?.properties ?? {}).map(([name, s]) => ({
        name, in: 'query', required: !!r.schema.querystring?.required?.includes(name), description: s.description, schema: strip(s),
      })),
    ];
    const ok = r.schema.response?.[200];
    const responses: Record<string, unknown> = {
      200: ok
        ? { description: 'OK', content: { 'application/json': { schema: ok } } }
        : { description: r.schema.produces?.[0] === 'application/pdf' ? 'Plik PDF' : 'Strumień zdarzeń', content: { [r.schema.produces?.[0] ?? 'application/json']: { schema: { type: 'string' } } } },
    };
    for (const [code, description] of Object.entries(ERRORS)) {
      if (code === '403' && !r.scope) continue;
      responses[code] = { description, content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } };
    }
    (paths[url] ??= {})[r.method.toLowerCase()] = {
      operationId: operationId(r.method, r.url),
      summary: r.schema.summary,
      description: [r.schema.description, r.scope ? `Wymagany zakres: \`${r.scope}\`.` : ''].filter(Boolean).join('\n\n'),
      tags: r.schema.tags,
      parameters: params,
      responses,
      security: [{ apiKey: r.scope ? [r.scope] : [] }],
      ...(r.scope ? { 'x-scope': r.scope } : {}),
    };
  }
  return {
    openapi: '3.1.0',
    info: {
      title: 'Mileva API',
      version: `v1 (Mileva ${APP_VERSION})`,
      description: 'Publiczne API Milevy: dane Twoich aut do własnych aplikacji i integracji. Pełna instrukcja: /api/docs',
    },
    servers: [{ url: serverUrl }],
    tags: TAG_ORDER.map((name) => ({ name, description: TAGS[name] })),
    paths,
    components: {
      securitySchemes: {
        apiKey: {
          type: 'http', scheme: 'bearer', bearerFormat: 'mlv_…',
          description: `Klucz API z Ustawienia → Klucze API. Zakresy: ${Object.entries(SCOPES).map(([k, v]) => `${k} (${v})`).join('; ')}.`,
        },
      },
      schemas: {
        Error: {
          type: 'object', required: ['error'],
          properties: { error: { type: 'object', required: ['code', 'message'], properties: { code: { type: 'string' }, message: { type: 'string' } } } },
        },
      },
    },
  };
}

function strip(s: Record<string, unknown>) {
  const { description: _, ...rest } = s;
  return rest;
}

function operationId(method: string, url: string) {
  const parts = url.replace('/api/v1/', '').replace('.json', '').split('/').map((p) => (p.startsWith(':') ? `by_${p.slice(1)}` : p));
  return [method.toLowerCase(), ...parts].join('_').replace(/[^a-z0-9_]/gi, '_');
}
