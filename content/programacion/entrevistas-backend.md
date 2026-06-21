---
title: "Preguntas de Entrevista — Backend .NET y Azure"
description: "Las preguntas más comunes en entrevistas de backend con .NET y Azure: C#, CLR, async, EF Core, ASP.NET Core avanzado, bases de datos SQL/NoSQL, arquitectura, Azure avanzado y diseño de sistemas."
topic: "Referencia"
tags: ["entrevista", "backend", "dotnet", "azure", "csharp", "arquitectura", "preparacion"]
date: 2026-06-20
order: 70
---

## Qué esperar en una entrevista backend .NET / Azure

Las entrevistas de backend modernas combinan cuatro áreas:

```
1. Lenguaje y runtime     → C#, CLR, GC, async/await, tipos, LINQ
2. Framework y ecosistema → ASP.NET Core, EF Core, DI, middleware
3. Servicios en la nube   → Azure: compute, mensajería, seguridad, redes
4. Diseño de sistemas     → arquitectura, patrones, bases de datos, escalado
```

El nivel de profundidad varía según el rol y la empresa, pero las preguntas de este índice cubren desde juniors hasta seniors.

## Mapa de artículos

| # | Artículo | Temas cubiertos |
|---|---|---|
| 1 | **C# y .NET** | struct vs class, record, boxing, IDisposable, GC, Span\<T\>, async/await, ConfigureAwait, CancellationToken, DI lifetimes, middleware, EF Core tracking, N+1, transacciones, IMemoryCache vs Redis, cache stampede |
| 2 | **Azure y Arquitectura** | Compute: App Service vs Container Apps vs AKS vs Functions; mensajería: Service Bus vs Event Hub; Managed Identity vs secrets; Front Door; Private Endpoints; Key Vault; rate limiting distribuido; monolito vs microservices; Outbox pattern; CQRS; queries lentas; índices; teorema CAP; OWASP API Top 10; flujo completo JWT |
| 3 | **Diseño de Sistemas** | Marco de respuesta, rate limiter Token Bucket en Redis (Lua), URL shortener base62, notificaciones multi-canal, estrategias de caché, escalado de DB en 6 niveles, tabla de diseños rápidos |
| 4 | **Bases de Datos** | Todos los tipos de JOIN, Window Functions, CTE vs subconsulta, EXISTS vs IN (trampa NULLs), parameter sniffing, índices compuestos y filtrados, fragmentación, niveles de aislamiento, concurrencia optimista vs pesimista, normalización 1NF-3NF, Cosmos DB partition key, Redis tipos de datos, Compiled Queries EF Core, Value Converters, migraciones sin perder datos |
| 5 | **\.NET Avanzado y ASP\.NET Core** | lock vs Monitor vs Mutex vs SemaphoreSlim, volatile vs Interlocked, Channel\<T\> producer-consumer, IEnumerable vs IQueryable, Expression Trees, Select vs SelectMany, Middleware vs Filters (orden y cuándo), Minimal APIs vs Controllers, BackgroundService con DbContext, Output Cache vs Response Cache, gRPC vs REST vs GraphQL, SignalR internals, health checks, versión de APIs |
| 6 | **Azure Avanzado** | Durable Functions (4 patrones), AKS node pools y Spot, KEDA, CI/CD con OIDC sin secrets, Bicep vs Terraform, blue/green deployment, Application Insights vs Azure Monitor, KQL queries, alertas, Zero Trust, PIM acceso JIT, Azure Policy, diagnóstico de apps caídas, optimización de costes |

## Cómo usar estos artículos

- Cada pregunta tiene respuesta completa con código — no solo definiciones
- Las **trampas** señalan lo que el entrevistador espera que evites decir
- La tabla de **preguntas rápidas** al final de cada artículo cubre conceptos frecuentes que no merecen respuesta larga pero que sí aparecen
- Las respuestas están pensadas para dar primero la idea central y luego el detalle — útil para responder oralmente sin perderse en los detalles desde el principio
