---
title: "Clases de Complejidad"
description: "P, NP, co-NP, PSPACE, L, NL, EXP: definiciones, relaciones y ejemplos representativos de cada clase."
topic: "Ciencias de la Computación Teórica"
tags: ["clases-complejidad", "P", "NP", "PSPACE", "L", "NL", "EXP", "complejidad"]
date: 2026-06-12
order: 1
---

## La clase P

**P** = UNION de TIME(nᵏ) para todo k ≥ 1

P es la clase de problemas decidibles en **tiempo polinomial** por una MT determinista.

```
Problemas en P (tractables):
  Búsqueda binaria:        O(log n)
  Ordenamiento:            O(n log n)
  Camino más corto:        O((V+E) log V)  — Dijkstra
  MST:                     O(E log V)
  Flujo máximo:            O(VE²)
  Multiplicación de matrices: O(n^2.373) — algoritmo de Coppersmith-Winograd
  Determinante de matrices: O(n³)
  Primality testing:       O(log²n) — test de Miller-Rabin (probabilístico)
                           O(log⁶n) — AKS (determinista, 2002)
  Programación lineal:     O(n^3.5) — método de puntos interiores
  2-SAT:                   O(n+m)   — componentes fuertemente conexas

No todos los problemas en P son igual de fáciles.
O(n^100) es polinomial pero completamente inútil en la práctica.
```

### P es robusto

```
Cambiar el modelo computacional no saca a los problemas de P:
  MT determinista con k cintas:  O(T²) simulación en MT de 1 cinta
  Computador real (RAM model):  O(T log T) simulación en MT
  
  Si algo es O(nᵏ) en un modelo, es O(n^(2k)) o similar en otro.
  La frontera de "polinomial" se mantiene.
```

## La clase NP

**NP** (Non-deterministic Polynomial time) tiene dos definiciones equivalentes:

### Definición 1: MT no determinista

NP = UNION de NTIME(nᵏ) para todo k ≥ 1

Un problema está en NP si una **MT no determinista** puede decidirlo en tiempo polinomial.

### Definición 2: verificadores (más intuitiva)

```
Un lenguaje L está en NP si existe un verificador V (MT determinista) tal que:
  1. V corre en tiempo polinomial en |w|
  2. w ∈ L ↔ ∃c: V acepta (w, c)

Donde c es un "certificado" o "testigo" de longitud polinomial en |w|.

Intuitivamente:
  NP = problemas donde si alguien te da la solución, puedes VERIFICARLA en tiempo polinomial.
  Pero ENCONTRARLA puede ser mucho más difícil.
```

### Ejemplos en NP

```
SAT (satisfacibilidad booleana):
  Dado: fórmula booleana φ con variables x₁,...,xₙ
  ¿Existe una asignación que hace φ verdadera?
  
  Verificar: dado el certificado (x₁=T, x₂=F, ...), sustituir y evaluar φ → O(|φ|) ✓
  Pero encontrarlo: 2ⁿ asignaciones posibles → fuerza bruta exponencial

Problema del viajante (TSP):
  Dado: n ciudades, distancias d(i,j), límite k
  ¿Existe un tour de todas las ciudades con costo ≤ k?
  
  Verificar: dado el certificado (permutación de ciudades), calcular costo → O(n) ✓

Clique:
  Dado: grafo G, entero k
  ¿G tiene un clique de tamaño ≥ k? (subgrafo completo con k nodos)
  
  Verificar: dado el certificado (k nodos), verificar que todas las aristas existen → O(k²) ✓

Suma de subconjunto (Subset Sum):
  Dado: conjunto de enteros S, objetivo t
  ¿Existe S' ⊆ S tal que sum(S') = t?
  
  Verificar: dado S', sumar sus elementos → O(|S'|) ✓
```

## P ⊆ NP

```
Todo problema en P está en NP: si puedo resolver el problema en tiempo polinomial,
puedo verificar cualquier solución en tiempo polinomial (¡simplemente resuelvo el problema
y comparo con el certificado!).

El certificado para problemas en P es trivial: el propio certificado no aporta nada.
```

## ¿P = NP?

```
La pregunta del millón de dólares (literalmente: uno de los Problemas del Milenio del Clay Institute).

¿Verificar una solución es tan difícil como encontrarla?
¿La creatividad (encontrar) se puede automatizar con la misma eficiencia que la verificación?

Implicaciones si P = NP:
  → RSA y toda la criptografía de clave pública se rompe en tiempo polinomial
  → El descubrimiento científico se automatiza (los biólogos dan estructuras de proteínas en segundos)
  → La mayoría de problemas de optimización combinatoria se resuelven eficientemente
  → El diseño de circuitos, la planificación logística, la IA se transforman radicalmente

Opinión mayoritaria: P ≠ NP, pero no se ha demostrado.
  Hay décadas de intentos fallidos de demostración en ambas direcciones.
  No se conoce ni siquiera una cota inferior mejor que Ω(n) para ningún problema NP-completo.
```

## La clase co-NP

co-NP es el complemento de NP:
- L ∈ co-NP ↔ L̄ ∈ NP

