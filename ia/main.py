"""API de l'équipe Data/IA : RAG sur le corpus SmartOrder (PostgreSQL/pgvector + Ollama).

Swagger : http://localhost:8000/docs — lancement : npm run ia:dev
"""

from __future__ import annotations

import difflib
import json
import math
import re
import unicodedata
from typing import Annotated, Any

import httpx
import psycopg
from fastapi import Depends, FastAPI, HTTPException, Security
from fastapi.security import APIKeyHeader
from pydantic import BaseModel, Field

import config
import flavors
import nota
import rag

if not config.API_KEY:
    raise RuntimeError("API_KEY manquante : copiez ia/.env.example en ia/.env.")

app = FastAPI(
    title="SmartOrder — IA Data",
    description="Recherche sémantique (pgvector) et réponses générées par un LLM Ollama "
    "à partir du corpus simulé de ia/data/ (sources : ia/data/SOURCES.md).",
    version="1.0.0",
)


# Déclarée comme schéma de sécurité : le Swagger affiche un bouton « Authorize » qui saisit
# la clé une seule fois pour toutes les routes, et la masque ensuite.
api_key_header = APIKeyHeader(
    name="x-api-key",
    auto_error=False,
    description="Clé partagée avec l'API Express (API_KEY dans ia/.env).",
)


def check_key(x_api_key: Annotated[str | None, Security(api_key_header)] = None) -> None:
    if x_api_key != config.API_KEY:
        raise HTTPException(401, "Clé d'API invalide")


Auth = Depends(check_key)

# Routes de l'interface Nota (compréhension, suggestion, synthèse) : voir nota.py
app.include_router(nota.router, dependencies=[Auth])

# --- Modèles ------------------------------------------------------------------------

BRIEF_FIELDS = ["application", "profil_olfactif", "volume", "prix_cible", "allergenes", "contraintes"]
# Le LLM n'extrait que ces deux champs ; les autres viennent de règles (pas d'invention de chiffres)
LLM_FIELDS = ["application", "profil_olfactif"]


class LiveBrief(BaseModel):
    application: str | None = None
    profil_olfactif: str | None = None
    volume: str | None = None
    prix_cible: str | None = None
    allergenes: str | None = None
    contraintes: str | None = None


class BriefRequest(BaseModel):
    message: str = Field(..., min_length=1, examples=["Je cherche un arôme vanille pour une boisson protéinée en poudre"])
    brief: LiveBrief = LiveBrief()


class MatchRequest(BaseModel):
    brief: LiveBrief


class Source(BaseModel):
    id: str
    section: str
    source: str
    score: float


class Recommendation(BaseModel):
    id: str = Field(description="ref_code de la référence")
    name: str
    justification: str
    price: str
    minimumVolume: str
    score: float
    details: str = Field("", description="Fiche technique complète, affichée par « Voir la fiche »")
    catalogId: int | None = Field(None, description="Identifiant catalog_items, pour demander un échantillon")
    packaging: str = Field("", description="Conditionnement proposé pour le volume du brief")
    quantityKg: int | None = Field(None, description="Quantité proposée pour la commande (kg)")
    overBudget: bool = Field(False, description="Prix indicatif au-dessus du prix cible du client")


class MatchResponse(BaseModel):
    recommendations: list[Recommendation]
    assistantMessage: str
    sources: list[Source]


class Question(BaseModel):
    question: str = Field(..., min_length=1, examples=["Quel arôme pêche résiste à un traitement UHT ?"])
    top_k: int = Field(config.TOP_K, ge=1, le=12)


class Answer(BaseModel):
    answer: str
    model: str
    sources: list[Source]


class Passage(Source):
    doc_type: str
    ref_code: str | None
    content: str


# --- Outils -------------------------------------------------------------------------


def normalize(text: str) -> str:
    return unicodedata.normalize("NFD", text).encode("ascii", "ignore").decode().lower()


def db() -> psycopg.Connection:
    try:
        return rag.connect()
    except psycopg.OperationalError as exc:
        raise HTTPException(503, f"PostgreSQL injoignable : {exc}") from exc


def run_search(conn: psycopg.Connection, query: str, top_k: int, **kwargs: Any) -> list[dict]:
    try:
        rows = rag.search(conn, query, top_k, **kwargs)
    except httpx.HTTPError as exc:
        raise HTTPException(502, f"Ollama injoignable ({config.OLLAMA_URL}) : {exc}") from exc
    except psycopg.errors.UndefinedTable as exc:
        raise HTTPException(503, "Base vide : lancez d'abord `npm run ia:ingest`.") from exc
    return rows


def to_source(row: dict) -> Source:
    return Source(id=row["id"], section=row["section"], source=row["source"], score=row["score"])


# --- Système ------------------------------------------------------------------------


@app.get("/health", tags=["système"])
def health() -> dict[str, Any]:
    """État de la base de connaissances et modèles utilisés (sans clé)."""
    with db() as conn:
        rag.ensure_schema(conn)
        rows = conn.execute(
            "SELECT doc_type, count(*) AS n FROM knowledge_chunks GROUP BY doc_type"
        ).fetchall()
    return {
        "status": "ok",
        "chunks": {r["doc_type"]: r["n"] for r in rows},
        "llm_model": config.LLM_MODEL,
        "embed_model": config.EMBED_MODEL,
    }


