"""Génère ia/data/catalogue_aromes.jsonl : fiches produits enrichies et SIMULÉES.

Point de départ : data/raw_catalog.json (50 références fictives déjà en base PostgreSQL,
mêmes ref_code). Chaque fiche est enrichie de données techniques plausibles, construites
à partir de sources réelles du secteur (voir ia/data/SOURCES.md) :
- molécules clés et numéros FEMA : FEMA Flavor Ingredient Library [S01], FlavorDB2 [S02] ;
- mentions d'étiquetage : Règlement (CE) 1334/2008 [S03] ;
- pH, procédés thermiques, formes galéniques : [S08] [S09] [S10] [S16] ;
- fragrances : IFRA [S11], allergènes cosmétiques UE [S12], roue des familles [S14].

Les variantes ajoutées (plusieurs options par besoin) sont dans catalogue_extension.py.
Les valeurs commerciales (prix indicatifs, conditionnement, délais, quantités minimales) sont fictives.

Usage : python ia/scripts/generer_catalogue.py
"""

from __future__ import annotations

import json
from pathlib import Path

from catalogue_extension import (
    ALLERGENES_EXTRA,
    EXTRA_ITEMS,
    EXTRA_MOLECULES,
    FLAVORS_EXTRA,
    FRAGRANCES_EXTRA,
    price_for,
)

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "data" / "raw_catalog.json"
OUTPUT = ROOT / "ia" / "data" / "catalogue_aromes.jsonl"

# --- Molécules (nom, numéro FEMA) --------------------------------------------------
M = {
    "limonene": ("d-Limonène", 2633),
    "linalool": ("Linalol", 2635),
    "linalyl_acetate": ("Acétate de linalyle", 2636),
    "citral": ("Citral", 2303),
    "geraniol": ("Géraniol", 2507),
    "citronellol": ("Citronellol", 2309),
    "nootkatone": ("Nootkatone", 3166),
    "grapefruit_thiol": ("1-p-Menthène-8-thiol", 3700),
    "ethyl_butyrate": ("Butyrate d'éthyle", 2427),
    "ethyl_2mb": ("2-Méthylbutyrate d'éthyle", 2443),
    "ethyl_isovalerate": ("Isovalérate d'éthyle", 2463),
    "ethyl_hexanoate": ("Hexanoate d'éthyle", 2439),
    "isoamyl_acetate": ("Acétate d'isoamyle", 2055),
    "hexyl_acetate": ("Acétate d'hexyle", 2565),
    "allyl_hexanoate": ("Hexanoate d'allyle", 2032),
    "furaneol": ("Furanéol (4-hydroxy-2,5-diméthyl-3(2H)-furanone)", 3174),
    "methyl_cinnamate": ("Cinnamate de méthyle", 2698),
    "raspberry_ketone": ("Cétone de framboise", 2588),
    "alpha_ionone": ("alpha-Ionone", 2594),
    "beta_ionone": ("beta-Ionone", 2595),
    "cassis_thiol": ("4-Mercapto-4-méthylpentan-2-one", 3997),
    "benzaldehyde": ("Benzaldéhyde", 2127),
    "g_decalactone": ("gamma-Décalactone", 2360),
    "g_undecalactone": ("gamma-Undécalactone", 3091),
    "d_decalactone": ("delta-Décalactone", 2361),
    "hexenol": ("cis-3-Hexénol", 2563),
    "hexenal": ("trans-2-Hexénal", 2560),
    "hexanal": ("Hexanal", 2557),
    "carene": ("delta-3-Carène", 3821),
    "mercaptohexanol": ("3-Mercaptohexanol", 3850),
    "mercaptohexyl_acetate": ("Acétate de 3-mercaptohexyle", 3851),
    "rose_oxide": ("Oxyde de rose", 3236),
    "pear_ester": ("(2E,4Z)-Décadiénoate d'éthyle", 3148),
    "melonal": ("2,6-Diméthyl-5-hepténal", 2389),
    "nonenal": ("cis-6-Nonénal", 3580),
    "carvone": ("l-Carvone", 2210),
    "menthol": ("Menthol", 2665),
    "estragole": ("Estragole", 2411),
    "eucalyptol": ("1,8-Cinéole (eucalyptol)", 2465),
    "eugenol": ("Eugénol", 2467),
    "dms": ("Sulfure de diméthyle", 2746),
    "phenylethanol": ("Alcool phényléthylique", 2858),
    "benzyl_acetate": ("Acétate de benzyle", 2135),
    "jasmone": ("cis-Jasmone", 3196),
    "indole": ("Indole", 2593),
    "damascenone": ("beta-Damascénone", 3420),
    "methyl_anthranilate": ("Anthranilate de méthyle", 2682),
    "vanillin": ("Vanilline", 3107),
    "terpinyl_acetate": ("Acétate d'alpha-terpinyle", 3047),
    "zingerone": ("Zingérone", 3124),
    "cinnamaldehyde": ("Cinnamaldéhyde", 2286),
    "safranal": ("Safranal", 3389),
    "maltol": ("Maltol", 2656),
    "ethyl_maltol": ("Éthylmaltol", 3487),
    "diacetyl": ("Diacétyle", 2370),
    "trimethylpyrazine": ("2,3,5-Triméthylpyrazine", 3244),
    "acetylpyrazine": ("Acétylpyrazine", 3126),
    "filbertone": ("Filbertone (5-méthyl-2-hepten-4-one)", 3761),
    "phenylacetaldehyde": ("Phénylacétaldéhyde", 2874),
    "methyl_phenylacetate": ("Phénylacétate de méthyle", 2733),
}

