# API Express + front Vite compilé, servis sur un seul port
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY api/package.json api/
COPY web/package.json web/
# --ignore-scripts : le hook « prepare » (husky) ne sert qu'au développement
RUN npm ci --ignore-scripts
COPY openapi.yaml ./
COPY api api
COPY web web
# Schéma et catalogue Nota (ADR 0005) : l'API les applique au démarrage, même sur une base déjà créée
COPY db/init/004-nota.sql db/init/005-accords.sql db/init/
RUN npm run build -w web && npm run build -w api && npm prune --omit=dev --ignore-scripts

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    WEB_DIST=/app/web/dist
COPY --from=build /app/package.json ./
COPY --from=build /app/openapi.yaml ./
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/api api
COPY --from=build /app/db db
COPY --from=build /app/web/dist web/dist
USER node
EXPOSE 3000
CMD ["node", "api/dist/index.js"]