@app.post("/search", response_model=list[Passage], tags=["RAG"], dependencies=[Auth])
def search(body: Question) -> list[Passage]:
    """Passages retrouvés seulement (sans LLM), pour déboguer la recherche."""
    with db() as conn:
        rows = run_search(conn, body.question, body.top_k)
    return [Passage(**to_source(r).model_dump(), doc_type=r["doc_type"], ref_code=r["ref_code"],
                    content=r["content"]) for r in rows]


# --- Questions libres ---------------------------------------------------------------

ANSWER_PROMPT = """Tu es l'assistant technique de SmartOrder, une plateforme B2B de commande d'arômes et de fragrances.
Règles :
- Réponds UNIQUEMENT à partir des extraits fournis. Cite les références produit (ref_code) quand tu en recommandes.
- Si l'information n'est pas dans les extraits, dis-le simplement et propose de contacter l'interlocuteur commercial.
- N'invente jamais de prix, de délai ou de chiffre absent des extraits.
- Si la question n'a aucun rapport avec les arômes, les fragrances ou les commandes, réponds que tu ne traites que ces sujets.
- Réponds en français, en 2 à 5 phrases, sur un ton professionnel."""


# En dessous de ce score, aucun passage du corpus ne traite la question (mesuré : hors sujet ≤ 0,65,
# questions métier ≥ 0,71) : on répond sans appeler le LLM
OFF_TOPIC_SCORE = 0.68
OFF_TOPIC_ANSWER = ("Je suis l'assistant SmartOrder : je réponds uniquement aux questions sur les arômes, "
                    "les fragrances, leur réglementation et vos commandes d'échantillons.")
NOT_FOUND_ANSWER = ("Je ne trouve pas cette information précise dans nos documents. "
                    "Votre interlocuteur commercial pourra vous la confirmer.")
NUMBER_RE = re.compile(r"\d+(?:[.,]\d+)?")
# Vocabulaire du métier : une question qui l'emploie n'est jamais hors sujet, même avec un score faible
DOMAIN_RE = re.compile(
    r"\b(?:arome|aromes|fragrance|parfum|saveur|gout|odeur|note|reglement\w*|allergen\w*|etiquet\w*|"
    r"naturel|fema|gras|ifra|dosage|doser|echantillon\w*|command\w*|livraison|incoterm\w*|catalogue|"
    r"boisson\w*|uht|pasteuris\w*|emulsion|poudre|conservation|coumarine|limonene)\b"
)
_product_names: list[tuple[str, str]] = []
GENERIC_HEADS = {"fruit", "fleur", "jardin", "feuille", "zeste", "orange"}


def named_products(conn: psycopg.Connection, question: str) -> list[str]:
    """ref_code des produits du catalogue cités par leur nom dans la question."""
    if not _product_names:
        rows = conn.execute("SELECT section, ref_code FROM knowledge_chunks WHERE doc_type = 'fiche_produit'")
        _product_names.extend((normalize(r["section"]), r["ref_code"]) for r in rows.fetchall())
    question = normalize(question)
    # Le nom complet, ou son premier mot distinctif (« cannelle » pour « Cannelle de Ceylan »)
    found = []
    for name, ref in _product_names:
        head = name.split()[0]
        distinctive = len(head) >= 5 and head not in GENERIC_HEADS
        if name in question or (distinctive and re.search(rf"\b{re.escape(head)}\b", question)):
            found.append(ref)
    return found


def is_grounded(text: str, context: str) -> bool:
    """Garde-fou : chaque nombre cité par le LLM doit figurer dans les sources fournies."""
    known = {n.replace(",", ".") for n in NUMBER_RE.findall(context)}
    return all(n.replace(",", ".") in known for n in NUMBER_RE.findall(text))


@app.post("/answer", response_model=Answer, tags=["RAG"], dependencies=[Auth])
def answer(body: Question) -> Answer:
    """Répond à une question à partir des passages retrouvés (contrat utilisé par Express)."""
    with db() as conn:
        rows = run_search(conn, body.question, body.top_k)
        named = named_products(conn, body.question)
    in_domain = bool(named) or bool(DOMAIN_RE.search(normalize(body.question)))
    if not rows or (rows[0]["score"] < OFF_TOPIC_SCORE and not in_domain):
        return Answer(answer=OFF_TOPIC_ANSWER, model="garde-fou", sources=[])
    if named:
        # La question cite un produit : on ne donne au LLM que sa fiche (pas celles des voisins)
        rows = [r for r in rows if r["doc_type"] != "fiche_produit" or r["ref_code"] in named]
        if not any(r["ref_code"] in named for r in rows):
            with db() as conn:
                rows = run_search(conn, body.question, len(named), doc_types=["fiche_produit"],
                                  where="ref_code = ANY(%s)", params=[named]) + rows
    context = "\n\n---\n\n".join(f"[{r['section']} — {r['source']}]\n{r['content']}" for r in rows)
    try:
        text = rag.chat([
            {"role": "system", "content": ANSWER_PROMPT},
            {"role": "user", "content": f"Extraits :\n\n{context}\n\nQuestion : {body.question}"},
        ])
    except httpx.HTTPError as exc:
        raise HTTPException(502, f"Erreur Ollama : {exc}") from exc
    if not is_grounded(text, context + body.question):
        text = NOT_FOUND_ANSWER
    return Answer(answer=text, model=config.LLM_MODEL, sources=[to_source(r) for r in rows])