THERMIQUE = {
    "fragile": "Fragile à la chaleur : pasteurisation douce (≤ 85 °C) recommandée. En UHT, "
    "prévoir un surdosage de 15 à 25 % ou un ajout à froid après traitement thermique.",
    "moyenne": "Compatible pasteurisation HTST (90-95 °C, 15-30 s). En UHT (135-150 °C, 2-5 s), "
    "perte partielle des notes de tête : surdosage de 10 % conseillé.",
    "bonne": "Stable en pasteurisation et en UHT ; supporte des cuissons modérées.",
}

# --- Spécificités par référence aromatique ------------------------------------------
# ref_code: (molécules clés, tenue thermique, mention UE, applications, points d'attention)
FLAVORS: dict[str, tuple[list[str], str, str, list[str], list[str]]] = {
    "aroma-citrus-001": (["linalyl_acetate", "limonene", "linalool"], "fragile",
        "Arôme naturel de bergamote",
        ["thés glacés", "limonades premium", "eaux aromatisées"],
        ["Utiliser une huile essentielle sans bergaptène (furocoumarine) pour les applications alimentaires."]),
    "aroma-citrus-002": (["limonene", "linalool", "ethyl_butyrate"], "moyenne",
        "Arôme naturel d'orange sanguine avec autres arômes naturels",
        ["jus et nectars", "sodas", "boissons énergisantes"],
        ["Une boisson trouble demande une version émulsion ; une boisson limpide, un extrait déterpéné."]),
    "aroma-citrus-003": (["citral", "limonene", "geraniol"], "fragile",
        "Arôme naturel de citron",
        ["thés glacés en poudre", "boissons isotoniques en poudre", "préparations pour limonade"],
        ["Le citral se dégrade en milieu acide et à la lumière (notes terpéniques, « carton ») : "
         "emballage opaque et antioxydant conseillés."]),
    "aroma-citrus-004": (["limonene", "linalool", "citral"], "fragile",
        "Arôme naturel de yuzu avec autres arômes naturels",
        ["boissons gazeuses", "eaux pétillantes", "cocktails sans alcool"],
        ["Les notes florales du yuzu s'estompent en UHT : préférer la pasteurisation douce."]),
    "aroma-citrus-005": (["nootkatone", "grapefruit_thiol", "limonene"], "moyenne",
        "Arôme naturel de pamplemousse",
        ["boissons sportives en poudre", "préparations pour eau aromatisée"],
        ["Amertume naturelle utile pour équilibrer les boissons très sucrées."]),
    "aroma-fruit-006": (["furaneol", "ethyl_butyrate", "methyl_cinnamate"], "moyenne",
        "Arôme naturel de fraise avec autres arômes naturels",
        ["boissons lactées", "smoothies", "eaux aromatisées"],
        ["Le furanéol apporte la note confiturée et résiste bien à la pasteurisation."]),
    "aroma-fruit-007": (["raspberry_ketone", "alpha_ionone", "hexenol"], "moyenne",
        "Arôme naturel",
        ["boissons en poudre", "préparations pour milkshake", "boissons protéinées"],
        ["La cétone de framboise naturelle est rare et coûteuse : le profil « naturel » reste plus cher qu'une version « arôme »."]),
    "aroma-fruit-008": (["cassis_thiol", "ethyl_butyrate", "beta_ionone"], "moyenne",
        "Arôme naturel de cassis avec autres arômes naturels",
        ["sirops", "sodas", "boissons au thé"],
        ["Le thiol de cassis est actif à très faible dose : respecter le dosage pour éviter une note soufrée."]),
    "aroma-fruit-009": (["ethyl_isovalerate", "linalool", "hexanal"], "moyenne",
        "Arôme naturel",
        ["boissons lactées en poudre", "boissons protéinées", "préparations pour smoothie"],
        []),
    "aroma-fruit-010": (["benzaldehyde", "eugenol", "linalool"], "bonne",
        "Arôme naturel de cerise avec autres arômes naturels",
        ["sodas", "boissons lactées", "boissons énergisantes"],
        ["La note d'amande vient du benzaldéhyde ; elle peut dominer en surdosage."]),
    "aroma-fruit-011": (["g_decalactone", "g_undecalactone", "linalool"], "bonne",
        "Arôme naturel de pêche avec autres arômes naturels",
        ["thés glacés", "nectars", "eaux aromatisées"],
        ["Les lactones sont stables à la chaleur : bon choix pour les thés glacés UHT."]),
    "aroma-fruit-012": (["g_decalactone", "beta_ionone", "linalool"], "bonne",
        "Arôme naturel",
        ["boissons en poudre", "boissons lactées en poudre"],
        []),
    "aroma-fruit-013": (["carene", "ethyl_butyrate", "g_decalactone"], "moyenne",
        "Arôme naturel de mangue avec autres arômes naturels",
        ["smoothies", "lassis et boissons lactées", "jus"],
        ["La note résineuse (delta-3-carène) typique de la mangue Alphonso peut être réduite sur demande."]),
    "aroma-fruit-014": (["mercaptohexanol", "mercaptohexyl_acetate", "ethyl_butyrate"], "moyenne",
        "Arôme naturel",
        ["boissons en poudre", "boissons isotoniques"],
        ["Les thiols tropicaux sont très puissants : dosage bas et homogénéisation soignée du mélange sec."]),
    "aroma-fruit-015": (["ethyl_2mb", "allyl_hexanoate", "furaneol"], "moyenne",
        "Arôme",
        ["sodas", "jus et nectars", "boissons lactées"],
        ["Contient de l'hexanoate d'allyle de synthèse : mention « arôme » et non « arôme naturel »."]),
    "aroma-fruit-016": (["rose_oxide", "geraniol", "linalool"], "fragile",
        "Arôme naturel",
        ["thés glacés", "eaux aromatisées", "boissons gazeuses"],
        []),
    "aroma-fruit-017": (["mercaptohexyl_acetate", "hexanal", "ethyl_butyrate"], "moyenne",
        "Arôme naturel",
        ["boissons en poudre", "préparations pour cocktail sans alcool"],
        []),
    "aroma-fruit-018": (["pear_ester", "hexyl_acetate", "isoamyl_acetate"], "moyenne",
        "Arôme naturel de poire avec autres arômes naturels",
        ["sodas", "eaux aromatisées", "boissons lactées"],
        []),
    "aroma-fruit-019": (["hexenal", "hexyl_acetate", "ethyl_2mb"], "moyenne",
        "Arôme naturel",
        ["boissons en poudre", "boissons isotoniques"],
        []),
    "aroma-fruit-020": (["melonal", "nonenal", "hexyl_acetate"], "fragile",
        "Arôme naturel",
        ["eaux aromatisées", "boissons gazeuses", "smoothies"],
        ["Les aldéhydes aqueux du melon sont volatils : éviter l'UHT ou ajouter l'arôme à froid."]),
    "aroma-herbal-021": (["carvone", "menthol", "eucalyptol"], "moyenne",
        "Arôme naturel de menthe verte",
        ["thés glacés", "limonades", "eaux aromatisées"],
        []),
    "aroma-herbal-022": (["estragole", "linalool", "eugenol"], "fragile",
        "Arôme naturel de basilic",
        ["boissons en poudre", "préparations pour cocktail sans alcool"],
        ["L'estragole fait l'objet de restrictions (annexe III du Règlement 1334/2008) : la teneur doit rester maîtrisée."]),
    "aroma-herbal-023": (["citral", "geraniol", "limonene"], "fragile",
        "Arôme naturel de verveine",
        ["infusions glacées", "eaux aromatisées"],
        ["Comme pour le citron, le citral est sensible au pH acide et à la lumière."]),
    "aroma-herbal-024": (["hexenol", "linalool", "dms"], "moyenne",
        "Arôme naturel de thé vert",
        ["thés glacés", "boissons fonctionnelles"],
        ["Les catéchines du thé apportent de l'astringence : l'arôme peut être combiné à un masquant d'amertume."]),
    "aroma-herbal-025": (["linalool", "linalyl_acetate", "beta_ionone"], "moyenne",
        "Arôme naturel",
        ["thés glacés en poudre", "boissons lactées au thé (chaï)"],
        []),
    "aroma-floral-026": (["rose_oxide", "linalool", "hexenol"], "fragile",
        "Arôme naturel de fleur de sureau",
        ["sodas artisanaux", "eaux pétillantes", "cocktails sans alcool"],
        []),
    "aroma-floral-027": (["benzyl_acetate", "jasmone", "linalool"], "moyenne",
        "Arôme naturel",
        ["thés au jasmin en poudre", "boissons lactées en poudre"],
        ["L'indole naturel du jasmin est volontairement limité pour éviter une note animale."]),
    "aroma-floral-028": (["phenylethanol", "geraniol", "damascenone"], "moyenne",
        "Arôme naturel de rose",
        ["limonades", "boissons lactées (type lassi rose)", "eaux aromatisées"],
        []),
    "aroma-floral-029": (["linalool", "linalyl_acetate", "eucalyptol"], "moyenne",
        "Arôme naturel de lavande",
        ["boissons en poudre", "préparations pour latte"],
        ["À doser très bas : au-delà, la lavande évoque le savon."]),
    "aroma-floral-030": (["methyl_anthranilate", "linalool", "phenylethanol"], "moyenne",
        "Arôme naturel de fleur d'oranger",
        ["boissons lactées", "limonades", "thés glacés"],
        []),
    "aroma-spice-031": (["vanillin", "maltol"], "bonne",
        "Arôme naturel de vanille",
        ["boissons protéinées", "boissons lactées en poudre", "cafés glacés en poudre"],
        ["Masque efficacement les notes de carton et d'amertume des protéines de lait et de pois."]),
    "aroma-spice-032": (["eucalyptol", "terpinyl_acetate", "linalool"], "moyenne",
        "Arôme naturel de cardamome",
        ["chaï latte prêt à boire", "cafés glacés"],
        []),
    "aroma-spice-033": (["zingerone", "citral", "linalool"], "moyenne",
        "Arôme naturel de gingembre",
        ["ginger beer", "boissons énergisantes", "shots fonctionnels"],
        ["La sensation piquante (gingérols) diminue avec la chaleur ; prévoir une version « piquant renforcé » pour l'UHT."]),
    "aroma-spice-034": (["cinnamaldehyde", "eugenol"], "bonne",
        "Arôme naturel de cannelle",
        ["chaï en poudre", "boissons lactées en poudre", "chocolats chauds"],
        ["Cannelle de Ceylan : naturellement pauvre en coumarine, contrairement à la cannelle casse "
         "(limites de coumarine : annexe III du Règlement 1334/2008)."]),
    "aroma-spice-035": (["safranal"], "moyenne",
        "Arôme naturel de safran",
        ["boissons lactées en poudre", "préparations premium"],
        ["Le safranal se dégrade à la lumière : emballage opaque obligatoire."]),
    "aroma-dessert-036": (["furaneol", "maltol", "diacetyl"], "bonne",
        "Arôme",
        ["cafés glacés en poudre", "boissons protéinées", "boissons lactées en poudre"],
        ["Contient de l'éthylmaltol de synthèse : mention « arôme »."]),
    "aroma-dessert-037": (["trimethylpyrazine", "vanillin", "phenylacetaldehyde"], "bonne",
        "Arôme naturel",
        ["chocolats chauds", "boissons protéinées", "boissons lactées en poudre"],
        ["Renforce la perception cacao des boissons allégées en cacao."]),
    "aroma-dessert-038": (["benzaldehyde", "acetylpyrazine", "vanillin"], "bonne",
        "Arôme naturel",
        ["boissons végétales", "cafés glacés", "boissons lactées"],
        ["Profil obtenu par substances aromatisantes naturelles, sans extrait d'amande (voir allergènes)."]),
    "aroma-dessert-039": (["filbertone", "trimethylpyrazine", "vanillin"], "bonne",
        "Arôme",
        ["cafés glacés en poudre", "chocolats chauds", "boissons protéinées"],
        ["La filbertone utilisée est de synthèse : mention « arôme »."]),
    "aroma-dessert-040": (["phenylacetaldehyde", "methyl_phenylacetate", "linalool"], "bonne",
        "Arôme naturel de miel",
        ["thés glacés", "boissons lactées", "boissons fonctionnelles"],
        []),
}

