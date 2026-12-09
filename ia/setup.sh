#!/usr/bin/env bash
# Prépare le service IA : environnement Python, ia/.env et clé partagée avec api/.env
set -euo pipefail
cd "$(dirname "$0")"

[ -x .venv/bin/python ] || python3 -m venv .venv
.venv/bin/pip install --quiet --disable-pip-version-check -r requirements.txt

if [ ! -f .env ]; then
  key=$(python3 -c 'import secrets; print(secrets.token_hex(16))')
  sed "s/changez-moi/$key/" .env.example > .env
fi
key=$(grep '^API_KEY=' .env | cut -d= -f2)

api_env=../api/.env
[ -f "$api_env" ] || cp ../api/.env.example "$api_env"
grep -q '^DATA_AI_URL=' "$api_env" || printf '\nDATA_AI_URL=http://localhost:8000\n' >> "$api_env"
if grep -q '^DATA_AI_KEY=' "$api_env"; then
  sed -i "s|^DATA_AI_KEY=.*|DATA_AI_KEY=$key|" "$api_env"
else
  printf 'DATA_AI_KEY=%s\n' "$key" >> "$api_env"
fi
echo "Service IA prêt. Étape suivante : npm run ia:ingest"
