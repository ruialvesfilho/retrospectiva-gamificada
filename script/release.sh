#!/usr/bin/env bash
#
# release.sh — Publica o projeto de desenvolvimento no GitHub e, opcionalmente,
# em produção na VM.
#
# Uso:
#   ./script/release.sh "mensagem do commit"              # só sincroniza + commit + push
#   ./script/release.sh "mensagem do commit" --deploy     # + deploy na VM + verificação
#   ./script/release.sh --deploy                          # usa mensagem automática
#   ./script/release.sh --dry-run "msg"                   # mostra o que faria, sem alterar nada
#
# O script NUNCA faz `git push --force`. Se o remoto tiver commits novos,
# ele aborta e pede intervenção manual.
#
set -Eeuo pipefail

# ---------------------------------------------------------------------------
# Configuração (sobrescrevível por variável de ambiente)
# ---------------------------------------------------------------------------
DEV_DIR="${DEV_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)}"
GITHUB_DIR="${GITHUB_DIR:-$(dirname "$DEV_DIR")/retrospectivapp_github}"
BRANCH="${BRANCH:-main}"

SSH_KEY="${SSH_KEY:-$HOME/.ssh/pvt_key_magacloud_rui.f.filho}"
SSH_HOST="${SSH_HOST:-ubuntu@201.23.15.144}"
REMOTE_CLONE="${REMOTE_CLONE:-/tmp/retrospectivapp}"
PUBLIC_URL="${PUBLIC_URL:-https://retroapp.duckdns.org}"

# Padrões que nunca devem ser copiados do diretório de desenvolvimento
RSYNC_EXCLUDES=(
  --exclude='.git/'
  --exclude='node_modules/'
  --exclude='dist/'
  --exclude='data/'
  --exclude='.env'
  --exclude='.env.*'
  --exclude='.aistudio/'
  --exclude='*.log'
)

DRY_RUN=false
DO_DEPLOY=false
COMMIT_MSG=""

# ---------------------------------------------------------------------------
# Helpers de saída
# ---------------------------------------------------------------------------
c_reset=$'\033[0m'; c_red=$'\033[31m'; c_grn=$'\033[32m'
c_ylw=$'\033[33m'; c_blu=$'\033[36m'; c_bold=$'\033[1m'

step()  { printf '\n%s==> %s%s\n' "$c_bold$c_blu" "$*" "$c_reset"; }
info()  { printf '    %s\n' "$*"; }
ok()    { printf '    %s✔%s %s\n' "$c_grn" "$c_reset" "$*"; }
warn()  { printf '    %s!%s %s\n' "$c_ylw" "$c_reset" "$*"; }
die()   { printf '\n%sERRO:%s %s\n' "$c_red" "$c_reset" "$*" >&2; exit 1; }

run() {
  if [[ "$DRY_RUN" == true ]]; then
    printf '    %s[dry-run]%s %s\n' "$c_ylw" "$c_reset" "$*"
  else
    "$@"
  fi
}

# ---------------------------------------------------------------------------
# Parse de argumentos
# ---------------------------------------------------------------------------
while [[ $# -gt 0 ]]; do
  case "$1" in
    --deploy)  DO_DEPLOY=true; shift ;;
    --dry-run) DRY_RUN=true; shift ;;
    -h|--help)
      awk 'NR>1 && /^#/ {sub(/^# ?/,""); print; next} NR>1 {exit}' "${BASH_SOURCE[0]}"
      exit 0
      ;;
    -*) die "Opção desconhecida: $1" ;;
    *)  COMMIT_MSG="$1"; shift ;;
  esac
done

# ---------------------------------------------------------------------------
# Pré-checagens
# ---------------------------------------------------------------------------
step "Pré-checagens"

[[ -d "$DEV_DIR" ]]      || die "Diretório de desenvolvimento não encontrado: $DEV_DIR"
[[ -d "$GITHUB_DIR" ]]   || die "Diretório do repositório GitHub não encontrado: $GITHUB_DIR"
[[ -d "$GITHUB_DIR/.git" ]] || die "$GITHUB_DIR não é um repositório git"
[[ -f "$DEV_DIR/package.json" ]] || die "package.json ausente em $DEV_DIR"

info "Dev:    $DEV_DIR"
info "GitHub: $GITHUB_DIR"
ok "diretórios válidos"

if [[ -n "$(git -C "$GITHUB_DIR" status --porcelain)" ]]; then
  warn "O repositório tem alterações não commitadas antes da sincronização:"
  git -C "$GITHUB_DIR" status --short | sed 's/^/      /'
  info "Elas serão incluídas no commit junto com a sincronização."
fi

# Garante que o clone local do repo está em dia com o remoto antes de commitar.
if [[ "$DRY_RUN" == false ]]; then
  git -C "$GITHUB_DIR" fetch origin "$BRANCH" --quiet
  local_head="$(git -C "$GITHUB_DIR" rev-parse HEAD)"
  remote_head="$(git -C "$GITHUB_DIR" rev-parse "origin/$BRANCH")"
  if [[ "$local_head" != "$remote_head" ]]; then
    if git -C "$GITHUB_DIR" merge-base --is-ancestor "$remote_head" "$local_head"; then
      warn "O local está à frente do remoto; o push enviará os commits pendentes."
    else
      die "O remoto tem commits que você não tem localmente. Rode 'git -C $GITHUB_DIR pull --ff-only origin $BRANCH' e tente de novo."
    fi
  fi
  ok "sincronizado com origin/$BRANCH"
