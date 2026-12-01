"""Routes IA de l'interface Nota : Qwen comprend la demande et rédige ; il ne calcule rien.

Les vocabulaires (familles, notes, produits…) viennent de l'API Express, qui les tient du moteur de règles :
ce service ne connaît aucune valeur en dur et ne peut renvoyer qu'une valeur de ces listes. Chaque critère
doit être justifié par les mots exacts de la demande ; sans ces mots, il est écarté (anti-invention).
Toute panne du modèle est renvoyée en 503 : l'API et l'écran la signalent, rien n'est masqué.
"""

from __future__ import annotations

import json
import time
import unicodedata
from typing import Any, Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

import config
import rag

router = APIRouter(prefix="/nota", tags=["nota"])

SINGLE_SLOTS = ("family", "product", "format", "natural", "target", "stage")
LIST_SLOTS = ("notes", "claims", "profile")
LANGS = {"fr": "français", "en": "anglais", "de": "allemand", "es": "espagnol", "it": "italien"}


class VocabItem(BaseModel):
    id: str = Field(..., max_length=60)
    label: str = Field(..., max_length=120)


class UnderstandRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=2000)
    lang: str | None = Field(None, max_length=5)
    vocab: dict[str, list[VocabItem]] = Field(..., description="Valeurs permises par critère")


class UnderstandResponse(BaseModel):
    slots: dict[str, Any] = Field(description="Critères retenus, valeurs prises dans le vocabulaire")
    evidence: dict[str, str] = Field(description="Mots de la demande qui justifient chaque critère")
    rejected: list[str] = Field(description="Critères proposés par le modèle mais non justifiés par le texte")
    model: str
    elapsed_ms: int


class SuggestRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=200)
    slot: str = Field(..., max_length=30)
    options: list[VocabItem] = Field(..., min_length=1, max_length=80)
    lang: str | None = Field(None, max_length=5)


class SuggestResponse(BaseModel):
    value: str | None = Field(description="Option la plus proche, ou null si aucune ne convient")
    confident: bool
    model: str


class SynthesisRequest(BaseModel):
    verbatim: str = Field(..., max_length=2000)
    lang: str | None = Field(None, max_length=5)
    understood: list[str] = Field(default_factory=list, max_length=30)
    missing: list[str] = Field(default_factory=list, max_length=30)
    considered: list[str] = Field(default_factory=list, max_length=10)
    note: str | None = Field(None, max_length=1000)


class SynthesisResponse(BaseModel):
    text: str
    model: str


def plain(text: str) -> str:
    """Minuscules sans accents, pour vérifier qu'une citation figure bien dans la demande."""
    folded = unicodedata.normalize("NFKD", text.lower())
    return " ".join("".join(c for c in folded if not unicodedata.combining(c)).split())


def grounded(quote: str, text: str) -> bool:
    quote = plain(quote).strip(" .,;:!?\"'«»")
    return len(quote) >= 2 and quote in plain(text)


def call_model(messages: list[dict[str, str]], schema: dict[str, Any]) -> dict[str, Any]:
    try:
        return rag.chat_json_strict(messages, schema)
    except rag.ModelError as error:
        raise HTTPException(status_code=503, detail=f"Modèle {config.LLM_MODEL} indisponible : {error}") from error


UNDERSTAND_PROMPT = """Tu lis la demande d'un client B2B qui veut un arôme alimentaire pour une boisson.
La demande peut être en français, anglais, allemand, espagnol ou italien.
Pour chaque critère, choisis uniquement un identifiant de la liste fournie, ou null s'il n'est pas exprimé.
Ne devine rien : un critère absent de la demande reste null (ou liste vide).
- notes : les saveurs citées (fraise, vanille…), traduites vers les identifiants de la liste.
- family : seulement si la demande nomme une famille sans saveur précise (ex. « agrumes », « quelque chose d'exotique »).
- natural : "exige" si le client veut du naturel ou du bio, "indifferent" s'il dit que ça lui est égal.
- claims : végan, halal, sans sucre, bio… seulement si c'est demandé.
- unitsPerYear : nombre d'unités (bouteilles, sachets, canettes) par an, si un volume est donné, sinon null.
Dans "evidence", recopie pour chaque critère retenu les mots exacts de la demande qui le justifient.
"""

UNDERSTAND_EXAMPLES = [
    (
        "Strawberry flavour for our vegan protein shake powder, about 20,000 pouches a year, natural please",
        {
            "notes": ["fraise"], "family": None, "product": "boisson-proteinee", "format": "poudre",
            "natural": "exige", "target": None, "stage": None, "claims": ["vegan"], "profile": [],
            "unitsPerYear": 20000,
            "evidence": {"notes": "Strawberry", "product": "protein shake", "format": "powder",
                         "natural": "natural", "claims": "vegan"},
        },
    ),
    (
        "On lance une eau pétillante pour les enfants, un goût d'agrumes pas trop acide",
        {
            "notes": [], "family": "agrumes", "product": "eau-aromatisee", "format": None,
            "natural": None, "target": "famille", "stage": "lancement", "claims": [], "profile": [],
            "unitsPerYear": None,
            "evidence": {"family": "agrumes", "product": "eau pétillante", "target": "enfants",
                         "stage": "On lance"},
        },
    ),
]


