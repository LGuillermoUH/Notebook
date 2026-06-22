# ── Stage 1: build ────────────────────────────────────────────────────────────
FROM node:22-slim AS builder

RUN corepack enable pnpm

WORKDIR /app

COPY package.json pnpm-lock.yaml ./
RUN pnpm approve-builds
RUN pnpm install --frozen-lockfile --config.strict-dep-builds=false   

COPY . .
RUN pnpm build

# Remove devDependencies before copying to runner
RUN pnpm prune --prod

# ── Stage 2: run ──────────────────────────────────────────────────────────────
FROM node:22-slim AS runner

WORKDIR /app

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules

ENV HOST=0.0.0.0
ENV PORT=4321
EXPOSE 4321

CMD ["node", "dist/server/entry.mjs"]
