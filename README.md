https://nota-u3j9.onrender.com

## Ce qui est simulé

Ce que le lien public ci-dessus fait **réellement** : l'interface Nota, l'API Express, le moteur de règles, la base PostgreSQL sur Neon (demandes, commandes, accords). Tout le reste ci-dessous est simulé ou absent en ligne (décision : [ADR 0006](docs/adr/0006-deploiement.md)).

| Élément                                             | En ligne                                                                      | En local (Dev Container)                           |
| --------------------------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------- |
| Lecture de la demande en langage libre              | Règles du moteur Nota (`api/src/nota/engine.js`) ; l'interface l'indique      | Qwen 2.5 via Ollama, puis relecture par les règles |
| Recherche sémantique (pgvector, `nomic-embed-text`) | Non déployée : aucun embedding n'est calculé ni interrogé                     | Service `ia/` et table `catalog_items`             |
| Réponses de `/api/questions` (RAG)                  | Erreur 503 « Service IA non configuré » : aucun service IA en ligne           | Service IA de l'équipe Data (`DATA_AI_URL`)        |
| Catalogue                                           | 65 fiches **fictives** (`nota_flavors`)                                       | Idem, plus l'Open Data (FEMA GRAS, FlavorDB2)      |
| Prix, dosages, délais, statuts, commerciaux         | Valeurs de démonstration, calculées par les règles                            | Idem                                               |
| Échantillons et commandes                           | Écrits en base, jamais transmis à un fournisseur ni à un client               | Idem                                               |
| Vue Givaudan, tendances, « Mes commandes »          | Données de démonstration                                                      | Idem                                               |
| Mise en veille                                      | Render endort le service après 15 min ; un ping toutes les 10 min le réveille | Sans objet                                         |

## Hackathon App

## Notre Stack Technique

- **Front-end :** Vite avec TypeScript
- **Back-end :** Node.js avec Express et PostgreSQL (via Docker)
- **Intelligence Artificielle :** Ollama (qualification Qwen 2.5 et embeddings Nomic)

## Comment démarrer (3 étapes)

