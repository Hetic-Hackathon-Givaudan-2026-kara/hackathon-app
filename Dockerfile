FROM node:24-trixie-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
COPY api/package.json api/package.json
COPY web/package.json web/package.json
RUN npm ci

COPY . .
RUN npm run build

FROM node:24-trixie-slim
WORKDIR /app
ENV NODE_ENV=production
ENV WEB_DIST=/app/web/dist

COPY package.json package-lock.json ./
COPY api/package.json api/package.json
COPY web/package.json web/package.json
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY --from=build /app/api/dist ./api/dist
COPY --from=build /app/api/src/nota ./api/src/nota
COPY --from=build /app/openapi.yaml ./openapi.yaml
COPY --from=build /app/db/init/004-nota.sql ./db/init/004-nota.sql
COPY --from=build /app/db/init/005-accords.sql ./db/init/005-accords.sql
COPY --from=build /app/web/dist ./web/dist

USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "api/dist/index.js"]
