---
title: "Bases de Datos — Teoría"
description: "ACID, transacciones, índices, normalización, N+1, optimización de queries, bloqueos y deadlocks."
topic: "Plataformas"
tags: ["sql", "bases-de-datos", "acid", "indices", "normalizacion", "transacciones", "n+1", "deadlock", "optimizacion"]
date: 2026-06-20
order: 50
---

## Por qué importa la teoría

EF Core y otros ORMs abstraen SQL, pero no abstraen los problemas de rendimiento ni de consistencia. Un índice mal puesto puede hacer que una query tarde 10 segundos en lugar de 10 ms. Una transacción mal diseñada puede corromper datos silenciosamente. Y el problema N+1 puede colapsar una base de datos sin que nadie lo note hasta que haya tráfico real.

Esta serie cubre la teoría que hace que tomes mejores decisiones al usar cualquier base de datos relacional.

## Mapa de artículos

| # | Artículo | Qué aprenderás |
|---|---|---|
| 1 | **ACID y Transacciones** | Atomicity, Consistency, Isolation, Durability; niveles de aislamiento; anomalías |
| 2 | **Índices** | B-Tree, Hash, índices compuestos, cuándo indexar, cuándo no indexar |
| 3 | **Normalización** | 1NF, 2NF, 3NF, BCNF, desnormalización controlada |
| 4 | **Optimización y Problemas Comunes** | N+1, SELECT *, planes de ejecución, paginación OFFSET vs keyset, bulk ops |
| 5 | **Bloqueos, Deadlocks y Concurrencia** | Lock types, deadlocks, concurrencia optimista vs pesimista, RowVersion |

## La regla de oro

Entiende lo que tu ORM genera como SQL. Activa el logging de queries en desarrollo y revisa el plan de ejecución antes de desplegar queries nuevas sobre tablas grandes.
