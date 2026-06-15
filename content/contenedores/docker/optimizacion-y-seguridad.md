---
title: "Optimización y Seguridad en Docker"
description: "Multi-stage builds, caché de capas, imágenes mínimas, usuarios no root, secrets y escaneo de vulnerabilidades."
topic: "Docker"
tags: ["docker", "seguridad", "multi-stage", "optimizacion", "dockerfile", "secrets"]
date: 2026-06-12
order: 3
---

## Multi-stage builds — imágenes mínimas

La técnica más importante para reducir el tamaño y la superficie de ataque de una imagen. La idea es compilar en una etapa pesada y copiar solo el binario o artefacto al contenedor final.

```dockerfile
# ── Etapa 1: builder (herramientas de compilación) ────────
FROM python:3.11 AS builder

WORKDIR /build

# Instalar dependencias de compilación (gcc, headers...)
RUN pip install build

COPY pyproject.toml .
COPY src/ ./src/

# Compilar el paquete como wheel
RUN python -m build --wheel

# ── Etapa 2: runtime (imagen final limpia) ────────────────
FROM python:3.11-slim AS runtime

WORKDIR /app

# Copiar SOLO el wheel compilado del builder — no el toolchain
COPY --from=builder /build/dist/*.whl /tmp/

# Instalar solo la app (sin herramientas de build)
RUN pip install --no-cache-dir /tmp/*.whl \
    && rm /tmp/*.whl

# Usuario sin privilegios
RUN useradd --uid 1001 --no-create-home appuser
USER appuser

EXPOSE 8000
CMD ["uvicorn", "mi_app:app", "--host", "0.0.0.0", "--port", "8000"]
```

```dockerfile
# Multi-stage para Go (binario estático → scratch)
FROM golang:1.21-alpine AS builder

WORKDIR /build
COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-w -s" -o server ./cmd/server

# ── Imagen final: FROM scratch (solo el binario) ──────────
FROM scratch

# Copiar certificados TLS para que HTTPS funcione
COPY --from=builder /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/

# Copiar el binario compilado
COPY --from=builder /build/server /server

EXPOSE 8080
ENTRYPOINT ["/server"]
# Tamaño final: ~10 MB vs ~300 MB con la imagen base de Go
```

```dockerfile
# Multi-stage para Node.js + React
FROM node:20-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:20-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM nginx:alpine AS runtime
COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
# node_modules (700+ MB) no llega a la imagen final
```

## Orden de instrucciones — maximizar el caché

```dockerfile
# MAL: cada cambio de código invalida la capa de dependencias
FROM python:3.11-slim
COPY . /app            # ← si cambia cualquier archivo, todo lo de abajo se re-ejecuta
WORKDIR /app
RUN pip install -r requirements.txt   # ← siempre re-ejecutado = lento

# BIEN: copiar lo que cambia poco antes de lo que cambia mucho
FROM python:3.11-slim
WORKDIR /app
COPY requirements.txt .               # ← solo cambia si hay nuevas deps
RUN pip install --no-cache-dir -r requirements.txt  # ← cacheado si requirements.txt no cambió
COPY . .                              # ← código cambia frecuentemente, pero ya no invalida pip
```

```
Regla de oro: ordenar las instrucciones de menos frecuente a más frecuente cambio:
  1. FROM (base image — raramente cambia)
  2. RUN apt-get / apk add (raramente cambia)
  3. COPY requirements / package.json (cambia con nuevas dependencias)
  4. RUN pip / npm install (cacheado gracias al paso anterior)
  5. COPY . . (cambia con cada commit)
  6. CMD / ENTRYPOINT
```

## Imágenes base — elegir con criterio

