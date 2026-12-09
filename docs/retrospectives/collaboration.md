# Rétrospective : collaboration

Équipe n° 09 - Witchers, dépôt [hackathon-app](https://github.com/Hetic-Hackathon-Givaudan-2026-kara/hackathon-app). Écrit le 9 décembre 2026 par Limam Kara (tech-lead), à partir de `git log` et de l'historique GitHub. Rien ici ne vise une personne : ce qui n'a pas fonctionné est d'abord ce que j'ai laissé passer.

## Faits

Les chiffres viennent de `git shortlog -sn --no-merges origin/develop` et de `gh pr list --state all` au 9 décembre 2026.

1. **Mon identité Git n'est pas configurée.** Mes commits apparaissent sous quatre noms (`null` : 28, `limam_k` : 3, `Imame Kara` : 2, contre `Rayan` : 24). Impossible de savoir qui a fait quoi sans croiser l'e-mail. Exemple : [`05cc876`](https://github.com/Hetic-Hackathon-Givaudan-2026-kara/hackathon-app/commit/05cc876).
2. **Aucune revue sur 25 pull requests.** `gh pr list` ne montre aucune revue enregistrée, y compris sur les PR de déploiement que j'ai ouvertes ([#37](https://github.com/Hetic-Hackathon-Givaudan-2026-kara/hackathon-app/pull/37), [#38](https://github.com/Hetic-Hackathon-Givaudan-2026-kara/hackathon-app/pull/38)). Le modèle de PR demande de cocher « Le code produit avec une IA est relu et compris » ; sur #22, la case est restée vide.
3. **Rafales de PR fermées.** Le 30 novembre, cinq PR « Feature/front artefact » ([#25](https://github.com/Hetic-Hackathon-Givaudan-2026-kara/hackathon-app/pull/25) à [#29](https://github.com/Hetic-Hackathon-Givaudan-2026-kara/hackathon-app/pull/29)) ont été fermées avant que [#30](https://github.com/Hetic-Hackathon-Givaudan-2026-kara/hackathon-app/pull/30) soit fusionnée, en 1 h 30. Même schéma avec [#31](https://github.com/Hetic-Hackathon-Givaudan-2026-kara/hackathon-app/pull/31), puis [#33](https://github.com/Hetic-Hackathon-Givaudan-2026-kara/hackathon-app/pull/33) intitulée « test ».
4. **Historique de test.** Le 8 novembre, six commits s'appellent « Test » (`4d8466c`, `953b201`…), suivis de la PR [#5](https://github.com/Hetic-Hackathon-Givaudan-2026-kara/hackathon-app/pull/5) fermée sans description. On ne retrouve plus ce que ces essais vérifiaient.
5. **`main` n'a pas d'ancêtre commun avec `develop`.** Le 3 décembre, le commit [`81f2ec6`](https://github.com/Hetic-Hackathon-Givaudan-2026-kara/hackathon-app/commit/81f2ec6) « final version production » a poussé sur `main` `node_modules/`, `dist/`, `api/.env`, `ia/.env` et `__pycache__/` (plus de 7 000 fichiers). C'est moi qui l'ai poussé. `git merge-base origin/main origin/develop` ne renvoie rien. Les valeurs contenues sont locales (hôte `db`), mais `API_KEY` et `DATA_AI_KEY` y figurent.
6. **Décisions écrites jamais tranchées.** Les ADR [0004](../adr/0004-deploiement-demo-vm-docker-compose.md) et [0005](../adr/0005-modele-qwen-et-interface-nota.md) sont restées « proposée », alors que le code suit déjà Qwen (ADR 0001 dit Mistral) et que la production tourne sur Render, pas sur une VM.
7. **Tickets non à jour.** Au 9 décembre, les issues [#15](https://github.com/Hetic-Hackathon-Givaudan-2026-kara/hackathon-app/issues/15) à [#21](https://github.com/Hetic-Hackathon-Givaudan-2026-kara/hackathon-app/issues/21) et [#12](https://github.com/Hetic-Hackathon-Givaudan-2026-kara/hackathon-app/issues/12) « Choisir où le prototype tourne » sont ouvertes, alors que l'application tourne en ligne.
8. **Ce qui a bien marché.** Le désaccord d'architecture a été écrit, pas subi : [#24](https://github.com/Hetic-Hackathon-Givaudan-2026-kara/hackathon-app/issues/24) (Data propose un service FastAPI) a donné l'ADR 0003 ; [#23](https://github.com/Hetic-Hackathon-Givaudan-2026-kara/hackathon-app/issues/23) (Dev Container en 403) a eu son correctif [`1c8deda`](https://github.com/Hetic-Hackathon-Givaudan-2026-kara/hackathon-app/commit/1c8deda) le jour même.

## Ma part

- J'ai laissé fusionner mes PR sans revue (faits 2 et 3) : le garde-fou n'a pas manqué, c'est moi qui ne l'ai pas utilisé.
- J'ai poussé sur `main` sans vérifier le contenu du commit (fait 5), alors que l'ADR 0001 et `AGENTS.md` interdisent les secrets en dur. Un `git status` avant le `git push` l'aurait montré.
- Je n'ai pas fermé les décisions que je portais (faits 6 et 7) ; l'équipe a avancé sur des documents périmés.

## Actions

Chaque action a une date limite et une vérification que n'importe qui peut rejouer.

| Action                                                                                                             | Qui          | Avant        | Vérification                                                                                                                             |
| ------------------------------------------------------------------------------------------------------------------ | ------------ | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Configurer `git config --global user.name` et `user.email`                                                         | Limam        | 2026-12-10   | `git log -3 --format=%an` n'affiche plus `null`                                                                                          |
| Révoquer et régénérer `API_KEY` (`ia/.env`) et `DATA_AI_KEY` (`api/.env`) exposés par `81f2ec6`                    | Limam        | 2026-12-10   | Les anciennes valeurs sont refusées par le service `ia/` ; `git grep -n "API_KEY=" -- ':!*.example'` ne trouve rien                      |
| Protéger `main` et `develop` : 1 revue obligatoire et contrôle `qualite` requis                                    | Limam        | 2026-12-11   | `gh api repos/Hetic-Hackathon-Givaudan-2026-kara/hackathon-app/branches/main/protection` répond 200 avec `required_pull_request_reviews` |
| Ne plus fusionner sa propre PR : l'auteur demande la revue à l'autre membre, qui coche la case « relu et compris » | Équipe       | dès la PR m3 | `gh pr list --state merged --json author,reviews` : au moins une revue par PR fusionnée                                                  |
| Ouvrir une PR en brouillon (`gh pr create --draft`) tant que la CI n'est pas verte                                 | Équipe       | dès la PR m3 | Plus de série de PR fermées sans fusion pour une même branche                                                                            |
| Passer les ADR 0004 (remplacée) et 0005 à « acceptée » ou « rejetée » ; faire mentionner Qwen dans l'ADR 0001      | Limam, Rayan | 2026-12-12   | `grep -n "Statut" docs/adr/*.md` : plus aucun « proposée »                                                                               |
| Fermer #12 en renvoyant à l'ADR 0006 ; fermer ou mettre à jour #15 à #21                                           | Limam        | 2026-12-12   | `gh issue list --state open` ne contient plus d'issue déjà livrée                                                                        |
