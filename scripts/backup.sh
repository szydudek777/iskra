#!/usr/bin/env bash
# Kopia bazy danych Iskry. Trzyma 14 ostatnich kopii w ./backups.
# Cron (codziennie 3:30):  30 3 * * * /home/UZYTKOWNIK/iskra/scripts/backup.sh >> /home/UZYTKOWNIK/iskra/backups/backup.log 2>&1
set -euo pipefail
# Kopie zawierają całą historię aut (także lokalizację): czytelne tylko dla właściciela pliku
umask 077
cd "$(dirname "$0")/.."
mkdir -p backups
FILE="backups/iskra-$(date +%F-%H%M).sql.gz"
docker compose exec -T db pg_dump -U iskra iskra | gzip > "$FILE"
ls -1t backups/iskra-*.sql.gz | tail -n +15 | xargs -r rm --
echo "$(date '+%F %T') kopia: $FILE ($(du -h "$FILE" | cut -f1))"
