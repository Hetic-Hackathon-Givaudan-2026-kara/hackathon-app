# 0004. Déployer la démo sur une VM avec Docker Compose et Caddy

- Statut : remplacée par l'ADR 0006 pour le déploiement en ligne (non retenue, payante)
- Date : 2026-11-12
- Décideurs : à valider par l'équipe n° 09 - Witchers (proposition de Rayan Founsie)

## Contexte

Le jury doit pouvoir tester la démo par un simple lien, à tout moment, sans dépendre d'un poste de l'équipe.
L'application a besoin d'un LLM local (Ollama, Qwen 2.5 3B, environ 3 Go de RAM), de PostgreSQL 17 avec
pgvector, du service IA (FastAPI, ADR 0003) et de l'API Express. Les hébergeurs « serverless » gratuits
(Vercel, Netlify) ne peuvent pas faire tourner Ollama ni PostgreSQL.

## Options

1. **Tunnel depuis un poste de l'équipe (ngrok, Cloudflare Tunnel)** : immédiat et gratuit, mais le lien
   meurt dès que le poste s'éteint.
2. **Une VM (4 vCPU, 8 Go) avec Docker Compose** : mêmes images et même découpage qu'en développement
   (ADR 0001), lien disponible 24 h/24, quelques euros par mois.
3. **Plateforme managée par service (Render, Railway, Fly.io) et LLM via une API commerciale** : moins
   d'exploitation, mais un fournisseur de LLM externe contredit le choix d'Ollama (ADR 0001) et la
   confidentialité visée.

## Décision proposée

Option 2. `deploy/compose.yaml` démarre `db`, `ollama` (modèles téléchargés au premier lancement), `ia`,
`app` (Express qui sert aussi le front compilé) et **Caddy**, reverse proxy qui obtient automatiquement un
certificat HTTPS. Sans nom de domaine, l'adresse `<ip>.sslip.io` est utilisée. `deploy/install.sh` installe
ou met à jour la démo en une commande.

## Conséquences

- **Positives :**
  - Un lien HTTPS unique pour le jury ; seul Caddy est exposé, le service IA et la base restent internes.
  - Mise à jour en relançant la commande d'installation après un `git push`.
- **Négatives, à accepter :**
  - Nouveau composant d'infrastructure (Caddy) et coût d'une VM pendant la période d'évaluation.
  - LLM sur CPU : les requêtes simultanées sont traitées l'une après l'autre.
  - Lien ouvert, sans authentification, par choix de l'équipe.
- **À revoir si :**
  - La démo doit être protégée (ajouter une authentification dans Caddy) ou tenir une charge réelle (GPU).
