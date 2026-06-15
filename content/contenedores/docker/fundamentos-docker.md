---
title: "Fundamentos de Docker"
description: "Imágenes, contenedores, Dockerfile detallado, volúmenes y redes — con ejemplos reales de Python y Node."
topic: "Docker"
tags: ["docker", "dockerfile", "volumes", "networks", "contenedores"]
date: 2026-06-12
order: 1
---

## Instalación y primer contacto

```bash
# Verificar instalación
docker version
docker info

# Hola mundo
docker run hello-world

# Ubuntu interactivo (--rm: eliminar al salir, -it: terminal interactivo)
docker run --rm -it ubuntu:22.04 bash

# Listar contenedores (running + stopped)
docker ps           # solo los activos
docker ps -a        # todos
docker ps -aq       # solo IDs (útil para scripts)
```

## Imágenes — capas y caché

```
Una imagen es una pila de capas de solo lectura.
Cada instrucción en el Dockerfile crea una capa.
Docker reutiliza capas en caché si el input no cambió.

FROM ubuntu:22.04          ← capa base (descargada una vez)
    │
RUN apt-get update         ← capa 2 (cacheada si FROM no cambió)
    │
COPY . /app                ← capa 3 (invalidada si cambia el código)
    │
RUN pip install -r req...  ← capa 4
```

```bash
# Ver imágenes locales
docker images
docker image ls --format "table {{.Repository}}\t{{.Tag}}\t{{.Size}}"

# Descargar imagen sin ejecutar
docker pull python:3.11-slim

# Ver las capas de una imagen
docker history python:3.11-slim

# Inspeccionar metadatos
docker inspect python:3.11-slim | python -m json.tool

# Eliminar imágenes
docker rmi python:3.11-slim
docker image prune         # eliminar imágenes sin usar
docker image prune -a      # eliminar todas las no usadas por contenedores activos
```

## Dockerfile — instrucción a instrucción

```dockerfile
# Aplicación Python (FastAPI)

# ── Base image ────────────────────────────────────────────
# slim: sin herramientas de compilación (más pequeña)
# alpine: más pequeña aún pero puede romper librerías nativas
FROM python:3.11-slim

# ── Variables de build ────────────────────────────────────
ARG APP_PORT=8000
ARG APP_ENV=production

# ── Variables de entorno ──────────────────────────────────
# ENV persiste en el contenedor en ejecución
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PORT=$APP_PORT \
    APP_ENV=$APP_ENV

# ── Directorio de trabajo ─────────────────────────────────
WORKDIR /app

# ── Dependencias del sistema ──────────────────────────────
# Instalar en un solo RUN: menos capas, más pequeña la imagen
RUN apt-get update && apt-get install -y --no-install-recommends \
        libpq5 \          
        curl \            
    && rm -rf /var/lib/apt/lists/*   # limpiar caché de apt en la misma capa

# ── Dependencias Python ───────────────────────────────────
# Copiar requirements ANTES que el código (mejor uso del caché)
# Si solo cambia el código pero no los deps → esta capa queda cacheada
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# ── Código fuente ─────────────────────────────────────────
COPY src/ ./src/
COPY alembic.ini .

# ── Metadatos ─────────────────────────────────────────────
LABEL maintainer="equipo@empresa.com" \
      version="1.0" \
      description="API de producción"

# ── Usuario sin privilegios (seguridad) ───────────────────
RUN groupadd --gid 1001 appgroup \
    && useradd --uid 1001 --gid appgroup --shell /bin/bash --no-create-home appuser \
    && chown -R appuser:appgroup /app
USER appuser

# ── Puerto documentado (solo informativo, no publica) ─────
EXPOSE $APP_PORT

# ── Healthcheck ───────────────────────────────────────────
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD curl -f http://localhost:$APP_PORT/health || exit 1

# ── Punto de entrada ──────────────────────────────────────
# ENTRYPOINT: el ejecutable principal (no sobreescribible sin --entrypoint)
# CMD: argumentos por defecto (sobreescribibles con docker run ... <cmd>)
ENTRYPOINT ["uvicorn"]
CMD ["src.main:app", "--host", "0.0.0.tml", "--port", "8000", "--workers", "4"]
```

```bash
# Build
docker build -t mi-api:latest .
docker build -t mi-api:1.0.0 -f Dockerfile.prod .
docker build --build-arg APP_ENV=staging -t mi-api:staging .

# Con no-cache: forzar rebuild completo
docker build --no-cache -t mi-api:latest .

# Ver el tamaño de cada capa
docker history mi-api:latest

# Etiquetar y subir a Docker Hub
docker tag mi-api:latest usuario/mi-api:1.0.0
docker push usuario/mi-api:1.0.0
```

## .dockerignore

```
# Archivos que NO se deben copiar al contexto de build
.git/
.github/
__pycache__/
*.pyc
*.pyo
.env
.env.*
.venv/
venv/
node_modules/
dist/
build/
*.log
*.sqlite
.DS_Store
Thumbs.db
tests/
docs/
*.md
docker-compose*.yml
```

## Ejecutar contenedores

