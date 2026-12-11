#!/usr/bin/env bash
#
# clean-database.sh — Limpeza total (producao) do banco de retrospectivas.
#
# Apaga TODOS os registros de todas as tabelas e roda VACUUM via
# script/clean_database.py. Segue o mesmo padrao de restore.sh/deploy.sh:
# exige root, faz backup antes, para o servico durante a limpeza e reinicia
# com health check. Se algo falhar com o servico parado, ele e religado.
#
# Uso:
#   sudo ./deploy/clean-database.sh --dry-run   # so mostra a contagem
#   sudo ./deploy/clean-database.sh             # pede confirmacao digitada
#   sudo ./deploy/clean-database.sh --yes       # pula a confirmacao (automacao)
#
set -Eeuo pipefail

APP_ROOT="${APP_ROOT:-/opt/retrospectivapp}"
APP_USER="${APP_USER:-retrospectivapp}"
DATA_DIR="$APP_ROOT/data"
DB_PATH="$DATA_DIR/retrospective.db"
SERVICE_NAME="retrospectivapp"
SOURCE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CLEAN_SCRIPT="$SOURCE_DIR/script/clean_database.py"
if [[ ! -f "$CLEAN_SCRIPT" ]]; then
  CLEAN_SCRIPT="$APP_ROOT/current/script/clean_database.py"
fi

DRY_RUN=false
ASSUME_YES=false
for arg in "$@"; do
  case "$arg" in
    --dry-run) DRY_RUN=true ;;
    --yes) ASSUME_YES=true ;;
    -h|--help)
      awk 'NR>1 && /^#/ {sub(/^# ?/,""); print; next} NR>1 {exit}' "${BASH_SOURCE[0]}"
      exit 0
      ;;
    *) echo "Opcao desconhecida: $arg" >&2; exit 1 ;;
  esac
done

if [[ $EUID -ne 0 ]]; then
  echo "Execute como root: sudo ./deploy/clean-database.sh" >&2
  exit 1
fi

if [[ ! -f "$DB_PATH" ]]; then
  echo "Banco nao encontrado: $DB_PATH" >&2
  exit 1
fi

if [[ ! -f "$CLEAN_SCRIPT" ]]; then
  echo "Script de limpeza nao encontrado: $CLEAN_SCRIPT" >&2
  exit 1
fi

PY_ARGS=(--db-path "$DB_PATH")
if [[ "$DRY_RUN" == true ]]; then
  PY_ARGS+=(--dry-run)
  exec python3 "$CLEAN_SCRIPT" "${PY_ARGS[@]}"
fi
if [[ "$ASSUME_YES" == true ]]; then
  PY_ARGS+=(--yes)
fi

echo "Isto apaga TODOS os registros de retrospectivas em: $DB_PATH"
echo "Um backup sera criado antes, em $APP_ROOT/backups."
if [[ "$ASSUME_YES" == false ]]; then
  read -r -p "Digite LIMPAR para confirmar: " ANSWER
  if [[ "$ANSWER" != "LIMPAR" ]]; then
    echo "Cancelado. Nenhum registro foi apagado."
    exit 1
  fi
fi

"$SOURCE_DIR/deploy/backup.sh"

SERVICE_WAS_ACTIVE=false
if systemctl is-active --quiet "$SERVICE_NAME"; then
  SERVICE_WAS_ACTIVE=true
fi

restart_service() {
  if [[ "$SERVICE_WAS_ACTIVE" == true ]]; then
    systemctl start "$SERVICE_NAME" || true
  fi
}
trap restart_service EXIT

systemctl stop "$SERVICE_NAME"
python3 "$CLEAN_SCRIPT" "${PY_ARGS[@]}"

# A limpeza roda como root; devolve posse/permissao ao usuario do servico.
chown "$APP_USER:$APP_USER" "$DB_PATH"
chmod 600 "$DB_PATH"
for suffix in -wal -shm; do
  if [[ -f "$DB_PATH$suffix" ]]; then
    chown "$APP_USER:$APP_USER" "$DB_PATH$suffix"
  fi
done

systemctl start "$SERVICE_NAME"
SERVICE_WAS_ACTIVE=false
trap - EXIT

for attempt in {1..20}; do
  if curl -fsS "http://127.0.0.1:3000/api/health" >/dev/null; then
    echo "Limpeza concluida e servico saudavel."
    exit 0
  fi
  sleep 1
done

echo "O banco foi limpo, mas o servico nao respondeu ao health check." >&2
echo "Verifique com: systemctl status $SERVICE_NAME --no-pager" >&2
exit 1
