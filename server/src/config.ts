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
  /** Hasło do panelu aplikacji (jedyny użytkownik) */
  appPassword: req('APP_PASSWORD'),
  sessionSecret: req('SESSION_SECRET'),
  tesla: {
    clientId: opt('TESLA_CLIENT_ID', ''),
    clientSecret: opt('TESLA_CLIENT_SECRET', ''),
    authUrl: opt('TESLA_AUTH_URL', 'https://auth.tesla.com/oauth2/v3/authorize'),
    tokenUrl: opt('TESLA_TOKEN_URL', 'https://fleet-auth.prd.vn.cloud.tesla.com/oauth2/v3/token'),
    // Europa (w tym Polska)
    apiBase: opt('TESLA_API_BASE', 'https://fleet-api.prd.eu.vn.cloud.tesla.com'),
    audience: opt('TESLA_AUDIENCE', 'https://fleet-api.prd.eu.vn.cloud.tesla.com'),
    scopes: opt('TESLA_SCOPES', 'openid offline_access vehicle_device_data vehicle_location vehicle_cmds vehicle_charging_cmds'),
    /** vehicle-command proxy (podpisuje konfigurację telemetrii i komendy) */
    proxyUrl: opt('TESLA_PROXY_URL', 'https://tesla-proxy:4443'),
    proxyCaFile: opt('TESLA_PROXY_CA_FILE', '/config/proxy/tls-cert.pem'),
  },
  telemetry: {
    hostname: opt('TELEMETRY_HOSTNAME', ''),
    port: Number(opt('TELEMETRY_PORT', '4443')),
    caFile: opt('TELEMETRY_CA_FILE', ''),
  },
  /** Domyślna cena prądu (zł/kWh), gdy ładowanie nie jest w znanym miejscu */
  defaultPricePerKwh: Number(opt('DEFAULT_PRICE_PER_KWH', '1.10')),
  defaultFastPricePerKwh: Number(opt('DEFAULT_FAST_PRICE_PER_KWH', '2.40')),
};
