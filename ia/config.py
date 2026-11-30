"""Réglages du service IA, lus dans l'environnement (fichier ia/.env)."""

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent

# Charge ia/.env sans écraser les variables déjà définies
_env_file = BASE_DIR / ".env"
if _env_file.exists():
    for _line in _env_file.read_text(encoding="utf-8").splitlines():
        _key, _sep, _value = _line.partition("=")
        if _sep and not _line.lstrip().startswith("#"):
            os.environ.setdefault(_key.strip(), _value.strip())
DATA_DIR = Path(os.getenv("DATA_DIR", BASE_DIR / "data"))

# Clé partagée avec l'API Express (DATA_AI_KEY dans api/.env)
API_KEY = os.environ.get("API_KEY", "")

DATABASE_URL = os.environ.get("DATABASE_URL", "postgresql://app:app@db:5432/app")

# Ollama tourne sur la machine hôte ; le Dev Container l'atteint via host.docker.internal
OLLAMA_URL = os.environ.get(
    "OLLAMA_URL", os.environ.get("OLLAMA_BASE_URL", "http://localhost:11434")
)
LLM_MODEL = os.environ.get("LLM_MODEL", "qwen2.5:3b")
EMBED_MODEL = os.environ.get("EMBED_MODEL", "nomic-embed-text")
EMBED_DIMENSIONS = 768

# Découpage et recherche
CHUNK_SIZE = int(os.environ.get("CHUNK_SIZE", "1200"))  # en caractères
TOP_K = int(os.environ.get("TOP_K", "4"))
LLM_TIMEOUT = float(os.environ.get("LLM_TIMEOUT", "90"))