# --- Brief : extraction des informations du client ----------------------------------

BRIEF_SCHEMA = {
    "type": "object",
    "properties": {field: {"type": ["string", "null"]} for field in LLM_FIELDS},
    "required": LLM_FIELDS,
}

BRIEF_PROMPT = """Tu extrais deux informations du message d'un client B2B d'un fournisseur d'arômes et de fragrances :
- application : le produit fini dans lequel l'arôme ou la fragrance sera utilisé, avec son format s'il est donné.
- profil_olfactif : les goûts, notes ou odeurs recherchés.
Recopie les mots du client. Si une information n'est pas dans le message, mets null. N'invente rien.
Réponds uniquement avec l'objet JSON."""

VOLUME_RE = re.compile(r"\d[\d\s.,]*\s?(?:kg|kilos?|tonnes?|t\b|litres?|l\b)", re.IGNORECASE)
PRICE_RE = re.compile(r"\d[\d\s.,]*\s?(?:€|euros?)(?:\s?/\s?kg)?", re.IGNORECASE)
PLACEHOLDER_FOR = {"allergenes": "Aucune exclusion demandée", "contraintes": "Aucune contrainte particulière"}
PLACEHOLDERS = {"Non précisé", "Aucune exclusion demandée", "Aucune contrainte particulière"}
NEGATIVE_RE = re.compile(
    r"^(?:non(?: merci)?|aucun\w*|rien|ras|neant|néant|pas d.allerg\w*|pas de contraintes?)\W*$", re.IGNORECASE
)
# Allergènes de l'annexe II du Règlement (UE) 1169/2011, tels qu'un client les écrit
ALLERGEN_TERMS = {
    "lait": "lait", "lactose": "lait", "laitier": "lait", "gluten": "gluten", "ble": "gluten",
    "fruits a coque": "fruits à coque", "noix": "fruits à coque", "noisette": "fruits à coque",
    "amande": "fruits à coque", "arachide": "arachides", "cacahuete": "arachides", "soja": "soja",
    "oeuf": "œufs", "sesame": "sésame", "celeri": "céleri", "moutarde": "moutarde",
    "sulfite": "sulfites", "lupin": "lupin", "poisson": "poisson", "crustace": "crustacés",
    "mollusque": "mollusques",
}


def align_to_message(value: str, message: str) -> str:
    """Remplace les mots déformés par le LLM (« franche ») par ceux du client (« fraîche »)."""
    words = re.findall(r"[\w'’-]+", message)
    by_norm = {normalize(w): w for w in words}

    def fix(match: re.Match) -> str:
        word = match.group(0)
        if len(word) < 4 or normalize(word) in by_norm:
            return word
        close = difflib.get_close_matches(normalize(word), by_norm, n=1, cutoff=0.75)
        return by_norm[close[0]] if close else word

    return re.sub(r"[\w'’-]+", fix, value)


def rule_based(message: str) -> dict[str, str]:
    found: dict[str, str] = {}
    norm = normalize(message)
    if m := VOLUME_RE.search(message):
        found["volume"] = m.group(0).strip()
    if m := PRICE_RE.search(message):
        found["prix_cible"] = m.group(0).strip()
    if re.search(r"sans allergen|aucun allergen|pas d.allergen", norm):
        found["allergenes"] = "Sans allergène à déclarer"
    elif re.search(r"\b(?:sans|pas de|pas d'|exclure|eviter|allergi\w*|intoleran\w*)\b", norm):
        named = sorted({label for word, label in ALLERGEN_TERMS.items() if re.search(rf"\b{word}", norm)})
        if named:
            found["allergenes"] = "Sans " + ", ".join(named)
    tags = [label for pattern, label in [
        (r"\bnaturel", "naturel"), (r"\bbio\b|biologique", "bio"), (r"vegan|vegetal", "végétal"),
        (r"sans sucre", "sans sucre"), (r"\buht\b", "UHT"), (r"pasteuris", "pasteurisation"),
        (r"halal", "halal"), (r"casher|kasher", "casher"),
    ] if re.search(pattern, norm)]
    if tags:
        found["contraintes"] = ", ".join(tags)
    return found


