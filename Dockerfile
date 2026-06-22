# ── Stage 1: build ────────────────────────────────────────────────────────────
FROM oven/bun:1-slim AS builder

WORKDIR /app

# Copiamos los archivos de dependencias de Bun
COPY package.json bun.lock ./

# Instalamos dependencias (equivalente a --frozen-lockfile)
RUN bun install --frozen-lockfile

COPY . .
RUN bun run build

# Removemos las devDependencies para el stage de producción
RUN bun install --production

# ── Stage 2: run ──────────────────────────────────────────────────────────────
FROM oven/bun:1-slim AS runner

WORKDIR /app

# Copiamos el build y las dependencias de producción
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules

ENV HOST=0.0.0.0
ENV PORT=4321
EXPOSE 4321

# Ejecutamos directamente con el runtime de Bun
CMD ["bun", "dist/server/entry.mjs"]