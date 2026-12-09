"""Variantes ajoutées au catalogue : plusieurs vraies options par besoin courant.

Le catalogue d'origine (data/raw_catalog.json) n'a souvent qu'une référence par profil
(une vanille, une pêche…) : les 2e et 3e propositions étaient alors hors sujet. Ces
références, fictives elles aussi, couvrent les besoins des briefs typiques (boissons
protéinées, thés glacés, sodas, boissons lactées, fragrances fraîches) avec des variantes
de format, de naturalité et de tenue thermique, comme dans un vrai catalogue d'aromaticien.

Mêmes règles de construction que generer_catalogue.py (molécules FEMA, mentions UE…).
"""

from __future__ import annotations

# Molécules supplémentaires (nom, numéro FEMA)
EXTRA_MOLECULES = {
    "g_nonalactone": ("gamma-Nonalactone", 2781),
    "furfurylthiol": ("2-Furfurylthiol", 2493),
    "decanal": ("Décanal", 2362),
    "dimethyl_anthranilate": ("N-Méthylanthranilate de méthyle", 2718),
    "ethyl_vanillin": ("Éthylvanilline", 2464),
}

# Références de base (même structure que data/raw_catalog.json)
EXTRA_ITEMS = [
    # --- Gourmands et vanilles : boissons protéinées, lactées, cafés
    {"ref_code": "aroma-dessert-051", "name": "Caramel doux naturel", "category": "Gourmand",
     "application_type": "Poudre à mélanger", "is_natural": True,
     "sensory_notes": "Caramel blond, sucre cuit, douceur ronde et légère note vanillée, sans produit laitier."},
    {"ref_code": "aroma-dessert-052", "name": "Chocolat au lait", "category": "Gourmand",
     "application_type": "Poudre à mélanger", "is_natural": False,
     "sensory_notes": "Chocolat au lait fondant, cacao doux, notes lactées et vanillées."},
    {"ref_code": "aroma-dessert-053", "name": "Cacao naturel", "category": "Gourmand",
     "application_type": "Prête à boire", "is_natural": True,
     "sensory_notes": "Cacao intense et torréfié, légère amertume, finale ronde."},
    {"ref_code": "aroma-dessert-054", "name": "Noisette naturelle", "category": "Gourmand",
     "application_type": "Prête à boire", "is_natural": True,
     "sensory_notes": "Noisette fraîchement torréfiée, notes beurrées végétales et douceur grillée."},
    {"ref_code": "aroma-dessert-055", "name": "Café torréfié", "category": "Gourmand",
     "application_type": "Prête à boire", "is_natural": True,
     "sensory_notes": "Café arabica torréfié, notes grillées, cacao et légère amertume."},
    {"ref_code": "aroma-spice-056", "name": "Vanille de Madagascar", "category": "Épicé",
     "application_type": "Prête à boire", "is_natural": True,
     "sensory_notes": "Vanille douce et crémeuse, notes boisées et florales, finale longue."},
    {"ref_code": "aroma-spice-057", "name": "Vanille crème brûlée", "category": "Gourmand",
     "application_type": "Poudre à mélanger", "is_natural": False,
     "sensory_notes": "Vanille gourmande, sucre caramélisé, notes de crème et de biscuit."},
    {"ref_code": "aroma-tech-058", "name": "Masquant protéines végétales", "category": "Masquant",
     "application_type": "Poudre à mélanger", "is_natural": True,
     "sensory_notes": "Préparation sans goût propre qui atténue les notes de carton, de légumineuse et l'amertume des protéines."},
    # --- Fruits : boissons protéinées, lactées, smoothies
    {"ref_code": "aroma-fruit-059", "name": "Banane mûre", "category": "Fruit tropical",
     "application_type": "Poudre à mélanger", "is_natural": True,
     "sensory_notes": "Banane bien mûre, notes crémeuses et légèrement épicées."},
    {"ref_code": "aroma-fruit-060", "name": "Fraise crémeuse", "category": "Fruit rouge",
     "application_type": "Poudre à mélanger", "is_natural": True,
     "sensory_notes": "Fraise mûre et confiturée, notes crémeuses, très appréciée en boisson lactée."},
    {"ref_code": "aroma-fruit-061", "name": "Fruits rouges mélange", "category": "Fruit rouge",
     "application_type": "Poudre à mélanger", "is_natural": True,
     "sensory_notes": "Fraise, framboise et cassis, fraîcheur acidulée et fruit mûr."},
    {"ref_code": "aroma-fruit-062", "name": "Framboise fraîche", "category": "Fruit rouge",
     "application_type": "Prête à boire", "is_natural": True,
     "sensory_notes": "Framboise juteuse, note florale de violette et acidité fraîche."},
    {"ref_code": "aroma-fruit-063", "name": "Noix de coco", "category": "Fruit tropical",
     "application_type": "Prête à boire", "is_natural": True,
     "sensory_notes": "Noix de coco lactée, pulpe fraîche et douceur crémeuse."},
    # --- Pêches et fruits à noyau : thés glacés
    {"ref_code": "aroma-fruit-064", "name": "Pêche de vigne", "category": "Fruit à noyau",
     "application_type": "Prête à boire", "is_natural": True,
     "sensory_notes": "Pêche de vigne juteuse, peau veloutée, notes fruitées intenses et légèrement acidulées."},
    {"ref_code": "aroma-fruit-065", "name": "Nectarine jaune", "category": "Fruit à noyau",
     "application_type": "Prête à boire", "is_natural": True,
     "sensory_notes": "Nectarine jaune mûre, chair dorée, notes de pêche et d'abricot."},
    {"ref_code": "aroma-fruit-066", "name": "Pêche thé glacé", "category": "Fruit à noyau",
     "application_type": "Poudre à mélanger", "is_natural": False,
     "sensory_notes": "Pêche sucrée et ronde, conçue pour les thés glacés en poudre."},
    # --- Agrumes et tropicaux : sodas, eaux aromatisées, thés glacés
    {"ref_code": "aroma-citrus-067", "name": "Citron vert", "category": "Agrume",
     "application_type": "Prête à boire", "is_natural": True,
     "sensory_notes": "Citron vert zesté, fraîcheur vive et légère note épicée."},
    {"ref_code": "aroma-citrus-068", "name": "Orange douce", "category": "Agrume",
     "application_type": "Prête à boire", "is_natural": True,
     "sensory_notes": "Orange douce et juteuse, zeste frais, pour boissons troubles ou limpides."},
    {"ref_code": "aroma-citrus-069", "name": "Mandarine", "category": "Agrume",
     "application_type": "Poudre à mélanger", "is_natural": True,
     "sensory_notes": "Mandarine douce et parfumée, notes zestées et légèrement florales."},
    {"ref_code": "aroma-fruit-070", "name": "Mangue-passion", "category": "Fruit tropical",
     "application_type": "Prête à boire", "is_natural": True,
     "sensory_notes": "Mangue mûre et fruit de la passion, exotique, acidulé et juteux."},
    {"ref_code": "aroma-fruit-071", "name": "Fruit de la passion pétillant", "category": "Fruit tropical",
     "application_type": "Prête à boire", "is_natural": True,
     "sensory_notes": "Fruit de la passion vif et acidulé, notes tropicales intenses."},
    # --- Fragrances : fraîcheur, propre, florales, gourmandes
    {"ref_code": "fragrance-fresh-072", "name": "Bergamote fraîche", "category": "Hespéridé",
     "application_type": "Prête à boire", "is_natural": True,
     "sensory_notes": "Bergamote pétillante, zeste de citron et fond musqué propre."},
    {"ref_code": "fragrance-fresh-073", "name": "Citron vert et verveine", "category": "Hespéridé",
     "application_type": "Prête à boire", "is_natural": True,
     "sensory_notes": "Citron vert, verveine citronnée et feuilles vertes, fraîcheur tonique."},
    {"ref_code": "fragrance-fresh-074", "name": "Pamplemousse rose", "category": "Hespéridé",
     "application_type": "Prête à boire", "is_natural": False,
     "sensory_notes": "Pamplemousse rose juteux, notes acidulées et fond boisé clair."},
    {"ref_code": "fragrance-fresh-075", "name": "Eau fraîche marine", "category": "Aquatique",
     "application_type": "Prête à boire", "is_natural": False,
     "sensory_notes": "Fraîcheur marine et ozonique, notes d'embruns et bois flotté."},
    {"ref_code": "fragrance-fresh-076", "name": "Thé blanc", "category": "Frais",
     "application_type": "Prête à boire", "is_natural": False,
     "sensory_notes": "Thé blanc délicat, notes vertes et musc propre, fraîcheur douce."},
    {"ref_code": "fragrance-musk-077", "name": "Fleur de coton", "category": "Musqué",
     "application_type": "Prête à boire", "is_natural": False,
     "sensory_notes": "Coton propre, musc blanc et fleurs légères, effet linge frais."},
    {"ref_code": "fragrance-floral-078", "name": "Lavande fraîche", "category": "Aromatique",
     "application_type": "Prête à boire", "is_natural": True,
     "sensory_notes": "Lavande fraîche, notes aromatiques et camphrées, fond légèrement boisé."},
    {"ref_code": "fragrance-floral-079", "name": "Rose poudrée", "category": "Floral",
     "application_type": "Prête à boire", "is_natural": False,
     "sensory_notes": "Rose douce et poudrée, notes de violette et musc."},
    {"ref_code": "fragrance-amber-080", "name": "Vanille ambrée", "category": "Ambré",
     "application_type": "Prête à boire", "is_natural": False,
     "sensory_notes": "Vanille gourmande et ambrée, notes de fève tonka et de bois doux."},
]

