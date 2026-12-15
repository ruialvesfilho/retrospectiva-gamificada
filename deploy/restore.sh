#!/usr/bin/env bash
set -Eeuo pipefail

# Fase 2: restore somente PostgreSQL, a partir de dump `pg_dump -Fc`
# (formato gerado por deploy/backup.sh). Para backups SQLite legados
# (pré-Fase 1), use a release antiga correspondente — ver deploy/README.md.

if [[ $EUID -ne 0 ]]; then
  echo "Execute como root: sudo ./deploy/restore.sh BACKUP.pgdump" >&2
  exit 1
fi

APP_ROOT="${APP_ROOT:-/opt/retrospectivapp}"
SHARED_ENV="$APP_ROOT/shared/.env"
BACKUP="${1:-}"

if [[ -z "$BACKUP" || ! -f "$BACKUP" ]]; then
  echo "Uso: sudo ./deploy/restore.sh /opt/retrospectivapp/backups/retrolabs-....pgdump" >&2
  exit 1
fi

database_url=""
if [[ -f "$SHARED_ENV" ]]; then
  database_url="$(grep -E '^DATABASE_URL=' "$SHARED_ENV" | tail -n 1 | cut -d= -f2- || true)"
fi
if [[ -z "$database_url" ]]; then
  echo "DATABASE_URL não encontrada em $SHARED_ENV; restore abortado." >&2
  exit 1
fi
if ! command -v pg_restore >/dev/null 2>&1; then
  echo "pg_restore não encontrado neste host; restore abortado." >&2
  exit 1
fi

systemctl stop retrospectivapp
pg_restore --clean --if-exists -d "$database_url" "$BACKUP"
systemctl start retrospectivapp

for _ in $(seq 1 20); do
  if curl -fsS "http://127.0.0.1:3000/api/health" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
curl -fsS "http://127.0.0.1:3000/api/health"
echo "Banco restaurado a partir de $BACKUP"
