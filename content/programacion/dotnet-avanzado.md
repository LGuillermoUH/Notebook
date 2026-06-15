---
title: ".NET Avanzado y Arquitectura de APIs"
description: "Internals del CLR, threading, performance, Source Generators y patrones de arquitectura para APIs profesionales"
topic: "Plataformas"
tags: ["dotnet", "clr", "performance", "arquitectura", "clean-architecture", "cqrs", "aspnetcore"]
date: 2026-06-12
order: 21
---

## Para quién es esta serie

Esta serie asume que ya dominas los fundamentos: tipos de C#, OOP, LINQ, async/await y EF Core. Aquí bajamos al nivel del runtime, construimos sistemas que escalan, y diseñamos APIs que resisten el paso del tiempo.

## Mapa de artículos

| # | Artículo | Qué aprenderás |
|---|---|---|
| 1 | **CLR Internals** | Layout de objetos, GC en profundidad, finalización, pinning, WeakReference |
| 2 | **Threading y Channels** | ThreadPool, Parallel, PLINQ, System.Threading.Channels, Interlocked |
| 3 | **Source Generators** | Roslyn, generación de código en compilación, reemplazar reflection |
| 4 | **Performance Engineering** | BenchmarkDotNet, ArrayPool, Span, SIMD, PGO, cero allocations |
| 5 | **Clean Architecture** | Capas, regla de dependencia, domain events, casos de uso |
| 6 | **CQRS + MediatR** | Commands, queries, pipeline behaviors, notificaciones |
| 7 | **ASP.NET Core Pipeline** | Middleware, routing, filters, output caching, rate limiting |
| 8 | **Diseño de APIs REST** | Versionado, Problem Details, FluentValidation, OpenAPI, health checks |

## El hilo conductor

Los artículos de internals (1–4) te dan el modelo mental para entender **por qué** el código de producción hace lo que hace. Los artículos de arquitectura (5–8) te enseñan **cómo** estructurar sistemas que múltiples equipos puedan mantener durante años.

Juntos forman la base de lo que Microsoft llama un "senior engineer" en .NET.