1. Clonez ce dépôt et ouvrez le dossier dans VS Code.
2. Appuyez sur `F1` et choisissez **Dev Containers: Reopen in Container**.
3. Dans le terminal intégré du Dev Container, tapez `npm run dev -w web` (le front sera sur le port 5173; l'API et PostgreSQL démarrent via Compose).

_Note : Assurez-vous que l'application Ollama tourne en arrière-plan sur votre machine physique._

## Interface Nota (ADR 0005)

Le front reprend à l'identique le prototype « Nota » (v2) : parcours client (accueil, besoin, précisions, propositions, échantillon, commande, suivi), univers produit (boissons, laitier, nutrition, confiserie, salé), accords de 2 à 3 senteurs dosés dans le studio d'accord, « Mes commandes » (en cours, terminées), Tendances, vue commerciale « Vue Givaudan » (`#givaudan`), 5 langues. Derrière, c'est le modèle local qui lit les demandes.

| Qui                 | Fait quoi                                                                                                                                                                                                                          | Où                                                                    |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Qwen 2.5 (Ollama)   | Lit la demande libre (5 langues) et la traduit en critères, dont l'univers du produit ; rapproche une saisie « Autre… » d'une valeur connue ; rédige la synthèse transmise à l'expert                                              | `ia/nota.py` (`/nota/understand`, `/nota/suggest`, `/nota/synthesis`) |
| Règles du prototype | Revérifient chaque critère du modèle, posent les questions, classent les références, composent les accords de senteurs (`accords.js`), calculent volumes, prix indicatifs, délais, routage commande directe / accompagnée, statuts | `api/src/nota/engine.js`, `accords.js`, `store.js` (partagés)         |
| PostgreSQL          | Catalogue de démonstration (65 fiches **fictives**, table `nota_flavors`), demandes, commandes, réglages                                                                                                                           | `db/init/004-nota.sql`, `api/src/services/nota.service.ts`            |

- Chaque critère proposé par Qwen doit citer les mots exacts de la demande, sinon il est écarté ; une note déduite (« limonade » → citron) est confirmée par une seconde lecture ; une saveur absente du catalogue (« whisky ») est gardée telle quelle et oriente vers l'expert.
- Dans l'écran « Précisions », l'infobulle d'un critère indique « compris par qwen2.5:3b d'après « … » » quand il vient du modèle.
- Si le modèle ne répond pas, la demande est lue par les règles seules et l'interface le dit (jamais de repli silencieux).
- Les accords (`ACC-FR152x60-MP852x40` = SYN-FR-152 à 60 % + SYN-MP-852 à 40 %) sont calculés par `accords.js`, ni par Qwen ni par la base : une même demande donne toujours le même accord, avec son nom, son prix et ses raisons. Les tables `senteurs` (84), `use_cases` (62), `recommandations` et `recommandation_senteurs` en sont l'export, pour l'équipe data : on ne les modifie jamais à la main, on modifie `accords.js` puis `npm run nota:accords` (régénère `db/init/005-accords.sql`, rejoué au démarrage de l'API). Avant une démonstration, `npm run nota:accords:check` vérifie que la base et le code donnent les mêmes accords.
- Sur Render (sans modèle), tout fonctionne de la même façon : seule la lecture de la phrase se fait par les règles, et l'univers est demandé au client quand le type de produit ne le dit pas.
- Les routes Express sont décrites dans `openapi.yaml` (tag `Nota`) et dans Swagger (`/api-docs`).
- L'état de démonstration est écrit en base au premier démarrage de l'API. Pour revenir à cet état :

  ```sh
  psql postgres://app:app@db:5432/app -c "TRUNCATE nota_requests, nota_orders, nota_settings"
  ```

  puis redémarrez l'API.

## Tester SmartOrder

1. Dans VS Code, choisissez **Dev Containers: Rebuild and Reopen in Container** pour démarrer les services Compose `db` et `api`.
2. Vérifiez que `DATABASE_URL` dans `api/.env` utilise l'hôte `db` depuis les conteneurs, puis ingérez le catalogue :

   ```sh
   npm run seed:catalog
   ```

   Le script ingère les deux sources si elles existent : `data/raw_catalog.csv` (fragrances) et `data/raw_catalog.json` (arômes). Laissez Ollama disponible pendant toute l'ingestion pour générer des embeddings valides; les anciennes lignes avec un embedding nul seront réindexées.
   Depuis le Dev Container, vérifiez l'API avec `curl -sS http://api:3000/api/health`. Le nom `api` n'est résolu que sur le réseau Compose; depuis l'hôte, utilisez `http://localhost:3000/api/health`.

3. Lancez le client Vite dans le terminal du Dev Container :

   ```sh
   npm run dev -w web
   ```

   Ouvrez `http://localhost:5173`. Le proxy utilise `http://api:3000` dans Compose. Pour utiliser l'API du même conteneur que Vite, définissez `API_PROXY_TARGET=http://localhost:3000`. Le chat utilise l'API et Qwen.

4. Le chat utilise Qwen pour comprendre le besoin et Nomic pour la recherche sémantique. Ollama doit être joignable depuis le conteneur API. Compose utilise `http://host.docker.internal:11434` par défaut; configurez Ollama sur l'hôte pour accepter les connexions depuis le conteneur, en limitant l'accès réseau à votre environnement de développement. Téléchargez les modèles requis là où Ollama tourne :

   ```sh
   ollama pull qwen2.5:1.5b-instruct-q4_K_M
   ollama pull nomic-embed-text
   npm run test:search -- "vanille crémeuse pour boisson"
   ```

5. Vérifiez le build et la qualité :

   ```sh
   npm run build
   npm run lint
   npm run format:check
   ```

## Service IA (équipe Data) — `ia/`

L'assistant conversationnel s'appuie sur un service FastAPI (RAG) : il extrait le brief du client, recherche dans une base de connaissances vectorisée dans PostgreSQL (pgvector) et génère les réponses avec Ollama. Choix d'architecture : `docs/adr/0003-service-ia-fastapi-pgvector.md`. Corpus simulé et ses sources : `ia/data/SOURCES.md`.

1. Préparer le service (fait automatiquement à la création du Dev Container) :

   ```sh
   npm run ia:setup
   ```

2. Télécharger les modèles là où Ollama tourne, puis indexer le corpus `ia/data/` :

   ```sh
   ollama pull nomic-embed-text
   ollama pull qwen2.5:3b        # modèle retenu par le benchmark (Qwen 1.5B / 3B)
   npm run ia:ingest
   ```

3. Lancer le service IA, l'API et le front ensemble, puis ouvrir `http://localhost:5173` :

   ```sh
   npm run dev
   ```

   Swagger du service IA : `http://localhost:8000/docs`.

4. Vérifier les 3 cas de démonstration (24 contrôles, à lancer avant chaque présentation) — voir `docs/demo/presentation.md` :

   ```sh
   npm run demo:check
   ```

5. Mesurer la qualité du RAG sur les 25 questions de `ia/data/evaluation.jsonl` :

   ```sh
   npm run ia:eval               # la bonne source est-elle retrouvée ?
   npm run ia:eval -- --answers  # et la réponse du LLM contient-elle les éléments attendus ?
   ```

## Déploiement

Production : Render (API et front, image du `Dockerfile`) et Neon (PostgreSQL), à 0 €. Seule `DATABASE_URL` est saisie dans Render ; aucun secret n'est dans le dépôt ni dans l'image. Le schéma et le catalogue de démonstration sont créés par l'API au démarrage. Vérification : `bash scripts/smoke-test.sh https://nota-u3j9.onrender.com`. Choix, critères, stratégie et retour arrière : [ADR 0006](docs/adr/0006-deploiement.md).
