# SmartOrder — guide de démonstration (jury, première présentation)

Trois cas validés de bout en bout, qui montrent que l'assistant aide vraiment un acheteur qui ne connaît
pas le catalogue, puis un parcours complet jusqu'à la commande. Les cas sont vérifiés automatiquement :
`npm run demo:check` (29 contrôles, dont la pertinence des 3 propositions à chaque étape).

## 1. Avant de passer (15 minutes avant)

1. Ollama est ouvert sur le PC, avec les modèles `qwen2.5:3b` et `nomic-embed-text`.
2. Dans le terminal du Dev Container : `npm run dev`, puis attendre les trois services (ia, api, web).
3. Dans un second terminal : `npm run demo:check` → doit afficher **29/29 contrôles validés**.
   Ce passage sert aussi de chauffe : le premier appel charge le modèle en mémoire.
4. Onglets à ouvrir :
   - l'application : `http://localhost:5173` ;
   - le Swagger du service IA : `http://localhost:8000/docs` (clé : `API_KEY` dans `ia/.env`) ;
   - `docs/demo/jeux-de-donnees.md` dans VS Code (aperçu Markdown).
5. Répéter une fois les trois cas et le parcours de commande dans l'interface.

**Plan B** si Ollama ne répond plus : relancer Ollama, puis `npm run dev`. En dernier recours, montrer la
sortie de `npm run demo:check` (elle déroule les trois conversations).

## 2. Déroulé (≈ 12 minutes)

| Temps | Séquence                                                                             | Support                |
| ----- | ------------------------------------------------------------------------------------ | ---------------------- |
| 1 min | Le problème : un acheteur B2B ne connaît ni le catalogue ni le vocabulaire technique | Persona Julien         |
| 1 min | Les données : catalogue confidentiel → corpus simulé mais sourcé                     | `jeux-de-donnees.md`   |
| 1 min | L'architecture                                                                       | Schéma ci-dessous      |
| 5 min | Les trois cas en direct                                                              | Application            |
| 2 min | Du choix à la commande : échantillon, commande, suivi                                | Application            |
| 1 min | Fiabilité : garde-fous et chiffres                                                   | Swagger + `demo:check` |
| 1 min | Limites et suite                                                                     | —                      |

### Architecture (à projeter)

```mermaid
flowchart LR
  U[Acheteur] --> F[Front Vite]
  F -->|/api/brief, /api/match| E[API Express]
  F -->|/api/samples, /api/orders| E
  E -->|X-API-Key| IA[Service IA FastAPI]
  E --> PG
  IA -->|recherche vectorielle| PG[(PostgreSQL + pgvector<br/>80 fiches, 105 passages)]
  IA -->|extraction du brief,<br/>justifications| LLM[Ollama · Qwen 2.5 3B]
  IA -->|embeddings| EMB[Ollama · nomic-embed-text]
```

Message clé : **le modèle ne répond jamais de mémoire**. Il cherche d'abord dans les fiches et les
documents (RAG), des règles métier classent et filtrent, et un garde-fou vérifie ce qu'il écrit.

## 3. Les trois cas

Les trois exemples sont dans la barre latérale, rubrique « Récemment » : un clic lance une nouvelle
demande. Les réponses ci-dessous sont celles de la validation ; le texte des justifications peut varier
légèrement, les références et les contrôles non.

### Cas 1 — Julien, boisson protéinée en poudre

**Ce que ça prouve** : chaque réponse de Julien fait évoluer la sélection, et l'assistant explique
pourquoi. Les 3 propositions restent pertinentes (gourmandes) à chaque étape.