@app.post("/brief", response_model=LiveBrief, tags=["assistant"], dependencies=[Auth])
def update_brief(body: BriefRequest) -> LiveBrief:
    """Met à jour le brief à partir du nouveau message du client."""
    brief = body.brief.model_dump()
    message = body.message.strip()
    is_first = all(v is None for v in brief.values())
    # Le front pose une question sur le premier champ vide : le message y répond
    answered = None if is_first else next((f for f in BRIEF_FIELDS if brief[f] is None), None)

    extracted = rag.chat_json(
        [{"role": "system", "content": BRIEF_PROMPT},
         {"role": "user", "content": f"Brief actuel : {brief}\nNouveau message du client : {message}"}],
        BRIEF_SCHEMA,
    ) or {}
    extracted = {k: align_to_message(v.strip(), message) for k, v in extracted.items()
                 if k in LLM_FIELDS and isinstance(v, str) and v.strip() and v.strip().lower() != "null"}
    rules = rule_based(message)

    for field, value in {**extracted, **rules}.items():
        current = brief[field]
        if current is None or current in PLACEHOLDERS:
            brief[field] = value
        elif field == "contraintes" and value not in current:
            brief[field] = f"{current}, {value}"

    if is_first and brief["application"] is None:
        brief["application"] = message
    if answered and brief[answered] is None:
        if NEGATIVE_RE.match(message):
            brief[answered] = PLACEHOLDER_FOR.get(answered, "Non précisé")
        elif not rules.keys() - {answered}:
            # Le client répond à la question posée… sauf s'il parle d'autre chose
            if answered not in ("volume", "prix_cible") or re.search(r"\d", message):
                brief[answered] = message
            elif brief["profil_olfactif"]:
                brief["profil_olfactif"] = f"{brief['profil_olfactif']}, {message}"
    return LiveBrief(**brief)


# --- Match : recommandations du catalogue -------------------------------------------

FRAGRANCE_WORDS = re.compile(
    r"\b(?:savons?|shampo\w*|gel douche|douche|lessives?|assouplissants?|parfums?|bougies?|"
    r"cremes? (?:pour|hydratante|corps|visage|mains)|cosmetiques?|deodorants?|ambiance|lingettes?|"
    r"eau de toilette|cologne|fragrances?)\b"
)
FLAVOR_WORDS = re.compile(
    r"\b(?:boissons?|aromes?|gouts?|saveurs?|alimentaires?|sirops?|sodas?|jus|the|cafe|lait\w*|"
    r"proteine\w*|yaourts?|dessert|smoothies?|limonades?)\b"
)
POWDER_WORDS = re.compile(r"poudre|diluer|reconstitu|melanger|sachet")
RTD_WORDS = re.compile(r"pret a boire|rtd|bouteille|canette|soda|jus|the glace|limonade|nectar|smoothie")

STOPWORDS = {"pour", "avec", "sans", "dans", "une", "des", "aux", "arome", "aromes", "produit",
             "cherche", "souhaite", "voudrais", "besoin", "plus", "tres", "bien", "possible",
             "boisson", "boissons", "fragrance", "fragrances", "note", "notes"}

FOLLOWUPS = {
    "application": "Dans quelle application ce profil sera-t-il utilisé ?",
    "profil_olfactif": "Quelles notes souhaitez-vous retrouver dans ce profil ?",
    "volume": "Quel volume prévisionnel souhaitez-vous pour ce lancement ?",
    "prix_cible": "Avez-vous un prix cible indicatif par kilogramme ?",
    "allergenes": "Y a-t-il des allergènes à exclure de la formule ?",
    "contraintes": "Avez-vous d'autres contraintes (naturel, certification ou procédé) ?",
}

MATCH_SCHEMA = {
    "type": "object",
    "properties": {
        "justifications": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"ref_code": {"type": "string"}, "texte": {"type": "string"}},
                "required": ["ref_code", "texte"],
            },
        },
    },
    "required": ["justifications"],
}

MATCH_PROMPT = """Tu es un conseiller aromaticien B2B. On te donne le brief du client et des fiches produits.
Pour chaque fiche, écris une justification d'une phrase (25 mots maximum) qui explique en quoi ce produit
répond au brief. Commence directement par l'atout du produit ; ne répète ni son nom ni son code.
Ne décris que ce qui est écrit dans la fiche : si le produit ne correspond pas à une partie du brief,
n'affirme pas le contraire. En français. Réponds uniquement avec l'objet JSON."""


def minimum_volume(meta: dict) -> int | None:
    m = re.search(r"minimale de commande (\d+) kg", meta.get("conditionnement", ""))
    return int(m.group(1)) if m else None


def parse_kg(text: str | None) -> float | None:
    """« 800 kg », « 1,5 tonne », « 2 t », « 500 litres » (densité ≈ 1) → kilogrammes."""
    m = re.search(r"(\d+(?:[.,]\d+)?)\s*(kg|kilos?|tonnes?|t\b|litres?|l\b)?", normalize(text or ""))
    if not m:
        return None
    value = float(m.group(1).replace(",", "."))
    return value * 1000 if (m.group(2) or "").startswith("t") else value


def parse_price(text: str | None) -> float | None:
    m = re.search(r"(\d+(?:[.,]\d+)?)", text or "")
    return float(m.group(1).replace(",", ".")) if m else None


