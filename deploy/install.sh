#!/usr/bin/env bash
set -Eeuo pipefail

APP_USER="retrospectivapp"
APP_ROOT="/opt/retrospectivapp"
RELEASES_DIR="$APP_ROOT/releases"
SHARED_DIR="$APP_ROOT/shared"
DATA_DIR="$APP_ROOT/data"
BACKUP_DIR="$APP_ROOT/backups"
SERVICE_NAME="retrospectivapp"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ $EUID -ne 0 ]]; then
  echo "Execute como root: sudo ./deploy/install.sh" >&2
  exit 1
fi

export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y ca-certificates curl git openssl postgresql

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
  jwt_secret="$(openssl rand -hex 32)"
  cat > "$SHARED_DIR/.env" <<EOF
PORT=3000
APP_URL=http://localhost:3000
ALLOWED_DOMAIN=suaempresa.com.br
DEV_MOCK_AUTH=false
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
JWT_SECRET=$jwt_secret
GEMINI_API_KEY=
EOF
  chown "$APP_USER:$APP_USER" "$SHARED_DIR/.env"
  chmod 600 "$SHARED_DIR/.env"
fi

# --- PostgreSQL da aplicação (Fase 1): escuta apenas em 127.0.0.1 (padrão do
# pacote), credenciais somente no shared/.env (600). Idempotente.
systemctl enable --now postgresql.service
PG_APP_USER="${PG_APP_USER:-retro}"
PG_APP_DB="${PG_APP_DB:-retrolabs}"
ENV_FILE="$SHARED_DIR/.env"
if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='$PG_APP_USER'" | grep -q 1; then
  PG_APP_PASSWORD="$(openssl rand -hex 24)"
  sudo -u postgres psql -v ON_ERROR_STOP=1 -c \
    "CREATE ROLE $PG_APP_USER LOGIN PASSWORD '$PG_APP_PASSWORD' CREATEDB" >/dev/null
  if ! grep -q '^DATABASE_URL=' "$ENV_FILE"; then
    printf 'DATABASE_URL=postgres://%s:%s@127.0.0.1:5432/%s\n' "$PG_APP_USER" "$PG_APP_PASSWORD" "$PG_APP_DB" >> "$ENV_FILE"
    chown "$APP_USER:$APP_USER" "$ENV_FILE"
    chmod 600 "$ENV_FILE"
  fi
else
  sudo -u postgres psql -v ON_ERROR_STOP=1 -c "ALTER ROLE $PG_APP_USER CREATEDB" >/dev/null
fi
if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='$PG_APP_DB'" | grep -q 1; then
  sudo -u postgres createdb -O "$PG_APP_USER" "$PG_APP_DB"
fi
pg_isready -h 127.0.0.1 -p 5432

install -m 0644 "$SCRIPT_DIR/systemd/retrospectivapp.service" \
  "/etc/systemd/system/${SERVICE_NAME}.service"
systemctl daemon-reload
systemctl enable "$SERVICE_NAME"

cat <<'EOF'

Instalação concluída.
1. Edite /opt/retrospectivapp/shared/.env
2. Configure ALLOWED_DOMAIN, APP_URL e as credenciais OAuth para o ambiente
3. Execute sudo ./deploy/deploy.sh
4. Confira: systemctl status retrospectivapp

O Nginx existente não foi alterado. Integre o proxy reverso somente depois de
definir o domínio e revisar a configuração do site atual.
EOF