| Julien écrit                                                                                            | Ce qui change à l'écran                                                                                                                                                         | Ce que vous dites                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| « Je lance une boisson protéinée en poudre, je veux un goût gourmand qui masque le goût des protéines » | Vanille Bourbon, Chocolat noir intense, Chocolat au lait. En complément : Masquant protéines végétales                                                                          | « Julien n'a cité aucune référence. L'assistant a compris _poudre_, _gourmand_, _masquer les protéines_, et propose même un masquant en complément, comme le ferait un aromaticien. » |
| « 800 kg »                                                                                              | « Commande : pour 800 kg, prévoir 32 sacs de 25 kg (minimum de commande respecté) »                                                                                             | « Il calcule le conditionnement. »                                                                                                                                                    |
| « environ 30 €/kg »                                                                                     | Le **Chocolat noir passe devant la Vanille**, signalée « au-dessus : Vanille Bourbon (60 à 75 €/kg) »                                                                           | « Le budget change le classement. »                                                                                                                                                   |
| « pas de lait »                                                                                         | **Chocolat au lait retiré** : « J'ai écarté : Chocolat au lait (contient : lait) »                                                                                              | « Allergène de l'annexe II du règlement INCO, retiré et expliqué. »                                                                                                                   |
| « naturel obligatoire »                                                                                 | **Vanille crème brûlée retirée** (arôme de synthèse), **Caramel doux naturel** entre. « Contraintes respectées par toutes les pistes : arômes naturels uniquement ; sans lait » | « Chaque fiche porte sa mention d'étiquetage (règlement 1334/2008). »                                                                                                                 |

Cliquer **Voir la fiche** sur Chocolat noir intense : molécules avec numéros FEMA, dosage, pH, tenue
thermique, allergènes, prix indicatif, conditionnement.

### Cas 2 — Thé glacé stérilisé UHT

**Ce que ça prouve** : l'assistant raisonne comme un technicien. Un procédé UHT (135-150 °C) détruit les
notes fragiles.

| Le client écrit                                                             | Ce qui s'affiche                                                                                                                                                                                                                                  |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| « Je cherche un arôme pêche pour un thé glacé en bouteille, stérilisé UHT » | **Pêche blanche, Pêche de vigne, Nectarine jaune** : trois pêches, toutes liquides et stables en UHT. Conseil : « Stable en pasteurisation et en UHT ; supporte des cuissons modérées. Dosage recommandé : 0,05 à 0,15 % dans la boisson finie. » |

À dire : « UHT est repéré comme contrainte de procédé. Les pêches reposent sur des lactones, stables à la
chaleur. La version poudre du catalogue est écartée, puisque c'est une bouteille. »

### Cas 3 — Fragrance pour gel douche

**Ce que ça prouve** : l'assistant change de métier tout seul et connaît la réglementation, au point de
dire au client que sa demande est impossible et de proposer mieux.

| Le client écrit                                                 | Ce qui s'affiche                                                                                                                                                                                                                               |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| « Une fragrance fraîche aux agrumes pour un gel douche »        | Uniquement des fragrances : **Bergamote fraîche, Pamplemousse rose, Néroli méditerranéen**. Dosage produits rincés 0,5 à 1,5 %                                                                                                                 |
| « Sans allergène à déclarer sur l'étiquette, c'est possible ? » | « À savoir : les huiles d'agrumes contiennent naturellement du limonène et du linalol, allergènes à déclarer (Règlement 1223/2009)… » Les agrumes sont écartés avec leurs allergènes ; **Eau fraîche marine, Thé blanc, Cèdre blanc** proposés |

## 4. Du choix à la commande (2 minutes)

Enchaîner après le cas 1 :

1. Sur Chocolat noir intense, cliquer **Demander un échantillon** → « Échantillon n° … demandé… Statut :
   Demandé ». Le bandeau « Échantillon en cours » affiche la référence.
2. Ouvrir **Mes demandes** : la commande est pré-remplie avec la référence, **800 kg**, **32 sacs de 25 kg**
   et l'adresse. Le bouton + ajoute un sac entier (825 kg, 33 sacs).
3. **Envoyer la commande** → « Commande n° … envoyée » puis bascule sur **Suivi** : la commande (Envoyée)
   et l'échantillon (Demandé), avec leurs étapes.
