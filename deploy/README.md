# Déployer la démo SmartOrder sur une VM

Résultat : un lien `https://…` que le jury ouvre dans son navigateur, disponible 24 h/24, sans mot de passe.
Une seule commande sur la VM installe Docker, récupère le code et démarre tout.

```mermaid
flowchart LR
  J[Jury] -->|HTTPS| C[Caddy :443<br/>certificat automatique]
  C --> A[app :3000<br/>Express + front compilé]
  A -->|/brief /match /answer| I[ia :8000<br/>FastAPI]
  I --> D[(db<br/>PostgreSQL 17 + pgvector)]
  I --> O[ollama<br/>Qwen 2.5 3B + nomic-embed-text]
```

## 1. Créer la VM (≈ 10 min)

Chez n'importe quel hébergeur (Hetzner, Scaleway, OVHcloud, DigitalOcean, Oracle Cloud…) :

| Réglage  | Valeur                                                |
| -------- | ----------------------------------------------------- |
| Système  | Ubuntu 24.04 (ou 22.04)                               |
| Taille   | **4 vCPU, 8 Go de RAM**, 40 Go de disque (x86 ou ARM) |
| Pare-feu | ports **22**, **80** et **443** ouverts en entrée     |
| Accès    | clé SSH                                               |

Avec moins de 8 Go de RAM, utiliser le modèle 1.5B : lancer l'installation avec `LLM_MODEL=qwen2.5:1.5b`
(voir l'étape 2), en sachant qu'il fait plus d'erreurs en questions libres.

## 2. Installer la démo (≈ 15 min, dont le téléchargement des modèles)

Se connecter à la VM (`ssh root@<ip>` ou `ssh ubuntu@<ip>`), puis :

```sh
curl -fsSL https://raw.githubusercontent.com/Hetic-Hackathon-Givaudan-2026-kara/hackathon-app/<branche>/deploy/install.sh \
  | sudo bash -s -- <branche>
```

Remplacer `<branche>` par la branche qui contient le code à montrer (par exemple `develop`).
Le script affiche l'adresse de la démo, de la forme `https://203-0-113-5.sslip.io` : sans nom de domaine,
[sslip.io](https://sslip.io) fait pointer ce nom vers l'IP de la VM, et Caddy obtient un certificat HTTPS.

Avec un nom de domaine (enregistrement DNS A vers l'IP de la VM) :
`curl … | sudo PUBLIC_HOST=demo.mondomaine.fr bash -s -- <branche>`.

## 3. Vérifier

Le premier démarrage prend quelques minutes : téléchargement des modèles (~2,5 Go), indexation du corpus,
chargement du modèle en mémoire. Suivre le service IA jusqu'à `Application startup complete` :

```sh
cd /opt/smartorder
docker compose -f deploy/compose.yaml logs -f ia
```

Puis ouvrir le lien, cliquer sur un des trois exemples de la barre latérale, et vérifier les trois cas
avec le script de démonstration, exécuté depuis la VM :

```sh
docker compose -f deploy/compose.yaml exec -e DEMO_API=http://app:3000/api ia python demo.py
```

Il doit afficher **24/24 contrôles validés**.

## Exploitation

| Besoin                            | Commande (dans `/opt/smartorder`)                                                    |
| --------------------------------- | ------------------------------------------------------------------------------------ |
| Mettre à jour après un `git push` | relancer la commande d'installation de l'étape 2                                     |
| État des services                 | `docker compose -f deploy/compose.yaml ps`                                           |
| Journaux                          | `docker compose -f deploy/compose.yaml logs -f app ia`                               |
| Redémarrer                        | `docker compose -f deploy/compose.yaml restart`                                      |
| Arrêter                           | `docker compose -f deploy/compose.yaml down` (les données et modèles sont conservés) |

Les secrets (mot de passe PostgreSQL, clé entre l'API et le service IA) sont générés à l'installation dans
`deploy/.env`, sur la VM uniquement.

## Ce qu'il faut savoir

- **Lien ouvert** : toute personne qui a le lien peut utiliser l'assistant. Le modèle tourne sur le CPU de la
  VM : plusieurs utilisateurs simultanés attendent leur tour (≈ 3 à 6 s par message chacun).
- **Swagger** de l'API Express : `https://<adresse>/api-docs`. Le service IA (port 8000) n'est pas exposé
  sur Internet.
- **Coût** : une VM 4 vCPU / 8 Go coûte quelques euros par mois ; la supprimer après la soutenance.
