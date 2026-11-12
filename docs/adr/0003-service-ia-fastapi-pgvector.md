# 0003. Confier le RAG à un service IA FastAPI adossé à pgvector

- Statut : proposée
- Date : 2026-11-12
- Décideurs : à valider par l'équipe n° 09 - Witchers (proposition de Rayan Founsie, rôle Data/IA)

## Contexte

L'ADR 0001 a écarté une architecture en microservices sur dépôts séparés, avec un service IA Python/FastAPI. Pourtant, le dépôt prévoyait déjà un service de l'équipe Data/IA : le squelette `ia/main.py` (FastAPI) et la fonction `askDataTeam()` d'Express, qui l'appelle via `DATA_AI_URL`.

Le rôle Data/IA doit fournir l'intelligence de l'assistant : extraction du brief, recherche dans une base de connaissances et réponses générées. L'exemple de référence de l'organisation (`example-rag`) est écrit en Python avec FastAPI et ChromaDB. Le catalogue Givaudan réel étant inaccessible, l'équipe a constitué un corpus simulé et sourcé (`ia/data/`, voir `ia/data/SOURCES.md`).

## Options

1. **Tout le RAG dans Express (TypeScript)** : une seule pile, mais l'équipe Data ne peut pas travailler dans son langage, et l'exemple de référence n'est pas réutilisable.
2. **Service FastAPI dans le même dépôt et le même Dev Container, base vectorielle pgvector dans le PostgreSQL 17 existant** : l'équipe Data travaille en Python, Express reste la seule porte d'entrée du front, et on n'ajoute aucune base de données.
3. **Service FastAPI avec ChromaDB, comme dans l'exemple** : c'est fidèle à l'exemple, mais on ajoute une deuxième base, ce qui contredit l'ADR 0001 (PostgreSQL).

## Décision proposée

Option 2. Le service `ia/` reste dans le monolithe : même dépôt, même Dev Container, lancé par `npm run dev` avec l'API et le front. Il n'est donc pas un microservice sur un dépôt séparé au sens de l'ADR 0001. Les passages et leurs embeddings sont stockés dans la table `knowledge_chunks` (pgvector) de la base PostgreSQL 17 existante. Les modèles tournent dans Ollama, déjà retenu par l'ADR 0001.

## Conséquences

- **Positives :**
  - L'équipe Data/IA itère en Python (ingestion, prompts, évaluation) sans toucher au front.
  - Aucune nouvelle base de données : pgvector est déjà utilisé par `catalog_items`.
  - Le front ne connaît qu'Express (`/api/brief`, `/api/match`, `/api/questions`), qui relaie au service IA avec une clé partagée.
- **Négatives, à accepter :**
  - Python (`python3-venv`) est ajouté à l'image du Dev Container ; le service a son propre `requirements.txt`.
  - Trois processus à lancer en développement (regroupés dans `npm run dev`).
- **À revoir si :**
  - Le service doit être hébergé séparément (tunnel, autre machine) : seule `DATA_AI_URL` change.
  - Le volume du corpus dépasse ce que pgvector gère confortablement en local.
