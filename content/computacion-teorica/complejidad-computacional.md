---
title: "Complejidad Computacional"
description: "P, NP, NP-completo, PSPACE y la pregunta de un millón de dólares: ¿P = NP?"
topic: "Ciencias de la Computación Teórica"
tags: ["complejidad", "P", "NP", "np-completo", "pspace", "reduccion", "clases-complejidad"]
date: 2026-06-12
order: 2
---

## Qué mide la complejidad computacional

La computabilidad responde "¿es posible computar X?". La complejidad responde "¿con qué recursos?".

Los recursos más importantes son:
- **Tiempo**: número de pasos de la MT en función del tamaño de la entrada
- **Espacio**: número de celdas de la cinta usadas

```
Recursos de interés:
  TIEMPO:   polinomial (tractable) vs exponencial (intractable) vs superexponencial
  ESPACIO:  logarítmico, polinomial, exponencial

La separación fundamental:
  Si un algoritmo tarda O(n²): con n=10⁶ → 10¹² pasos ≈ 11 días (a 10⁹ ops/seg)
  Si un algoritmo tarda O(2ⁿ): con n=100 → 10³⁰ pasos → tiempo de vida del universo

Por eso "polinomial" = tratable y "exponencial" = intratable (en la práctica).
```

## Mapa de la serie

| # | Artículo | Conceptos |
|---|---|---|
| 1 | **Clases de Complejidad** | P, NP, co-NP, PSPACE, L, NL, EXP |
| 2 | **NP-Completitud** | Reducciones, Cook-Levin, problemas NP-completos, implicaciones |

## Modelos de medición

```
Para la complejidad en tiempo, medimos en la MT determinista de una cinta.
Cualquier otro modelo razonable (RAM, multi-cinta, lenguaje de programación real)
difiere a lo sumo polinomialmente.

TIME(t(n)) = clase de lenguajes decidibles en O(t(n)) pasos por MT determinista
NTIME(t(n)) = mismo para MT no determinista
SPACE(s(n)) = clase de lenguajes decidibles usando O(s(n)) celdas de cinta
```
