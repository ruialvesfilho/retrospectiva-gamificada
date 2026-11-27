#!/usr/bin/env bash
set -Eeuo pipefail

APP_ROOT="${APP_ROOT:-/opt/retrospectivapp}"
DATA_DIR="$APP_ROOT/data"
BACKUP_DIR="${BACKUP_DIR:-$APP_ROOT/backups}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP="$BACKUP_DIR/retrospective-$TIMESTAMP.sqlite3"

mkdir -p "$BACKUP_DIR"

if [[ -f "$DATA_DIR/retrospective.db" ]]; then
  if command -v sqlite3 >/dev/null 2>&1; then
    sqlite3 "$DATA_DIR/retrospective.db" ".backup '$BACKUP'"
  else
    systemctl stop retrospectivapp 2>/dev/null || true
    cp -a "$DATA_DIR/retrospective.db" "$BACKUP"
    systemctl start retrospectivapp 2>/dev/null || true
  fi
else
  echo "Banco não encontrado em $DATA_DIR/retrospective.db" >&2
  exit 1
fi

chmod 600 "$BACKUP"
echo "Backup criado: $BACKUP"

find "$BACKUP_DIR" -type f -name 'retrospective-*.sqlite3' -mtime +30 -delete
