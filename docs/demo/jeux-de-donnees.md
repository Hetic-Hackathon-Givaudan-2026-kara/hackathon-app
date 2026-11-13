# Les jeux de données de SmartOrder

> À présenter au jury en 1 à 2 minutes. Détail des sources : `ia/data/SOURCES.md`.

## Le principe : simulé, mais sourcé

Le catalogue réel de Givaudan (SAP / R&D) est confidentiel. Nous avons donc construit un **catalogue
fictif**, mais chaque information technique ou réglementaire qu'il contient suit une **source publique
réelle** du secteur : registre FEMA des molécules aromatiques, base FlavorDB2, règlements européens,
standards IFRA, littérature technique. Aucune donnée n'est présentée comme une donnée Givaudan.

## Ce que contient le corpus (`ia/data/`)

| Jeu de données                                           | Volume                                   | Ce qu'il apporte à l'assistant                                                                           |
| -------------------------------------------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| **Catalogue produits** `catalogue_aromes.jsonl`          | **80 fiches** : 61 arômes, 19 fragrances | Les références proposées au client, avec tout ce qu'il faut pour choisir et commander                    |
| **Guides d'application** `guides_application.md`         | 9 sections, ~1 000 mots                  | Le savoir-faire : pH des boissons, pasteurisation / UHT, poudres, émulsions, masquage d'amertume, dosage |
| **Réglementation** `reglementation.md`                   | 8 sections, ~800 mots                    | Mentions « arôme naturel », allergènes, FEMA GRAS, IFRA, allergènes cosmétiques                          |
| **Commandes et échantillons** `commande_echantillons.md` | 7 sections, ~560 mots                    | Le service : échantillons, statuts, quantités minimales, délais, Incoterms                               |
| **Jeu d'évaluation** `evaluation.jsonl`                  | 25 questions                             | Les réponses attendues, pour mesurer la qualité du RAG                                                   |

### Une fiche produit, champ par champ

| Champ                                                | Exemple (Vanille Bourbon)                        | Origine                                                |
| ---------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------ |
| Profil sensoriel                                     | « Vanille Bourbon crémeuse, notes balsamiques… » | Fictif                                                 |
| Molécules clés + n° FEMA                             | Vanilline (FEMA 3107), Maltol (FEMA 2656)        | **Réel** : registre FEMA, FlavorDB2                    |
| Mention d'étiquetage UE                              | « Arôme naturel de vanille »                     | **Règle réelle** (Règlement 1334/2008, art. 16)        |
| Format et forme                                      | Poudre atomisée sur maltodextrine                | Pratique industrielle réelle                           |
| Dosage, pH, tenue thermique                          | 1,0 à 2,5 % du mélange sec ; stable en UHT       | Ordres de grandeur réels (littérature)                 |
| Allergènes                                           | Aucun des 14 allergènes de l'annexe II           | **Règle réelle** (Règlement 1169/2011)                 |
| Prix indicatif, minimum de commande, conditionnement | 60 à 75 €/kg ; 10 kg ; sacs de 10 et 25 kg       | **Fictif** (cohérent : naturel plus cher que synthèse) |

Pour les fragrances : famille olfactive (roue de Michael Edwards), matières clés, allergènes
cosmétiques à déclarer (Règlement 1223/2009) et conformité IFRA.

### Un catalogue pensé pour de vraies alternatives

- **61 arômes** : gourmands (11), fruits tropicaux (9), agrumes (8), fruits rouges (8), épices et vanilles (6),
  fruits à noyau (5), floraux (5), thés et herbes (5), un masquant d'amertume.
- **Deux formats** : 34 liquides « prêts à boire », 27 poudres « à mélanger ».
- **55 naturels, 6 de synthèse**, pour montrer le filtre « naturel ».
- **Plusieurs options par besoin courant** : 4 vanilles, 4 pêches, 6 fragrances fraîches… L'assistant peut
  ainsi proposer 3 références réellement adaptées, et pas seulement la première.
- **61 molécules aromatiques distinctes**, avec leur numéro FEMA réel.

## Comment l'assistant utilise ces données (RAG)

1. **Indexation** : chaque fiche et chaque section de document devient un passage (105 au total), converti
   en vecteur par le modèle `nomic-embed-text`, puis stocké dans PostgreSQL (pgvector).
2. **Compréhension** : le modèle Qwen 2.5 extrait le brief du client (application, profil), et des règles
   métier reconnaissent le volume, le prix, les allergènes et les contraintes.
3. **Recherche** : les passages les plus proches du brief sont retrouvés, puis classés selon le profil, le
   format, la tenue au procédé, le budget, les allergènes et la naturalité.
4. **Réponse** : le modèle rédige des justifications à partir des fiches ; le conseil technique est recopié
   de la fiche ; un garde-fou vérifie que chaque chiffre cité existe dans les sources.

## Ce qui prouve la qualité

| Mesure                                                                                      | Résultat                                           |
| ------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Bonne source retrouvée (25 questions du jeu d'évaluation)                                   | 24/24 questions notées (100 %) — `npm run ia:eval` |
| Cas de démonstration (3 conversations, 29 contrôles, dont la pertinence des 3 propositions) | 29/29 — `npm run demo:check`                       |

## Ce que nous assumons

- Les références sont fictives ; les prix, délais et minimums de commande aussi.
- Les numéros FEMA et les références bibliographiques sont à vérifier un par un avant toute publication.
- Brancher le vrai catalogue reviendrait à remplacer les fichiers de `ia/data/` et à relancer
  `npm run ia:ingest` : le reste de la chaîne ne change pas.