ALLERGENES = {
    "aroma-dessert-036": "Contient du lait (préparation aromatisante à base de beurre) — allergène de l'annexe II du Règlement (UE) 1169/2011.",
    "aroma-dessert-038": "Sans allergène déclaré : aucun ingrédient issu de fruits à coque. Une version « extrait d'amande » existe sur demande et devrait être étiquetée « fruits à coque ».",
    "aroma-dessert-039": "Sans allergène déclaré : profil noisette obtenu par substances aromatisantes. Une version à base de pâte de noisette serait étiquetée « fruits à coque ».",
}
SANS_ALLERGENE = "Aucun des 14 allergènes de l'annexe II du Règlement (UE) 1169/2011."

# --- Fragrances --------------------------------------------------------------------
# ref_code: (famille Edwards, notes / matières clés, allergènes UE à surveiller, usages)
FRAGRANCES: dict[str, tuple[str, list[str], list[str], list[str]]] = {
    "fragrance-floral-041": ("Floral", ["Phényléthanol", "Géraniol", "Muscs macrocycliques"],
        ["Géraniol", "Citronellol", "Linalol"], ["gels douche", "shampoings", "lessives liquides"]),
    "fragrance-woody-042": ("Boisé sec", ["Cédrol", "Iso E Super", "Vétiveryl acétate"],
        [], ["déodorants", "gels douche homme", "bougies"]),
    "fragrance-woody-043": ("Boisé doux", ["Santalols (substituts de santal)", "Lactones lactées", "Vanilline"],
        ["Coumarine"], ["crèmes pour le corps", "savons", "assouplissants"]),
    "fragrance-woody-044": ("Boisé mousse", ["Huile essentielle de patchouli (patchoulol)", "Notes cacao"],
        [], ["parfums d'ambiance", "gels douche", "bougies"]),
    "fragrance-fresh-045": ("Hespéridé floral (agrumes frais)", ["Huile de néroli", "Petitgrain", "Bergamote", "Linalol"],
        ["Limonène", "Linalol", "Géraniol", "Citral"], ["eaux de Cologne", "gels douche", "lingettes"]),
    "fragrance-amber-046": ("Oriental doux (ambré)", ["Benjoin", "Vanilline", "Ambroxide"],
        ["Benzoate de benzyle", "Cinnamate de benzyle", "Coumarine"], ["bougies", "parfums d'ambiance", "crèmes"]),
    "fragrance-musk-047": ("Musqué propre", ["Muscs macrocycliques", "Aldéhydes", "Notes poudrées"],
        ["Hexylcinnamaldéhyde"], ["lessives", "assouplissants", "déodorants"]),
    "fragrance-green-048": ("Vert", ["Notes de feuille de figuier", "cis-3-Hexénol", "Lactones coco"],
        ["Linalol"], ["gels douche", "savons liquides", "parfums d'ambiance"]),
    "fragrance-woody-049": ("Boisé sec", ["Huile essentielle de vétiver", "Notes fumées"],
        [], ["déodorants", "soins homme", "bougies"]),
    "fragrance-spice-050": ("Épicé frais", ["Huile de baies roses", "Limonène", "Notes boisées"],
        ["Limonène", "Linalol"], ["eaux de toilette", "gels douche", "déodorants"]),
}


