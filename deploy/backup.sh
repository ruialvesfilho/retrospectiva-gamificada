#!/usr/bin/env bash
set -Eeuo pipefail

# Fase 2: backup somente PostgreSQL (transição SQLite encerrada).
# Gera dump customizado (pg_dump -Fc) a partir do DATABASE_URL em shared/.env,
# com retenção de 30 dias. O arquivo SQLite legado em data/ e os dumps antigos
# em backups/ são preservados; nada é apagado por este script além da retenção.

APP_ROOT="${APP_ROOT:-/opt/retrospectivapp}"
BACKUP_DIR="${BACKUP_DIR:-$APP_ROOT/backups}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
PG_BACKUP="$BACKUP_DIR/retrolabs-$TIMESTAMP.pgdump"
SHARED_ENV="$APP_ROOT/shared/.env"

if [[ $EUID -ne 0 ]]; then
  echo "Execute como root: sudo ./deploy/backup.sh" >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"

database_url=""
if [[ -f "$SHARED_ENV" ]]; then
  database_url="$(grep -E '^DATABASE_URL=' "$SHARED_ENV" | tail -n 1 | cut -d= -f2- || true)"
fi
if [[ -z "$database_url" ]]; then
  echo "DATABASE_URL não encontrada em $SHARED_ENV; backup abortado." >&2
  exit 1
fi
if ! command -v pg_dump >/dev/null 2>&1; then
  echo "pg_dump não encontrado neste host; backup abortado." >&2
  exit 1
fi

pg_dump "$database_url" -Fc -f "$PG_BACKUP"
chmod 600 "$PG_BACKUP"
echo "Backup PostgreSQL criado: $PG_BACKUP"

find "$BACKUP_DIR" -type f -name 'retrolabs-*.pgdump' -mtime +30 -delete
