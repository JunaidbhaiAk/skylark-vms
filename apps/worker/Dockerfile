FROM node:20-slim

# ffmpeg: RTSP ingest. Debian glibc → mediasoup prebuilt worker binary runs as-is, no compile.
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*
RUN npm install -g pnpm

WORKDIR /app

# copy workspace manifests first for layer caching
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared-types/package.json ./packages/shared-types/
COPY apps/worker/package.json ./apps/worker/

RUN pnpm install --frozen-lockfile

# copy source
COPY packages/shared-types/ ./packages/shared-types/
COPY apps/worker/ ./apps/worker/

WORKDIR /app/apps/worker
RUN pnpm exec tsc

EXPOSE 3001

CMD ["node", "dist/index.js"]
