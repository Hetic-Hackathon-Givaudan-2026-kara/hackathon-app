# SmartOrder — guide de démonstration (jury, première présentation)

Trois cas validés de bout en bout, qui montrent que l'assistant aide vraiment un acheteur qui ne connaît
pas le catalogue. Chaque cas est vérifié automatiquement : `npm run demo:check` (24 contrôles).

## 1. Avant de passer (15 minutes avant)

1. Ollama est ouvert sur le PC, avec les modèles `qwen2.5:3b` et `nomic-embed-text`.
2. Dans le terminal du Dev Container : `npm run dev`, puis attendre les trois services (ia, api, web).
3. Dans un second terminal : `npm run demo:check` → doit afficher **24/24 contrôles validés**.
   Ce passage sert aussi de chauffe : le premier appel charge le modèle en mémoire.
4. Onglets à ouvrir :
   - l'application : `http://localhost:5173` ;
   - le Swagger du service IA : `http://localhost:8000/docs` (clé : `API_KEY` dans `ia/.env`) ;
   - `ia/data/SOURCES.md` dans VS Code (aperçu Markdown).
5. Répéter une fois les trois cas dans l'interface.

**Plan B** si Ollama ne répond plus : relancer Ollama, puis `npm run dev`. En dernier recours, montrer la
sortie de `npm run demo:check` (elle déroule les trois conversations) ou lancer le front en mode simulé
(`VITE_USE_MOCK=true npm run dev -w web`).

## 2. Déroulé (≈ 10 minutes)

| Temps | Séquence                                                                             | Support                |
| ----- | ------------------------------------------------------------------------------------ | ---------------------- |
| 1 min | Le problème : un acheteur B2B ne connaît ni le catalogue ni le vocabulaire technique | Persona Julien         |
| 1 min | Les données : catalogue confidentiel → corpus simulé mais sourcé                     | `SOURCES.md`           |
| 1 min | L'architecture                                                                       | Schéma ci-dessous      |
| 5 min | Les trois cas en direct                                                              | Application            |
| 1 min | Fiabilité : garde-fous et chiffres                                                   | Swagger + `demo:check` |
| 1 min | Limites et suite                                                                     | —                      |

### Architecture (à projeter)

```mermaid
flowchart LR
  U[Acheteur] --> F[Front Vite]
  F -->|/api/brief, /api/match| E[API Express]
  E -->|X-API-Key| IA[Service IA FastAPI]
  IA -->|recherche vectorielle| PG[(PostgreSQL + pgvector<br/>75 passages)]
  IA -->|extraction du brief,<br/>justifications| LLM[Ollama · Qwen 2.5 3B]
  IA -->|embeddings| EMB[Ollama · nomic-embed-text]
```

Message clé : **le modèle ne répond jamais de mémoire**. Il cherche d'abord dans les fiches et les
documents (RAG), puis des règles métier filtrent et un garde-fou vérifie ce qu'il écrit.

## 3. Les trois cas

Les trois exemples sont dans la barre latérale, rubrique « Récemment » : un clic lance une nouvelle
demande. Les réponses ci-dessous sont celles obtenues lors de la validation (le texte des justifications
peut légèrement varier ; les références et les contrôles, non).

### Cas 1 — Julien, boisson protéinée en poudre

**Ce que ça prouve** : l'assistant comprend un besoin exprimé avec des mots de client, mène l'entretien
(volume, prix, allergènes, contraintes) et applique les contraintes en expliquant ce qu'il retire.

| Julien écrit                                                                                            | Ce qui s'affiche                                                                                                                        | Ce que vous dites                                                                                                                         |
| ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| « Je lance une boisson protéinée en poudre, je veux un goût gourmand qui masque le goût des protéines » | Chocolat noir intense, **Caramel beurre salé**, Myrtille. Conseil : dosage 1,0 à 2,5 % du mélange sec. Question sur le volume           | « Julien n'a cité aucune référence : l'assistant a compris _poudre_, _gourmand_, _masquer les protéines_. Le brief se remplit à droite. » |
| « 800 kg » puis « environ 30 €/kg »                                                                     | Volume et prix cible enregistrés                                                                                                        | « Il pose les questions d'un commercial, une à la fois. »                                                                                 |
| « pas de lait »                                                                                         | **Caramel beurre salé disparaît**. « J'ai écarté : Caramel beurre salé (contient : lait). » Vanille Bourbon entre dans la liste         | « Le caramel est fait avec du beurre : allergène de l'annexe II du règlement INCO. L'assistant le retire _et dit pourquoi_. »             |
| « naturel obligatoire »                                                                                 | « Contraintes respectées par toutes les pistes : arômes naturels uniquement (mention UE « arôme naturel ») ; sans lait. » Brief complet | « Chaque fiche porte sa mention d'étiquetage selon le règlement 1334/2008. »                                                              |

Cliquer **Voir la fiche** sur Chocolat noir intense : molécules clés avec numéros FEMA, dosage, pH,
tenue thermique, allergènes, conditionnement.

### Cas 2 — Thé glacé stérilisé UHT

**Ce que ça prouve** : l'assistant raisonne comme un technicien. Un procédé UHT (135-150 °C) détruit les
notes fragiles ; il privilégie un arôme stable à la chaleur et l'explique.

| Le client écrit                                                             | Ce qui s'affiche                                                                                                                                                                         |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| « Je cherche un arôme pêche pour un thé glacé en bouteille, stérilisé UHT » | **Pêche blanche** en tête (pertinence 0,92). Conseil : « Stable en pasteurisation et en UHT ; supporte des cuissons modérées. Dosage recommandé : 0,05 à 0,15 % dans la boisson finie. » |

