#!/usr/bin/env bash
set -Eeuo pipefail

APP_USER="retrospectivapp"
APP_ROOT="/opt/retrospectivapp"
RELEASES_DIR="$APP_ROOT/releases"
SHARED_DIR="$APP_ROOT/shared"
DATA_DIR="$APP_ROOT/data"
BACKUP_DIR="$APP_ROOT/backups"
SERVICE_NAME="retrospectivapp"

if [[ $EUID -ne 0 ]]; then
  echo "Execute como root: sudo ./deploy/install.sh" >&2
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl git nginx

if ! command -v node >/dev/null 2>&1 || ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 22 ? 0 : 1)' 2>/dev/null; then
  if ! command -v nvm >/dev/null 2>&1; then
    curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  fi
  apt-get install -y nodejs
fi

node --version
npm --version

if ! id -u "$APP_USER" >/dev/null 2>&1; then
  useradd --system --create-home --shell /usr/sbin/nologin "$APP_USER"
fi

install -d -o "$APP_USER" -g "$APP_USER" "$APP_ROOT" "$RELEASES_DIR" "$SHARED_DIR" "$DATA_DIR" "$BACKUP_DIR"

if [[ ! -f "$SHARED_DIR/.env" ]]; then
  cat > "$SHARED_DIR/.env" <<'EOF'
PORT=3000
APP_URL=http://localhost:3000
ALLOWED_DOMAIN=suaempresa.com.br
DEV_MOCK_AUTH=true
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
JWT_SECRET=
GEMINI_API_KEY=
EOF
  chown "$APP_USER:$APP_USER" "$SHARED_DIR/.env"
  chmod 600 "$SHARED_DIR/.env"
fi

cat > /etc/systemd/system/${SERVICE_NAME}.service <<EOF
[Unit]
Description=RetroLabs Sprint Retrospective
After=network.target

[Service]
Type=simple
User=$APP_USER
Group=$APP_USER
WorkingDirectory=$APP_ROOT/current
Environment=NODE_ENV=production
EnvironmentFile=$SHARED_DIR/.env
ExecStart=/usr/bin/node server.ts
Restart=always
RestartSec=5
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
EOF

install -m 0644 deploy/systemd/retrospectivapp.conf /etc/nginx/conf.d/retrospectivapp.conf 2>/dev/null || true
nginx -t
systemctl daemon-reload
systemctl enable nginx "$SERVICE_NAME"

cat <<'EOF'

Instalação concluída.
1. Edite /opt/retrospectivapp/shared/.env
2. Gere uma chave JWT forte
3. Execute ./deploy/deploy.sh
4. Confira: systemctl status retrospectivapp
EOF
