#!/usr/bin/env bash
# =============================================================================
# OPENLMS — Script de Despliegue Automatizado sin Downtime (Hostinger VPS)
# Uso:
#   chmod +x deploy/deploy-vps.sh
#   ./deploy/deploy-vps.sh
#
# Variables opcionales:
#   REPO_DIR=/opt/openlms            (por defecto: raíz del repositorio actual)
#   WEB_ROOT=/var/www/openlms/dist   (por defecto: /var/www/openlms/dist)
#   GIT_BRANCH=main                  (por defecto: main)
# =============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="${REPO_DIR:-$(cd "$SCRIPT_DIR/.." && pwd)}"
WEB_ROOT="${WEB_ROOT:-/var/www/openlms/dist}"
GIT_BRANCH="${GIT_BRANCH:-main}"

echo "==> [1/5] Actualizando repositorio en $REPO_DIR (rama $GIT_BRANCH)..."
cd "$REPO_DIR"
git fetch origin "$GIT_BRANCH"
git pull --ff-only origin "$GIT_BRANCH"

if [[ ! -f ".env" ]]; then
  echo "ERROR: No existe el archivo .env en $REPO_DIR."
  echo "Copia .env.production.example a .env y completa VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY."
  exit 1
fi

echo "==> [2/5] Instalando dependencias limpias (npm ci)..."
npm ci --no-audit --no-fund

echo "==> [3/5] Compilando paquete de producción y PWA (npm run build)..."
npm run build

echo "==> [4/5] Sincronizando dist/ hacia $WEB_ROOT..."
sudo mkdir -p "$WEB_ROOT"
if command -v rsync >/dev/null 2>&1; then
  sudo rsync -a --delete "$REPO_DIR/dist/" "$WEB_ROOT/"
else
  sudo rm -rf "${WEB_ROOT:?}/"*
  sudo cp -a "$REPO_DIR/dist/." "$WEB_ROOT/"
fi
sudo chown -R www-data:www-data "$(dirname "$WEB_ROOT")"

echo "==> [5/5] Validando configuración de Nginx y recargando sin downtime..."
sudo nginx -t
sudo systemctl reload nginx

echo "Despliegue completado exitosamente en $WEB_ROOT."
