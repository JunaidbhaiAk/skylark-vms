FROM node:20-alpine

RUN apk add --no-cache ffmpeg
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
