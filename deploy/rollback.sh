#!/usr/bin/env bash
set -Eeuo pipefail

APP_ROOT="${APP_ROOT:-/opt/retrospectivapp}"
TARGET="${1:-}"

if [[ $EUID -ne 0 ]]; then
  echo "Execute como root: sudo ./deploy/rollback.sh [RELEASE]" >&2
  exit 1
fi

if [[ -z "$TARGET" ]]; then
  mapfile -t releases < <(find "$APP_ROOT/releases" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | sort -r)
  if [[ ${#releases[@]} -lt 2 ]]; then
    echo "Não há uma versão anterior para rollback." >&2
    exit 1
  fi
  TARGET="${releases[1]}"
fi

RELEASE_DIR="$APP_ROOT/releases/$TARGET"
if [[ ! -d "$RELEASE_DIR" ]]; then
  echo "Release não encontrada: $TARGET" >&2
  exit 1
fi

ln -sfn "$RELEASE_DIR" "$APP_ROOT/current.tmp"
mv -Tf "$APP_ROOT/current.tmp" "$APP_ROOT/current"
systemctl restart retrospectivapp

for attempt in {1..20}; do
  if curl -fsS "http://127.0.0.1:3000/api/health"; then
    echo
    echo "Rollback concluído para $TARGET"
    exit 0
  fi
  sleep 1
done

echo "A release $TARGET foi ativada, mas a aplicação não respondeu ao health check." >&2
exit 1
