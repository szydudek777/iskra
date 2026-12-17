import type { FastifyInstance } from 'fastify';

/**
 * Nagłówki bezpieczeństwa dla każdej odpowiedzi (strona i API):
 * - CSP: skrypty wyłącznie z naszej domeny (wstrzyknięty skrypt z innej strony się nie uruchomi),
 *   obrazki tylko z naszej domeny i serwera wizualizacji Tesli (mapa i zdjęcia aut są u nas, więc położenie
 *   auta nie trafia do zewnętrznych serwerów map), dane (także plik mapy PMTiles) wyłącznie z naszej domeny,
 * - zakaz osadzania Iskry w ramce na cudzej stronie (clickjacking),
 * - HSTS: przeglądarka łączy się wyłącznie przez HTTPS,
 * - bez zgadywania typu plików i bez wysyłania pełnego adresu do innych stron.
 */
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://static-assets.tesla.com",
  "font-src 'self' data:",
  "connect-src 'self'",
  "media-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export function securityHeaders(app: FastifyInstance, opts: { https: boolean }) {
  app.addHook('onSend', async (req, reply) => {
    reply.header('content-security-policy', CSP);
    reply.header('x-content-type-options', 'nosniff');
    reply.header('x-frame-options', 'DENY');
    reply.header('referrer-policy', 'strict-origin-when-cross-origin');
    reply.header('permissions-policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    reply.header('cross-origin-opener-policy', 'same-origin');
    if (opts.https) reply.header('strict-transport-security', 'max-age=31536000; includeSubDomains');
    // Dane z API nie trafiają do pamięci podręcznej przeglądarki ani pośredników
    if (req.url.startsWith('/api/') && !reply.hasHeader('cache-control')) reply.header('cache-control', 'no-store');
  });
}

/** Adres bez parametrów zapytania – do logów (np. kod OAuth w /auth/tesla/callback nie trafia do logu). */
export const urlForLog = (url: string) => url.split('?')[0];

/**
 * Hosty usług powiadomień push przeglądarek. Subskrypcja z innym adresem jest odrzucana,
 * żeby serwer nie wysyłał żądań pod dowolny adres podany przez użytkownika.
 */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/, // Chrome, Edge (Android), Opera
  /^android\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/, // Firefox
  /^web\.push\.apple\.com$/, // Safari, iPhone
  /^[a-z0-9-]+\.push\.apple\.com$/,
  /^[a-z0-9-]+\.notify\.windows\.com$/, // Edge (Windows)
];

export function validPushEndpoint(endpoint: unknown): boolean {
  if (typeof endpoint !== 'string' || endpoint.length > 1000) return false;
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && !u.port && !u.username && !u.password && PUSH_HOSTS.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
}
