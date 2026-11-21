#!/usr/bin/env bash
# Sauvegarde nocturne : base MySQL + fichiers privés (justificatifs). Rotation : 14 jours.
# Crontab (utilisateur bop) :  30 2 * * * /srv/bop-gestion/deploy/backup.sh >> /srv/bop-gestion/logs/backup.log 2>&1
# Identifiants MySQL lus dans ~/.my.cnf (section [mysqldump]) : jamais en clair dans ce script.
set -euo pipefail

APP_DIR="${APP_DIR:-/srv/bop-gestion}"
DEST="${BACKUP_DIR:-/srv/backups/bop-gestion}"
DB_NAME="${DB_NAME:-adapub_gestion}"
KEEP_DAYS="${KEEP_DAYS:-14}"
STAMP="$(date +%Y-%m-%d_%H%M)"

mkdir -p "$DEST"
umask 077

echo "[$(date -Is)] Sauvegarde ${STAMP}"
mysqldump --single-transaction --quick --routines --triggers --default-character-set=utf8mb4 "$DB_NAME" \
  | gzip -9 > "$DEST/db_${STAMP}.sql.gz"

if [ -d "$APP_DIR/storage" ]; then
  tar -czf "$DEST/storage_${STAMP}.tar.gz" -C "$APP_DIR" storage
fi

# Vérification minimale : l'archive de la base n'est pas vide et se décompresse.
gzip -t "$DEST/db_${STAMP}.sql.gz"
[ -s "$DEST/db_${STAMP}.sql.gz" ]

find "$DEST" -type f -name '*.gz' -mtime +"$KEEP_DAYS" -delete
echo "[$(date -Is)] OK : $(du -sh "$DEST" | cut -f1) au total"

# Copie hors du VPS (recommandée) : décommenter et configurer rclone, par exemple vers un stockage S3 ou Google Drive.
# rclone copy "$DEST" remote:bop-gestion-backups --max-age 25h
