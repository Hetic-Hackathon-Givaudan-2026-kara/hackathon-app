"""Évalue le RAG sur ia/data/evaluation.jsonl.

- Recherche : la bonne source est-elle dans les passages retrouvés ? (sans LLM, rapide)
- Réponses (--answers) : part des éléments attendus présents dans la réponse du LLM.

Usage :
    npm run ia:eval                 # recherche seulement
    npm run ia:eval -- --answers    # recherche + réponses du LLM (plus long)
"""

from __future__ import annotations

import argparse
import json
import time
import unicodedata

import config
import main
import rag


def norm(text: str) -> str:
    return unicodedata.normalize("NFD", text).encode("ascii", "ignore").decode().lower()


def matches(row: dict, expected: str) -> bool:
    if "#" in expected:
        source, section = expected.split("#", 1)
        return row["source"] == source and norm(row["section"]) == norm(section)
    return row["ref_code"] == expected


def main_eval() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--answers", action="store_true", help="appelle aussi le LLM")
    parser.add_argument("--top-k", type=int, default=config.TOP_K)
    args = parser.parse_args()

    cases = [json.loads(line) for line in (config.DATA_DIR / "evaluation.jsonl").read_text(encoding="utf-8").splitlines()]
    hits = scored = 0
    coverage_total = 0.0
    with rag.connect() as conn:
        for case in cases:
            rows = rag.search(conn, case["question"], args.top_k)
            expected = case["sources_attendues"]
            hit = any(matches(r, e) for r in rows for e in expected) if expected else None
            if hit is not None:
                scored += 1
                hits += int(hit)
            line = f"{case['id']} {'✔' if hit else '✘' if hit is False else '–'} recherche"

            if args.answers:
                start = time.time()
                answer = main.answer(main.Question(question=case["question"], top_k=args.top_k)).answer
                elements = [e for e in case["elements_attendus"] if " ou " not in e]
                found = [e for e in elements if norm(e) in norm(answer)]
                coverage = len(found) / len(elements) if elements else 1.0
                coverage_total += coverage
                line += f" | réponse {coverage:.0%} ({time.time() - start:.1f} s)"
            print(f"{line} | {case['question']}")
            if args.answers:
                print(f"     → {answer[:220]}")

    print(f"\nRecherche : {hits}/{scored} questions avec la bonne source dans le top {args.top_k} "
          f"({hits / scored:.0%})")
    if args.answers:
        print(f"Réponses : {coverage_total / len(cases):.0%} des éléments attendus retrouvés "
              f"(modèle {config.LLM_MODEL}, contrôle par mots-clés : à compléter par une lecture humaine)")


if __name__ == "__main__":
    main_eval()