```
Comparación (imagen Python 3.11):
  python:3.11          → 1.01 GB  (Debian completo, sin restricciones)
  python:3.11-slim     → 122 MB   (Debian mínimo, sin herramientas de build)
  python:3.11-alpine   → 48 MB    (Alpine Linux, muy pequeña, pero libc diferente)

Alpine puede romper:
  - librerías compiladas contra glibc (psycopg2, numpy, pandas)
  - Solución: usar wheels precompilados o python:3.11-slim como alternativa segura

Imágenes distroless (Google):
  gcr.io/distroless/python3    → sin shell, sin package manager, solo Python
  Ventaja: superficie de ataque mínima
  Desventaja: depurar es difícil (no hay bash, ls, etc.)
```

```dockerfile
# Alpine con wheels precompilados (para evitar compilar desde fuente)
FROM python:3.11-alpine

RUN apk add --no-cache \
    libpq \              # runtime de PostgreSQL (no el dev)
    libffi

# Usar --prefer-binary para instalar wheels en lugar de compilar
RUN pip install --no-cache-dir --prefer-binary \
    fastapi uvicorn psycopg2-binary

COPY src/ ./src/
```

## Seguridad — usuario no root

```dockerfile
# Muchas imágenes oficiales corren como root por defecto.
# Un proceso root en el contenedor puede escapar si hay una vulnerabilidad del kernel.

FROM python:3.11-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY src/ ./src/

# Crear usuario y grupo sin privilegios
RUN groupadd --system --gid 1001 appgroup \
    && useradd --system --uid 1001 --gid appgroup \
       --no-create-home --shell /bin/false appuser \
    && chown -R appuser:appgroup /app

# Cambiar al usuario sin privilegios ANTES del CMD
USER appuser

# Healthcheck sin curl (disponible en slim)
HEALTHCHECK --interval=30s --timeout=5s \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/health')"

CMD ["uvicorn", "src.main:app", "--host", "0.0.0.0", "--port", "8000"]
```

## Secrets en Docker — no hardcodear credenciales

```dockerfile
# MAL — el secreto queda en las capas de la imagen para siempre
RUN pip install --index-url https://usuario:TOKEN@pypi.empresa.com/simple/ paquete-privado

# BIEN — usar BuildKit secrets (no se guardan en ninguna capa)
# syntax=docker/dockerfile:1
FROM python:3.11-slim

RUN --mount=type=secret,id=pypi_token \
    pip install \
      --index-url https://usuario:$(cat /run/secrets/pypi_token)@pypi.empresa.com/simple/ \
      paquete-privado
# El secret no existe en el resultado final de la imagen
```

```bash
# Pasar el secret en el build
docker build \
  --secret id=pypi_token,src=./pypi_token.txt \
  -t mi-app:latest .

# Secret desde variable de entorno
docker build \
  --secret id=pypi_token,env=PYPI_TOKEN \
  -t mi-app:latest .
```

```dockerfile
# SSH agent forwarding (para clonar repos privados durante el build)
# syntax=docker/dockerfile:1
FROM python:3.11-slim

RUN --mount=type=ssh \
    pip install git+ssh://git@github.com/empresa/paquete-privado.git
```

```bash
# Pasar SSH agent al build
docker build --ssh default -t mi-app:latest .
```

## Runtime secrets — secretos en ejecución

```bash
# MAL: el valor del secreto es visible con docker inspect
docker run -e DB_PASSWORD=supersecret mi-app

# BIEN en desarrollo: leer desde .env (no committed)
docker run --env-file .env mi-app

# BIEN en producción: Docker secrets (Swarm) o variables de entorno
# desde un gestor de secretos (Vault, AWS Secrets Manager, Azure Key Vault)

# Docker Swarm secrets
echo "supersecret" | docker secret create db_password -
docker service create \
  --secret db_password \
  --env DB_PASSWORD_FILE=/run/secrets/db_password \
  mi-app
# En la app: leer desde /run/secrets/db_password
```

```python
# Leer secrets desde archivo (patrón _FILE)
import os

def get_secret(env_var: str) -> str:
    file_path = os.environ.get(f"{env_var}_FILE")
    if file_path and os.path.exists(file_path):
        with open(file_path) as f:
            return f.read().strip()
    return os.environ[env_var]

DB_PASSWORD = get_secret("DB_PASSWORD")
```