M.update(EXTRA_MOLECULES)
FLAVORS.update(FLAVORS_EXTRA)
FRAGRANCES.update(FRAGRANCES_EXTRA)
ALLERGENES.update(ALLERGENES_EXTRA)


def price_fields(ref: str, natural: bool, powder: bool, fragrance: bool) -> dict:
    low, high = price_for(ref, natural, powder, fragrance)
    return {"prix_min_eur_kg": low, "prix_max_eur_kg": high,
            "prix_indicatif": f"{low} à {high} €/kg (indicatif, confirmé sur devis)"}


def flavor_record(item: dict) -> dict:
    ref = item["ref_code"]
    molecules, tenue, mention, applications, attention = FLAVORS[ref]
    rtd = item["application_type"] == "Prête à boire"
    famille = item["category"]
    neutre = famille in ("Gourmand", "Épicé")

    if rtd:
        forme = "Liquide hydrosoluble (support eau / propylène glycol E1520)"
        if famille == "Agrume":
            forme = ("Liquide hydrosoluble : extrait d'huile essentielle déterpénée, limpide dans les "
                     "boissons claires. Version émulsion disponible pour les boissons troubles.")
        dosage = "0,05 à 0,15 % dans la boisson finie"
        solubilite = "Hydrosoluble, limpide jusqu'à 0,2 % dans l'eau à 20 °C."
        conditionnement = "Bidons de 5 kg et 25 kg ; quantité minimale de commande 5 kg."
        conservation = "12 mois à l'abri de la lumière, entre 10 et 20 °C, emballage d'origine fermé."
        echantillon = "Flacon de 50 g, gratuit, expédié sous 5 jours ouvrés."
    else:
        forme = "Poudre atomisée (séchage par atomisation) sur support maltodextrine"
        dosage = ("1,0 à 2,5 % dans le mélange sec, soit environ 0,1 à 0,25 % dans la boisson "
                  "reconstituée")
        solubilite = "Dispersible à froid ; se reconstitue sans grumeaux dans l'eau entre 15 et 25 °C."
        conditionnement = "Sacs de 10 kg et 25 kg ; quantité minimale de commande 10 kg."
        conservation = ("18 mois au sec (humidité relative < 60 %), à l'abri de la lumière ; "
                        "poudre hygroscopique, refermer le sac après usage.")
        echantillon = "Sachet de 100 g, gratuit, expédié sous 5 jours ouvrés."

    ph = ("4,0 à 7,0 : adapté aux boissons lactées, végétales ou neutres ; utilisable en boisson "
          "acide à partir de pH 3,0." if neutre else
          "2,5 à 4,5 : adapté aux boissons acides (sodas, jus, thés glacés) ; compatible boissons lactées.")

    record = {
        "id": ref,
        "type": "fiche_produit",
        "ref_code": ref,
        "nom": item["name"],
        "categorie": "Flavor",
        "famille": famille,
        "format_application": item["application_type"],
        "profil_sensoriel": item["sensory_notes"],
        # La mention réglementaire fait foi (raw_catalog.json marque à tort l'ananas « naturel »)
        "naturel": mention.startswith("Arôme naturel"),
        "mention_etiquetage_ue": mention,
        "molecules_cles": [{"nom": M[m][0], "fema": M[m][1]} for m in molecules],
        "forme": forme,
        "dosage_recommande": dosage,
        "ph_compatible": ph,
        "tenue_thermique": THERMIQUE[tenue],
        "solubilite": solubilite,
        "allergenes": ALLERGENES.get(ref, SANS_ALLERGENE),
        "applications_suggerees": applications,
        "points_attention": attention,
        "conservation": conservation,
        "conditionnement": conditionnement,
        "echantillon": echantillon,
        **price_fields(ref, item["is_natural"], not rtd, fragrance=False),
        "donnees_simulees": True,
        "sources": ["S01", "S02", "S03", "S05", "S08", "S09", "S10"] + ([] if rtd else ["S16"]),
    }
    record["texte"] = render_flavor(record)
    return record


