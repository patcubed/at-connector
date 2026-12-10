FROM node:22-slim

WORKDIR /app
RUN npm install -g pnpm@12.4.1

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --prod

COPY tsconfig.json ./
COPY src ./src
COPY scripts ./scripts
COPY docs/privacy.md ./docs/privacy.md
COPY docs/terms.md ./docs/terms.md
COPY assets ./assets

# Owned by node so a fresh named volume mounted here is writable by the loader.
RUN mkdir -p /app/data && chown node:node /app/data
USER node

ENV NODE_ENV=production GTFS_DB_PATH=/app/data/gtfs.sqlite
EXPOSE 3000
CMD ["node_modules/.bin/tsx", "src/index.ts"]
