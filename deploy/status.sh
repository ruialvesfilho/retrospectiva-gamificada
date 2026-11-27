#!/usr/bin/env bash
set -Eeuo pipefail

APP_ROOT="${APP_ROOT:-/opt/retrospectivapp}"

systemctl status retrospectivapp --no-pager
printf '\nRelease ativa: '
readlink -f "$APP_ROOT/current" 2>/dev/null || echo "nenhuma"
printf '\nHealth: '
curl -fsS "http://127.0.0.1:3000/api/health" || true
printf '\n'
