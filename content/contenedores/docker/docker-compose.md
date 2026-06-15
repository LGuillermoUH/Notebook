---
title: "Docker Compose"
description: "Orquestar aplicaciones multi-contenedor: redes, volúmenes, variables, perfiles, overrides y healthchecks."
topic: "Docker"
tags: ["docker-compose", "docker", "multi-contenedor", "devops", "yaml"]
date: 2026-06-12
order: 2
---

## ¿Qué es Docker Compose?

Docker Compose define y ejecuta aplicaciones multi-contenedor con un único archivo YAML. Es la herramienta estándar para desarrollo local y entornos de integración.

```
docker-compose.yml describe:
  - qué servicios existen (api, db, redis, worker...)
  - cómo se construyen (build) o qué imagen usan (image)
  - qué puertos exponen
  - cómo se comunican (networks)
  - qué datos persisten (volumes)
  - en qué orden arrancan (depends_on)
  - variables de entorno
```

## Archivo compose completo — aplicación web típica

```yaml
# docker-compose.yml
name: mi-plataforma

services:

  # ── Base de datos ────────────────────────────────────────
  db:
    image: postgres:15-alpine
    container_name: mi-plataforma-db
    restart: unless-stopped
    environment:
      POSTGRES_DB:       ${POSTGRES_DB:-appdb}
      POSTGRES_USER:     ${POSTGRES_USER:-appuser}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?Variable POSTGRES_PASSWORD requerida}
    volumes:
      - db-data:/var/lib/postgresql/data
      - ./scripts/init.sql:/docker-entrypoint-initdb.d/init.sql:ro
    ports:
      - "5432:5432"      # exponer solo en desarrollo (no en producción)
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${POSTGRES_USER:-appuser} -d ${POSTGRES_DB:-appdb}"]
      interval: 10s
      timeout: 5s
      retries: 5
      start_period: 30s
    networks:
      - backend

  # ── Cache ────────────────────────────────────────────────
  redis:
    image: redis:7-alpine
    container_name: mi-plataforma-redis
    restart: unless-stopped
    command: redis-server --appendonly yes --requirepass ${REDIS_PASSWORD:-secret}
    volumes:
      - redis-data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "--pass", "${REDIS_PASSWORD:-secret}", "ping"]
      interval: 10s
      timeout: 3s
      retries: 5
    networks:
      - backend

  # ── API Backend ──────────────────────────────────────────
  api:
    build:
      context: .              # directorio con el Dockerfile
      dockerfile: Dockerfile
      args:
        APP_ENV: ${APP_ENV:-production}
    container_name: mi-plataforma-api
    restart: unless-stopped
    environment:
      DATABASE_URL: postgresql://${POSTGRES_USER:-appuser}:${POSTGRES_PASSWORD}@db:5432/${POSTGRES_DB:-appdb}
      REDIS_URL:    redis://:${REDIS_PASSWORD:-secret}@redis:6379/0
      SECRET_KEY:   ${SECRET_KEY:?Variable SECRET_KEY requerida}
      APP_ENV:      ${APP_ENV:-production}
    ports:
      - "${API_PORT:-8000}:8000"
    volumes:
      - ./uploads:/app/uploads     # persistir archivos subidos
      - api-logs:/app/logs
    depends_on:
      db:
        condition: service_healthy   # esperar hasta que el healthcheck de db pase
      redis:
        condition: service_healthy
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:8000/health"]
      interval: 30s
      timeout: 10s
      retries: 3
      start_period: 20s
    networks:
      - backend
      - frontend

  # ── Worker Celery ────────────────────────────────────────
  worker:
    build:
      context: .
    container_name: mi-plataforma-worker
    restart: unless-stopped
    command: celery -A src.tasks worker --loglevel=info --concurrency=4
    environment:
      DATABASE_URL: postgresql://${POSTGRES_USER:-appuser}:${POSTGRES_PASSWORD}@db:5432/${POSTGRES_DB:-appdb}
      REDIS_URL:    redis://:${REDIS_PASSWORD:-secret}@redis:6379/0
    depends_on:
      db:
        condition: service_healthy
      redis:
        condition: service_healthy
    volumes:
      - ./uploads:/app/uploads     # acceso al mismo storage que la API
    networks:
      - backend
    deploy:
      replicas: 2                  # compose en modo swarm

  # ── Nginx (reverse proxy) ────────────────────────────────
  nginx:
    image: nginx:alpine
    container_name: mi-plataforma-nginx
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx/nginx.conf:/etc/nginx/nginx.conf:ro
      - ./nginx/ssl:/etc/nginx/ssl:ro
      - ./frontend/dist:/usr/share/nginx/html:ro
    depends_on:
      api:
        condition: service_healthy
    networks:
      - frontend

# ── Volúmenes nombrados ──────────────────────────────────────
volumes:
  db-data:
    driver: local
  redis-data:
    driver: local
  api-logs:
    driver: local

# ── Redes ────────────────────────────────────────────────────
networks:
  backend:
    driver: bridge
    internal: true    # sin acceso a Internet (solo comunicación interna)
  frontend:
    driver: bridge    # con acceso a Internet (nginx necesita exponer puertos)
```

## Variables de entorno

```bash
# .env (en el mismo directorio que docker-compose.yml)
POSTGRES_DB=appdb
POSTGRES_USER=appuser
POSTGRES_PASSWORD=SuperSecret123
REDIS_PASSWORD=RedisPass456
SECRET_KEY=mi-clave-secreta-muy-larga
APP_ENV=production
API_PORT=8000
```