À dire : « UHT a été repéré comme contrainte de procédé. La pêche repose sur des lactones, des molécules
stables à la chaleur ; un arôme d'agrumes ou de melon aurait perdu ses notes. Le format liquide prêt à boire
est privilégié parce que c'est une bouteille. »

### Cas 3 — Fragrance pour gel douche

**Ce que ça prouve** : l'assistant change de métier tout seul (cosmétique au lieu d'alimentaire) et connaît
la réglementation, au point de dire au client que sa demande est impossible et de proposer mieux.

| Le client écrit                                                 | Ce qui s'affiche                                                                                                                                                                                                                                                                                                                                                                                           |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| « Une fragrance fraîche aux agrumes pour un gel douche »        | Uniquement des fragrances : **Néroli méditerranéen** en tête. Dosage produits rincés 0,5 à 1,5 %                                                                                                                                                                                                                                                                                                           |
| « Sans allergène à déclarer sur l'étiquette, c'est possible ? » | « À savoir : les huiles d'agrumes contiennent naturellement du limonène et du linalol, allergènes à déclarer sur l'étiquette d'un cosmétique (Règlement (CE) 1223/2009). Une note agrumes sans allergène à déclarer n'existe donc pas dans le catalogue : voici les alternatives les plus proches. » Néroli, Poivre rose et Ambre écartés avec leurs allergènes ; Cèdre blanc, Patchouli, Vétiver proposés |

À dire : « C'est le moment où l'outil vaut un expert : au lieu de répondre oui à tout, il explique la
contrainte réglementaire et propose des alternatives conformes. »

## 4. Fiabilité (Swagger, `http://localhost:8000/docs`)

Cliquer sur `POST /answer`, « Try it out », renseigner `x-api-key`, puis poser :

| Question                                                     | Réponse attendue                                                | Ce que ça prouve                                           |
| ------------------------------------------------------------ | --------------------------------------------------------------- | ---------------------------------------------------------- |
| « L'arôme Caramel beurre salé contient-il des allergènes ? » | Oui, du lait (annexe II du Règlement 1169/2011), avec la source | Réponse tirée de la fiche, sources renvoyées               |
| « Quel est le prix d'un kilo de Vanille Bourbon ? »          | Pas de prix dans les documents, renvoi vers le commercial       | Garde-fou : aucun chiffre absent des sources n'est accepté |
| « Quelle est la capitale du Japon ? »                        | Refus poli, hors périmètre                                      | Garde-fou hors sujet, sans appel au LLM                    |

Puis montrer dans le terminal :

- `npm run demo:check` → 24/24 contrôles sur les trois cas ;
- `npm run ia:eval` → la bonne source est retrouvée pour 24 questions sur 24 du jeu de test.

## 5. Les chiffres à citer

| Mesure               | Valeur                                                                                   |
| -------------------- | ---------------------------------------------------------------------------------------- |
| Corpus               | 50 fiches produits, 3 documents techniques, 75 passages vectorisés, 18 sources publiques |
| Cas de démonstration | 24/24 contrôles validés (`npm run demo:check`)                                           |
| Recherche            | bonne source dans le top 4 pour 24/24 questions (`npm run ia:eval`)                      |
| Temps de réponse     | ≈ 3 s par message sur CPU, après chargement du modèle                                    |
| Modèle               | Qwen 2.5 3B (q4_K_M), ≈ 2 Go de RAM, retenu par le benchmark de l'équipe                 |

**Pourquoi Qwen 2.5 3B plutôt que 1.5B** : les deux passent les 24 contrôles des cas de démonstration,
parce que les règles métier et les garde-fous font l'essentiel du travail. En questions libres, le 1.5B
s'est trompé sur des points critiques (« le caramel ne contient pas d'allergène », « on peut l'étiqueter
naturel ») ; le 3B répond juste. Le 1.5B reste utilisable pour une machine plus modeste
(`LLM_MODEL=qwen2.5:1.5b` dans `ia/.env`).

## 6. Questions probables du jury

- **« Vos données sont fausses ? »** Les produits sont fictifs, mais chaque fait technique et réglementaire
  vient d'une source publique (FEMA, règlements UE, IFRA, littérature) ; `SOURCES.md` sépare le réel du
  simulé. Brancher le vrai catalogue revient à remplacer `ia/data/` et relancer `npm run ia:ingest`.
- **« Et si le modèle invente ? »** Trois protections : il ne voit que les passages retrouvés ; tout
  chiffre qu'il écrit doit exister dans ces passages ; le conseil technique est recopié de la fiche, pas
  rédigé par le modèle. Une question hors sujet est refusée avant même d'appeler le modèle.
- **« Pourquoi pas ChatGPT ? »** Confidentialité : tout tourne en local (Ollama), aucune donnée client ne
  sort de la machine. Coût nul à l'usage.
- **« Ça passe à l'échelle ? »** pgvector dans PostgreSQL gère sans difficulté des dizaines de milliers de
  fiches ; le service IA est séparé de l'API, il peut être hébergé sur une machine plus puissante
  (seule `DATA_AI_URL` change).

## 7. Limites à assumer

- Catalogue de démonstration : 40 arômes et 10 fragrances.
- Prix toujours « sur devis » : l'assistant ne connaît pas les tarifs, volontairement.
- Le bouton « Demander un échantillon » de cet écran n'envoie pas encore la demande à l'API
  (`/api/samples` existe et sera branché à l'étape suivante du parcours).
- Le texte des justifications varie légèrement d'un essai à l'autre ; les références proposées et les
  contrôles restent stables.
