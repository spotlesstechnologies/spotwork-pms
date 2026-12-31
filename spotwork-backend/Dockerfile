FROM node:24-slim AS build
# The slim image has no OpenSSL, and Prisma needs it to update the database. Before npm ci, which picks the matching engine.
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npx prisma generate && npm run build

# One-off job run before each release: applies migrations, then the catalogue.
FROM build AS migrate
USER node
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/cli/sync-catalog.js"]

# Makes the nightly backup. pg_dump must be of the same major version as the server.
FROM postgres:18 AS backup
COPY --from=node:24-slim /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY package.json ./
COPY scripts/ops ./scripts/ops
ENTRYPOINT []
CMD ["node", "scripts/ops/nightly.mjs"]

FROM node:24-slim AS dependencies
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev

FROM node:24-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
# For STORAGE_DIR. A volume mounted here takes over its owner.
RUN mkdir -p /data/files && chown node:node /data/files
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s \
  CMD node -e "fetch('http://localhost:4000/api/v1/health/live').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "dist/main.js"]
