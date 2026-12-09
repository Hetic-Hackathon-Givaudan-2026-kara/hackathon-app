# SmartOrder — guide de démonstration (jury)

L'écran est celui du prototype validé par l'équipe (même parcours, mêmes animations), mais tout ce qu'il
affiche vient de notre catalogue sourcé et de notre IA locale (Qwen 2.5 3B + recherche vectorielle).
Les cas sont vérifiés automatiquement : `npm run demo:check` (17 contrôles).

## 1. Avant de passer (15 minutes avant)

1. Ollama est ouvert sur le PC, avec `qwen2.5:3b` et `nomic-embed-text`.
2. Dans le terminal du Dev Container : `npm run dev`, puis attendre les trois services (ia, api, web).
3. Dans un second terminal : `npm run demo:check` → **17/17 contrôles validés** (sert aussi de chauffe du modèle).
4. Ouvrir `http://localhost:5173` et `docs/demo/jeux-de-donnees.md`.
5. Répéter une fois les cas ci-dessous.

**Plan B** si Ollama ne répond plus : l'écran continue de fonctionner avec la lecture par règles (le modèle
ne fait que la compléter). Relancer Ollama puis `npm run dev`.

## 2. Ce qui se passe derrière l'écran

```mermaid
flowchart LR
  U[Julien] --> F[Écran Vite]
  F -->|/api/assistant/analyze| E[API Express]
  F -->|/api/catalog/search| E
  F -->|/api/requests, /api/orders| E
  E -->|lecture par règles| E
  E -->|POST /criteria| IA[Service IA FastAPI]
  E -->|POST /similarity| IA
  IA --> LLM[Ollama · Qwen 2.5 3B]
  IA --> PG[(PostgreSQL + pgvector<br/>80 fiches, 105 passages)]
  E --> PG
```

1. **Comprendre** : des règles lisent la demande (format, naturel, application…). Qwen complète, par
   exemple « fruits des bois » → fruits rouges. La famille proposée par le modèle n'est retenue que si la
   recherche vectorielle la confirme (double validation) : le modèle ne peut pas inventer.
2. **Préciser** : l'écran ne pose que les questions manquantes (goût, format, naturel, application).
3. **Proposer** : seules des références du catalogue, classées par critères et par proximité sémantique
   avec la demande ; chaque raison affichée est recopiée de la fiche.
4. **Commander** : échantillon, suivi, commande et historique sont enregistrés en base.

## 3. Les cas à montrer

### Cas 1 — Julien, boisson protéinée « gourmande »

1. _Nouvelle demande_ → écrire : « Je lance une boisson protéinée en poudre, je veux un goût gourmand qui
   masque le goût des protéines » → _Continuer_.
2. « Ce que j'ai compris » : **Poudre à mélanger**, **Boisson protéinée** (45 %). L'assistant demande le goût :
   « gourmand » est trop vague, il ne devine pas.
3. Choisir **Vanille**, puis « Souhaitez-vous un arôme naturel ? » → **Oui**.
4. Propositions : **Vanille Bourbon** (meilleure correspondance), raisons tirées de la fiche, dont « Masque
   efficacement les notes de carton et d'amertume des protéines ».

À dire : « La vanille de synthèse du catalogue a été écartée, car Julien exige du naturel. »

### Cas 2 — Thé glacé stérilisé UHT

« Je cherche un arôme pêche pour un thé glacé en bouteille, stérilisé UHT » → l'assistant comprend tout
(fruits à noyau, prêt à boire, thé glacé, 85 %) et ne demande que le naturel → **Pêche blanche, Pêche de
vigne, Nectarine jaune**, toutes avec la raison « stable en pasteurisation et en UHT ».

### Cas 3 — « Fruits des bois » : l'apport du modèle

« Une note de fruits des bois pour ma boisson lactée prête à boire » → aucun mot du catalogue, et pourtant
**Fruits rouges** est compris : c'est Qwen, confirmé par la recherche vectorielle → 3 fruits rouges liquides.

### Cas 4 — Création sur mesure

« Une création sur mesure cassis-basilic pour un soda » → pas de proposition forcée : **relais vers un expert**,
avec le résumé de la demande.

### Du choix à la commande (enchaîner après le cas 1)

1. **Demander un échantillon** sur Vanille Bourbon → adresse pré-remplie → _Envoyer la demande_.
2. Écran de suivi : cliquer sur **Démo · simuler l'avancement** jusqu'à « Reçu ».
3. **Commander cette référence** → quantité, conditionnement de la fiche, adresse → _Envoyer la commande_.
4. **Mes demandes** : l'échantillon et la commande, avec leur frise de statuts.

## 4. Les chiffres à citer

| Mesure                 | Valeur                                                                                  |
| ---------------------- | --------------------------------------------------------------------------------------- |
| Corpus                 | 80 fiches (60 arômes dans le parcours), 3 documents, 105 passages, 18 sources publiques |
| Cas de démonstration   | 17/17 contrôles (`npm run demo:check`)                                                  |
| Recherche documentaire | bonne source dans le top 4 pour 24/24 questions (`npm run ia:eval`)                     |
| Temps de réponse       | ≈ 1 à 4 s par étape sur CPU, après chargement du modèle                                 |
| Modèle                 | Qwen 2.5 3B (q4_K_M), retenu par le benchmark de l'équipe                               |

## 5. Questions probables du jury

- **« Où est l'IA ? »** Dans la compréhension de la demande (Qwen), la validation par la recherche vectorielle
  et le classement par proximité sémantique. Le cas 3 le montre : aucun mot-clé, et pourtant compris.
- **« Et si le modèle se trompe ? »** Il ne peut choisir que des valeurs du catalogue, sa proposition de
  famille doit être confirmée par la recherche vectorielle, et chaque raison affichée vient de la fiche.
- **« Vos données sont fausses ? »** Produits fictifs, faits techniques et réglementaires sourcés :
  voir `jeux-de-donnees.md`.
- **« Pourquoi pas ChatGPT ? »** Tout tourne en local (Ollama) : aucune donnée client ne sort.

## 6. Limites à assumer

- Le parcours couvre les arômes ; les 19 fragrances du catalogue restent accessibles par l'API `/api/match`.
- Prix et délais : jamais calculés, toujours confirmés par Givaudan.
- L'avancement des statuts est simulé (bouton « Démo ») : pas encore d'écran back-office.
