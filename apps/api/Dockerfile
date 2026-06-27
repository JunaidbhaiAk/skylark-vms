FROM oven/bun:1.3-slim AS builder

WORKDIR /app

COPY package.json bun.lock* ./
COPY prisma ./prisma/

RUN bun install --frozen-lockfile
RUN bunx prisma generate

COPY . .


FROM oven/bun:1.3-slim

WORKDIR /app

COPY . .
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/prisma ./prisma

CMD ["sh", "-c", "bunx prisma migrate deploy && bun run src/index.ts"]
