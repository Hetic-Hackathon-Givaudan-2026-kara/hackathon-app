# Rétrospective : l'IA dans SmartOrder

Équipe n° 09 - Witchers, problématique 02 (Givaudan). Écrit le 9 décembre 2026 par Limam Kara (tech-lead). Deux usages de l'IA sont mélangés dans ce projet et je les sépare : l'IA **dans le produit** (Qwen 2.5 et `nomic-embed-text` via Ollama) et l'IA **qui nous aide à écrire le code** (assistants de code).

## Exemples concrets

**1. L'assistant a écrit une partie du code, et ça se voit dans l'historique.** 22 commits de `develop` portent la ligne `Co-Authored-By`, tous de Rayan, entre le 12 novembre et le 2 décembre (par exemple [`d82fc03`](https://github.com/Hetic-Hackathon-Givaudan-2026-kara/hackathon-app/commit/d82fc03), routes Nota). Ce sont 22 commits sur 57 : l'assistant n'est pas un détail ici. À l'inverse, aucune des 25 PR n'a de revue enregistrée : la case « relu et compris » du modèle de PR n'a pas rempli son rôle.

**2. Qwen reformule au lieu de citer.** Le service exige que chaque critère extrait cite les mots exacts de la demande. Qwen 2.5 reformulait parfois la citation : le critère était rejeté à tort. Le commit [`9da73bc`](https://github.com/Hetic-Hackathon-Givaudan-2026-kara/hackathon-app/commit/9da73bc) retrouve l'extrait littéral au lieu de tout écarter.

**3. Qwen déduit une cible fausse.** Dans le même commit : « grand-mère » était lu comme « grand public ». Le correctif ne tente pas d'améliorer le prompt : la valeur du modèle n'est gardée que si les règles du moteur la confirment.

**4. Le modèle n'est pas le même selon le document.** `README.md` demande `qwen2.5:1.5b-instruct-q4_K_M`, l'ADR 0005 et le support de démonstration disent `qwen2.5:3b`, l'ADR 0001 dit Mistral. L'écart est écrit dans l'ADR 0005 (« cet écart n'a jamais été tranché par écrit ») : personne n'avait choisi, le code avait suivi le benchmark.

**5. Ma propre erreur de cadrage, pour le jalon m3.** J'ai donné à l'assistant un brief qui demandait « `docs/adr/0003-deploiement.md` », « un Dockerfile de production » et une branche issue de `develop`. L'assistant a constaté que 0003 existait (service FastAPI), qu'un `Dockerfile` et un `render.yaml` existaient déjà, que mon poste était en retard sur `develop` (branche `save/travail-actuel`) et que `main` n'avait aucun ancêtre commun avec `develop`. Mon brief décrivait un dépôt que je n'avais pas relu. Il a fallu plusieurs questions pour rétablir les faits, et l'ADR s'appelle finalement `0006`. Ce qui m'a sauvé : l'assistant a lu le dépôt avant d'écrire.

## Mon avis

L'assistant accélère ce qui est vérifiable en une minute : un schéma, un script, un Dockerfile, un contrôle de cohérence qu'on peut lancer (`npm run lint`, `npm run build`, `scripts/smoke-test.sh`). Il est dangereux là où on ne peut pas vérifier vite : un choix d'architecture, une licence, une dépendance. Le fait 4 le montre : un code cohérent avec lui-même peut contredire un ADR sans que personne le remarque.

Il ne remplace pas la relecture, et chez nous elle n'existait pas : c'est notre vrai défaut, plus que l'outil. Je ne conclus ni qu'il faut en faire moins ni qu'il faut en faire plus : il faut des vérifications automatiques à côté, et un humain qui lit ce qui touche à l'architecture, aux secrets et aux données.

## Risques propres à ce projet, et ma réponse

| Risque                                                                                                                                                                                                                                  | Réponse de tech-lead                                                                                                                                                                                                                                                                                              |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Qwen 1,5 ou 3 milliards de paramètres** : citations reformulées, cibles inventées (exemples 2 et 3), plus d'erreurs en question libre que les grands modèles (le dire n'a de valeur qu'avec `npm run nota:eval` et `ia/evaluate.py`). | Le modèle ne décide jamais d'un chiffre : prix, dosages, routage et statuts viennent des règles (ADR 0005). Toute valeur du modèle doit citer la demande et être confirmée par les règles. Un modèle plus grand n'est envisagé que si l'évaluation (55 cas dans `ia/data/`) le justifie.                          |
| **Embeddings `nomic-embed-text`** : vecteurs de dimension 768 (`vector(768)`), calculés par Ollama. Sans Ollama, l'ingestion produit des lignes à embedding nul (README). Changer de modèle d'embedding oblige à tout ré-indexer.       | Le nom du modèle est une variable d'environnement ; la ré-indexation est un script (`npm run seed:catalog`). Je n'accepte pas une base où les embeddings viennent de deux modèles. Les 105 passages du corpus restent peu nombreux.                                                                               |
| **Dépendance à Ollama** : local à un poste, absent de l'hébergement gratuit (ADR 0006). La démonstration en ligne tourne donc sans modèle ; un poste éteint coupe Qwen.                                                                 | Le repli est visible : les règles prennent le relais et l'interface le dit ; la section « Ce qui est simulé » du README liste l'écart entre ce que le jury voit en ligne et ce que l'équipe montre en local. Aucun repli silencieux (ADR 0005).                                                                   |
| **Licence FlavorDB2** : CC BY-NC-SA 3.0, usage non commercial. Notre sujet est un outil B2B pour Givaudan, donc commercial par nature (`data/FLAVORDB2-NOTICE.md`).                                                                     | Le prototype n'en utilise que 16 ingrédients, avec attribution (notice), et la production en ligne n'utilise que le catalogue fictif de 65 fiches. Avant tout usage réel : retirer `flavordb2_catalog.json`, remplacer par une source dont la licence autorise l'usage commercial, et demander un avis juridique. |

## Actions

- Lancer `npm run nota:eval` sur le modèle réellement installé (1,5 B ou 3 B), noter le résultat dans l'ADR 0005 et faire correspondre `README.md` au modèle retenu. Vérification : un seul nom de modèle dans `git grep -n "qwen2.5"`.
- Exiger une revue humaine sur toute PR qui modifie `docs/adr/`, `Dockerfile`, `render.yaml`, `.github/` ou les prompts de `ia/` (règle `CODEOWNERS` à étendre à `ia/` et `docs/adr/`). Vérification : une PR de test sur `ia/` demande la revue de `tech-leads`.
- Garder la ligne `Co-Authored-By` sur tout commit écrit avec un assistant, pour que le prochain bilan puisse compter.