def fragrance_record(item: dict) -> dict:
    ref = item["ref_code"]
    famille_edwards, matieres, allergenes, usages = FRAGRANCES[ref]
    allergenes_txt = (
        "Allergènes parfumants à déclarer selon la concentration (Règlement (CE) 1223/2009) : "
        + ", ".join(allergenes) + "."
        if allergenes else
        "Aucun allergène parfumant majeur à déclarer à la concentration d'usage recommandée."
    )
    record = {
        "id": ref,
        "type": "fiche_produit",
        "ref_code": ref,
        "nom": item["name"],
        "categorie": "Fragrance",
        "famille": item["category"],
        "famille_olfactive": famille_edwards,
        "profil_olfactif": item["sensory_notes"],
        "naturel": item["is_natural"],
        "matieres_cles": matieres,
        "forme": "Composition parfumante liquide (concentré), soluble dans l'éthanol et les bases tensioactives.",
        "dosage_recommande": ("0,5 à 1,5 % dans les produits rincés (gels douche, shampoings) ; "
                              "0,2 à 0,8 % dans les produits non rincés (crèmes, déodorants)."),
        "conformite": ("Conforme aux standards IFRA en vigueur pour les catégories d'usage citées ; "
                       "certificat IFRA fourni avec l'échantillon."),
        "allergenes": allergenes_txt,
        "applications_suggerees": usages,
        "points_attention": [
            "Le champ « format_application » hérité du catalogue source (« " + item["application_type"]
            + " ») ne s'applique pas à une fragrance : il est ignoré."
        ],
        "conservation": "24 mois à l'abri de la lumière et de la chaleur, flacon bien fermé.",
        "conditionnement": "Flacons de 1 kg et bidons de 5 kg ; quantité minimale de commande 1 kg.",
        "echantillon": "Flacon de 30 g, gratuit, expédié sous 5 jours ouvrés avec la fiche de données de sécurité.",
        **price_fields(ref, item["is_natural"], False, fragrance=True),
        "donnees_simulees": True,
        "sources": ["S11", "S12", "S14"],
    }
    record["texte"] = render_fragrance(record)
    return record