4. **Recommander en un geste** sur la commande : même référence, même quantité, même conditionnement.

À dire : « Tout est enregistré en base : un commercial Givaudan fait avancer les statuts (Confirmée,
Expédiée…), et le client les voit ici. »

## 5. Fiabilité (Swagger, `http://localhost:8000/docs`)

`POST /answer`, « Try it out », renseigner `x-api-key`, puis poser :

| Question                                                     | Réponse attendue                                                | Ce que ça prouve                                                           |
| ------------------------------------------------------------ | --------------------------------------------------------------- | -------------------------------------------------------------------------- |
| « L'arôme Caramel beurre salé contient-il des allergènes ? » | Oui, du lait (annexe II du Règlement 1169/2011), avec la source | Réponse tirée de la fiche, sources renvoyées                               |
| « Quel est le prix d'un kilo de Vanille Bourbon ? »          | 60 à 75 €/kg, indicatif, confirmé sur devis                     | Le chiffre vient de la fiche ; un chiffre absent des sources serait rejeté |
| « Quelle est la capitale du Japon ? »                        | Refus poli, hors périmètre                                      | Garde-fou hors sujet, sans appel au LLM                                    |

Puis dans le terminal : `npm run demo:check` (29/29) et `npm run ia:eval` (bonne source pour 24/24 questions).

## 6. Les chiffres à citer

| Mesure               | Valeur                                                                                |
| -------------------- | ------------------------------------------------------------------------------------- |
| Corpus               | 80 fiches (61 arômes, 19 fragrances), 3 documents, 105 passages, 18 sources publiques |
| Cas de démonstration | 29/29 contrôles (`npm run demo:check`), dont la pertinence des 3 propositions         |
| Recherche            | bonne source dans le top 4 pour 24/24 questions (`npm run ia:eval`)                   |
| Temps de réponse     | ≈ 3 à 5 s par message sur CPU, après chargement du modèle                             |
| Modèle               | Qwen 2.5 3B (q4_K_M), ≈ 2 Go de RAM, retenu par le benchmark de l'équipe              |

**Pourquoi Qwen 2.5 3B plutôt que 1.5B** : en questions libres, le 1.5B s'est trompé sur des points
critiques (« le caramel ne contient pas d'allergène ») ; le 3B répond juste. Le 1.5B reste utilisable sur
une machine modeste (`LLM_MODEL=qwen2.5:1.5b` dans `ia/.env`).

## 7. Questions probables du jury

- **« Vos données sont fausses ? »** Les produits sont fictifs, mais chaque fait technique et réglementaire
  vient d'une source publique ; `jeux-de-donnees.md` sépare le réel du simulé. Brancher le vrai catalogue
  revient à remplacer `ia/data/` et relancer `npm run ia:ingest`.
- **« Et si le modèle invente ? »** Il ne voit que les passages retrouvés ; tout chiffre qu'il écrit doit
  exister dans ces passages ; le conseil technique est recopié de la fiche ; une question hors sujet est
  refusée avant d'appeler le modèle ; une référence hors profil n'est jamais proposée pour « faire 3 ».
- **« Pourquoi pas ChatGPT ? »** Confidentialité : tout tourne en local (Ollama). Coût nul à l'usage.
- **« Ça passe à l'échelle ? »** pgvector gère des dizaines de milliers de fiches ; le service IA est séparé
  de l'API et peut être hébergé sur une machine plus puissante (seule `DATA_AI_URL` change).

## 8. Limites à assumer

- Catalogue de démonstration : 80 références fictives ; prix et délais fictifs, toujours confirmés sur devis.
- Les statuts d'échantillon et de commande avancent côté Givaudan (API `PATCH …/status`) : il n'y a pas
  encore d'écran « back-office » pour le faire.
- Les comptes clients ne sont pas gérés : la démo utilise le compte fictif de Julien.
