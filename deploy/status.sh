#!/usr/bin/env bash
set -Eeuo pipefail

APP_ROOT="${APP_ROOT:-/opt/retrospectivapp}"

systemctl status retrospectivapp --no-pager
printf '\nRelease ativa: '
readlink -f "$APP_ROOT/current" 2>/dev/null || echo "nenhuma"
printf '\nPostgreSQL: '
systemctl is-active postgresql 2>/dev/null || echo "inativo/ausente"
pg_isready -h 127.0.0.1 -p 5432 2>/dev/null || true
printf '\nHealth: '
curl -fsS "http://127.0.0.1:3000/api/health" || true
printf '\n'