def render_flavor(r: dict) -> str:
    molecules = ", ".join(f"{m['nom']} (FEMA {m['fema']})" for m in r["molecules_cles"]) or "composition propriétaire"
    lines = [
        f"Fiche produit {r['ref_code']} — {r['nom']} (arôme, famille {r['famille']}).",
        f"Format : {r['format_application']}. Forme : {r['forme'].rstrip('.')}.",
        f"Profil sensoriel : {r['profil_sensoriel']}",
        f"Molécules clés : {molecules}.",
        f"Étiquetage UE : {r['mention_etiquetage_ue']}.",
        f"Dosage recommandé : {r['dosage_recommande']}.",
        f"pH compatible : {r['ph_compatible']}",
        f"Tenue thermique : {r['tenue_thermique']}",
        f"Solubilité : {r['solubilite']}",
        f"Allergènes : {r['allergenes']}",
        f"Applications suggérées : {', '.join(r['applications_suggerees'])}.",
    ]
    if r["points_attention"]:
        lines.append("Points d'attention : " + " ".join(r["points_attention"]))
    lines += [
        f"Prix indicatif : {r['prix_indicatif']}.",
        f"Conservation : {r['conservation']}",
        f"Conditionnement : {r['conditionnement']}",
        f"Échantillon : {r['echantillon']}",
    ]
    return "\n".join(lines)


def render_fragrance(r: dict) -> str:
    return "\n".join([
        f"Fiche produit {r['ref_code']} — {r['nom']} (fragrance, famille olfactive {r['famille_olfactive']}).",
        f"Profil olfactif : {r['profil_olfactif']}",
        f"Matières clés : {', '.join(r['matieres_cles'])}.",
        f"Forme : {r['forme']}",
        f"Dosage recommandé : {r['dosage_recommande']}",
        f"Conformité : {r['conformite']}",
        f"Allergènes : {r['allergenes']}",
        f"Applications suggérées : {', '.join(r['applications_suggerees'])}.",
        f"Prix indicatif : {r['prix_indicatif']}.",
        f"Conservation : {r['conservation']}",
        f"Conditionnement : {r['conditionnement']}",
        f"Échantillon : {r['echantillon']}",
    ])


def main() -> None:
    items = json.loads(SOURCE.read_text(encoding="utf-8")) + EXTRA_ITEMS
    records = [
        fragrance_record(i) if i["ref_code"].startswith("fragrance-") else flavor_record(i)
        for i in items
    ]
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    with OUTPUT.open("w", encoding="utf-8") as f:
        for r in records:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(f"{len(records)} fiches écrites dans {OUTPUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
