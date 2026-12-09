# 0005. Retenir Qwen 2.5 comme modèle et reproduire l'interface Nota avec le modèle derrière

- Statut : proposée
- Date : 2026-12-01
- Décideurs : à valider par l'équipe n° 09 - Witchers (proposition de Rayan Founsie)

## Contexte

L'ADR 0001 (acceptée) retient « Ollama/Mistral ». En pratique, le code utilise Qwen 2.5 depuis le benchmark
du service IA (`ia/config.py`, `ia/.env.example`, `deploy/.env.example` : `qwen2.5:3b`), et aucun modèle
Mistral n'est installé sur les postes de l'équipe. Cet écart n'a jamais été tranché par écrit.

Par ailleurs, l'équipe a obtenu un prototype d'interface complet, « Nota » : parcours client, vue commerciale
« Vue Givaudan », 5 langues, animations. Ce prototype ne contient aucun modèle de langage : la compréhension
des demandes, les questions, le classement et le routage y sont des règles écrites à la main, sur un catalogue
fictif de 65 arômes en mémoire. L'équipe veut l'interface de Nota à l'identique, mais avec son propre modèle et
sa propre base derrière.

## Options

1. **Garder Mistral** (ADR 0001) : il faut l'installer et refaire le benchmark ; le travail existant sur Qwen
   est perdu.
2. **Qwen 2.5 via Ollama, et le modèle décide de tout** (critères, classement, prix, routage) : plus simple à
   écrire, mais un modèle de 3 milliards de paramètres peut inventer un prix, une mention réglementaire ou
   un statut.
3. **Qwen 2.5 via Ollama pour la langue, règles déterministes pour le reste** : le modèle comprend la demande
   et rédige ; le code calcule et vérifie.

## Décision proposée

Option 3.

- **Modèle** : `qwen2.5:3b` par défaut via Ollama (`qwen2.5:1.5b` sur une machine de moins de 8 Go),
  configuré uniquement dans les fichiers `.env` (`LLM_MODEL`, `AI_MODEL`). Les embeddings restent
  `nomic-embed-text`. Ollama, local, reste le moteur retenu par l'ADR 0001 ; seul le modèle change.
- **Rôle du modèle** (service `ia/`, ADR 0003) : transformer le texte libre en critères choisis dans des
  vocabulaires fermés (sortie JSON contrainte), y compris les références à une commande passée (« comme ma
  dernière vanille, un peu moins sucrée ») ; rapprocher une saveur inconnue du catalogue ; rédiger les
  justifications et la synthèse transmise à l'expert.
- **Rôle du code** (API Express) : filtres obligatoires (naturel, allergènes, format), scores, prix, volumes,
  délais, conditionnements, seuil de commande accompagnée, statuts et attribution des commerciaux. Toute
  valeur proposée par le modèle est validée contre les vocabulaires et la base avant usage.
- **Repli visible** : si le modèle ne répond pas, les règles prennent le relais et l'interface l'indique.
  Aucun repli silencieux.
- **Interface** : le front Vite reprend le design, les écrans, les animations et les textes de Nota, dans la
  structure existante (`web/src/main.ts`, `web/src/views/`). Chaque nouvelle route est décrite dans
  `openapi.yaml` (ADR 0002).
- **Données** : le catalogue de démonstration de Nota (65 arômes, prix, dosages, délais, clients, commandes,
  commerciaux) est ajouté dans PostgreSQL et marqué comme fictif, à côté des données Open Data existantes.

## Conséquences

- **Positives :**
  - L'ADR 0001 et le code disent la même chose une fois cet ADR acceptée.
  - Les chiffres affichés au client ne dépendent jamais du modèle ; le modèle ne fait que ce qu'il fait bien.
  - La qualité du modèle se mesure séparément (`ia/evaluate.py`) et un modèle peut être remplacé par un autre
    en changeant une variable.
- **Négatives, à accepter :**
  - Chaque demande attend le modèle (quelques secondes sur un poste sans GPU) ; l'interface doit montrer
    cette attente et gérer l'échec.
  - Le surlignage pendant la frappe reste fait par des règles, pour ne pas appeler le modèle à chaque touche.
  - Les prix, dosages et délais sont fictifs : l'Open Data (FEMA GRAS, FlavorDB2) ne les fournit pas.
  - La dictée du navigateur (Web Speech) peut envoyer l'audio à un service externe selon le navigateur.
- **À revoir si :**
  - L'évaluation montre que Qwen 2.5 comprend mal les demandes dans l'une des 5 langues : essayer un modèle
    plus grand ou un autre modèle Ollama.
  - Un vrai catalogue Givaudan devient accessible : remplacer les données fictives.

Cet ADR modifie l'ADR 0001 sur un seul point (Mistral remplacé par Qwen 2.5). Une fois acceptée, la mention
« Mistral » de l'ADR 0001 et d'`AGENTS.md` sera mise à jour en renvoyant ici.
