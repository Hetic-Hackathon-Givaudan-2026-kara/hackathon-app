# 0006. Déployer sur Render (API et front) et Neon (PostgreSQL), à 0 €

- Statut : proposée
- Date : 2026-12-09
- Décideurs : à valider par l'équipe n° 09 - Witchers
- Remplace : l'ADR 0004 (VM avec Docker Compose et Caddy), qui reste valable pour une démonstration avec Qwen en ligne mais n'est pas ce qui tourne.

## Contexte

- **Coût : 0 €.** Aucune carte bancaire engagée sur une offre payante ; l'offre doit être gratuite pendant la période d'évaluation (jusqu'au 31 décembre 2026).
- **Conteneur.** Le dépôt a un `Dockerfile` multi-étapes à la racine (Node 24, utilisateur `node`, `HEALTHCHECK` sur `/api/health`) ; la production doit lancer cette image, pas une installation à la main.
- **API.** Express (`api/src/index.ts`), qui sert aussi le front compilé (`WEB_DIST=/app/web/dist`) : une seule adresse publique.
- **Données.** PostgreSQL 17 (ADR 0001). Les tables `nota_*`, `senteurs`, `use_cases`, `recommandations` sont créées et remplies au démarrage de l'API (`db/init/004-nota.sql`, `005-accords.sql`). `db/init/003-commandes.sql` active `pgvector` pour le catalogue vectorisé, utilisé par le service `ia/`.
- **Front.** Vite, compilé par `npm run build` dans l'image.
- **Secrets.** Rien dans le dépôt, rien dans l'image (`.dockerignore` exclut `.env`). Seule `DATABASE_URL` est nécessaire en ligne.
- **IA.** Ollama (Qwen 2.5 et `nomic-embed-text`) est local à une machine ; il n'existe pas d'offre gratuite qui l'héberge (de la mémoire pour un modèle de 1,5 à 3 milliards de paramètres). En ligne, il faut un repli sans modèle.
- **Hors périmètre :** authentification, tests complets, haute disponibilité, nom de domaine, supervision.

## Critères (écrits avant de noter les options)

Pondération sur 100, note de 1 à 5 par critère.

| Critère                                                                                       | Poids |
| --------------------------------------------------------------------------------------------- | ----: |
| C1. Coût de 0 €, sans condition cachée jusqu'au 31/12/2026                                    |    30 |
| C2. Exécute notre image Docker telle quelle                                                   |    20 |
| C3. PostgreSQL gratuit avec l'extension `pgvector`                                            |    20 |
| C4. Déploiement automatique depuis GitHub, secrets uniquement dans l'interface de l'hébergeur |    15 |
| C5. Disponibilité pour le jury (temps de réveil, pas de coupure surprise)                     |    10 |
| C6. Effort de mise en place par l'équipe                                                      |     5 |

## Options

Offres relevées le 9 décembre 2026 (sources en bas de page). Les notes sont notre appréciation.

| Option                                                | C1  | C2  | C3  | C4  | C5  | C6  | Total /5 |
| ----------------------------------------------------- | --- | --- | --- | --- | --- | --- | -------- |
| A. Render (Web Service gratuit, Docker) + Neon (Free) | 5   | 5   | 5   | 5   | 2   | 5   | **4,7**  |
| B. Koyeb (instance gratuite) + Neon (Free)            | 3   | 5   | 5   | 4   | 3   | 2   | 3,9      |
| C. VM avec Docker Compose et Caddy (ADR 0004)         | 1   | 5   | 4   | 3   | 5   | 2   | 3,2      |
| D. o2switch en FTPS (ancien workflow, front seul)     | 3   | 1   | 1   | 3   | 5   | 4   | 2,5      |

- **A. Render + Neon.** Render : service web gratuit, 750 heures d'instance gratuites par mois, mis en veille après 15 minutes sans trafic entrant, système de fichiers éphémère. Neon, plan Free : 1 Go de stockage par projet, 100 heures de calcul par mois, calcul mis en veille après 5 minutes d'inactivité, `pgvector` disponible sur tous les plans. Le déploiement part d'un `render.yaml` (Blueprint) et de l'image du dépôt. Faiblesse : le réveil après veille (C5 = 2).
- **B. Koyeb + Neon.** Une instance gratuite existe, mais les conditions relevées divergent selon les sources secondaires (512 Mo et 0,1 vCPU d'un côté, crédit mensuel de l'autre) : C1 = 3. Non essayée par l'équipe : C6 = 2.
- **C. VM.** Le plus fidèle au développement et le seul à porter Qwen en ligne, mais payant (l'ADR 0004 parle de quelques euros par mois) : éliminé par C1.
- **D. o2switch.** Hébergement mutualisé : ne sert que des fichiers statiques, donc ni API, ni base, ni conteneur. Le workflow (retiré par cette décision) y envoyait le front compilé avec `VITE_USE_MOCK=true`, c'est-à-dire un front sans serveur.
- **Écartées sur C1 :** Fly.io (essai limité) et Railway (crédit d'essai) : aucune offre gratuite durable selon les sources consultées.

## Décision

| Brique            | Hébergeur                                       | Ce qui tourne                                                                                         |
| ----------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| API et front      | Render, Web Service gratuit, région Francfort   | Image construite depuis le `Dockerfile`, `node api/dist/index.js`, front statique servi par Express   |
| Base de données   | Neon, plan Free, PostgreSQL avec `pgvector`     | Base unique, accessible par `DATABASE_URL`                                                            |
| Maintien en éveil | cron-job.org (gratuit)                          | Une requête HTTP toutes les 10 minutes vers le site public                                            |
| Vérification      | GitHub Actions (`.github/workflows/deploy.yml`) | Après un push sur `main` : attente de `/api/health`, puis `scripts/smoke-test.sh` et `/api/health/db` |

Adresse publique : <https://nota-u3j9.onrender.com>.

```mermaid
flowchart LR
  J[Jury] -->|HTTPS| R[Render<br/>Express + front compilé]
  R -->|DATABASE_URL| N[(Neon<br/>PostgreSQL + pgvector)]
  C[cron-job.org] -->|toutes les 10 min| R
  G[GitHub Actions] -->|smoke test| R
```

Raison : A est la seule option qui exécute notre image, fournit PostgreSQL avec `pgvector` et reste à 0 € sans exploitation. Le prix est la mise en veille, atténuée par le ping.

## Stratégie

- **Déclenchement.** Le `render.yaml` déclare la branche `main` avec `autoDeployTrigger: commit`. **Écart constaté le 9 décembre 2026 :** le service Render « nota » suit aujourd'hui la branche `develop` (API GitHub des déploiements : environnement « develop - nota », dernier déploiement le 2 décembre sur `dd988f9`) ; le commit `81f2ec6` de `main` n'a rien déclenché. Avant la fusion de la PR m3, la branche suivie doit être basculée sur `main` dans le tableau de bord Render ; le code déployé reste le même (l'arbre de `main` après fusion est celui de `develop` plus la documentation). Ensuite, toute fusion dans `main` reconstruit l'image et la déploie. Le workflow `deploy.yml` vérifie le résultat ; il lit l'adresse dans la variable GitHub `PUBLIC_URL` (une variable, pas un secret). Limite connue : tant que Render n'a pas remplacé l'ancienne version, `/api/health` répond déjà ; le workflow peut donc valider l'ancienne version.
- **Secrets.** `DATABASE_URL` est saisie dans l'interface Render (`sync: false`), jamais dans le dépôt ni dans l'image. Il n'y a aucun autre secret. Les clés `DATA_AI_KEY` et `API_KEY` sont uniquement locales et absentes de Render.
- **Schéma de base et catalogue.** À chaque démarrage, l'API rejoue `db/init/004-nota.sql` et `005-accords.sql` (`CREATE TABLE IF NOT EXISTS`, `ON CONFLICT`), puis écrit l'état de démonstration au premier lancement. Aucune action manuelle sur Neon, hors la création de la base et de l'URL de connexion. Si la base est injoignable, l'API réessaie (5, 10, 20, puis 30 secondes) au lieu de s'arrêter.
- **IA.** Aucune variable `DATA_AI_URL`, `AI_BASE_URL` ni `OLLAMA_BASE_URL` n'est posée sur Render : le service `ia/` et Ollama ne tournent pas en ligne. La demande du client est lue par les règles du moteur Nota (`api/src/nota/engine.js`) et l'interface l'indique. Détail de ce qui est simulé : section « Ce qui est simulé » du `README.md`.
- **Vérification.** `bash scripts/smoke-test.sh https://nota-u3j9.onrender.com` contrôle la santé, la page d'accueil, un fichier du front et `/api/nota/bootstrap` ; `GET /api/health/db` contrôle la base. Résultat du 9 décembre 2026 : tous les contrôles OK.
- **Retour arrière.** Dans Render, « Rollback » vers le déploiement précédent (quelques minutes) ; ou `git revert` du commit fautif sur `main`, qui redéploie. La base n'est pas modifiée de façon destructive par les déploiements.

## Conséquences

- **Sacrifices.**
  - Pas de Qwen, pas de recherche vectorielle en ligne : le chemin pgvector (`catalog_items`, `nomic-embed-text`) n'est pas déployé. `pgvector` est disponible sur Neon, mais l'application en ligne n'utilise que les tables `nota_*`.
  - Un réveil de plusieurs secondes si le ping échoue ou si Render redémarre le service.
  - Le catalogue en ligne est le catalogue fictif de 65 fiches de l'ADR 0005.
- **Risques acceptés.**
  - Le ping toutes les 10 minutes garde le service éveillé : il consomme environ 744 des 750 heures gratuites d'un mois de 31 jours, sans marge pour un second service gratuit. Un guide Render déconseille de contourner la mise en veille ; Render peut changer ce comportement.
  - Neon stoppe le calcul après 5 minutes sans requête SQL ; le ping n'interroge pas la base, donc la première requête SQL après une pause attend le réveil de Neon.
  - Dépassement de 1 Go sur Neon : les écritures échouent (pas de facturation).
  - `main` contient encore, dans son historique, des fichiers `api/.env`, `ia/.env`, `node_modules/` et `dist/` ajoutés par le commit `81f2ec6`. Ce sont des valeurs de développement local (hôte `db`, `localhost`), pas les identifiants Neon. `API_KEY` et `DATA_AI_KEY` y figurent : à révoquer.
  - Le lien est public, sans authentification (hors périmètre).
- **À revoir si :**
  - Render ou Neon modifient l'offre gratuite (relire les pages citées).
  - L'équipe veut Qwen en ligne : revenir à l'ADR 0004 (VM payante) ou accepter un fournisseur d'IA externe, ce qui touche l'ADR 0001.
  - Le jury constate des réveils trop longs, ou la base approche 1 Go.
  - Le produit sort du cadre du prototype : la licence FlavorDB2 (CC BY-NC-SA 3.0, usage non commercial) interdit de garder ces données en ligne.

## Sources (consultées le 9 décembre 2026)

- Render, [Deploy for Free](https://render.com/docs/free)
- Neon, [Free plan](https://neon.com/docs/introduction/free-plan)
- Comparatifs secondaires pour Koyeb, Fly.io et Railway : [Every hosting provider's free tier](https://flaviocopes.com/hosting-free-tiers/) (relevé de septembre 2026), à vérifier sur les pages officielles avant tout choix.