def packaging_plan(meta: dict, volume_kg: float | None) -> str:
    """Conditionnement proposé : le plus grand contenant de la fiche, en nombre d'unités."""
    sizes = sorted({int(n) for n in re.findall(r"(\d+) kg", meta.get("conditionnement", "").split(";")[0])})
    if not sizes:
        return meta.get("conditionnement", "")
    container = "sacs" if "Sacs" in meta.get("conditionnement", "") else "bidons"
    if not volume_kg:
        return f"{container.capitalize()} de {' ou '.join(map(str, sizes))} kg"
    size = sizes[-1]
    return f"{math.ceil(volume_kg / size)} {container} de {size} kg"


def fallback_justification(meta: dict) -> str:
    profil = meta.get("profil_sensoriel") or meta.get("profil_olfactif") or ""
    applications = ", ".join(meta.get("applications_suggerees", [])[:2])
    return f"{profil} Adapté notamment aux {applications}." if applications else profil


def technical_advice(meta: dict, needs_heat_stability: bool) -> str:
    """Conseil technique recopié de la fiche : jamais reformulé par le LLM, donc toujours exact."""
    parts = []
    if needs_heat_stability and meta.get("tenue_thermique"):
        parts.append(meta["tenue_thermique"])
    elif meta.get("points_attention") and meta.get("categorie") == "Flavor":
        parts.append(meta["points_attention"][0])
    parts.append(f"Dosage recommandé : {meta.get('dosage_recommande', 'voir la fiche').rstrip('.')}.")
    return " ".join(parts)


def exclusion_reason(meta: dict, category: str, wants_natural: bool, wants_no_allergen: bool,
                     excluded_allergens: set[str]) -> str | None:
    """Raison pour laquelle une fiche ne respecte pas le brief, ou None si elle convient."""
    if wants_natural and not meta.get("naturel"):
        return "arôme de synthèse, non naturel" if category == "Flavor" else "composition non naturelle"
    declared = fiche_allergens(meta)
    if wants_no_allergen and declared:
        if category == "Fragrance":
            return "allergènes à déclarer : " + meta["allergenes"].split(":", 1)[-1].strip(" .")
        return "allergène déclaré"
    conflict = next((a for a in excluded_allergens if a in declared), None)
    return f"contient : {conflict}" if conflict else None


def valid_justification(text: str | None, row: dict, terms: set[str]) -> str | None:
    """Écarte les justifications vides, trop longues, qui citent un code produit, ou qui prêtent au
    produit une caractéristique du brief absente de sa fiche (ex. « agrumes » pour un cèdre)."""
    if not text or len(text) > 260 or re.search(r"(?:aroma|fragrance)-[a-z]+-\d{3}", text):
        return None
    fiche = normalize(row["content"])
    claimed = {stem(w) for w in re.findall(r"[a-z]{4,}", normalize(text))}
    if any(term in claimed and term not in fiche for term in terms):
        return None
    return text


def fiche_allergens(meta: dict) -> str:
    text = normalize(meta.get("allergenes", ""))
    return "" if text.startswith(("aucun", "sans allergene")) else text


# --- Pertinence : le profil demandé, avec le vocabulaire du métier --------------------

# Un mot du client élargi aux termes des fiches qui y répondent
SYNONYMS = {
    "gourmand": ["gourmand", "vanille", "caramel", "chocolat", "cacao", "noisette", "praline", "miel", "biscuit"],
    "agrumes": ["agrume", "citron", "orange", "bergamote", "pamplemousse", "yuzu", "mandarine", "hesperide"],
    "rouges": ["fruit rouge", "fraise", "framboise", "cassis", "cerise", "myrtille"],
    "exotique": ["tropical", "mangue", "passion", "ananas", "goyave", "litchi", "coco"],
    "tropical": ["tropical", "mangue", "passion", "ananas", "goyave", "litchi", "coco"],
    "fraiche": ["frais", "fraicheur", "hesperide", "aquatique", "marine", "agrume"],
    "frais": ["frais", "fraicheur", "hesperide", "aquatique", "marine", "agrume"],
    "fraicheur": ["frais", "fraicheur", "hesperide", "aquatique", "marine", "agrume"],
    "boise": ["bois", "cedre", "santal", "vetiver", "patchouli"],
    "floral": ["floral", "fleur", "rose", "jasmin", "pivoine", "neroli", "lavande"],
    "fleuri": ["floral", "fleur", "rose", "jasmin", "pivoine", "neroli", "lavande"],
    "propre": ["propre", "musc", "coton", "linge"],
    "peche": ["peche", "nectarine"],
    "chocolat": ["chocolat", "cacao"],
    "masque": ["masque", "masquant", "amertume", "carton", "attenue"],
    "masquer": ["masque", "masquant", "amertume", "carton", "attenue"],
}
PROFILE_STOPWORDS = {"gout", "gouts", "saveur", "odeur", "note", "notes", "profil", "plutot", "assez", "tres",
                     "avec", "pour", "sans", "dans", "aux", "des", "une", "qui", "que", "leger", "legere",
                     "arome", "aromes", "fragrance", "parfum", "type", "style", "naturel", "naturelle",
                     "fruit", "fruits"}


def stem(word: str) -> str:
    """Racine d'un mot (« vanillee » → « vanil ») ; une expression reste entière."""
    return word if " " in word or len(word) <= 5 else word[:5]


