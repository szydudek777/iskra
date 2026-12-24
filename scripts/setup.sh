#!/usr/bin/env bash
# Przygotowanie serwera: klucze aplikacji Tesli, certyfikat proxy, konfiguracja telemetrii.
# Uruchom raz, w katalogu repozytorium, po uzupełnieniu pliku .env.
set -euo pipefail
cd "$(dirname "$0")/.."

[ -f .env ] || { echo "Brak pliku .env – skopiuj .env.example i uzupełnij"; exit 1; }
set -a; . ./.env; set +a
: "${DOMAIN:?Ustaw DOMAIN w .env}"

mkdir -p keys/proxy data/telemetry

# 1. Para kluczy aplikacji (EC prime256v1, wymagane przez Teslę). Prywatny nigdy nie opuszcza serwera.
if [ ! -f keys/private-key.pem ]; then
  openssl ecparam -name prime256v1 -genkey -noout -out keys/private-key.pem
  openssl ec -in keys/private-key.pem -pubout -out keys/public-key.pem
  echo "✓ Wygenerowano klucze aplikacji (keys/)"
else
  echo "• Klucze aplikacji już istnieją"
fi

# 2. Certyfikat TLS dla wewnętrznego vehicle-command proxy (samopodpisany, tylko sieć Dockera)
if [ ! -f keys/proxy/tls-cert.pem ]; then
  openssl req -x509 -nodes -newkey ec -pkeyopt ec_paramgen_curve:secp384r1 \
    -pkeyopt ec_param_enc:named_curve -subj '/CN=tesla-proxy' \
    -keyout keys/proxy/tls-key.pem -out keys/proxy/tls-cert.pem -sha256 -days 3650 \
    -addext "extendedKeyUsage = serverAuth" -addext "keyUsage = digitalSignature, keyCertSign, keyAgreement" \
    -addext "subjectAltName = DNS:tesla-proxy"
  echo "✓ Wygenerowano certyfikat proxy"
fi

# 3. CA, którym auto zweryfikuje serwer telemetrii (Let's Encrypt, ISRG Root X1)
if [ ! -f keys/telemetry-ca.pem ]; then
  curl -fsSL https://letsencrypt.org/certs/isrgrootx1.pem -o keys/telemetry-ca.pem
  echo "✓ Pobrano ISRG Root X1"
fi

# Kontenery działają jako zwykli użytkownicy – muszą móc czytać klucze
chmod 755 keys keys/proxy
chmod 644 keys/*.pem keys/proxy/*.pem

# 4. Konfiguracja fleet-telemetry z nazwą domeny
sed "s/__DOMAIN__/${DOMAIN}/g" deploy/telemetry/config.template.json > data/telemetry/config.json
echo "✓ Konfiguracja telemetrii: data/telemetry/config.json"
# Drugi odbiornik (APP_DOMAIN) potrzebuje własnej nazwy klienta MQTT, inaczej oba rozłączałyby się nawzajem
if [ -n "${APP_DOMAIN:-}" ]; then
  sed -e "s/__DOMAIN__/${APP_DOMAIN}/g" -e 's/"client_id": "fleet-telemetry"/"client_id": "fleet-telemetry-app"/' \
    deploy/telemetry/config.template.json > data/telemetry/config-app.json
  echo "✓ Konfiguracja telemetrii dla ${APP_DOMAIN}: data/telemetry/config-app.json"
fi
echo
echo "Klucz publiczny będzie dostępny pod:"
echo "  https://${DOMAIN}/.well-known/appspecific/com.tesla.3p.public-key.pem"
