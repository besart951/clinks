FROM node:26.15.1-bookworm-slim AS base
WORKDIR /app
RUN npm install -g pnpm@12.21.0

FROM base AS manifests
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/collab/package.json apps/collab/package.json
COPY apps/desktop/package.json apps/desktop/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/contract-pdf/package.json packages/contract-pdf/package.json
COPY packages/contracts/package.json packages/contracts/package.json
COPY packages/db/package.json packages/db/package.json
COPY packages/domain/package.json packages/domain/package.json
COPY packages/i18n-types/package.json packages/i18n-types/package.json
COPY packages/invoice-pdf/package.json packages/invoice-pdf/package.json
COPY packages/invoice-xml/package.json packages/invoice-xml/package.json
COPY packages/mail-layout/package.json packages/mail-layout/package.json
COPY packages/pdf/package.json packages/pdf/package.json
COPY packages/sync-schema/package.json packages/sync-schema/package.json
COPY packages/ui/package.json packages/ui/package.json

FROM manifests AS web
RUN pnpm install --filter @clinks/web... --frozen-lockfile
COPY apps/web apps/web
COPY packages packages
COPY localization localization
ARG WEB_ORIGIN
ARG API_ORIGIN
ARG SYNC_ORIGIN
ARG COLLAB_ORIGIN
ARG SUPPORT_EMAIL
RUN test -n "$API_ORIGIN" && test -n "$SYNC_ORIGIN" && test -n "$COLLAB_ORIGIN" && VITE_API_URL="$API_ORIGIN" VITE_POWERSYNC_URL="$SYNC_ORIGIN" VITE_COLLAB_URL="$COLLAB_ORIGIN" VITE_SUPPORT_EMAIL="$SUPPORT_EMAIL" pnpm --filter @clinks/web build

FROM scratch AS static-files
COPY --from=web /app/apps/web/build /

FROM manifests AS workspace
RUN pnpm install --filter @clinks/api... --filter @clinks/collab... --frozen-lockfile --prod --ignore-scripts
COPY localization localization
COPY apps/api/src apps/api/src
COPY apps/collab/src apps/collab/src
COPY packages/contract-pdf/src packages/contract-pdf/src
COPY packages/contract-pdf/assets packages/contract-pdf/assets
COPY packages/contracts/src packages/contracts/src
COPY packages/db/src packages/db/src
COPY packages/db/migrations packages/db/migrations
COPY packages/domain/src packages/domain/src
COPY packages/i18n-types/src packages/i18n-types/src
COPY packages/invoice-pdf/src packages/invoice-pdf/src
COPY packages/invoice-pdf/assets packages/invoice-pdf/assets
COPY packages/mail-layout/src packages/mail-layout/src
COPY packages/pdf/src packages/pdf/src
COPY packages/pdf/assets packages/pdf/assets
COPY packages/sync-schema/src packages/sync-schema/src
USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 CMD ["node","-e","fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node","apps/api/src/main.ts"]

FROM caddy:2.11.9-alpine AS edge
COPY --from=web /app/apps/web/build /srv
COPY infra/production/Caddyfile /etc/caddy/Caddyfile