fi

# ---------------------------------------------------------------------------
# 1. Sincronizar desenvolvimento -> repositório
# ---------------------------------------------------------------------------
step "Sincronizando $DEV_DIR -> $GITHUB_DIR"

run rsync -a --delete "${RSYNC_EXCLUDES[@]}" "$DEV_DIR/" "$GITHUB_DIR/"
ok "arquivos sincronizados"

# ---------------------------------------------------------------------------
# 2. Commit
# ---------------------------------------------------------------------------
step "Commitando"

if [[ -z "$(git -C "$GITHUB_DIR" status --porcelain)" ]]; then
  warn "Nenhuma alteração para commitar."
  CHANGED=false
else
  CHANGED=true
  if [[ -z "$COMMIT_MSG" ]]; then
    COMMIT_MSG="chore: sincroniza projeto ($(date -u +%Y-%m-%dT%H:%M:%SZ))"
    info "Mensagem automática: $COMMIT_MSG"
  fi
  git -C "$GITHUB_DIR" status --short | sed 's/^/      /'
  run git -C "$GITHUB_DIR" add -A
  run git -C "$GITHUB_DIR" commit -m "$COMMIT_MSG"
  ok "commit criado"
fi

# ---------------------------------------------------------------------------
# 3. Push
# ---------------------------------------------------------------------------
step "Enviando para origin/$BRANCH"

if [[ "$CHANGED" == false ]]; then
  warn "Nada a enviar."
else
  run git -C "$GITHUB_DIR" push origin "$BRANCH"
  ok "push concluído"
fi

# ---------------------------------------------------------------------------
# 4. Deploy remoto (opcional)
# ---------------------------------------------------------------------------
if [[ "$DO_DEPLOY" == false ]]; then
  printf '\n%sPronto.%s Push feito. Para publicar em produção:\n' "$c_grn" "$c_reset"
  printf '    %s %s --deploy\n\n' "${BASH_SOURCE[0]}" "\"$COMMIT_MSG\""
  exit 0
fi

step "Deploy em produção ($SSH_HOST)"

[[ -f "$SSH_KEY" ]] || die "Chave SSH não encontrada: $SSH_KEY"

SSH_OPTS=(-i "$SSH_KEY" -o BatchMode=yes -o ConnectTimeout=15 -o StrictHostKeyChecking=accept-new)

ssh_run() {
  # Executa um comando remoto; imprime a saída e propaga o código de retorno.
  if [[ "$DRY_RUN" == true ]]; then
    printf '    %s[dry-run]%s ssh %s %s\n' "$c_ylw" "$c_reset" "$SSH_HOST" "$1"
    return 0
  fi
  ssh "${SSH_OPTS[@]}" "$SSH_HOST" "$1"
}

info "Conferindo conectividade..."
ssh_run 'echo ok' >/dev/null || die "Não foi possível conectar em $SSH_HOST"
ok "SSH OK"

info "Atualizando clone em $REMOTE_CLONE..."
ssh_run "set -e; cd '$REMOTE_CLONE'; git fetch origin '$BRANCH' --quiet; git reset --hard 'origin/$BRANCH' --quiet; git log --oneline -1"
ok "clone atualizado"

info "Executando deploy.sh (backup + build + lint + test + restart)..."
if [[ "$DRY_RUN" == true ]]; then
  printf '    %s[dry-run]%s ssh %s "cd %s && sudo ./deploy/deploy.sh"\n' \
    "$c_ylw" "$c_reset" "$SSH_HOST" "$REMOTE_CLONE"
else
  if ! ssh "${SSH_OPTS[@]}" "$SSH_HOST" "cd '$REMOTE_CLONE' && sudo ./deploy/deploy.sh"; then
    die "deploy.sh falhou. Verifique o log acima. Rollback: sudo ./deploy/rollback.sh"
  fi
fi
ok "deploy concluído"

# ---------------------------------------------------------------------------
# 5. Verificação pós-deploy
# ---------------------------------------------------------------------------
step "Verificando produção"

if [[ "$DRY_RUN" == true ]]; then
  printf '    %s[dry-run]%s verificação de health e site público\n' "$c_ylw" "$c_reset"
  exit 0
fi

info "Release ativa:"
ssh "${SSH_OPTS[@]}" "$SSH_HOST" "readlink -f /opt/retrospectivapp/current" | sed 's/^/      /'

info "Health interno:"
health="$(ssh "${SSH_OPTS[@]}" "$SSH_HOST" 'curl -fsS --max-time 5 http://127.0.0.1:3000/api/health' || true)"
[[ -n "$health" ]] || die "Health interno não respondeu."
printf '      %s\n' "$health"

info "Health público ($PUBLIC_URL):"
code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "$PUBLIC_URL/api/health" || echo 000)"
printf '      HTTP %s\n' "$code"
[[ "$code" == "200" ]] || die "Endpoint público retornou HTTP $code (esperado 200)."

printf '\n%s%sDeploy concluído com sucesso.%s\n' "$c_bold" "$c_grn" "$c_reset"
printf '    Release: %s\n' "$(ssh "${SSH_OPTS[@]}" "$SSH_HOST" 'readlink -f /opt/retrospectivapp/current')"
printf '    Site:    %s\n\n' "$PUBLIC_URL"