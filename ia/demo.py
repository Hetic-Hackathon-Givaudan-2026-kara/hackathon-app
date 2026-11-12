"""Rejoue et vérifie les 3 cas de démonstration, via l'API Express (comme le navigateur).

À lancer avec `npm run dev` démarré dans un autre terminal :
    npm run demo:check

Chaque étape affiche ce que verra le jury, puis les contrôles attendus (✔ / ✘).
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

Check = tuple[str, Callable[[dict, dict], bool]]


@dataclass
class Turn:
    message: str
    checks: list[Check] = field(default_factory=list)


@dataclass
class Scenario:
    title: str
    persona: str
    proves: str
    turns: list[Turn]


def ids(match: dict) -> list[str]:
    return [r["id"] for r in match.get("recommendations", [])]


def first(match: dict) -> str | None:
    return next(iter(ids(match)), None)


SCENARIOS = [
    Scenario(
        title="Cas 1 — Boisson protéinée en poudre",
        persona="Julien, acheteur d'une PME boissons, ne connaît pas le catalogue",
        proves="Comprend un besoin exprimé avec ses mots, pose les bonnes questions, applique les contraintes "
               "(allergène, naturel) et explique ce qu'il écarte.",
        turns=[
            Turn("Je lance une boisson protéinée en poudre, je veux un goût gourmand qui masque le goût des protéines", [
                ("application comprise : poudre", lambda b, m: "poudre" in (b["application"] or "").lower()),
                ("profil compris : gourmand", lambda b, m: "gourmand" in (b["profil_olfactif"] or "").lower()),
                ("pistes gourmandes en tête (chocolat, vanille ou caramel)",
                 lambda b, m: first(m) in {"aroma-dessert-037", "aroma-spice-031", "aroma-dessert-036"}),
                ("Caramel beurre salé proposé au départ", lambda b, m: "aroma-dessert-036" in ids(m)),
                ("que des arômes (pas de fragrance)", lambda b, m: all(i.startswith("aroma-") for i in ids(m))),
                ("demande ensuite le volume", lambda b, m: "volume" in m["assistantMessage"].lower()),
            ]),
            Turn("800 kg", [("volume enregistré : 800 kg", lambda b, m: b["volume"] == "800 kg")]),
            Turn("environ 30 €/kg", [("prix cible enregistré", lambda b, m: "30" in (b["prix_cible"] or ""))]),
            Turn("pas de lait", [
                ("allergène compris : sans lait", lambda b, m: "lait" in (b["allergenes"] or "").lower()),
                ("Caramel beurre salé retiré des propositions", lambda b, m: "aroma-dessert-036" not in ids(m)),
                ("retrait expliqué : contient du lait",
                 lambda b, m: "Caramel beurre salé (contient : lait)" in m["assistantMessage"]),
            ]),
            Turn("naturel obligatoire", [
                ("contrainte enregistrée : naturel", lambda b, m: "naturel" in (b["contraintes"] or "")),
                ("uniquement des arômes naturels proposés",
                 lambda b, m: all("Étiquetage UE : Arôme naturel" in r.get("details", "") for r in m["recommendations"])),
                ("contraintes confirmées au client (naturel, sans lait)",
                 lambda b, m: "naturel" in m["assistantMessage"] and "sans lait" in m["assistantMessage"]),
                ("brief complet", lambda b, m: "complet" in m["assistantMessage"]),
            ]),
        ],
    ),
    Scenario(
        title="Cas 2 — Thé glacé stérilisé UHT",
        persona="Une marque de thés glacés, contrainte de procédé industriel",
        proves="Raisonne comme un technicien : un procédé UHT (135-150 °C) détruit les notes fragiles, "
               "l'assistant privilégie un arôme stable à la chaleur et le justifie par la fiche.",
        turns=[
            Turn("Je cherche un arôme pêche pour un thé glacé en bouteille, stérilisé UHT", [
                ("contrainte de procédé détectée : UHT", lambda b, m: "UHT" in (b["contraintes"] or "")),
                ("meilleure piste : Pêche blanche (aroma-fruit-011)", lambda b, m: first(m) == "aroma-fruit-011"),
                ("conseil sur la tenue à la chaleur (UHT)",
                 lambda b, m: "Stable en pasteurisation et en UHT" in m["assistantMessage"]),
                ("format prêt à boire privilégié",
                 lambda b, m: m["recommendations"] and "Prête à boire" in m["recommendations"][0].get("details", "")),
            ]),
        ],
    ),
    Scenario(
        title="Cas 3 — Fragrance pour gel douche",
        persona="Un fabricant de cosmétiques (autre métier que l'alimentaire)",
        proves="Bascule seul vers les fragrances, donne le dosage d'un produit rincé, et connaît la "
               "réglementation : les agrumes contiennent du limonène, allergène à déclarer.",
        turns=[
            Turn("Une fragrance fraîche aux agrumes pour un gel douche", [
                ("bascule vers les fragrances", lambda b, m: all(i.startswith("fragrance-") for i in ids(m))),
                ("Néroli méditerranéen (hespéridé) proposé", lambda b, m: "fragrance-fresh-045" in ids(m)),
            ]),
            Turn("Sans allergène à déclarer sur l'étiquette, c'est possible ?", [
                ("contrainte comprise : sans allergène à déclarer",
                 lambda b, m: "sans allergène" in (b["allergenes"] or "").lower()),
                ("Néroli écarté, limonène expliqué",
                 lambda b, m: "fragrance-fresh-045" not in ids(m) and "Limonène" in m["assistantMessage"]),
                ("propose des alternatives sans allergène à déclarer", lambda b, m: len(ids(m)) >= 1),
            ]),
        ],
    ),
]


def post(path: str, body: dict) -> dict:
    request = urllib.request.Request(
        f"{API}{path}", json.dumps(body).encode(), {"Content-Type": "application/json"}
    )
    try:
        with urllib.request.urlopen(request, timeout=120) as response:
            return json.load(response)
    except urllib.error.HTTPError as exc:
        sys.exit(f"Erreur {exc.code} sur {path} : {exc.read().decode()}")
    except urllib.error.URLError as exc:
        sys.exit(f"API injoignable ({API}) : lancez d'abord `npm run dev`. ({exc.reason})")


def run(scenario: Scenario) -> tuple[int, int]:
    print(f"\n{'═' * 78}\n{scenario.title}\n  Persona : {scenario.persona}\n  Prouve  : {scenario.proves}")
    brief: dict = {}
    passed = total = 0
    for turn in scenario.turns:
        start = time.time()
        brief = post("/brief", {"message": turn.message, "brief": brief})
        match = post("/match", {"brief": brief})
        print(f"\n  👤 « {turn.message} »   ({time.time() - start:.1f} s)")
        for line in match["assistantMessage"].splitlines():
            if line.strip():
                print(f"  🤖 {line}")
        for r in match["recommendations"]:
            print(f"     • {r['name']} ({r['id']}) — pertinence {r['score']:.2f}")
        for label, check in turn.checks:
            ok = bool(check(brief, match))
            passed += ok
            total += 1
            print(f"     {'✔' if ok else '✘'} {label}")
    return passed, total


def main() -> None:
    passed = total = 0
    for scenario in SCENARIOS:
        p, t = run(scenario)
        passed += p
        total += t
    print(f"\n{'═' * 78}\nRésultat : {passed}/{total} contrôles validés")
    sys.exit(0 if passed == total else 1)


if __name__ == "__main__":
    main()
