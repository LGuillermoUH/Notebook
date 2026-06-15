---
title: "Docker"
description: "Contenedores, imágenes, Dockerfile, Docker Compose y buenas prácticas de producción."
topic: "Contenedores"
tags: ["docker", "contenedores", "dockerfile", "docker-compose", "devops"]
date: 2026-06-12
order: 1
---

## ¿Por qué contenedores?

```
Sin contenedores:
  Dev:  Python 3.9, librería X v1.2, Ubuntu 20.04
  Prod: Python 3.11, librería X v2.0, RHEL 8
  → "funciona en mi máquina" ← problema clásico

Con contenedores:
  Dev = Prod = CI = Staging
  La imagen Docker lleva el OS, las librerías y el código juntos
  → reproducibilidad garantizada
```

## Mapa de la serie

| # | Artículo | Contenido |
|---|---|---|
| 1 | **Fundamentos de Docker** | Imágenes, contenedores, Dockerfile, volumes, networks |
| 2 | **Docker Compose** | Multi-contenedor, networking, variables, overrides |
| 3 | **Optimización y seguridad** | Multi-stage builds, caché, usuarios no root, secrets |

## Conceptos clave

```
Imagen:      snapshot inmutable del filesystem + metadatos (capas)
Contenedor:  instancia en ejecución de una imagen (proceso aislado)
Registry:    almacén de imágenes (Docker Hub, ACR, ECR, GHCR)
Dockerfile:  receta para construir una imagen paso a paso
Volume:      directorio persistente fuera del ciclo de vida del contenedor
Network:     red virtual para comunicación entre contenedores

Relación:
  Dockerfile --build--> Image --run--> Container
                           └--push--> Registry --pull--> otro host
```

## Comparación: VM vs Contenedor

```
                Virtual Machine          Contenedor
Arranque:       minutos                  milisegundos
Tamaño:         GBs (incluye OS)         MBs (comparte kernel)
Aislamiento:    hardware virtualizado    namespaces + cgroups del kernel
Uso típico:     OS diferente al host     misma app, env reproducible
Overhead:       ~10-20% CPU/RAM          <1%
```
