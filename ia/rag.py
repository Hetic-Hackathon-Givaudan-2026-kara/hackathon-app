"""Briques communes : PostgreSQL/pgvector, embeddings et LLM via Ollama."""

from __future__ import annotations

import json
from typing import Any

import httpx
import psycopg
from psycopg.rows import dict_row

import config

SCHEMA_SQL = f"""
CREATE EXTENSION IF NOT EXISTS vector;
CREATE TABLE IF NOT EXISTS knowledge_chunks (
  id TEXT PRIMARY KEY,
  doc_type TEXT NOT NULL,          -- fiche_produit | guide | reglementation | commande
  source TEXT NOT NULL,            -- fichier d'origine
  section TEXT NOT NULL,           -- titre de section ou nom du produit
  ref_code TEXT,                   -- renseigné pour les fiches produits
  content TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{{}}'::jsonb,
  embedding vector({config.EMBED_DIMENSIONS}) NOT NULL,
  embed_model TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS catalog_items (
  id SERIAL PRIMARY KEY,
  ref_code VARCHAR(50) UNIQUE NOT NULL,
  name VARCHAR(255) NOT NULL,
  category VARCHAR(50) NOT NULL,
  application_type VARCHAR(100) NOT NULL,
  sensory_notes TEXT NOT NULL,
  is_natural BOOLEAN DEFAULT true,
  embedding vector({config.EMBED_DIMENSIONS}),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
"""


def connect() -> psycopg.Connection:
    return psycopg.connect(config.DATABASE_URL, row_factory=dict_row, autocommit=True)


def ensure_schema(conn: psycopg.Connection) -> None:
    conn.execute(SCHEMA_SQL)


def to_vector(values: list[float]) -> str:
    return "[" + ",".join(f"{v:.7f}" for v in values) + "]"


# --- Ollama -------------------------------------------------------------------------


def _ollama(path: str, payload: dict[str, Any], timeout: float) -> dict[str, Any]:
    if path == "/api/chat" and config.LLM_MODEL.startswith("qwen3"):
        payload = {**payload, "think": False}  # qwen3 : pas de raisonnement affiché, plus rapide
    response = httpx.post(f"{config.OLLAMA_URL}{path}", json=payload, timeout=timeout)
    response.raise_for_status()
    return response.json()


def embed(texts: list[str], prefix: str) -> list[list[float]]:
    """nomic-embed-text distingue documents et requêtes par un préfixe."""
    if "nomic" not in config.EMBED_MODEL:
        prefix = ""
    data = _ollama(
        "/api/embed",
        {"model": config.EMBED_MODEL, "input": [prefix + t for t in texts]},
        timeout=120,
    )
    return data["embeddings"]


def embed_documents(texts: list[str]) -> list[list[float]]:
    return embed(texts, "search_document: ")


def embed_query(text: str) -> list[float]:
    return embed([text], "search_query: ")[0]


def chat(messages: list[dict[str, str]], temperature: float = 0.2) -> str:
    data = _ollama(
        "/api/chat",
        {
            "model": config.LLM_MODEL,
            "messages": messages,
            "stream": False,
            "options": {"temperature": temperature},
        },
        timeout=config.LLM_TIMEOUT,
    )
    return data["message"]["content"].strip()


class ModelError(RuntimeError):
    """Ollama injoignable ou réponse inexploitable : l'appelant doit le signaler, pas le masquer."""


def chat_json_strict(messages: list[dict[str, str]], schema: dict[str, Any]) -> dict[str, Any]:
    """Réponse JSON contrainte par un schéma ; lève ModelError si le modèle n'y arrive pas."""
    try:
        data = _ollama(
            "/api/chat",
            {
                "model": config.LLM_MODEL,
                "messages": messages,
                "stream": False,
                "format": schema,
                "options": {"temperature": 0},
            },
            timeout=config.LLM_TIMEOUT,
        )
        parsed = json.loads(data["message"]["content"])
    except httpx.HTTPError as error:
        raise ModelError(f"Ollama injoignable ou en erreur : {error}") from error
    except (json.JSONDecodeError, KeyError) as error:
        raise ModelError("Réponse du modèle illisible") from error
    if not isinstance(parsed, dict):
        raise ModelError("Réponse du modèle hors schéma")
    return parsed


def chat_json(messages: list[dict[str, str]], schema: dict[str, Any]) -> dict[str, Any] | None:
    """Réponse JSON contrainte par un schéma ; None si le modèle n'y arrive pas."""
    try:
        return chat_json_strict(messages, schema)
    except ModelError:
        return None


# --- Recherche ----------------------------------------------------------------------


def search(
    conn: psycopg.Connection,
    query: str,
    top_k: int,
    doc_types: list[str] | None = None,
    where: str = "",
    params: list[Any] | None = None,
) -> list[dict[str, Any]]:
    """Passages les plus proches de la requête (similarité cosinus, 1 = identique)."""
    vector = to_vector(embed_query(query))
    clauses = ["embed_model = %s"]
    args: list[Any] = [config.EMBED_MODEL]
    if doc_types:
        clauses.append("doc_type = ANY(%s)")
        args.append(doc_types)
    if where:
        clauses.append(where)
        args.extend(params or [])
    sql = f"""
        SELECT id, doc_type, source, section, ref_code, content, metadata,
               1 - (embedding <=> %s::vector) AS score
          FROM knowledge_chunks
         WHERE {' AND '.join(clauses)}
         ORDER BY embedding <=> %s::vector
         LIMIT %s
    """
    rows = conn.execute(sql, [vector, *args, vector, top_k]).fetchall()
    for row in rows:
        row["score"] = round(float(row["score"]), 4)
    return rows
