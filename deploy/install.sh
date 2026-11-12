#!/usr/bin/env bash
# Installe (ou met à jour) la démo SmartOrder sur une VM Ubuntu 22.04 / 24.04.
#
#   curl -fsSL https://raw.githubusercontent.com/Hetic-Hackathon-Givaudan-2026-kara/hackathon-app/<branche>/deploy/install.sh \
#     | sudo bash -s -- <branche>
#
# Relancer la même commande met à jour la démo avec le dernier code de la branche.
set -euo pipefail

BRANCH="${1:-develop}"
REPO="https://github.com/Hetic-Hackathon-Givaudan-2026-kara/hackathon-app.git"
DIR=/opt/smartorder

if ! command -v docker >/dev/null; then
  echo "→ Installation de Docker"
  curl -fsSL https://get.docker.com | sh
fi
command -v git >/dev/null || (apt-get update -qq && apt-get install -y -qq git)

if [ -d "$DIR/.git" ]; then
  echo "→ Mise à jour du code ($BRANCH)"
  git -C "$DIR" fetch --quiet origin "$BRANCH"
  git -C "$DIR" checkout --quiet "$BRANCH"
  git -C "$DIR" reset --quiet --hard "origin/$BRANCH"
else
  echo "→ Récupération du code ($BRANCH)"
  git clone --quiet --branch "$BRANCH" "$REPO" "$DIR"
fi
cd "$DIR"

if [ ! -f deploy/.env ]; then
  ip=$(curl -fsS https://api.ipify.org)
  # Sans nom de domaine : sslip.io fait pointer <ip-avec-tirets>.sslip.io vers cette IP
  host="${PUBLIC_HOST:-${ip//./-}.sslip.io}"
  cat > deploy/.env <<EOF
PUBLIC_HOST=$host
POSTGRES_PASSWORD=$(openssl rand -hex 16)
IA_API_KEY=$(openssl rand -hex 16)
LLM_MODEL=${LLM_MODEL:-qwen2.5:3b}
EOF
  chmod 600 deploy/.env
fi

echo "→ Construction et démarrage (le premier lancement télécharge ~2,5 Go de modèles)"
docker compose -f deploy/compose.yaml --env-file deploy/.env up -d --build

host=$(grep '^PUBLIC_HOST=' deploy/.env | cut -d= -f2)
echo
echo "Démo en cours de démarrage : https://$host"
echo "Suivre le démarrage : docker compose -f $DIR/deploy/compose.yaml logs -f ia"
