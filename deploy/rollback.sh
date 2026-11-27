#!/usr/bin/env bash
set -Eeuo pipefail

APP_ROOT="${APP_ROOT:-/opt/retrospectivapp}"
TARGET="${1:-}"

if [[ $EUID -eq 0 ]]; then
  echo "Execute como $APP_USER ou outro usuário autorizado, não como root." >&2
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
sudo systemctl restart retrospectivapp

curl -fsS "http://127.0.0.1:3000/api/health"
echo "Rollback concluído para $TARGET"
