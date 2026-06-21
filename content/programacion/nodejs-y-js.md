---
title: "Node.js y JavaScript Avanzado"
description: "El event loop, V8, closures, prototype chain, streams, cluster, worker threads y los internals de JavaScript y Node.js que todo desarrollador debe conocer."
topic: "Backend / Runtime"
tags: ["nodejs", "javascript", "event-loop", "v8", "closures", "prototype", "streams", "worker-threads"]
date: 2026-06-20
order: 61
---

## Por qué entender los internals

Saber que `async/await` existe no es suficiente para escribir Node.js correcto. Saber *por qué* `setTimeout(fn, 0)` no ejecuta inmediatamente, por qué las Promises son más rápidas que los setTimeout, y por qué bloquear el event loop mata el servidor — eso te convierte en alguien que puede diagnosticar y prevenir problemas reales.

## Mapa de artículos

| # | Artículo | Qué aprenderás |
|---|---|---|
| 1 | **El Event Loop** | Call stack, Web APIs, microtask queue, macrotask queue, libuv, process.nextTick |
| 2 | **Internals de JavaScript** | V8, JIT compilation, closures, scope chain, prototype chain, generators, WeakMap |
| 3 | **Node.js Avanzado** | Streams, backpressure, Buffer, Cluster, Worker Threads, módulos ESM vs CJS |

## JavaScript es single-threaded, pero no bloqueante

```
JavaScript tiene un solo thread de ejecución.
No puede hacer dos cosas al mismo tiempo.

Y aun así Node.js maneja miles de conexiones concurrentes.

¿Cómo? El event loop + I/O asíncrono. Las operaciones lentas
(red, disco, DB) se delegan al sistema operativo y a libuv.
JavaScript solo procesa los resultados cuando están listos.
```
