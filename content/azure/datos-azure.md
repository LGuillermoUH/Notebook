---
title: "Almacenamiento y Bases de Datos en Azure"
description: "Blob Storage, Azure SQL, Cosmos DB y Redis: patrones de datos para cada tipo de workload."
topic: "Azure"
tags: ["azure", "blob-storage", "cosmos-db", "azure-sql", "redis", "bases-de-datos", "storage"]
date: 2026-06-12
order: 3
---

## Servicios de datos en Azure

```
Almacenamiento de objetos:   Azure Blob Storage
Archivos compartidos:        Azure Files (NFS / SMB)
Tablas NoSQL simples:        Azure Table Storage
Colas de mensajes:           Azure Queue Storage / Service Bus

Bases de datos relacionales: Azure SQL Database / Managed Instance
                             Azure Database for PostgreSQL / MySQL / MariaDB
Bases de datos NoSQL:        Azure Cosmos DB (multi-model, global)
Caché en memoria:            Azure Cache for Redis
Búsqueda:                    Azure AI Search (vector + full-text)
Analítica:                   Azure Synapse Analytics / Data Lake
```

## Mapa de la serie

| # | Artículo | Contenido |
|---|---|---|
| 1 | **Blob Storage** | Tiers, SAS tokens, lifecycle, Python SDK, CDN |
| 2 | **Bases de datos** | Azure SQL, Cosmos DB, Redis — patrones y código |

## Cuándo usar cada servicio de datos

```
Blob Storage:
  → Archivos, imágenes, vídeos, backups, logs, datasets de ML
  → Almacenamiento barato de alto volumen (desde $0.018/GB/mes en Hot)
  → Origen para Azure CDN, Data Lake, ML datasets

Azure SQL Database:
  → Aplicaciones con esquema relacional bien definido
  → Migración desde SQL Server on-premise
  → Serverless tier: autopausa y escala automática — ideal para dev/test

Cosmos DB:
  → Escala global con replicación multi-región activa
  → Latencia garantizada de <10ms en escritura y lectura
  → Esquema flexible o multi-model (documentos, grafos, columnar, tabla)
  → IoT, gaming, e-commerce de alta escala

Redis Cache:
  → Caché de sesiones web, resultados de consultas costosas
  → Pub/Sub en tiempo real
  → Rate limiting, leaderboards, contadores distribuidos
  → Complemento de cualquier base de datos, no reemplazo

Azure AI Search:
  → Búsqueda full-text + semántica (vector) sobre documentos propios
  → RAG: indexar documentos para usarlos con Azure OpenAI
```
