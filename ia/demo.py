"""Rejoue et vérifie les cas de démonstration du parcours client, via l'API Express (comme l'écran).

À lancer avec `npm run dev` démarré dans un autre terminal :
    npm run demo:check

Chaque cas : la demande libre, les réponses aux questions de l'écran, puis les propositions.
N'écrit rien en base (lecture de la demande et recherche seulement).
Code de sortie 1 si un contrôle échoue : à lancer avant chaque présentation.
"""

from __future__ import annotations

import json
import os
import sys
import time
import urllib.error
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass, field

API = os.environ.get("DEMO_API", "http://localhost:3000/api")

Check = tuple[str, Callable[[dict, dict], bool]]  # (analyse finale, recherche)


@dataclass
class Case:
    title: str
    proves: str
    text: str
    answers: dict[str, str | None] = field(default_factory=dict)  # clé de question → réponse (None = ignorer)
    checks: list[Check] = field(default_factory=list)


def codes(search: dict) -> list[str]:
    return [r["flavor"]["code"] for r in search["references"]]


def best(search: dict) -> str | None:
    return next((r["flavor"]["code"] for r in search["references"] if r["best"]), None)


def all_flavors(search: dict, predicate: Callable[[dict], bool]) -> bool:
    return bool(search["references"]) and all(predicate(r["flavor"]) for r in search["references"])


CASES = [
    Case(
        title="Cas 1 — Boisson protéinée « gourmande »",
        proves="Le client n'emploie aucun mot du catalogue : l'assistant comprend le format et l'application, "
               "ne devine pas la famille (il la demande), puis propose des vanilles naturelles en poudre.",
        text="Je lance une boisson protéinée en poudre, je veux un goût gourmand qui masque le goût des protéines",
        answers={"family": "vanille", "natural": "oui"},
        checks=[
            ("format compris : poudre", lambda a, s: a["criteria"].get("format") == "poudre"),
            ("application comprise : boisson protéinée", lambda a, s: a["criteria"].get("application") == "boisson protéinée"),
            ("« gourmand » n'est pas transformé en famille par le modèle", lambda a, s: a["history"][0].get("family") is None),
            ("meilleure correspondance : Vanille Bourbon", lambda a, s: best(s) == "aroma-spice-031"),
            ("uniquement des vanilles naturelles", lambda a, s: all_flavors(s, lambda f: f["family"] == "vanille" and f["is_natural"])),
            ("raison tirée de la fiche : masque les protéines",
             lambda a, s: any("Masque efficacement" in x for x in s["references"][0]["reasons"])),
        ],
    ),
    Case(
        title="Cas 2 — Thé glacé stérilisé UHT",
        proves="Tout est compris dès la première phrase (famille, format, application) ; les 3 pêches proposées "
               "sont liquides et stables à la chaleur.",
        text="Je cherche un arôme pêche pour un thé glacé en bouteille, stérilisé UHT",
        answers={"natural": None},
        checks=[
            ("famille comprise : fruits à noyau", lambda a, s: a["criteria"].get("family") == "fruits à noyau"),
            ("format compris : prêt à boire", lambda a, s: a["criteria"].get("format") == "liquide"),
            ("application comprise : thé glacé", lambda a, s: a["criteria"].get("application") == "thé glacé"),
            ("3 propositions, toutes pêches / nectarine", lambda a, s: len(codes(s)) == 3
             and set(codes(s)) <= {"aroma-fruit-011", "aroma-fruit-064", "aroma-fruit-065"}),
            ("raisons : stables à la chaleur",
             lambda a, s: all(any("stable" in x.lower() for x in r["reasons"]) for r in s["references"])),
        ],
    ),
    Case(
        title="Cas 3 — « Fruits des bois », sans aucun mot du catalogue",
        proves="Qwen comprend une formulation libre (« fruits des bois » → fruits rouges), confirmée par la "
               "recherche vectorielle ; le féminin « prête à boire » est reconnu.",
        text="Une note de fruits des bois pour ma boisson lactée prête à boire",
        answers={"natural": None},
        checks=[
            ("famille comprise par le modèle : fruits rouges", lambda a, s: a["criteria"].get("family") == "fruits rouges"),
            ("format compris : prêt à boire", lambda a, s: a["criteria"].get("format") == "liquide"),
            ("3 propositions fruits rouges liquides",
             lambda a, s: len(codes(s)) == 3 and all_flavors(s, lambda f: f["family"] == "fruits rouges" and "liquide" in f["formats"])),
        ],
    ),
    Case(
        title="Cas 4 — Création sur mesure",
        proves="Une demande hors catalogue (mélange de goûts) n'est pas forcée : relais vers un expert.",
        text="Une création sur mesure cassis-basilic pour un soda",
        checks=[
            ("création détectée", lambda a, s: a["criteria"].get("custom") is True),
            ("aucune question inutile", lambda a, s: a["question"] is None),
            ("aucune référence proposée, relais expert", lambda a, s: s["expert"] is True and not s["references"]),
        ],
    ),
]


def post(path: str, body: dict) -> dict:
    request = urllib.request.Request(f"{API}{path}", json.dumps(body).encode(), {"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            return json.load(response)
    except urllib.error.HTTPError as exc:
        sys.exit(f"Erreur {exc.code} sur {path} : {exc.read().decode()}")
    except urllib.error.URLError as exc:
        sys.exit(f"API injoignable ({API}) : lancez d'abord `npm run dev`. ({exc.reason})")


def run(case: Case) -> tuple[int, int]:
    print(f"\n{'═' * 78}\n{case.title}\n  Prouve : {case.proves}\n\n  👤 « {case.text} »")
    start = time.time()
    analysis = post("/assistant/analyze", {"text": case.text})
    history = [dict(analysis["criteria"])]
    while analysis["question"] and analysis["question"]["key"] in case.answers:
        key = analysis["question"]["key"]
        value = case.answers[key]
        print(f"  ❓ {analysis['question']['label']} → {value or 'ignorée'}")
        analysis = post("/assistant/analyze", {"criteria": analysis["criteria"], "answer": {"key": key, "value": value}})
    analysis["history"] = history
    search = post("/catalog/search", {"query": case.text, "criteria": analysis["criteria"]})
    understood = {k: v for k, v in analysis["criteria"].items() if v not in (None, [], False)}
    print(f"  🧠 compris : {understood} ({time.time() - start:.1f} s)")
    for r in search["references"]:
        print(f"     {'★' if r['best'] else '•'} {r['flavor']['name']} ({r['flavor']['code']}) — {', '.join(r['reasons'][:3])}")
    if search["expert"]:
        print("     → relais vers un expert")
    passed = 0
    for label, check in case.checks:
        ok = bool(check(analysis, search))
        passed += ok
        print(f"     {'✔' if ok else '✘'} {label}")
    return passed, len(case.checks)


def main() -> None:
    passed = total = 0
    for case in CASES:
        p, t = run(case)
        passed += p
        total += t
    print(f"\n{'═' * 78}\nRésultat : {passed}/{total} contrôles validés")
    sys.exit(0 if passed == total else 1)


if __name__ == "__main__":
    main()