```bash
# Básico
docker run mi-api:latest

# Detached (background) + nombre
docker run -d --name api-server mi-api:latest

# Mapeo de puertos: HOST:CONTENEDOR
docker run -d -p 8080:8000 --name api-server mi-api:latest
# ahora http://localhost:8080 → puerto 8000 del contenedor

# Variables de entorno
docker run -d \
  -e DATABASE_URL="postgresql://user:pass@host/db" \
  -e SECRET_KEY="abc123" \
  --env-file .env \           # leer desde archivo
  mi-api:latest

# Límites de recursos
docker run -d \
  --memory="512m" \           # máximo 512 MB RAM
  --memory-swap="1g" \        # RAM + swap
  --cpus="1.5" \              # máximo 1.5 CPUs
  mi-api:latest

# Política de reinicio
docker run -d \
  --restart unless-stopped \  # siempre reiniciar excepto si el usuario lo para
  mi-api:latest
# Opciones: no | always | on-failure | on-failure:3 | unless-stopped

# Entrar a un contenedor en ejecución
docker exec -it api-server bash
docker exec -it api-server python manage.py shell

# Ver logs
docker logs api-server
docker logs -f api-server      # follow (stream)
docker logs --tail 50 api-server
docker logs --since 10m api-server

# Estadísticas en tiempo real
docker stats api-server
docker stats --no-stream       # snapshot único

# Gestión del ciclo de vida
docker stop api-server         # SIGTERM → espera → SIGKILL (10s por defecto)
docker stop -t 30 api-server   # 30 segundos de gracia
docker start api-server
docker restart api-server
docker kill api-server         # SIGKILL inmediato
docker rm api-server           # eliminar (debe estar parado)
docker rm -f api-server        # forzar (para si está activo y elimina)
```

## Volúmenes — persistencia de datos

```
Sin volúmenes: los datos escritos en el contenedor se pierden al eliminarlo.
Con volúmenes: los datos sobreviven al ciclo de vida del contenedor.

Tipos:
  Volume (gestionado por Docker):  docker volume create db-data
  Bind mount (directorio del host): -v /ruta/host:/ruta/contenedor
  tmpfs (en memoria, temporal):    --tmpfs /tmp
```

```bash
# ── Volumes (recomendado para producción) ─────────────────
# Crear
docker volume create db-data
docker volume ls
docker volume inspect db-data

# Usar en el contenedor
docker run -d \
  -v db-data:/var/lib/postgresql/data \  # volume:/ruta/en/contenedor
  -e POSTGRES_PASSWORD=secret \
  postgres:15-alpine

# Eliminar (solo si no está en uso)
docker volume rm db-data
docker volume prune   # eliminar todos los no usados

# ── Bind mounts (desarrollo local) ────────────────────────
# El directorio del host se monta en el contenedor
# Los cambios en el host se ven en tiempo real (hot reload)
docker run -d \
  -v $(pwd)/src:/app/src \    # bind mount del código
  -v $(pwd)/logs:/app/logs \  # logs persistentes
  -p 8000:8000 \
  mi-api:dev

# Readonly bind mount (seguridad)
docker run -v $(pwd)/config:/app/config:ro mi-api:latest

# ── Compartir volúmenes entre contenedores ─────────────────
docker volume create shared-uploads

docker run -d --name api \
  -v shared-uploads:/app/uploads mi-api:latest

docker run -d --name worker \
  -v shared-uploads:/app/uploads mi-worker:latest
# Ambos contenedores ven el mismo directorio

# ── Backup de un volume ────────────────────────────────────
docker run --rm \
  -v db-data:/source \
  -v $(pwd):/backup \
  alpine \
  tar czf /backup/db-data-backup.tar.gz -C /source .
```

## Redes Docker

```
Tipos de red:
  bridge (defecto):  red privada virtual, los contenedores se comunican por nombre
  host:              el contenedor usa la red del host directamente (sin NAT)
  none:              sin red (aislamiento total)
  overlay:           para Docker Swarm / comunicación entre hosts
  macvlan:           asigna una MAC propia al contenedor (casos especiales)
```

```bash
# Redes
docker network ls
docker network create mi-red
docker network create --driver bridge --subnet 172.20.0.0/16 mi-red

# Conectar contenedores a una red
docker run -d --name db --network mi-red postgres:15
docker run -d --name api --network mi-red mi-api:latest
# 'api' puede conectarse a 'db' por nombre: psycopg2.connect(host="db", ...)

# Conectar un contenedor ya en ejecución a otra red
docker network connect mi-red contenedor-existente
docker network disconnect mi-red contenedor-existente

# Inspeccionar red (ver qué contenedores están conectados)
docker network inspect mi-red

# Alias de red (un contenedor accesible por varios nombres)
docker run -d \
  --name postgres-primary \
  --network mi-red \
  --network-alias db \          # accesible como "db" en esa red
  postgres:15

# Sin user-defined network, los contenedores NO se resuelven por nombre
# Solo los user-defined networks tienen DNS interno automático
```

## Dockerfile para Node.js

```dockerfile
FROM node:20-alpine

WORKDIR /app

# Aprovechar caché: copiar lockfile antes que el resto
COPY package.json package-lock.json ./
RUN npm ci --only=production    # npm ci: instalación limpia y reproducible

COPY . .

RUN addgroup -S appgroup && adduser -S appuser -G appgroup
USER appuser

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s \
    CMD wget --no-verbose --tries=1 http://localhost:3000/health || exit 1

CMD ["node", "src/server.js"]
```

## Comandos de limpieza

```bash
# Ver uso de disco de Docker
docker system df

# Limpieza completa (contenedores parados + imágenes huérfanas + redes no usadas)
docker system prune

# Limpieza agresiva (incluye volumes)
docker system prune --volumes

# Eliminar todos los contenedores parados
docker container prune

# Eliminar todas las imágenes sin etiquetar (dangling)
docker image prune
```
