#!/usr/bin/env bash
# Kopia bazy danych Iskry. Trzyma w ./backups wszystkie kopie z ostatnich 13 dni:
# kopie robione przy wdrożeniach nie wypychają codziennych, a żadna nie leży dłużej niż 14 dni (tyle obiecuje polityka prywatności).
# Cron (codziennie 3:30):  30 3 * * * /home/UZYTKOWNIK/iskra/scripts/backup.sh >> /home/UZYTKOWNIK/iskra/backups/backup.log 2>&1
set -euo pipefail
# Kopie zawierają całą historię aut (także lokalizację): czytelne tylko dla właściciela pliku
umask 077
cd "$(dirname "$0")/.."
mkdir -p backups
FILE="backups/iskra-$(date +%F-%H%M).sql.gz"
# Najpierw plik tymczasowy: przerwana kopia nie udaje dobrej, a błąd kończy skrypt przed kasowaniem starych
trap 'rm -f "$FILE.part"' EXIT
docker compose exec -T db pg_dump -U iskra iskra | gzip > "$FILE.part"
mv "$FILE.part" "$FILE"
# 13 dni bez minuty, żeby kopia z crona sprzed dokładnie 13 dni nie została na kolejną dobę
find backups -maxdepth 1 -type f -name 'iskra-*.sql.gz' -mmin +18719 -delete
echo "$(date '+%F %T') kopia: $FILE ($(du -h "$FILE" | cut -f1))"
