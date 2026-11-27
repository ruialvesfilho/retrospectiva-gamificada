#!/usr/bin/env bash
set -Eeuo pipefail

if [[ $EUID -ne 0 ]]; then
  echo "Execute como root: sudo ./deploy/restore.sh BACKUP.sqlite3" >&2
  exit 1
fi

APP_ROOT="${APP_ROOT:-/opt/retrospectivapp}"
DATA_DIR="$APP_ROOT/data"
BACKUP="${1:-}"

if [[ -z "$BACKUP" || ! -f "$BACKUP" ]]; then
  echo "Uso: sudo ./deploy/restore.sh /opt/retrospectivapp/backups/retrospective-....sqlite3" >&2
  exit 1
fi

if [[ ! -f "$DATA_DIR/retrospective.db" ]]; then
  install -d -o retrospectivapp -g retrospectivapp "$DATA_DIR"
fi

systemctl stop retrospectivapp
cp -a "$DATA_DIR/retrospective.db" "$DATA_DIR/retrospective.db.restore-pre.$(date -u +%Y%m%dT%H%M%SZ)" 2>/dev/null || true
install -o retrospectivapp -g retrospectivapp -m 600 "$BACKUP" "$DATA_DIR/retrospective.db"
systemctl start retrospectivapp

curl -fsS "http://127.0.0.1:3000/api/health"
echo "Banco restaurado a partir de $BACKUP"
