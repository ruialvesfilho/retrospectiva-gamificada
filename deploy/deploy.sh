#!/usr/bin/env bash
set -Eeuo pipefail

APP_USER="${APP_USER:-retrospectivapp}"
APP_ROOT="${APP_ROOT:-/opt/retrospectivapp}"
SOURCE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RELEASES_DIR="$APP_ROOT/releases"
DATA_DIR="$APP_ROOT/data"
SHARED_DIR="$APP_ROOT/shared"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
RELEASE_DIR="$RELEASES_DIR/$TIMESTAMP"

if [[ $EUID -eq 0 ]]; then
  echo "Execute como $APP_USER ou outro usuário autorizado, não como root." >&2
  exit 1
fi

if [[ ! -d "$SOURCE_DIR/.git" ]] && [[ ! -f "$SOURCE_DIR/package.json" ]]; then
  echo "Diretório de origem inválido: $SOURCE_DIR" >&2
  exit 1
fi

mkdir -p "$RELEASES_DIR"
"$SOURCE_DIR/deploy/backup.sh"

rm -rf "$RELEASE_DIR"
mkdir -p "$RELEASE_DIR"
cp -a "$SOURCE_DIR"/. "$RELEASE_DIR"/
rm -rf "$RELEASE_DIR/node_modules" "$RELEASE_DIR/dist"

ln -sfn "$DATA_DIR" "$RELEASE_DIR/data"
ln -sfn "$SHARED_DIR/.env" "$RELEASE_DIR/.env"

cd "$RELEASE_DIR"
npm ci
npm run build
npm run lint
npm test

ln -sfn "$RELEASE_DIR" "$APP_ROOT/current.tmp"
mv -Tf "$APP_ROOT/current.tmp" "$APP_ROOT/current"

sudo systemctl restart retrospectivapp

for attempt in {1..20}; do
  if curl -fsS "http://127.0.0.1:3000/api/health" >/dev/null; then
    echo "Deploy concluído: $RELEASE_DIR"
    exit 0
  fi
  sleep 1
done

echo "Aplicação não respondeu após o reinício." >&2
exit 1