```
Intuitivamente: co-NP = problemas donde la respuesta "no" tiene certificados cortos.

Ejemplo: TAUTOLOGÍA — ¿es φ verdadera para TODAS las asignaciones?
  Certificar "sí": habría que verificar 2ⁿ asignaciones → no hay certificado corto obvio
  Certificar "no": basta una asignación que falsifique φ → certificado corto ✓
  → TAUTOLOGÍA ∈ co-NP

Relaciones:
  P ⊆ NP ∩ co-NP   (los problemas en P están en ambas)
  Si P = NP → co-NP = NP = P
  Se cree que NP ≠ co-NP (pero tampoco se ha probado)

Número primo (PRIMES):
  Históricamente se sabía que PRIMES ∈ NP ∩ co-NP
  En 2002, AKS demostró PRIMES ∈ P ← sorpresa no trivial
```

## PSPACE

PSPACE = UNION de SPACE(nᵏ) para todo k ≥ 1

Problemas decidibles con **espacio polinomial** (pero posiblemente tiempo exponencial).

```
Relaciones:
  P ⊆ NP ⊆ PSPACE ⊆ EXP

  Se sabe: P ⊊ EXP (separación estricta por el teorema de jerarquía temporal)
  Se sabe: NP ⊆ PSPACE (un NDTM de tiempo nᵏ usa a lo sumo nᵏ espacio)
  Se cree: P ⊊ NP ⊊ PSPACE (pero no probado)

Problemas PSPACE-completos:
  QBF (Quantified Boolean Formula):
    ∃x₁ ∀x₂ ∃x₃ ... φ(x₁,...,xₙ) — SAT con cuantificadores alternados
    Verificar requiere explorar toda la alternancia de cuantificadores
    
  TQBF (True QBF): el problema completo de PSPACE
    
  Juegos de dos jugadores:
    ¿El jugador 1 tiene estrategia ganadora en el ajedrez (en tablero n×n)?
    → PSPACE-completo (requiere explorar el árbol del juego)
    Go (en tablero n×n): PSPACE-completo (también EXPTIME en algunos modelos)
```

## Las clases L y NL

L = SPACE(log n) — problemas decidibles con logaritmo de espacio.

```
Log-espacio no puede almacenar el input completo (que tiene n bits).
Solo puede almacenar O(log n) bits extra — suficiente para:
  - Contadores hasta n
  - Punteros a posiciones del input
  - Un número constante de valores de log n bits

Problemas en L:
  Reachability en DAGs (alcanzabilidad en grafos dirigidos acíclicos)
  Comparar dos strings de igual longitud
  Verificar si un número es potencia de 2

NL = NSPACE(log n) — log-espacio no determinista

Problema NL-completo: REACHABILITY
  Dado: grafo dirigido G, nodos s y t
  ¿Existe un camino de s a t?
  
  En L: no se conoce cómo hacerlo (posiblemente no es posible con solo O(log n) espacio determinista)
  En NL: adivinar el camino no deterministamente (O(log n) bits para recordar nodo actual)

Teorema de Savitch: NSPACE(s(n)) ⊆ SPACE(s(n)²)
  Por tanto NL ⊆ SPACE(log²n) = L²

Teorema de Immerman-Szelepcsényi (1988): NL = co-NL
  La alcanzabilidad y la no-alcanzabilidad tienen la misma complejidad espacial.
  (Sorprendente: no se sabe si NP = co-NP, pero sí se sabe que NL = co-NL)
```

## EXP y NEXP

```
EXP  = UNION de TIME(2^(nᵏ)) — tiempo exponencial determinista
NEXP = UNION de NTIME(2^(nᵏ)) — tiempo exponencial no determinista

Cadena de inclusiones conocida (con algunas estrictas):
  L ⊆ NL ⊆ P ⊆ NP ⊆ PSPACE = NPSPACE ⊆ EXP ⊆ NEXP

Separaciones conocidas:
  L ⊊ PSPACE  (Teorema de jerarquía espacial)
  P ⊊ EXP    (Teorema de jerarquía temporal)
  NP ⊆ EXP   (todos los problemas NP son resolubles en tiempo exponencial)

Cada nivel "captura" problemas que intuitivamente son más difíciles:
  P    → problemas con algoritmos eficientes
  NP   → problemas de optimización combinatoria
  PSPACE → juegos de dos jugadores, planificación
  EXP  → juegos con muchos movimientos, verificación formal
```

## Diagrama de relaciones

```
                    Todos los lenguajes
                          │
              ┌───────────┴───────────┐
              │    Decidibles         │   No decidibles
              │   ┌──────────────┐    │
              │   │   EXPTIME    │    │
              │   │  ┌────────┐  │    │
              │   │  │ PSPACE │  │    │
              │   │  │ ┌────┐ │  │    │
              │   │  │ │ NP │ │  │    │
              │   │  │ │ ┌─┐│ │  │    │
              │   │  │ │ │P││ │  │    │
              │   │  │ │ └─┘│ │  │    │
              │   │  │ └────┘ │  │    │
              │   │  └────────┘  │    │
              │   └──────────────┘    │
              └───────────────────────┘

Separaciones probadas: P ⊊ EXP, L ⊊ PSPACE
Relaciones abiertas: P vs NP, NP vs PSPACE, etc.
```
