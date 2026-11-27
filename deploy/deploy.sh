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

if [[ $EUID -ne 0 ]]; then
  echo "Execute como root: sudo ./deploy/deploy.sh" >&2
  exit 1
fi

if [[ ! -d "$SOURCE_DIR/.git" ]] && [[ ! -f "$SOURCE_DIR/package.json" ]]; then
  echo "Diretório de origem inválido: $SOURCE_DIR" >&2
  exit 1
fi

if ! id -u "$APP_USER" >/dev/null 2>&1; then
  echo "Usuário de serviço não encontrado: $APP_USER. Execute deploy/install.sh primeiro." >&2
  exit 1
fi

install -d -o "$APP_USER" -g "$APP_USER" "$RELEASES_DIR"
"$SOURCE_DIR/deploy/backup.sh"

rm -rf "$RELEASE_DIR"
mkdir -p "$RELEASE_DIR"
tar -C "$SOURCE_DIR" \
  --exclude='./.git' \
  --exclude='./.env*' \
  --exclude='./node_modules' \
  --exclude='./dist' \
  --exclude='./data' \
  -cf - . | tar -C "$RELEASE_DIR" -xf -

ln -sfn "$DATA_DIR" "$RELEASE_DIR/data"
ln -sfn "$SHARED_DIR/.env" "$RELEASE_DIR/.env"
chown -R "$APP_USER:$APP_USER" "$RELEASE_DIR"

runuser -u "$APP_USER" -- npm --prefix "$RELEASE_DIR" ci
runuser -u "$APP_USER" -- npm --prefix "$RELEASE_DIR" run build
runuser -u "$APP_USER" -- npm --prefix "$RELEASE_DIR" run lint
runuser -u "$APP_USER" -- npm --prefix "$RELEASE_DIR" test

PREVIOUS_RELEASE="$(readlink -f "$APP_ROOT/current" 2>/dev/null || true)"
ln -sfn "$RELEASE_DIR" "$APP_ROOT/current.tmp"
mv -Tf "$APP_ROOT/current.tmp" "$APP_ROOT/current"

install -m 0644 "$SOURCE_DIR/deploy/systemd/retrospectivapp.service" \
  /etc/systemd/system/retrospectivapp.service
systemctl daemon-reload
systemctl restart retrospectivapp

for attempt in {1..20}; do
  if curl -fsS "http://127.0.0.1:3000/api/health" >/dev/null; then
    echo "Deploy concluído: $RELEASE_DIR"
    exit 0
  fi
  sleep 1
done

echo "Aplicação não respondeu após o reinício." >&2
if [[ -n "$PREVIOUS_RELEASE" && -d "$PREVIOUS_RELEASE" ]]; then
  ln -sfn "$PREVIOUS_RELEASE" "$APP_ROOT/current.tmp"
  mv -Tf "$APP_ROOT/current.tmp" "$APP_ROOT/current"
  systemctl restart retrospectivapp
  echo "Release anterior restaurada: $PREVIOUS_RELEASE" >&2
else
  systemctl stop retrospectivapp
  rm -f "$APP_ROOT/current"
  echo "Nenhuma release anterior; serviço parado para evitar loop de falha." >&2
fi
exit 1
