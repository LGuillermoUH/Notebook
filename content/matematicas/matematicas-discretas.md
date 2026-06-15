---
title: "Matemáticas Discretas"
description: "La base matemática de las ciencias de la computación: lógica, conjuntos, combinatoria, teoría de números e inducción."
topic: "Matemáticas"
tags: ["matematicas", "discretas", "logica", "combinatoria", "teoria-numeros", "induccion"]
date: 2026-06-12
order: 1
---

## Por qué matemáticas discretas

A diferencia del cálculo (que trabaja con continuos: límites, derivadas, integrales), las matemáticas discretas trabajan con objetos **contables y separados**: enteros, grafos, conjuntos, cadenas. Son el lenguaje natural de los algoritmos.

Cada área de la computación tiene una base en matemáticas discretas:

| Área de CS | Fundamento matemático |
|---|---|
| Algoritmos y estructuras de datos | Lógica, conjuntos, inducción |
| Bases de datos | Teoría de relaciones, álgebra relacional |
| Criptografía | Teoría de números, aritmética modular |
| Compiladores | Lógica, autómatas, gramáticas formales |
| Inteligencia artificial | Probabilidad, lógica, combinatoria |
| Redes | Teoría de grafos, probabilidad |
| Análisis de algoritmos | Combinatoria, recurrencias |

## Mapa de la serie

| # | Artículo | Conceptos clave |
|---|---|---|
| 1 | **Lógica** | Proposiciones, tablas de verdad, predicados, cuantificadores, inferencia |
| 2 | **Conjuntos y Relaciones** | Operaciones de conjuntos, relaciones de equivalencia, funciones, cardinalidad |
| 3 | **Combinatoria** | Reglas de conteo, permutaciones, combinaciones, principio del palomar |
| 4 | **Teoría de Números** | Divisibilidad, primos, MCD, aritmética modular, RSA |
| 5 | **Inducción y Recurrencias** | Inducción matemática, recurrencias lineales, ecuación característica |

## Una nota sobre la notación

A lo largo de la serie usamos la notación estándar matemática:

```
∀x P(x)   — para todo x, se cumple P(x)
∃x P(x)   — existe al menos un x tal que P(x)
¬P         — negación de P
P ∧ Q      — P y Q (conjunción)
P ∨ Q      — P o Q (disyunción)
P → Q      — P implica Q
P ↔ Q      — P si y solo si Q (bicondicional)
∈          — pertenece a
⊆          — subconjunto de
|A|        — cardinalidad del conjunto A
ℕ, ℤ, ℚ, ℝ — naturales, enteros, racionales, reales
n!         — factorial de n
C(n,k)     — combinaciones de n en k = n!/(k!(n-k)!)
P(n,k)     — permutaciones de n en k = n!/(n-k)!
≡ (mod m)  — congruencia módulo m
```
