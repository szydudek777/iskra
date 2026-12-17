#!/usr/bin/env bash
# Pobiera podkład mapy (Protomaps, dane OpenStreetMap) do data/maps/mileva.pmtiles.
# Caddy serwuje ten plik pod /maps/, więc przeglądarka nie łączy się z żadnym zewnętrznym serwerem map.
#
# Użycie:
#   scripts/maps.sh                 # Polska z marginesem (domyślnie)
#   scripts/maps.sh --dry-run       # tylko pokaż, ile zajmie plik
#   MAP_BBOX=europa scripts/maps.sh # inny obszar: polska | sasiedzi | europa | "lon1,lat1,lon2,lat2"
#   MAP_MAXZOOM=14 scripts/maps.sh  # mniej szczegółów = mniejszy plik (każdy poziom ~2x)
#
# Aktualizacja (np. raz w miesiącu, cron):  0 4 1 * * /home/UZYTKOWNIK/iskra/scripts/maps.sh >> /home/UZYTKOWNIK/iskra/data/maps/maps.log 2>&1
# Nowy plik podmieniamy dopiero po pełnym pobraniu, więc mapa działa także w trakcie aktualizacji.
set -euo pipefail
cd "$(dirname "$0")/.."

case "${MAP_BBOX:-polska}" in
  polska)  BBOX="13.5,48.5,24.6,55.3" ;;   # Polska + ok. 50 km zapasu za granicą
  sasiedzi) BBOX="5.8,45.7,27.0,56.6" ;;   # Polska, Niemcy, Czechy, Słowacja, Austria, Litwa
  europa)  BBOX="-25.0,34.0,45.0,71.5" ;;
  *)       BBOX="$MAP_BBOX" ;;
esac
MAXZOOM="${MAP_MAXZOOM:-15}"
DRY=""; [ "${1:-}" = "--dry-run" ] && DRY="--dry-run"

mkdir -p data/maps bin
# 0.25.0: plik nazywał się wcześniej evoke.pmtiles; przenosimy go, zamiast pobierać od nowa
if [ -f data/maps/evoke.pmtiles ] && [ ! -f data/maps/mileva.pmtiles ]; then
  mv data/maps/evoke.pmtiles data/maps/mileva.pmtiles
  echo "Przeniesiono data/maps/evoke.pmtiles -> data/maps/mileva.pmtiles"
  [ "${MAP_RENAME_ONLY:-}" = "1" ] && exit 0
fi
[ "${MAP_RENAME_ONLY:-}" = "1" ] && exit 0
# Narzędzie pmtiles (go-pmtiles) – pobierane raz z wydań na GitHubie
if [ ! -x bin/pmtiles ]; then
  TAG=$(curl -fsSI https://github.com/protomaps/go-pmtiles/releases/latest | tr -d '\r' | awk -F/ 'tolower($1) ~ /^location:/ {print $NF}')
  ARCH=$(uname -m); [ "$ARCH" = "aarch64" ] && ARCH=arm64
  curl -fsSL "https://github.com/protomaps/go-pmtiles/releases/download/${TAG}/go-pmtiles_${TAG#v}_Linux_${ARCH}.tar.gz" | tar -xz -C bin pmtiles
fi

# Najnowsza dzienna kompilacja Protomaps (serwer trzyma ostatni tydzień)
SRC=""
for i in $(seq 0 9); do
  D=$(date -u -d "-$i day" +%Y%m%d)
  if curl -fsSI "https://build.protomaps.com/$D.pmtiles" > /dev/null; then SRC="https://build.protomaps.com/$D.pmtiles"; break; fi
done
[ -n "$SRC" ] || { echo "Nie znaleziono kompilacji Protomaps z ostatnich 10 dni" >&2; exit 1; }

echo "$(date '+%F %T') źródło: $SRC, obszar: $BBOX, zoom do $MAXZOOM"
if [ -n "$DRY" ]; then
  bin/pmtiles extract "$SRC" data/maps/test.pmtiles --bbox="$BBOX" --maxzoom="$MAXZOOM" --dry-run
  df -h data/maps | tail -1
  exit 0
fi
bin/pmtiles extract "$SRC" data/maps/mileva.pmtiles.new --bbox="$BBOX" --maxzoom="$MAXZOOM" --download-threads=4
chmod 644 data/maps/mileva.pmtiles.new
mv -f data/maps/mileva.pmtiles.new data/maps/mileva.pmtiles
echo "$(date '+%F %T') gotowe: data/maps/mileva.pmtiles ($(du -h data/maps/mileva.pmtiles | cut -f1))"