def understand_schema(vocab: dict[str, list[VocabItem]]) -> dict[str, Any]:
    def ids(slot: str) -> list[str]:
        return [item.id for item in vocab.get(slot, [])]

    properties: dict[str, Any] = {}
    for slot in SINGLE_SLOTS:
        properties[slot] = {"enum": [*ids(slot), None]}
    for slot in LIST_SLOTS:
        properties[slot] = {"type": "array", "items": {"enum": ids(slot)}} if ids(slot) else {
            "type": "array", "maxItems": 0}
    properties["unitsPerYear"] = {"type": ["integer", "null"]}
    properties["evidence"] = {"type": "object", "additionalProperties": {"type": "string"}}
    return {"type": "object", "properties": properties, "required": [*properties]}


@router.post("/understand", response_model=UnderstandResponse)
def understand(body: UnderstandRequest) -> UnderstandResponse:
    """Transforme la demande libre en critères du moteur, chacun justifié par une citation du texte."""
    started = time.monotonic()
    lists = "\n".join(
        f"{slot} : " + ", ".join(f"{item.id} ({item.label})" for item in items) for slot, items in body.vocab.items()
    )
    messages = [{"role": "system", "content": UNDERSTAND_PROMPT + "\nValeurs permises :\n" + lists}]
    for text, answer in UNDERSTAND_EXAMPLES:
        messages += [{"role": "user", "content": text},
                     {"role": "assistant", "content": json.dumps(answer, ensure_ascii=False)}]
    messages.append({"role": "user", "content": body.text})
    raw = call_model(messages, understand_schema(body.vocab))

    allowed = {slot: {item.id for item in items} for slot, items in body.vocab.items()}
    evidence_in = raw.get("evidence") if isinstance(raw.get("evidence"), dict) else {}
    slots: dict[str, Any] = {}
    evidence: dict[str, str] = {}
    rejected: list[str] = []
    for slot in (*SINGLE_SLOTS, *LIST_SLOTS):
        value = raw.get(slot)
        if slot in LIST_SLOTS:
            value = list(dict.fromkeys(v for v in value if v in allowed.get(slot, set()))) if isinstance(
                value, list) else []
            if not value:
                continue
        elif value not in allowed.get(slot, set()):
            continue
        quote = str(evidence_in.get(slot) or "")
        if not grounded(quote, body.text):
            rejected.append(slot)
            continue
        slots[slot] = value
        evidence[slot] = quote.strip()
    units = raw.get("unitsPerYear")
    if isinstance(units, int) and 0 < units < 1_000_000_000:
        slots["unitsPerYear"] = units
    return UnderstandResponse(slots=slots, evidence=evidence, rejected=rejected, model=config.LLM_MODEL,
                              elapsed_ms=int((time.monotonic() - started) * 1000))


@router.post("/suggest", response_model=SuggestResponse)
def suggest(body: SuggestRequest) -> SuggestResponse:
    """Rapproche une saisie libre (« Autre… ») de l'option la plus proche, sans en inventer."""
    options = ", ".join(f"{o.id} ({o.label})" for o in body.options)
    schema = {
        "type": "object",
        "properties": {"value": {"enum": [*(o.id for o in body.options), None]}, "confident": {"type": "boolean"}},
        "required": ["value", "confident"],
    }
    messages = [
        {"role": "system", "content": (
            f"Le client a tapé une valeur libre pour le critère « {body.slot} ». Choisis l'option qui veut dire "
            "la même chose (synonyme, traduction, faute de frappe), ou null si aucune ne correspond vraiment. "
            "confident vaut true seulement si le sens est le même. Options : " + options)},
        {"role": "user", "content": body.text},
    ]
    raw = call_model(messages, schema)
    value = raw.get("value") if raw.get("value") in {o.id for o in body.options} else None
    return SuggestResponse(value=value, confident=bool(raw.get("confident")) and value is not None,
                           model=config.LLM_MODEL)


@router.post("/synthesis", response_model=SynthesisResponse)
def synthesis(body: SynthesisRequest) -> SynthesisResponse:
    """Rédige, pour l'expert Givaudan, la synthèse d'une demande que le catalogue ne couvre pas."""
    facts = {
        "demande du client": body.verbatim,
        "langue du client": LANGS.get((body.lang or "fr")[:2], "français"),
        "compris": body.understood,
        "à préciser": body.missing,
        "références envisagées": body.considered,
        "mot du client": body.note,
    }
    schema = {"type": "object", "properties": {"text": {"type": "string"}}, "required": ["text"]}
    messages = [
        {"role": "system", "content": (
            "Tu es assistant commercial chez un fabricant d'arômes. Rédige en français, en 3 à 4 phrases, la "
            "synthèse de cette demande pour l'expert qui va rappeler le client : ce qu'il veut, pour quel produit, "
            "ce qui reste à préciser et la piste à explorer. N'invente aucun chiffre, prix ni délai : "
            "n'utilise que les faits fournis.")},
        {"role": "user", "content": json.dumps(facts, ensure_ascii=False)},
    ]
    text = str(call_model(messages, schema).get("text") or "").strip()
    if not text:
        raise HTTPException(status_code=503, detail="Le modèle n'a pas rédigé de synthèse")
    return SynthesisResponse(text=text[:1500], model=config.LLM_MODEL)
