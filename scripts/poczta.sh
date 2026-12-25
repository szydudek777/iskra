#!/usr/bin/env bash
# Podłączenie poczty wychodzącej: pyta o dane SMTP, wysyła próbny mail i dopiero gdy się uda, zapisuje je i uruchamia aplikację ponownie.
# Uruchom na serwerze: ./scripts/poczta.sh   Hasła nie widać na ekranie ani w historii poleceń.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
[ -f .env ] || { echo "Brak pliku .env w $(pwd)"; exit 1; }

ask() { # nazwa zmiennej, pytanie, wartość domyślna
  local v
  read -rp "$2${3:+ [$3]}: " v
  v="${v:-${3:-}}"
  [ -n "$v" ] || { echo "Wartość jest wymagana."; exit 1; }
  printf -v "$1" '%s' "$v"
}
ask HOST "Serwer SMTP" smtp.zeptomail.eu
ask PORT "Port" 465
ask LOGIN "Login SMTP" emailapikey
read -rsp "Hasło SMTP (w ZeptoMail: agent → SMTP/API → „Hasło 1”; nie będzie widoczne): " PASS; echo
[ -n "$PASS" ] || { echo "Hasło jest wymagane."; exit 1; }
ask FROM "Adres nadawcy" contact@mileva-app.com
ask TO "Na jaki adres wysłać próbny mail"
# W .env wartości są w apostrofach, żeby Docker nie podmieniał w nich znaku $
case "$HOST$PORT$LOGIN$PASS$FROM" in *\'*) echo "Wartości nie mogą zawierać apostrofu."; exit 1 ;; esac

NEW=$(mktemp .env.XXXXXX)
OLD=$(mktemp .env.XXXXXX)
cp -p .env "$OLD"
# Do potwierdzenia, że mail dotarł, każde przerwanie (też Ctrl+C) przywraca poprzedni .env
SAVED=0
trap '[ "$SAVED" = 1 ] || cp "$OLD" .env; rm -f "$NEW" "$OLD"' EXIT
trap 'exit 130' INT TERM
cp -p .env "$NEW"
{ grep -vE '^(SMTP_(HOST|PORT|USER|PASSWORD|FROM)=|# Poczta wychodząca \(scripts/poczta\.sh\))' .env || true
  echo "# Poczta wychodząca (scripts/poczta.sh)"
  printf "SMTP_HOST='%s'\nSMTP_PORT='%s'\nSMTP_USER='%s'\nSMTP_PASSWORD='%s'\nSMTP_FROM='%s'\n" "$HOST" "$PORT" "$LOGIN" "$PASS" "$FROM"
} > "$NEW"

cp "$NEW" .env
echo "Wysyłam próbny mail…"
if ! docker compose run --rm --no-deps -T app node dist/tools/testMail.js "$TO"; then
  echo "Nie udało się. Plik .env wrócił do poprzedniej wersji, a aplikacja działa bez zmian."
  exit 1
fi
read -rp "Czy mail dotarł na $TO? Sprawdź też spam. [t/n]: " OK
if [ "$OK" != t ] && [ "$OK" != T ]; then
  echo "Plik .env wrócił do poprzedniej wersji, a aplikacja działa bez zmian."
  exit 1
fi
SAVED=1
docker compose up -d --no-deps app
echo "Gotowe. Na ekranie logowania jest teraz „Nie pamiętam hasła”. Rejestracja nadal jest wyłączona."