def profile_concepts(profile: str | None) -> list[list[str]]:
    """Chaque mot significatif du profil devient un concept : lui-même, ou ses synonymes métier."""
    concepts = []
    for word in re.findall(r"[a-z]{4,}", normalize(profile or "")):
        if word in PROFILE_STOPWORDS:
            continue
        key = next((k for k in SYNONYMS if stem(k) == stem(word)), None)
        concepts.append(SYNONYMS[key] if key else [word])
    return concepts


def descriptive_text(row: dict) -> str:
    meta = row["metadata"]
    return normalize(" ".join([
        row["section"], meta.get("famille", ""), meta.get("famille_olfactive", ""),
        meta.get("profil_sensoriel") or meta.get("profil_olfactif") or "",
        " ".join(meta.get("points_attention", [])), " ".join(meta.get("matieres_cles", [])),
    ]))


def concept_hits(concepts: list[list[str]], text: str) -> int:
    return sum(1 for terms in concepts if any(stem(t) in text for t in terms))


@app.post("/match", response_model=MatchResponse, tags=["assistant"], dependencies=[Auth])
def match(body: MatchRequest) -> MatchResponse:
    """Recommande jusqu'à trois références qui correspondent vraiment au brief."""
    brief = body.brief
    context_text = " ".join(filter(None, [brief.application, brief.profil_olfactif, brief.contraintes]))
    if not context_text:
        return MatchResponse(recommendations=[], assistantMessage=FOLLOWUPS["application"], sources=[])
    norm = normalize(context_text)
    category = "Fragrance" if FRAGRANCE_WORDS.search(norm) and not FLAVOR_WORDS.search(norm) else "Flavor"
    wanted_format = ("Poudre à mélanger" if POWDER_WORDS.search(norm)
                     else "Prête à boire" if RTD_WORDS.search(norm) else None)
    wants_natural = "naturel" in normalize(brief.contraintes or "")
    needs_heat_stability = bool(re.search(r"\buht\b|sterilis|cuisson|hot fill", norm))
    allergen_brief = normalize(brief.allergenes or "")
    wants_no_allergen = "sans allergene" in allergen_brief
    excluded_allergens = set() if "aucun" in allergen_brief else {
        normalize(label) for word, label in ALLERGEN_TERMS.items() if re.search(rf"\b{word}", allergen_brief)
    }
    volume_kg = parse_kg(brief.volume)
    target_price = parse_price(brief.prix_cible)
    concepts = profile_concepts(brief.profil_olfactif)
    application_terms = {stem(w) for w in re.findall(r"[a-z]{4,}", normalize(brief.application or ""))
                         if w not in STOPWORDS}

    with db() as conn:
        candidates = run_search(conn, context_text, 30, doc_types=["fiche_produit"],
                                where="metadata->>'categorie' = %s", params=[category])
        guides = run_search(conn, context_text, 2, doc_types=["guide", "reglementation"])
        catalog_ids = {r["ref_code"]: r["id"] for r in conn.execute(
            "SELECT ref_code, id FROM catalog_items WHERE ref_code = ANY(%s)",
            [[c["ref_code"] for c in candidates]]).fetchall()}

    # 1. Score de pertinence : sens (vecteurs) + profil + application + contraintes techniques
    scored = []
    for row in candidates:
        meta = row["metadata"]
        row["profile_hits"] = concept_hits(concepts, descriptive_text(row))
        applications = normalize(" ".join(meta.get("applications_suggerees", [])))
        app_hits = sum(1 for t in application_terms if t in applications)
        bonus = 0.07 * min(row["profile_hits"], 3) + 0.03 * min(app_hits, 2)
        if wanted_format and meta.get("format_application"):
            # Un arôme liquide ne convient pas à un mélange sec, et inversement
            bonus += 0.05 if meta["format_application"] == wanted_format else -0.06
        if needs_heat_stability:
            tenue = meta.get("tenue_thermique", "")
            bonus += 0.05 if tenue.startswith("Stable") else -0.05 if tenue.startswith("Fragile") else 0
        row["over_budget"] = bool(target_price and meta.get("prix_min_eur_kg", 0) > target_price)
        if row["over_budget"]:
            bonus -= 0.08
        row["relevance"] = round(max(min(row["score"] + bonus, 0.99), 0.0), 4)
        scored.append(row)
    scored.sort(key=lambda item: item["relevance"], reverse=True)

    # 2. Un masquant n'est pas un goût : il est conseillé en complément, pas classé parmi les arômes
    complement = next((r for r in scored if r["metadata"].get("famille") == "Masquant"
                       and re.search(r"masqu|amertume|proteine", norm)), None)
    scored = [r for r in scored if r["metadata"].get("famille") != "Masquant"]

    # 3. Hors profil : une référence qui ne partage aucun concept du profil demandé n'est pas proposée
    if concepts and any(r["profile_hits"] for r in scored):
        scored = [r for r in scored if r["profile_hits"]]

    # 4. Contraintes du client : on écarte, et on explique (parmi les pistes que le client aurait vues)
    top: list[dict] = []
    discarded: list[str] = []
    for position, row in enumerate(scored):
        if len(top) == 3 and position >= 5:
            break
        reason = exclusion_reason(row["metadata"], category, wants_natural, wants_no_allergen, excluded_allergens)
        if reason:
            discarded.append(f"{row['section']} ({reason})")
        elif len(top) < 3:
            top.append(row)

    fiches = "\n\n".join(f"[{r['ref_code']}]\n{r['content']}" for r in top)
    extraits = "\n\n".join(f"[{g['section']}]\n{g['content'][:900]}" for g in guides)
    generated = rag.chat_json(
        [{"role": "system", "content": MATCH_PROMPT},
         {"role": "user", "content": f"Brief : {brief.model_dump()}\n\nFiches :\n{fiches}"}],
        MATCH_SCHEMA,
    ) or {}
    sources_text = f"{fiches}\n{extraits}\n{brief.model_dump()}"
    justifications = {
        j.get("ref_code"): j.get("texte", "").strip()
        for j in generated.get("justifications", [])
        if isinstance(j, dict) and is_grounded(j.get("texte", ""), sources_text)
    }
    concept_stems = {stem(t) for terms in concepts for t in terms}

    recommendations = []
    for row in top:
        meta = row["metadata"]
        moq = minimum_volume(meta)
        recommendations.append(Recommendation(
            id=row["ref_code"],
            name=row["section"],
            justification=valid_justification(justifications.get(row["ref_code"]), row, concept_stems)
            or fallback_justification(meta),
            price=f"{meta['prix_min_eur_kg']} à {meta['prix_max_eur_kg']}" if meta.get("prix_min_eur_kg") else "Sur devis",
            minimumVolume=str(moq) if moq else "Sur devis",
            score=row["relevance"],
            details=row["content"],
            catalogId=catalog_ids.get(row["ref_code"]),
            packaging=packaging_plan(meta, volume_kg),
            quantityKg=int(volume_kg) if volume_kg else moq,
            overBudget=row["over_budget"],
        ))

    next_field = next((f for f in BRIEF_FIELDS if getattr(brief, f) is None), None)
    if not recommendations:
        closing = ("Aucune référence ne respecte toutes vos contraintes. "
                   "Pouvez-vous assouplir l'une d'elles (naturel, allergènes, format) ?")
    elif next_field:
        closing = FOLLOWUPS[next_field]
    else:
        closing = ("Votre brief est complet. Demandez un échantillon de la référence qui vous intéresse : "
                   "vous pourrez ensuite la commander depuis « Mes demandes ».")

    parts = []
    if recommendations:
        best = recommendations[0]
        parts.append(f"Meilleure piste : {best.name} (réf. {best.id}). {best.justification}")
        if len(recommendations) > 1:
            others = " ; ".join(f"{r.name} ({short_reason(r, top[i + 1])})"
                                for i, r in enumerate(recommendations[1:]))
            parts.append(f"Autres options : {others}.")
        if concepts and len(recommendations) < 3:
            parts.append(f"Seules {len(recommendations)} référence(s) du catalogue correspondent vraiment "
                         f"à ce profil : je ne complète pas avec des références hors sujet.")
        parts.append(f"Conseil technique : {technical_advice(top[0]['metadata'], needs_heat_stability)}")
        if complement and not exclusion_reason(complement["metadata"], category, wants_natural,
                                               wants_no_allergen, excluded_allergens):
            parts.append(f"En complément : {complement['section']} (réf. {complement['ref_code']}), "
                         f"{complement['metadata']['profil_sensoriel'][0].lower()}"
                         f"{complement['metadata']['profil_sensoriel'][1:]}")
        if volume_kg or target_price:
            parts.append(order_summary(recommendations, top, volume_kg, target_price))
        respected = []
        if wants_natural:
            respected.append("naturel uniquement" if category == "Fragrance"
                             else "arômes naturels uniquement (mention UE « arôme naturel »)")
        if excluded_allergens:
            respected.append((brief.allergenes or "").strip().lower())
        if wants_no_allergen:
            respected.append("aucun allergène à déclarer")
        if respected:
            parts.append("Contraintes respectées par toutes les pistes : " + " ; ".join(respected) + ".")
    if wants_no_allergen and category == "Fragrance" and any("Limonène" in d for d in discarded):
        parts.append("À savoir : les huiles d'agrumes contiennent naturellement du limonène et du linalol, "
                     "allergènes à déclarer sur l'étiquette d'un cosmétique (Règlement (CE) 1223/2009). "
                     "Une note agrumes sans allergène à déclarer n'existe donc pas dans le catalogue : "
                     "voici les alternatives les plus proches.")
    if discarded:
        shown = " ; ".join(discarded[:3])
        more = f" et {len(discarded) - 3} autre(s)" if len(discarded) > 3 else ""
        parts.append(f"J'ai écarté : {shown}{more}.")
    parts.append(closing)
    message = "\n\n".join(parts)

    return MatchResponse(
        recommendations=recommendations,
        assistantMessage=message,
        sources=[to_source(r) for r in top + guides],
    )


