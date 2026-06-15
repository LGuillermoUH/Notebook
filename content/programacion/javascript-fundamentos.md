---
title: "Fundamentos de JavaScript"
description: "Variables, tipos de datos, funciones y el modelo de ejecución de JS"
topic: "JavaScript"
tags: ["javascript", "web", "fundamentos"]
date: 2026-06-12
order: 1
---

# Fundamentos de JavaScript

JavaScript es un lenguaje **interpretado**, **dinámicamente tipado** y **orientado a prototipos** que se ejecuta en el navegador y en el servidor (Node.js).

## Variables

```js
let   nombre = "Luis";   // reasignable, ámbito de bloque
const PI     = 3.14159;  // inmutable (el binding, no el objeto)
var   viejo  = "evitar"; // ámbito de función, izar
```

## Tipos primitivos

| Tipo | Ejemplo |
|---|---|
| `string` | `"hola"` |
| `number` | `42`, `3.14`, `NaN`, `Infinity` |
| `boolean` | `true`, `false` |
| `null` | `null` |
| `undefined` | `undefined` |
| `symbol` | `Symbol('id')` |
| `bigint` | `9007199254740991n` |

## Funciones

```js
// Declaración (se iza)
function sumar(a, b) { return a + b; }

// Expresión de flecha
const multiplicar = (a, b) => a * b;

// Función de orden superior
const doble = (fn) => (x) => fn(x, x);
const cuadrado = doble(multiplicar); // cuadrado(5) → 25
```

## Closures

Una función interna que "recuerda" el ámbito de su función externa, incluso después de que ésta haya terminado:

```js
function contador() {
  let n = 0;
  return () => ++n;
}

const inc = contador();
inc(); // 1
inc(); // 2
```

## Event Loop

JavaScript es **single-threaded** pero maneja la concurrencia mediante un event loop:

1. **Call stack** — ejecuta el código síncrono.
2. **Web APIs / Node APIs** — manejan I/O, timers, etc.
3. **Task queue** — callbacks de macrotareas (`setTimeout`, I/O).
4. **Microtask queue** — promesas (`Promise.then`), `queueMicrotask`.

Las microtareas se vacían **antes** de pasar a la siguiente macrotarea.
