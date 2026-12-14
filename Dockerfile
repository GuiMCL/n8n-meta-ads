# One application image: PostgreSQL + n8n + upstream production editor + gateway.
FROM node:24.22.1-bookworm-slim AS base
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends \
    tini ca-certificates curl gnupg postgresql-15 postgresql-client-15 ffmpeg \
    libasound2 libatk-bridge2.0-0 libatk1.0-0 libcairo2 libcups2 libdbus-1-3 libdrm2 \
    libgbm1 libgomp1 libnss3 libpango-1.0-0 libxcomposite1 libxdamage1 libxfixes3 \
    libxkbcommon0 libxrandr2 fonts-liberation fonts-noto-cjk fonts-noto-color-emoji \
    && install -d /usr/share/postgresql-common/pgdg \
    && curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc | gpg --batch --yes --dearmor -o /usr/share/postgresql-common/pgdg/apt.postgresql.org.gpg \
    && echo "deb [signed-by=/usr/share/postgresql-common/pgdg/apt.postgresql.org.gpg] https://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" > /etc/apt/sources.list.d/pgdg.list \
    && apt-get update && apt-get install -y --no-install-recommends postgresql-17 postgresql-client-17 \
    && rm -rf /var/lib/apt/lists/*

FROM base AS dependencies
RUN apt-get update && apt-get install -y --no-install-recommends git python3 make g++ pkg-config \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/n8n
COPY docker/n8n/package.json docker/n8n/package-lock.json ./
# 2.50.6 is the maintained npm 2.x branch. n8n >=3 is Docker-only.
RUN npm ci --omit=dev --no-audit --no-fund
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY upstream.lock.json ./
COPY scripts/prepare-vendor.mjs ./scripts/prepare-vendor.mjs
COPY integrations ./integrations
RUN node scripts/prepare-vendor.mjs
WORKDIR /app/vendor/openchatcut
ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1 ONNXRUNTIME_NODE_INSTALL=skip
RUN npm ci --no-audit --no-fund
# Keep the upstream prebuild checks/assets. Run each noEmit TS project in its
# own process: tsc -b can check both projects concurrently and exhaust VPS RAM.
# Separate layers also identify the slow phase and cache completed checks.
RUN npm run prebuild
RUN node node_modules/typescript/bin/tsc -p tsconfig.app.json --extendedDiagnostics
RUN node node_modules/typescript/bin/tsc -p tsconfig.node.json --extendedDiagnostics
RUN node node_modules/vite/bin/vite.js build --config config/vite.config.ts
RUN node --input-type=module -e "const {ensureBrowser}=await import('@remotion/renderer');await ensureBrowser({chromeMode:'headless-shell',logLevel:'warn'});"

# npm 11.19 blocks dependency scripts by default. Approve only required native addons.
RUN cd /opt/n8n && npm install-scripts approve isolated-vm sqlite3 \
    && npm rebuild isolated-vm sqlite3 \
    && node -e "require('isolated-vm'); require('sqlite3'); console.log('n8n native modules verified')"

FROM dependencies AS application
WORKDIR /app
# Reuse the compiled filesystem directly; avoid copying thousands of native files.
RUN apt-mark manual libstdc++6 libgcc-s1 libatomic1 \
    && apt-get purge -y --auto-remove git make g++ pkg-config \
    && cd /opt/n8n && node -e "require('isolated-vm'); require('sqlite3')"
COPY studio ./studio
COPY docker ./docker
COPY workflows ./workflows
# Validate the versioned runtime workflow before the image can be deployed.
RUN node -e "const w=require('./workflows/studio-ads.json'); if(!w.nodes?.length) process.exit(1)" \
    && groupadd --gid 1001 taskrunner \
    && useradd --uid 1001 --gid 1001 --no-create-home --shell /usr/sbin/nologin taskrunner
COPY ai_ads_schema.sql LICENSE THIRD_PARTY_NOTICES.md upstream.lock.json ./
RUN mkdir -p /data /app/vendor/openchatcut/node_modules/.cache \
    && chown 1000:1000 /app/vendor/openchatcut/node_modules/.cache
ENV NODE_ENV=production PG_BIN=/usr/lib/postgresql/17/bin PG_OLD_BIN=/usr/lib/postgresql/15/bin STUDIO_DATA_DIR=/data
EXPOSE 8080
VOLUME ["/data"]
HEALTHCHECK --interval=20s --timeout=8s --start-period=300s --retries=5 CMD ["node","/app/docker/healthcheck.mjs"]
ENTRYPOINT ["/usr/bin/tini","--"]
CMD ["node","/app/docker/bootstrap.mjs"]