def short_reason(rec: Recommendation, row: dict) -> str:
    """Ce qui distingue une option secondaire : format, naturalité, prix."""
    meta = row["metadata"]
    bits = [meta.get("format_application", "").lower() or meta.get("famille_olfactive", "").lower()]
    bits.append("naturel" if meta.get("naturel") else "synthèse, plus économique")
    bits.append(f"{rec.price} €/kg")
    return ", ".join(b for b in bits if b)


def order_summary(recs: list[Recommendation], rows: list[dict], volume_kg: float | None,
                  target_price: float | None) -> str:
    best, meta = recs[0], rows[0]["metadata"]
    lines = []
    if volume_kg:
        moq = minimum_volume(meta)
        moq_txt = f" (minimum de commande {moq} kg respecté)" if moq and volume_kg >= moq else (
            f" (attention : en dessous du minimum de commande de {moq} kg)" if moq else "")
        lines.append(f"pour {int(volume_kg)} kg de {best.name}, prévoir {best.packaging}{moq_txt}")
    if target_price:
        within = [r.name for r in recs if not r.overBudget]
        above = [f"{r.name} ({r.price} €/kg)" for r in recs if r.overBudget]
        if within:
            lines.append(f"dans votre prix cible de {target_price:g} €/kg : {', '.join(within)}")
        if above:
            lines.append(f"au-dessus : {', '.join(above)}")
    return "Commande : " + " ; ".join(lines) + ". Prix indicatifs, confirmés sur devis."