# ref_code: (molécules clés, tenue thermique, mention UE, applications, points d'attention)
FLAVORS_EXTRA = {
    "aroma-dessert-051": (["furaneol", "maltol", "vanillin"], "bonne", "Arôme naturel",
        ["boissons protéinées", "boissons végétales", "cafés glacés en poudre"],
        ["Alternative sans lait au caramel beurre salé."]),
    "aroma-dessert-052": (["trimethylpyrazine", "vanillin", "diacetyl"], "bonne", "Arôme",
        ["boissons protéinées", "chocolats chauds", "boissons lactées en poudre"],
        ["Contient de la vanilline de synthèse : mention « arôme »."]),
    "aroma-dessert-053": (["trimethylpyrazine", "acetylpyrazine", "vanillin"], "bonne", "Arôme naturel de cacao",
        ["boissons lactées", "boissons végétales", "boissons protéinées prêtes à boire"],
        ["Stable en UHT : adapté aux boissons lactées longue conservation."]),
    "aroma-dessert-054": (["filbertone", "acetylpyrazine"], "bonne", "Arôme naturel de noisette",
        ["boissons végétales", "cafés glacés", "boissons lactées"],
        ["Profil obtenu par substances aromatisantes naturelles, sans pâte de noisette."]),
    "aroma-dessert-055": (["furfurylthiol", "trimethylpyrazine"], "moyenne", "Arôme naturel de café",
        ["cafés glacés", "boissons protéinées prêtes à boire", "boissons lactées"],
        ["Le 2-furfurylthiol est très puissant : respecter le dosage."]),
    "aroma-spice-056": (["vanillin"], "bonne", "Arôme naturel de vanille",
        ["boissons lactées", "boissons végétales", "boissons protéinées prêtes à boire"],
        ["Version liquide de la vanille, pour les boissons prêtes à boire."]),
    "aroma-spice-057": (["ethyl_vanillin", "maltol", "diacetyl"], "bonne", "Arôme",
        ["boissons protéinées", "boissons lactées en poudre", "cafés glacés en poudre"],
        ["Contient de l'éthylvanilline de synthèse : mention « arôme ». Profil économique."]),
    "aroma-tech-058": ([], "bonne", "Arôme naturel",
        ["boissons protéinées", "boissons végétales", "substituts de repas"],
        ["S'utilise en complément de l'arôme principal de la boisson, à faible dose."]),
    "aroma-fruit-059": (["isoamyl_acetate", "eugenol", "hexyl_acetate"], "moyenne", "Arôme naturel de banane",
        ["boissons protéinées", "smoothies en poudre", "boissons lactées en poudre"], []),
    "aroma-fruit-060": (["furaneol", "ethyl_butyrate", "methyl_cinnamate"], "moyenne",
        "Arôme naturel de fraise avec autres arômes naturels",
        ["boissons protéinées", "milkshakes en poudre", "boissons lactées en poudre"], []),
    "aroma-fruit-061": (["furaneol", "raspberry_ketone", "cassis_thiol"], "moyenne", "Arôme naturel",
        ["boissons protéinées", "boissons isotoniques en poudre", "boissons lactées en poudre"], []),
    "aroma-fruit-062": (["raspberry_ketone", "alpha_ionone", "beta_ionone"], "moyenne",
        "Arôme naturel de framboise avec autres arômes naturels",
        ["thés glacés", "eaux aromatisées", "boissons lactées"], []),
    "aroma-fruit-063": (["g_nonalactone", "d_decalactone"], "bonne", "Arôme naturel de noix de coco",
        ["boissons végétales", "smoothies", "boissons protéinées prêtes à boire"],
        ["Les lactones du coco sont stables à la chaleur."]),
    "aroma-fruit-064": (["g_decalactone", "g_undecalactone", "linalool"], "bonne",
        "Arôme naturel de pêche", ["thés glacés", "nectars", "eaux aromatisées"],
        ["Les lactones sont stables à la chaleur : adapté aux thés glacés UHT."]),
    "aroma-fruit-065": (["g_decalactone", "beta_ionone", "hexyl_acetate"], "bonne",
        "Arôme naturel de nectarine avec autres arômes naturels",
        ["thés glacés", "jus et nectars", "smoothies"],
        ["Profil pêche-abricot, stable en pasteurisation et en UHT."]),
    "aroma-fruit-066": (["g_undecalactone", "g_decalactone", "ethyl_butyrate"], "bonne", "Arôme",
        ["thés glacés en poudre", "boissons en poudre"],
        ["Version poudre économique : mention « arôme »."]),
    "aroma-citrus-067": (["citral", "limonene", "linalool"], "fragile", "Arôme naturel de citron vert",
        ["sodas", "limonades", "cocktails sans alcool"],
        ["Le citral est sensible au pH acide et à la lumière : emballage opaque conseillé."]),
    "aroma-citrus-068": (["limonene", "decanal", "linalool"], "moyenne", "Arôme naturel d'orange",
        ["jus et nectars", "sodas", "boissons lactées"],
        ["Version émulsion disponible pour les boissons troubles."]),
    "aroma-citrus-069": (["limonene", "dimethyl_anthranilate", "linalool"], "moyenne", "Arôme naturel de mandarine",
        ["boissons en poudre", "boissons isotoniques", "thés glacés en poudre"], []),
    "aroma-fruit-070": (["mercaptohexanol", "g_decalactone", "ethyl_butyrate"], "moyenne", "Arôme naturel",
        ["thés glacés", "smoothies", "boissons énergisantes"], []),
    "aroma-fruit-071": (["mercaptohexanol", "mercaptohexyl_acetate", "ethyl_butyrate"], "moyenne", "Arôme naturel",
        ["sodas", "boissons énergisantes", "eaux pétillantes"], []),
}

