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


GOURMANDS = {"aroma-spice-031", "aroma-spice-056", "aroma-spice-057", "aroma-dessert-036", "aroma-dessert-037",
             "aroma-dessert-039", "aroma-dessert-051", "aroma-dessert-052", "aroma-dessert-053"}
PECHES = {"aroma-fruit-011", "aroma-fruit-064", "aroma-fruit-065", "aroma-fruit-066", "aroma-fruit-012"}
AGRUMES_FRAIS = {"fragrance-fresh-045", "fragrance-fresh-072", "fragrance-fresh-073", "fragrance-fresh-074",
                 "fragrance-fresh-075", "fragrance-spice-050"}
SANS_ALLERGENE = {"fragrance-fresh-075", "fragrance-fresh-076", "fragrance-musk-077", "fragrance-woody-042",
                  "fragrance-woody-044", "fragrance-woody-049"}


def all_in(expected: set[str]) -> Callable[[dict, dict], bool]:
    """Les 3 propositions (pas seulement la 1re) correspondent au besoin."""
    return lambda b, m: len(ids(m)) == 3 and set(ids(m)) <= expected


SCENARIOS = [
    Scenario(
        title="Cas 1 — Boisson protéinée en poudre",
        persona="Julien, acheteur d'une PME boissons, ne connaît pas le catalogue",
        proves="Comprend un besoin exprimé avec ses mots, et chaque réponse fait évoluer la sélection : "
               "budget, allergène et exigence « naturel » sont appliqués et expliqués.",
        turns=[
            Turn("Je lance une boisson protéinée en poudre, je veux un goût gourmand qui masque le goût des protéines", [
                ("application comprise : poudre", lambda b, m: "poudre" in (b["application"] or "").lower()),
                ("profil compris : gourmand", lambda b, m: "gourmand" in (b["profil_olfactif"] or "").lower()),
                ("les 3 propositions sont gourmandes", all_in(GOURMANDS)),
                ("Vanille Bourbon en tête (masque les protéines)", lambda b, m: first(m) == "aroma-spice-031"),
                ("masquant proposé en complément", lambda b, m: "Masquant protéines végétales" in m["assistantMessage"]),
                ("demande ensuite le volume", lambda b, m: "volume" in m["assistantMessage"].lower()),
            ]),
            Turn("800 kg", [
                ("volume enregistré : 800 kg", lambda b, m: b["volume"] == "800 kg"),
                ("conditionnement calculé : 32 sacs de 25 kg", lambda b, m: "32 sacs de 25 kg" in m["assistantMessage"]),
            ]),
            Turn("environ 30 €/kg", [
                ("prix cible enregistré", lambda b, m: "30" in (b["prix_cible"] or "")),
                ("Chocolat noir (dans le budget) passe devant la Vanille", lambda b, m: first(m) == "aroma-dessert-037"),
                ("Vanille signalée au-dessus du prix cible", lambda b, m: "au-dessus : Vanille Bourbon" in m["assistantMessage"]),
            ]),
            Turn("pas de lait", [
                ("allergène compris : sans lait", lambda b, m: "lait" in (b["allergenes"] or "").lower()),
                ("Chocolat au lait retiré et expliqué",
                 lambda b, m: "aroma-dessert-052" not in ids(m) and "Chocolat au lait (contient : lait)" in m["assistantMessage"]),
                ("toujours 3 propositions gourmandes", all_in(GOURMANDS)),
            ]),
            Turn("naturel obligatoire", [
                ("contrainte enregistrée : naturel", lambda b, m: "naturel" in (b["contraintes"] or "")),
                ("uniquement des arômes naturels",
                 lambda b, m: all("Étiquetage UE : Arôme naturel" in r.get("details", "") for r in m["recommendations"])),
                ("arôme de synthèse écarté et expliqué", lambda b, m: "arôme de synthèse, non naturel" in m["assistantMessage"]),
                ("Caramel doux naturel (sans lait) entre dans la sélection", lambda b, m: "aroma-dessert-051" in ids(m)),
                ("brief complet, invitation à demander un échantillon", lambda b, m: "échantillon" in m["assistantMessage"]),
            ]),
        ],
    ),
    Scenario(
        title="Cas 2 — Thé glacé stérilisé UHT",
        persona="Une marque de thés glacés, contrainte de procédé industriel",
        proves="Raisonne comme un technicien : un procédé UHT (135-150 °C) détruit les notes fragiles ; "
               "les 3 pêches proposées sont stables à la chaleur et au format liquide.",
        turns=[
            Turn("Je cherche un arôme pêche pour un thé glacé en bouteille, stérilisé UHT", [
                ("contrainte de procédé détectée : UHT", lambda b, m: "UHT" in (b["contraintes"] or "")),
                ("les 3 propositions sont des pêches", all_in(PECHES)),
                ("toutes stables en UHT",
                 lambda b, m: all("Stable en pasteurisation et en UHT" in r.get("details", "") for r in m["recommendations"])),
                ("toutes au format prêt à boire",
                 lambda b, m: all("Format : Prête à boire" in r.get("details", "") for r in m["recommendations"])),
                ("conseil sur la tenue à la chaleur",
                 lambda b, m: "Stable en pasteurisation et en UHT" in m["assistantMessage"]),
            ]),
        ],
    ),
    Scenario(
        title="Cas 3 — Fragrance pour gel douche",
        persona="Un fabricant de cosmétiques (autre métier que l'alimentaire)",
        proves="Bascule seul vers les fragrances, propose 3 notes agrumes fraîches, puis connaît la "
               "réglementation : les agrumes contiennent du limonène, allergène à déclarer.",
        turns=[
            Turn("Une fragrance fraîche aux agrumes pour un gel douche", [
                ("bascule vers les fragrances", lambda b, m: all(i.startswith("fragrance-") for i in ids(m))),
                ("les 3 propositions sont fraîches / hespéridées", all_in(AGRUMES_FRAIS)),
            ]),
            Turn("Sans allergène à déclarer sur l'étiquette, c'est possible ?", [
                ("contrainte comprise : sans allergène à déclarer",
                 lambda b, m: "sans allergène" in (b["allergenes"] or "").lower()),
                ("agrumes écartés, limonène expliqué",
                 lambda b, m: "Limonène" in m["assistantMessage"] and not set(ids(m)) & {"fragrance-fresh-072", "fragrance-fresh-045"}),
                ("3 alternatives sans allergène à déclarer", all_in(SANS_ALLERGENE)),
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
