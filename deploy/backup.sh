#!/usr/bin/env bash
set -Eeuo pipefail

APP_ROOT="${APP_ROOT:-/opt/retrospectivapp}"
DATA_DIR="$APP_ROOT/data"
BACKUP_DIR="${BACKUP_DIR:-$APP_ROOT/backups}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP="$BACKUP_DIR/retrospective-$TIMESTAMP.sqlite3"
PG_BACKUP="$BACKUP_DIR/retrolabs-$TIMESTAMP.pgdump"
SHARED_ENV="$APP_ROOT/shared/.env"
SERVICE_NAME="retrospectivapp"

if [[ $EUID -ne 0 ]]; then
  echo "Execute como root: sudo ./deploy/backup.sh" >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"

backup_sqlite() {
  local sqlite_file="$DATA_DIR/retrospective.db"
  echo "Backup SQLite legado (transição): $BACKUP"
  if command -v sqlite3 >/dev/null 2>&1; then
    sqlite3 "$sqlite_file" ".backup '$BACKUP'"
  else
    local was_active=false
    if systemctl is-active --quiet "$SERVICE_NAME"; then
      was_active=true
      systemctl stop "$SERVICE_NAME"
    fi
    cp -a "$sqlite_file" "$BACKUP"
    if [[ "$was_active" == true ]]; then
      systemctl start "$SERVICE_NAME"
    fi
  fi
  chmod 600 "$BACKUP"
}

backup_postgres() {
  local database_url=""
  if [[ -f "$SHARED_ENV" ]]; then
    database_url="$(grep -E '^DATABASE_URL=' "$SHARED_ENV" | tail -n 1 | cut -d= -f2- || true)"
  fi
  if [[ -z "$database_url" ]] || ! command -v pg_dump >/dev/null 2>&1; then
    echo "PostgreSQL não configurado neste host; dump Postgres ignorado."
    return 0
  fi
  if ! pg_dump "$database_url" -Fc -f "$PG_BACKUP" 2>/dev/null; then
    echo "pg_dump falhou (banco inalcançável?); dump Postgres ignorado." >&2
    rm -f "$PG_BACKUP"
    return 0
  fi
  chmod 600 "$PG_BACKUP"
  echo "Backup PostgreSQL criado: $PG_BACKUP"
}

if [[ -f "$DATA_DIR/retrospective.db" ]]; then
  backup_sqlite
else
  echo "Banco SQLite ainda não existe; backup SQLite ignorado."
fi

backup_postgres

find "$BACKUP_DIR" -type f -name 'retrospective-*.sqlite3' -mtime +30 -delete
find "$BACKUP_DIR" -type f -name 'retrolabs-*.pgdump' -mtime +30 -delete