ALLERGENES_EXTRA = {
    "aroma-dessert-052": "Contient du lait (poudre de lait) — allergène de l'annexe II du Règlement (UE) 1169/2011.",
}

# ref_code: (famille Edwards, matières clés, allergènes UE à surveiller, usages)
FRAGRANCES_EXTRA = {
    "fragrance-fresh-072": ("Hespéridé (agrumes frais)", ["Huile de bergamote sans bergaptène", "Citron", "Muscs"],
        ["Limonène", "Linalol"], ["gels douche", "shampoings", "eaux de Cologne"]),
    "fragrance-fresh-073": ("Hespéridé aromatique (agrumes frais)", ["Citron vert", "Verveine", "Notes vertes"],
        ["Limonène", "Citral", "Géraniol"], ["gels douche", "savons liquides", "lingettes"]),
    "fragrance-fresh-074": ("Hespéridé (agrumes frais)", ["Pamplemousse", "Nootkatone", "Bois clairs"],
        ["Limonène"], ["gels douche", "déodorants", "parfums d'ambiance"]),
    "fragrance-fresh-075": ("Frais aquatique", ["Calone", "Notes ozoniques", "Bois flotté"],
        [], ["gels douche", "shampoings", "déodorants"]),
    "fragrance-fresh-076": ("Frais vert", ["Accord thé blanc", "Notes vertes", "Muscs"],
        [], ["savons", "gels douche", "crèmes pour le corps"]),
    "fragrance-musk-077": ("Musqué propre", ["Muscs blancs", "Aldéhydes", "Notes cotonneuses"],
        [], ["lessives", "assouplissants", "gels douche"]),
    "fragrance-floral-078": ("Aromatique (fougère)", ["Huile de lavandin", "Notes camphrées", "Bois"],
        ["Linalol", "Limonène", "Coumarine"], ["gels douche", "savons", "lessives"]),
    "fragrance-floral-079": ("Floral poudré", ["Notes de rose", "Ionones", "Muscs"],
        ["Géraniol", "Citronellol"], ["crèmes pour le corps", "savons", "parfums d'ambiance"]),
    "fragrance-amber-080": ("Oriental gourmand", ["Vanilline", "Fève tonka", "Bois doux"],
        ["Coumarine"], ["bougies", "crèmes pour le corps", "gels douche"]),
}

# Prix indicatifs SIMULÉS (€/kg, hors transport), pour illustrer le contrôle du prix cible
PRICES = {
    "aroma-spice-031": (60, 75), "aroma-spice-056": (65, 80), "aroma-spice-035": (90, 120),
    "aroma-floral-028": (50, 65), "aroma-floral-027": (45, 60), "aroma-dessert-040": (35, 45),
    "aroma-tech-058": (20, 26),
    "fragrance-fresh-045": (75, 95), "fragrance-woody-043": (70, 90), "fragrance-woody-049": (70, 90),
    "fragrance-woody-044": (55, 70),
}


def price_for(ref: str, natural: bool, powder: bool, fragrance: bool) -> tuple[int, int]:
    """Prix indicatif simulé : naturel plus cher que synthétique, liquide un peu plus que poudre."""
    if ref in PRICES:
        return PRICES[ref]
    if fragrance:
        return (40, 55) if natural else (30, 42)
    if not natural:
        return (15, 22)
    return (26, 34) if powder else (30, 40)

