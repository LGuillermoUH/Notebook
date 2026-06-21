---
title: "React"
description: "Hooks en profundidad, gestión de estado con Context y Redux, internals del Virtual DOM y Fiber, y patrones de rendimiento."
topic: "Frontend"
tags: ["react", "hooks", "context", "redux", "virtual-dom", "fiber", "estado", "frontend"]
date: 2026-06-20
order: 60
---

## Por qué React sigue siendo relevante

React no es solo una librería de UI — es un modelo mental para construir interfaces como funciones de estado. Entender cómo funciona por dentro (Fiber, reconciliación, el ciclo de re-render) te permite escribir código que es correcto y eficiente, no solo funcional.

## Mapa de artículos

| # | Artículo | Qué aprenderás |
|---|---|---|
| 1 | **Hooks** | useState, useEffect, useRef, useMemo, useCallback, useReducer, useContext, custom hooks, React 18 |
| 2 | **Estado, Contexto y Redux** | Cuándo usar local state vs Context API vs Redux Toolkit vs Zustand |
| 3 | **Internals y Rendimiento** | Virtual DOM, Fiber reconciler, reconciliación, memo, keys, Concurrent Mode, Suspense |

## El modelo mental de React

```
UI = f(state)

Cada vez que el estado cambia, React re-ejecuta la función del componente
y compara el resultado con el DOM anterior para aplicar solo los cambios mínimos.

No manipulas el DOM — describes cómo debería verse y React se encarga.
```
