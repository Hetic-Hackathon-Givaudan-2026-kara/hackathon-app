#!/usr/bin/env bash
set -uo pipefail
[ $# -ge 1 ] || { echo "Usage: $0 <URL>" >&2; exit 2; }
BASE_URL="${1%/}"
TMP="$(mktemp)"; trap 'rm -f "$TMP"' EXIT

check() {
  local label="$1" path="$2" expected="${3:-}" meta code time
  meta="$(curl -sS --max-time 90 -o "$TMP" -w '%{http_code} %{time_total}' "${BASE_URL}${path}")" || {
    echo "KO  ${label} (${path}) : connexion impossible" >&2; exit 1; }
  code="${meta%% *}"; time="${meta#* }"
  if [ "$code" != "200" ]; then
    echo "KO  ${label} (${path}) -> HTTP ${code} (${time}s)" >&2; exit 1
  fi
  if [ -n "$expected" ] && ! grep -qiE "$expected" "$TMP"; then
    echo "KO  ${label} (${path}) : contenu inattendu" >&2; exit 1
  fi
  echo "OK  ${label} (${path}) -> HTTP ${code} (${time}s)"
}

check "Health" "/api/health" '"status"[[:space:]]*:[[:space:]]*"ok"'
check "Accueil" "/" '<html|<!doctype html'
ASSET="$(grep -oE "/assets/[^\"' >]+" "$TMP" | head -n 1)"
[ -n "$ASSET" ] || { echo "KO  aucun asset /assets/ dans la page d'accueil" >&2; exit 1; }
check "Asset" "$ASSET"
check "Bootstrap" "/api/nota/bootstrap"
echo "Smoke test OK"
