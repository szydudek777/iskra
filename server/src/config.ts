function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Brak zmiennej środowiskowej ${name}`);
  return v;
}
const opt = (name: string, def: string) => process.env[name] ?? def;

export const config = {
  port: Number(opt('PORT', '3000')),
  databaseUrl: req('DATABASE_URL'),
  mqttUrl: opt('MQTT_URL', 'mqtt://mosquitto:1883'),
  mqttTopicBase: opt('MQTT_TOPIC_BASE', 'telemetry'),
  /** Publiczny adres aplikacji, np. https://tesla.example.pl */
  publicUrl: opt('PUBLIC_URL', 'http://localhost:3000'),
  /** Poprzedni adres aplikacji (host): strony przekierowuje na PUBLIC_URL, API i telemetria działają na nim dalej */
  oldHost: opt('OLD_HOST', ''),
  /** Pierwsze konto administratora (zakładane raz, gdy w bazie nie ma żadnego użytkownika). Potem loguje się tym e-mailem i hasłem. */
  adminEmail: opt('ADMIN_EMAIL', 'admin'),
  appPassword: opt('APP_PASSWORD', ''),
  sessionSecret: req('SESSION_SECRET'),
  /** Klucz szyfrowania tokenów Tesli i sekretów 2FA w bazie (32 bajty, base64). Puste = klucz z SESSION_SECRET. */
  dataKey: opt('DATA_KEY', ''),
  tesla: {
    clientId: opt('TESLA_CLIENT_ID', ''),
    clientSecret: opt('TESLA_CLIENT_SECRET', ''),
    authUrl: opt('TESLA_AUTH_URL', 'https://auth.tesla.com/oauth2/v3/authorize'),
    tokenUrl: opt('TESLA_TOKEN_URL', 'https://fleet-auth.prd.vn.cloud.tesla.com/oauth2/v3/token'),
    // Europa (w tym Polska)
    apiBase: opt('TESLA_API_BASE', 'https://fleet-api.prd.eu.vn.cloud.tesla.com'),
    audience: opt('TESLA_AUDIENCE', 'https://fleet-api.prd.eu.vn.cloud.tesla.com'),
    /**
     * Zakresy logowania do Tesli. Mileva tylko czyta dane, więc nie prosi o vehicle_cmds ani vehicle_charging_cmds:
     * nawet przejęty serwer nie wyśle wtedy komendy do auta. Wyjątek: vehicle_charging_cmds dla osób, które same
     * włączą historię Superchargerów (zob. CHARGING_SCOPE w lib/tesla.ts); Tesla nie daje jej z węższym zakresem.
     */
    scopes: opt('TESLA_SCOPES', 'openid offline_access vehicle_device_data vehicle_location'),
    /** vehicle-command proxy (podpisuje konfigurację telemetrii i komendy) */
    proxyUrl: opt('TESLA_PROXY_URL', 'https://tesla-proxy:4443'),
    /** Domena z kluczem publicznym aplikacji (domyślnie host z PUBLIC_URL) */
    keyDomain: opt('TESLA_KEY_DOMAIN', ''),
    proxyCaFile: opt('TESLA_PROXY_CA_FILE', '/config/proxy/tls-cert.pem'),
  },
  telemetry: {
    hostname: opt('TELEMETRY_HOSTNAME', ''),
    port: Number(opt('TELEMETRY_PORT', '4443')),
    caFile: opt('TELEMETRY_CA_FILE', ''),
  },
  /** Poczta wychodząca (linki do ustawienia hasła). Bez hosta, loginu lub hasła wysyłka jest wyłączona. */
  smtp: {
    host: opt('SMTP_HOST', ''),
    port: Number(opt('SMTP_PORT', '') || '465'),
    user: opt('SMTP_USER', ''),
    password: opt('SMTP_PASSWORD', ''),
    /** Adres nadawcy; puste = SMTP_USER */
    from: opt('SMTP_FROM', ''),
  },
  /** Przelewy24 (abonament). Bez numeru sprzedawcy, klucza CRC lub klucza API płatności są wyłączone. */
  p24: {
    merchantId: Number(opt('P24_MERCHANT_ID', '') || 0),
    /** Numer sklepu; puste = numer sprzedawcy */
    posId: Number(opt('P24_POS_ID', '') || 0),
    crc: opt('P24_CRC', ''),
    /** Klucz do API (w panelu Przelewy24: „klucz do raportów”) */
    apiKey: opt('P24_API_KEY', ''),
    /** Tryb testowy (sandbox) działa, dopóki nie ustawisz P24_MODE=live */
    test: opt('P24_MODE', 'test') !== 'live',
    /** Adres API do testów automatycznych; puste = sandbox albo produkcja według P24_MODE */
    url: opt('P24_URL', ''),
  },
  /** Domyślna cena prądu (zł/kWh), gdy ładowanie nie jest w znanym miejscu */
  defaultPricePerKwh: Number(opt('DEFAULT_PRICE_PER_KWH', '1.10')),
  defaultFastPricePerKwh: Number(opt('DEFAULT_FAST_PRICE_PER_KWH', '2.40')),
};
