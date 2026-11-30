"""Charge le corpus de ia/data/ dans PostgreSQL (table knowledge_chunks, pgvector).

- catalogue_aromes.jsonl : une fiche produit = un passage ;
- fichiers .md : un passage par section « ## », redécoupé si trop long.

Relançable sans doublons (upsert sur l'identifiant). Usage : npm run ia:ingest
"""

from __future__ import annotations

import json
import re
from pathlib import Path

from psycopg.types.json import Jsonb

import config
import flavors
import rag

MARKDOWN_DOCS = {
    "guides_application.md": "guide",
    "reglementation.md": "reglementation",
    "commande_echantillons.md": "commande",
}


def load_fiches() -> list[dict]:
    chunks = []
    path = config.DATA_DIR / "catalogue_aromes.jsonl"
    for line in path.read_text(encoding="utf-8").splitlines():
        fiche = json.loads(line)
        metadata = {k: v for k, v in fiche.items() if k not in ("texte", "id", "type")}
        chunks.append({
            "id": f"fiche:{fiche['ref_code']}",
            "doc_type": "fiche_produit",
            "source": path.name,
            "section": fiche["nom"],
            "ref_code": fiche["ref_code"],
            "content": fiche["texte"],
            "metadata": metadata,
        })
    return chunks


def split_paragraphs(text: str) -> list[str]:
    parts: list[str] = []
    current = ""
    for paragraph in re.split(r"\n\s*\n", text):
        if current and len(current) + len(paragraph) > config.CHUNK_SIZE:
            parts.append(current.strip())
            current = ""
        current += paragraph + "\n\n"
    if current.strip():
        parts.append(current.strip())
    return parts


def load_markdown(filename: str, doc_type: str) -> list[dict]:
    text = (config.DATA_DIR / filename).read_text(encoding="utf-8")
    title = text.splitlines()[0].lstrip("# ").strip()
    chunks = []
    for index, block in enumerate(re.split(r"^## ", text, flags=re.MULTILINE)[1:]):
        section, _, body = block.partition("\n")
        for part_index, part in enumerate(split_paragraphs(body.strip())):
            chunks.append({
                "id": f"{filename}#{index:02d}-{part_index}",
                "doc_type": doc_type,
                "source": filename,
                "section": section.strip(),
                "ref_code": None,
                "content": part,
                "metadata": {"document": title},
            })
    return chunks


def main() -> None:
    chunks = load_fiches()
    for filename, doc_type in MARKDOWN_DOCS.items():
        chunks += load_markdown(filename, doc_type)
    print(f"{len(chunks)} passages à indexer avec '{config.EMBED_MODEL}'…")

    # Le titre de section aide la recherche : on l'ajoute au texte vectorisé
    vectors = []
    for start in range(0, len(chunks), 16):
        batch = chunks[start:start + 16]
        vectors += rag.embed_documents([f"{c['section']}\n{c['content']}" for c in batch])

    with rag.connect() as conn:
        rag.ensure_schema(conn)
        ids = [c["id"] for c in chunks]
        conn.execute("DELETE FROM knowledge_chunks WHERE NOT (id = ANY(%s))", [ids])
        with conn.cursor() as cur:
            cur.executemany(
                """
                INSERT INTO knowledge_chunks
                  (id, doc_type, source, section, ref_code, content, metadata, embedding, embed_model)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s::vector, %s)
                ON CONFLICT (id) DO UPDATE SET
                  doc_type = EXCLUDED.doc_type, source = EXCLUDED.source,
                  section = EXCLUDED.section, ref_code = EXCLUDED.ref_code,
                  content = EXCLUDED.content, metadata = EXCLUDED.metadata,
                  embedding = EXCLUDED.embedding, embed_model = EXCLUDED.embed_model,
                  updated_at = now()
                """,
                [
                    (c["id"], c["doc_type"], c["source"], c["section"], c["ref_code"],
                     c["content"], Jsonb(c["metadata"]), rag.to_vector(v), config.EMBED_MODEL)
                    for c, v in zip(chunks, vectors)
                ],
            )
        # Catalogue utilisé par les échantillons et les commandes (routes Express)
        fiches = [(c, v) for c, v in zip(chunks, vectors) if c["doc_type"] == "fiche_produit"]
        with conn.cursor() as cur:
            cur.executemany(
                """
                INSERT INTO catalog_items
                  (ref_code, name, category, application_type, sensory_notes, is_natural, embedding)
                VALUES (%s, %s, %s, %s, %s, %s, %s::vector)
                ON CONFLICT (ref_code) DO UPDATE SET
                  name = EXCLUDED.name, category = EXCLUDED.category,
                  application_type = EXCLUDED.application_type,
                  sensory_notes = EXCLUDED.sensory_notes, is_natural = EXCLUDED.is_natural,
                  embedding = EXCLUDED.embedding
                """,
                [
                    (c["ref_code"], c["section"], c["metadata"]["famille"],
                     c["metadata"].get("format_application", "Parfumerie fonctionnelle"),
                     c["metadata"].get("profil_sensoriel") or c["metadata"].get("profil_olfactif"),
                     bool(c["metadata"].get("naturel")), rag.to_vector(v))
                    for c, v in fiches
                ],
            )
        # Parcours client : tables (idempotent) et catalogue d'arômes de l'écran de demande
        schema = Path(__file__).resolve().parents[1] / "db" / "init" / "003-commandes.sql"
        conn.execute(schema.read_text(encoding="utf-8"))
        rows = [r for r in (flavors.flavor_row(c["metadata"] | {"nom": c["section"]}) for c, _ in fiches) if r]
        with conn.cursor() as cur:
            cur.executemany(
                """
                INSERT INTO flavors (code, name, family, notes, is_natural, formats, applications,
                                     strengths, packagings, description, source)
                VALUES (%(code)s, %(name)s, %(family)s, %(notes)s, %(is_natural)s, %(formats)s,
                        %(applications)s, %(strengths)s, %(packagings)s, %(description)s, %(source)s)
                ON CONFLICT (code) DO UPDATE SET
                  name = EXCLUDED.name, family = EXCLUDED.family, notes = EXCLUDED.notes,
                  is_natural = EXCLUDED.is_natural, formats = EXCLUDED.formats,
                  applications = EXCLUDED.applications, strengths = EXCLUDED.strengths,
                  packagings = EXCLUDED.packagings, description = EXCLUDED.description,
                  source = EXCLUDED.source
                """,
                rows,
            )
        print(f"Catalogue du parcours client : {len(rows)} arômes")
        counts = conn.execute(
            "SELECT doc_type, count(*) AS n FROM knowledge_chunks GROUP BY doc_type ORDER BY doc_type"
        ).fetchall()
    print("OK :", ", ".join(f"{r['doc_type']} = {r['n']}" for r in counts))


if __name__ == "__main__":
    main()
