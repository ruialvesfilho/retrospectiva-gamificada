#!/usr/bin/env bash
set -Eeuo pipefail

APP_ROOT="${APP_ROOT:-/opt/retrospectivapp}"
DATA_DIR="$APP_ROOT/data"
BACKUP_DIR="${BACKUP_DIR:-$APP_ROOT/backups}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP="$BACKUP_DIR/retrospective-$TIMESTAMP.sqlite3"
SERVICE_NAME="retrospectivapp"

if [[ $EUID -ne 0 ]]; then
  echo "Execute como root: sudo ./deploy/backup.sh" >&2
  exit 1
fi

if [[ ! -f "$DATA_DIR/retrospective.db" ]]; then
  echo "Banco ainda não existe; backup ignorado (comportamento esperado no primeiro deploy)."
  exit 0
fi

mkdir -p "$BACKUP_DIR"

if command -v sqlite3 >/dev/null 2>&1; then
  sqlite3 "$DATA_DIR/retrospective.db" ".backup '$BACKUP'"
else
  was_active=false
  if systemctl is-active --quiet "$SERVICE_NAME"; then
    was_active=true
    systemctl stop "$SERVICE_NAME"
  fi
  cp -a "$DATA_DIR/retrospective.db" "$BACKUP"
  if [[ "$was_active" == true ]]; then
    systemctl start "$SERVICE_NAME"
  fi
fi

chmod 600 "$BACKUP"
echo "Backup criado: $BACKUP"

find "$BACKUP_DIR" -type f -name 'retrospective-*.sqlite3' -mtime +30 -delete