# --- Parcours client (écran de référence) : critères et proximité sémantique --------


class CriteriaRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000,
                      examples=["Un arôme vanille naturel pour une boisson protéinée en poudre"])
    families: list[str] = Field(..., description="Familles connues du catalogue")
    applications: list[str] = Field(..., description="Applications connues du catalogue")


class CriteriaResponse(BaseModel):
    family: str | None = None
    format: str | None = None
    natural: bool | None = None
    application: str | None = None
    custom: bool = False


CRITERIA_PROMPT = """Tu extrais deux critères de la demande d'arôme alimentaire d'un acheteur B2B.
- family : la famille de goût demandée, parmi la liste des familles. Un mot vague comme « gourmand »,
  « fruité » ou « original » ne désigne pas une famille : mets null.
- application : le produit fini du client, parmi la liste des applications ; null si aucune ne correspond.
N'invente rien : une information absente de la demande vaut null. Réponds uniquement avec l'objet JSON."""


CRITERIA_EXAMPLES = [
    ("Un goût gourmand pour un yaourt", {"family": None, "application": "produit laitier"}),
    ("Une note de fruits des bois pour un smoothie", {"family": "fruits rouges", "application": "jus et smoothie"}),
    ("Quelque chose d'exotique pour une boisson énergisante",
     {"family": "fruits tropicaux", "application": "boisson énergisante"}),
    ("Un arôme pour notre nouvelle gamme", {"family": None, "application": None}),
]


@app.post("/criteria", response_model=CriteriaResponse, tags=["parcours"], dependencies=[Auth])
def criteria(body: CriteriaRequest) -> CriteriaResponse:
    """Qwen lit la demande libre ; la famille qu'il propose n'est retenue que si la recherche
    vectorielle la confirme (les fiches les plus proches de la demande sont de cette famille)."""
    schema = {
        "type": "object",
        "properties": {
            "family": {"enum": [*body.families, None]},
            "application": {"enum": [*body.applications, None]},
        },
        "required": ["family", "application"],
    }
    messages = [{"role": "system", "content": CRITERIA_PROMPT + f"\nFamilles : {body.families}"
                 f"\nApplications : {body.applications}"}]
    for text, answer in CRITERIA_EXAMPLES:
        messages += [{"role": "user", "content": text},
                     {"role": "assistant", "content": json.dumps(answer, ensure_ascii=False)}]
    messages.append({"role": "user", "content": body.text})
    raw = rag.chat_json(messages, schema) or {}

    family = raw.get("family") if raw.get("family") in body.families else None
    if family:
        with db() as conn:
            nearest = run_search(conn, body.text, 3, doc_types=["fiche_produit"],
                                 where="metadata->>'categorie' = 'Flavor'")
        nearest_families = {flavors.family_for(r["metadata"] | {"nom": r["section"]}) for r in nearest}
        if family not in nearest_families:
            family = None  # le modèle et la recherche ne concordent pas : on posera la question
    return CriteriaResponse(
        family=family,
        application=raw.get("application") if raw.get("application") in body.applications else None,
    )


class SimilarityRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)
    codes: list[str] = Field(..., max_length=200, description="Codes des fiches à comparer")


@app.post("/similarity", response_model=dict[str, float], tags=["parcours"], dependencies=[Auth])
def similarity(body: SimilarityRequest) -> dict[str, float]:
    """Proximité sémantique (cosinus, 1 = identique) entre la demande et chaque fiche (RAG pgvector)."""
    if not body.codes:
        return {}
    with db() as conn:
        rows = run_search(conn, body.text, len(body.codes), doc_types=["fiche_produit"],
                          where="ref_code = ANY(%s)", params=[body.codes])
    return {r["ref_code"]: r["score"] for r in rows}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
