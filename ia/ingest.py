"""Charge le corpus de ia/data/ dans PostgreSQL (table knowledge_chunks, pgvector).

- catalogue_aromes.jsonl : une fiche produit = un passage ;
- fichiers .md : un passage par section « ## », redécoupé si trop long.

Relançable sans doublons (upsert sur l'identifiant). Usage : npm run ia:ingest
"""

from __future__ import annotations

import json
import re

from psycopg.types.json import Jsonb

import config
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
        counts = conn.execute(
            "SELECT doc_type, count(*) AS n FROM knowledge_chunks GROUP BY doc_type ORDER BY doc_type"
        ).fetchall()
    print("OK :", ", ".join(f"{r['doc_type']} = {r['n']}" for r in counts))


if __name__ == "__main__":
    main()