## Escaneo de vulnerabilidades

```bash
# Docker Scout (integrado en Docker Desktop y CLI)
docker scout cves mi-app:latest
docker scout recommendations mi-app:latest
docker scout compare mi-app:latest mi-app:1.0.0

# Trivy (open source, muy popular en CI)
trivy image mi-app:latest
trivy image --severity HIGH,CRITICAL mi-app:latest
trivy image --exit-code 1 --severity CRITICAL mi-app:latest  # falla CI si hay CRITICAL

# En GitHub Actions
# name: Scan image
# uses: aquasecurity/trivy-action@master
# with:
#   image-ref: mi-app:latest
#   format: sarif
#   severity: HIGH,CRITICAL

# Snyk
snyk container test mi-app:latest
snyk container monitor mi-app:latest --project-name=mi-app
```

## Checklist de seguridad Docker

```
Build:
  ✓ Multi-stage build para reducir tamaño e superficie de ataque
  ✓ No copiar .git/, .env, credenciales en la imagen
  ✓ .dockerignore completo
  ✓ No usar etiqueta :latest en producción — usar hashes de imagen
  ✓ BuildKit secrets para credenciales de build

Imagen:
  ✓ Base image oficial y de confianza
  ✓ Versión específica de la base image (no :latest)
  ✓ Escanear vulnerabilidades en CI (Trivy/Scout)
  ✓ Actualizar base images regularmente (Dependabot, Renovate)

Runtime:
  ✓ USER no root (UID ≥ 1000)
  ✓ read-only filesystem: docker run --read-only (y tmpfs para /tmp)
  ✓ No --privileged salvo casos muy específicos
  ✓ Limitar capabilities: --cap-drop ALL --cap-add NET_BIND_SERVICE
  ✓ Límites de recursos: --memory y --cpus
  ✓ No exponer el socket Docker (/var/run/docker.sock) a contenedores
  ✓ Secretos en tiempo de ejecución desde gestor de secretos, nunca en variables planas

Red:
  ✓ internal: true en redes que no necesitan Internet
  ✓ No publicar puertos innecesarios (-p)
  ✓ Usar user-defined networks (no la bridge por defecto)
```

## Ejemplo: Dockerfile de producción para FastAPI

```dockerfile
# syntax=docker/dockerfile:1
FROM python:3.11-slim AS base

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

# ── Builder ───────────────────────────────────────────────
FROM base AS builder

RUN pip install poetry==1.8.2
ENV POETRY_VIRTUALENVS_IN_PROJECT=true \
    POETRY_NO_INTERACTION=1

WORKDIR /app
COPY pyproject.toml poetry.lock ./
RUN --mount=type=cache,target=/root/.cache/pip \
    poetry install --only main --no-root

COPY src/ ./src/
RUN poetry install --only main

# ── Runtime ───────────────────────────────────────────────
FROM base AS runtime

WORKDIR /app

COPY --from=builder /app/.venv /app/.venv
COPY --from=builder /app/src /app/src
ENV PATH="/app/.venv/bin:$PATH"

RUN groupadd --system --gid 1001 app \
    && useradd --system --uid 1001 --gid app --no-create-home app \
    && chown -R app:app /app
USER app

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/health')"

CMD ["uvicorn", "src.main:app", \
     "--host", "0.0.0.0", \
     "--port", "8000", \
     "--workers", "4", \
     "--proxy-headers", \
     "--forwarded-allow-ips", "*"]
```

```bash
# Build con BuildKit (caché, secrets, SSH)
DOCKER_BUILDKIT=1 docker build \
  --cache-from type=registry,ref=miregistro/mi-api:buildcache \
  --cache-to   type=registry,ref=miregistro/mi-api:buildcache,mode=max \
  -t miregistro/mi-api:$(git rev-parse --short HEAD) \
  -t miregistro/mi-api:latest \
  .
```