```yaml
# Diferentes formas de pasar variables:
environment:
  # 1. Valor literal
  APP_ENV: production

  # 2. Leer del entorno del host (o del .env)
  SECRET_KEY: ${SECRET_KEY}

  # 3. Con valor por defecto
  API_PORT: ${API_PORT:-8000}

  # 4. Requerida — falla si no está definida
  DB_PASS: ${DB_PASS:?Error: DB_PASS es requerida}

# Cargar desde archivo externo
env_file:
  - .env
  - .env.local    # sobreescribe .env si existe
```

## Comandos esenciales

```bash
# Arrancar todos los servicios
docker compose up               # foreground (logs visibles)
docker compose up -d            # detached (background)
docker compose up -d --build    # rebuildir imágenes antes de arrancar

# Parar
docker compose stop             # para los contenedores (datos se conservan)
docker compose down             # para y elimina contenedores + redes
docker compose down -v          # + elimina volúmenes (datos perdidos)
docker compose down --rmi all   # + elimina imágenes construidas

# Escalar un servicio
docker compose up -d --scale worker=4

# Ver estado y logs
docker compose ps
docker compose ps --format json
docker compose logs              # todos los servicios
docker compose logs -f api       # follow del servicio 'api'
docker compose logs --tail 100 api worker

# Ejecutar comandos en servicios
docker compose exec api bash
docker compose exec api python manage.py migrate
docker compose exec db psql -U appuser appdb

# Rebuild y restart de un servicio específico
docker compose up -d --build api
docker compose restart api

# Ver uso de recursos
docker compose top              # procesos dentro de los contenedores
docker stats $(docker compose ps -q)  # stats de los contenedores del compose
```

## Overrides — configuración por entorno

```yaml
# docker-compose.yml (base, compartido)
services:
  api:
    build: .
    environment:
      APP_ENV: production

# docker-compose.override.yml (dev — se aplica automáticamente)
# Este archivo se carga solo si se llama override.yml
services:
  api:
    volumes:
      - ./src:/app/src          # hot reload del código
    environment:
      APP_ENV: development
      DEBUG: "true"
    command: uvicorn src.main:app --host 0.0.0.0 --port 8000 --reload
  
  db:
    ports:
      - "5432:5432"             # exponer en dev para herramientas externas (DBeaver, etc)
```

```yaml
# docker-compose.test.yml (CI)
services:
  api:
    environment:
      APP_ENV: test
      DATABASE_URL: postgresql://test:test@db-test:5432/testdb
  
  db-test:
    image: postgres:15-alpine
    environment:
      POSTGRES_DB: testdb
      POSTGRES_USER: test
      POSTGRES_PASSWORD: test
    tmpfs:
      - /var/lib/postgresql/data  # base de datos en RAM — más rápido para tests
```

```bash
# Usar archivos compose específicos
docker compose -f docker-compose.yml -f docker-compose.test.yml up -d

# Desarrollo (usa override.yml automáticamente)
docker compose up -d

# CI
docker compose -f docker-compose.yml -f docker-compose.test.yml run --rm api pytest

# Solo ciertos servicios
docker compose up -d db redis
docker compose up -d api        # depende de db y redis, que ya están corriendo
```

## Perfiles — servicios opcionales

```yaml
services:
  api:
    # sin perfil = siempre se inicia
    image: mi-api:latest

  worker:
    profiles: [worker]          # solo con --profile worker
    image: mi-worker:latest

  flower:
    profiles: [monitoring]      # solo con --profile monitoring
    image: mher/flower:latest
    ports:
      - "5555:5555"

  mailhog:
    profiles: [dev]             # solo en desarrollo
    image: mailhog/mailhog
    ports:
      - "8025:8025"
```

```bash
# Iniciar solo el stack base
docker compose up -d

# Activar el worker
docker compose --profile worker up -d

# Activar monitoreo y tools de dev
docker compose --profile monitoring --profile dev up -d
```

## Stack de desarrollo completo con proxy Traefik

```yaml
# docker-compose.yml para desarrollo local con dominios *.localhost
services:
  traefik:
    image: traefik:v3
    command:
      - "--api.insecure=true"
      - "--providers.docker=true"
      - "--providers.docker.exposedbydefault=false"
      - "--entrypoints.web.address=:80"
    ports:
      - "80:80"
      - "8080:8080"    # dashboard de Traefik
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock:ro
    networks:
      - proxy

  api:
    build: .
    labels:
      - "traefik.enable=true"
      - "traefik.http.routers.api.rule=Host(`api.localhost`)"
      - "traefik.http.services.api.loadbalancer.server.port=8000"
    networks:
      - proxy
      - backend

  frontend:
    image: node:20-alpine
    command: npm run dev -- --host 0.0.0.0
    volumes:
      - ./frontend:/app
    working_dir: /app
    labels:
      - "traefik.enable=true"
      - "traefik.http.routers.frontend.rule=Host(`app.localhost`)"
      - "traefik.http.services.frontend.loadbalancer.server.port=5173"
    networks:
      - proxy

networks:
  proxy:
    driver: bridge
  backend:
    driver: bridge
    internal: true
# Acceso: http://api.localhost y http://app.localhost
```

## Compose Watch — hot reload automático

```yaml
# docker-compose.yml (Compose Watch, disponible desde Docker Compose v2.22)
services:
  api:
    build: .
    develop:
      watch:
        - action: sync                   # copiar archivos en el contenedor
          path: ./src
          target: /app/src
          ignore:
            - __pycache__/
        - action: rebuild                # reconstruir imagen si cambia esto
          path: requirements.txt
        - action: sync+restart           # sync y reiniciar el proceso
          path: ./config
          target: /app/config
```

```bash
# Activar watch (en lugar de docker compose up)
docker compose watch
```
