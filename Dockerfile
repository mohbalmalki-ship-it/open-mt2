FROM node:22 AS builder
WORKDIR /usr/src/app

COPY package*.json ./
COPY tsconfig*.json ./
COPY . .

RUN npm ci --ignore-scripts
RUN npm run build
RUN npm prune --production

FROM node:22-slim AS runner
WORKDIR /usr/app

ENV NODE_ENV=production

COPY --from=builder /usr/src/app/dist ./src
COPY --from=builder /usr/src/app/node_modules ./node_modules
COPY --from=builder /usr/src/app/package*.json ./
COPY --from=builder /usr/src/app/tsconfig.json ./
# Files read from disk at runtime (tsc only copies the JSON that code imports).
COPY --from=builder /usr/src/app/src/core/infra/config/data/spawn ./src/core/infra/config/data/spawn
# Map walls, blocked cells and safe zones. Without them MapAttributeGrid
# silently falls back to an empty grid.
COPY --from=builder /usr/src/app/src/core/infra/config/data/attr ./src/core/infra/config/data/attr
# Schema used by src/core/infra/database/initDatabase.js.
COPY --from=builder /usr/src/app/src/core/infra/database/scripts/script.sql ./src/core/infra/database/scripts/script.sql

CMD ["node", "-r", "tsconfig-paths/register", "src/auth/main.js"]
