# Même base que l'image de production : Node 24 sur Debian trixie
FROM mcr.microsoft.com/devcontainers/typescript-node:24-trixie

# Miroir Debian français : deb.debian.org renvoie 403 sur certains réseaux.
# Doit précéder tout apt-get pour être pris en compte.
RUN sed -i 's|deb.debian.org|ftp.fr.debian.org|g' /etc/apt/sources.list.d/debian.sources

# Client PostgreSQL (psql 17, comme le serveur) et Python pour le service IA (ia/)
RUN apt-get update \
    && apt-get install -y --no-install-recommends postgresql-client python3-venv python3-pip \
    && rm -rf /var/lib/apt/lists/*
