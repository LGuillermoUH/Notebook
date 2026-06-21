---
title: ".NET Avanzado y Arquitectura de APIs"
description: "Internals del CLR, threading, performance, caché, alta carga, resiliencia, diagnóstico en producción y patrones de arquitectura para APIs profesionales."
topic: "Plataformas"
tags: ["dotnet", "clr", "performance", "cache", "redis", "resiliencia", "polly", "diagnostico", "opentelemetry", "aspnetcore"]
date: 2026-06-20
order: 21
---

## Para quién es esta serie

Esta serie asume que ya dominas los fundamentos: tipos de C#, OOP, LINQ, async/await y EF Core. Aquí bajamos al nivel del runtime, construimos sistemas que escalan bajo carga real, y diseñamos APIs que resisten el paso del tiempo y los fallos.

## Mapa de artículos

### Runtime e internals

| # | Artículo | Qué aprenderás |
|---|---|---|
| 1 | **CLR Internals** | Layout de objetos, GC en profundidad, finalización, pinning, WeakReference |
| 2 | **Threading y Channels** | ThreadPool, Parallel, PLINQ, System.Threading.Channels, Interlocked |
| 3 | **Source Generators** | Roslyn, generación de código en compilación, reemplazar reflection |
| 4 | **Performance Engineering** | BenchmarkDotNet, ArrayPool, Span, SIMD, PGO, cero allocations |

### Arquitectura de aplicaciones

| # | Artículo | Qué aprenderás |
|---|---|---|
| 5 | **Clean Architecture** | Capas, regla de dependencia, domain events, casos de uso |
| 6 | **CQRS + MediatR** | Commands, queries, pipeline behaviors, notificaciones |
| 7 | **ASP.NET Core Pipeline** | Middleware, routing, filters, output caching, rate limiting |
| 8 | **Diseño de APIs REST** | Versionado, Problem Details, FluentValidation, OpenAPI, health checks |
| 9 | **Delegates, Eventos y Programación Funcional** | Func, Action, multicast delegates, closures, composición |

### Producción y alta carga

| # | Artículo | Qué aprenderás |
|---|---|---|
| 10 | **Caché en .NET** | IMemoryCache, Redis, cache-aside, stampede, invalidación, Output Cache |
| 11 | **APIs bajo Alta Carga y Resiliencia** | Rate limiting, Polly, circuit breaker, backpressure, graceful shutdown |
| 12 | **Diagnóstico y Troubleshooting** | dotnet-trace, dotnet-dump, memory leaks, CPU spikes, OpenTelemetry |

## El hilo conductor

**Internals (1–4)** te dan el modelo mental para entender por qué el código de producción hace lo que hace.  
**Arquitectura (5–9)** te enseña cómo estructurar sistemas que múltiples equipos puedan mantener durante años.  
**Producción (10–12)** te prepara para cuando el sistema está vivo: manejar carga real, fallar con elegancia y diagnosticar problemas sin apagas el servidor.
