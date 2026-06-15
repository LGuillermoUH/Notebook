---
title: "Autómatas y Lenguajes Formales"
description: "DFA, NFA, lenguajes regulares, gramáticas libres de contexto y máquinas de Turing: los fundamentos teóricos de la computación."
topic: "Ciencias de la Computación Teórica"
tags: ["automatas", "dfa", "nfa", "lenguajes-formales", "gramaticas", "turing"]
date: 2026-06-12
order: 1
---

## Por qué estudiar autómatas

La teoría de autómatas y lenguajes formales responde a preguntas fundamentales:

- ¿Qué puede computar un ordenador? ¿Qué no?
- ¿Cuál es el modelo matemático mínimo capaz de realizar cierta tarea?
- ¿Son las expresiones regulares y los regex equivalentes? (Sí, con matices)
- ¿Por qué algunos problemas son imposibles de resolver algorítmicamente?

Esta teoría es la base de compiladores, procesamiento de lenguajes naturales, verificación formal y la definición misma de "algoritmo".

## Jerarquía de Chomsky

Los lenguajes se clasifican según la complejidad del modelo computacional que los reconoce:

```
Jerarquía (de más restrictivo a más general):

Tipo 3 — Lenguajes regulares
  Reconocidos por: Autómatas finitos (DFA, NFA)
  Generados por:   Gramáticas regulares / Expresiones regulares
  Ejemplos:        Identificadores, números, strings con patrón fijo

Tipo 2 — Lenguajes libres de contexto (CFL)
  Reconocidos por: Autómatas de pila (PDA)
  Generados por:   Gramáticas libres de contexto (CFG)
  Ejemplos:        Sintaxis de lenguajes de programación (paréntesis balanceados)

Tipo 1 — Lenguajes dependientes del contexto
  Reconocidos por: Autómatas linealmente acotados (LBA)
  Generados por:   Gramáticas dependientes del contexto
  Ejemplos:        {aⁿbⁿcⁿ | n ≥ 1}

Tipo 0 — Lenguajes recursivamente enumerables
  Reconocidos por: Máquinas de Turing
  Generados por:   Gramáticas sin restricciones
  Ejemplos:        Todo lo que es computable

Más allá — No computables
  Sin máquina que los reconozca
  Ejemplos:        El problema de la detención
```

## Mapa de la serie

| # | Artículo | Conceptos clave |
|---|---|---|
| 1 | **Autómatas Finitos** | DFA, NFA, conversión NFA→DFA, minimización |
| 2 | **Lenguajes Regulares** | Closure properties, pumping lemma, límites |
| 3 | **Gramáticas Libres de Contexto** | CFG, PDA, CNF, pumping lemma CFL |
| 4 | **Máquinas de Turing** | Definición, variantes, problema de la detención, decidibilidad |

## Conceptos preliminares

```
Alfabeto (Σ): conjunto finito de símbolos
  Σ = {0, 1}        — binario
  Σ = {a-z, A-Z, 0-9, ...} — ASCII
  Σ = {(, )}        — paréntesis

String (cadena): secuencia finita de símbolos de Σ
  "hello", "010110", ""  (string vacío, denotado ε)

Longitud de un string: |w| = número de caracteres
  |"abc"| = 3, |ε| = 0

Concatenación: xy = string x seguido de string y
  "ab" · "cd" = "abcd"

Lenguaje: conjunto de strings sobre Σ
  L₁ = {0, 1, 00, 01, 10, 11}   — strings binarios de longitud ≤ 2
  L₂ = {aⁿbⁿ | n ≥ 0}           — "strings de n a's seguidos de n b's"
  ∅ = conjunto vacío (lenguaje vacío, distinto de {ε})
  Σ* = todos los strings posibles sobre Σ (incluyendo ε)
```
