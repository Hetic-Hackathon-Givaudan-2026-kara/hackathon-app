"""Traduit nos fiches (ia/data/catalogue_aromes.jsonl) au format « flavors » du parcours client.

L'écran de demande pose 4 questions (famille, format, naturel, application) : chaque fiche
reçoit donc une famille et des applications issues de ces listes. Les clés doivent rester
identiques à FAMILIES et APPLICATIONS dans api/src/assistant.ts.
"""

from __future__ import annotations

import re
import unicodedata

# Mots-clés par famille, comme dans api/src/assistant.ts (texte sans accents)
FAMILIES: dict[str, list[str]] = {
    "fruits rouges": ["fruits rouges", "fruit rouge", "fraise", "framboise", "cerise", "cassis",
                      "groseille", "myrtille", "mure"],
    "agrumes": ["agrume", "citron", "orange", "pamplemousse", "yuzu", "mandarine", "lime", "bergamote"],
    "vanille": ["vanille"],
    "chocolat": ["chocolat", "cacao"],
    "café": ["cafe", "espresso", "moka"],
    "fruits tropicaux": ["tropical", "exotique", "mangue", "passion", "ananas", "coco", "litchi",
                         "goyave", "banane"],
    "fruits à noyau": ["peche", "abricot", "prune", "nectarine"],
    "menthe": ["menthe"],
    "caramel": ["caramel"],
    "pomme et poire": ["pomme", "poire"],
    "herbes": ["basilic", "herbe", "verveine", "botanique"],
    "fruits secs": ["noisette", "amande", "praline"],
    "floral": ["floral", "fleur", "jasmin", "lavande", "sureau"],
    "épices": ["epice", "cannelle", "gingembre", "cardamome", "safran"],
    "thé": ["the vert", "the noir", "earl grey", "sencha", "matcha"],
    "miel": ["miel"],
    "melon": ["melon"],
}

# Applications proposées au client, et les mots des fiches qui y renvoient
APPLICATION_RULES: list[tuple[str, list[str]]] = [
    ("boisson protéinée", ["protein"]),
    ("eau aromatisée", ["eau", "eaux"]),
    ("soda", ["soda", "limonade", "ginger beer", "gazeuse", "cocktail"]),
    ("boisson énergisante", ["energisante", "isotonique", "fonctionnel", "shot"]),
    ("produit laitier", ["lactee", "lassi", "milkshake", "chocolat chaud", "latte"]),
    ("thé glacé", ["the", "thes", "infusion", "chai"]),
    ("boisson végétale", ["vegetale"]),
    ("café glacé", ["cafe"]),
    ("jus et smoothie", ["jus", "nectar", "smoothie"]),
]


def normalize(text: str) -> str:
    return unicodedata.normalize("NFD", text).encode("ascii", "ignore").decode().lower()


def has_word(text: str, word: str) -> bool:
    return re.search(rf"\b{re.escape(word)}(s|e|es|x)?\b", text) is not None


def family_for(fiche: dict) -> str | None:
    """Famille du parcours client ; None pour ce qui n'est pas un goût (masquant)."""
    name = normalize(fiche["nom"])
    fam = fiche["famille"]
    by_family = {"Agrume": "agrumes", "Fruit rouge": "fruits rouges", "Fruit tropical": "fruits tropicaux",
                 "Fruit à noyau": "fruits à noyau", "Fruit à pépins": "pomme et poire",
                 "Fruit d'été": "melon", "Thé": "thé", "Floral": "floral"}
    if fam in by_family:
        return by_family[fam]
    if fam == "Masquant":
        return None
    for family in ["vanille", "chocolat", "caramel", "café", "miel", "fruits secs", "menthe"]:
        if any(has_word(name, w) for w in FAMILIES[family]):
            return family
    return "herbes" if fam == "Herbacé" else "épices"


def applications_for(fiche: dict) -> list[str]:
    """Début de mot : « protein » couvre « protéinées », « eau » couvre « eaux »."""
    text = normalize(" ".join(fiche.get("applications_suggerees", [])))
    return [app for app, words in APPLICATION_RULES
            if any(re.search(rf"\b{re.escape(w)}", text) for w in words)]


def strengths_for(fiche: dict) -> list[str]:
    """Atouts recopiés de la fiche : point d'attention, puis tenue à la chaleur."""
    # Un atout, pas une mise en garde : on écarte les remarques d'étiquetage ou de fragilité
    caveat = re.compile(r"synthese|mention|degrade|sensible|eviter|rare|restriction|limite|attention|respecter"
                        r"|utiliser|demande une|estomp|doser|dosage|astringence|diminue|reduite")
    strengths = [p for p in fiche.get("points_attention", []) if not caveat.search(normalize(p))][:1]
    tenue = fiche.get("tenue_thermique", "")
    if tenue:
        strengths.append(re.split(r"[:.;]\s", tenue)[0].strip().rstrip("."))
    return strengths


def flavor_row(fiche: dict) -> dict | None:
    """Ligne de la table flavors pour une fiche d'arôme (None pour une fragrance ou un masquant)."""
    if fiche["categorie"] != "Flavor":
        return None
    family = family_for(fiche)
    if family is None:
        return None
    text = normalize(f"{fiche['nom']} {fiche['profil_sensoriel']}")
    notes = sorted({w for words in FAMILIES.values() for w in words if has_word(text, w)})
    packagings = [f"{n} kg" for n in re.findall(r"(\d+) kg", fiche["conditionnement"].split(";")[0])]
    return {
        "code": fiche["ref_code"],
        "name": fiche["nom"],
        "family": family,
        "notes": notes,
        "is_natural": bool(fiche["naturel"]),
        "formats": ["poudre" if fiche["format_application"] == "Poudre à mélanger" else "liquide"],
        "applications": applications_for(fiche),
        "strengths": strengths_for(fiche),
        "packagings": packagings,
        "description": fiche["profil_sensoriel"],
        "source": "Fiche simulée et sourcée (ia/data/catalogue_aromes.jsonl, sources : ia/data/SOURCES.md)",
    }
