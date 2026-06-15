---
title: "NP-Completitud"
description: "Reducciones polinomiales, teorema de Cook-Levin, los grandes problemas NP-completos y cómo demostrar NP-completitud."
topic: "Ciencias de la Computación Teórica"
tags: ["np-completo", "reduccion", "cook-levin", "sat", "3sat", "vertex-cover", "tsp"]
date: 2026-06-12
order: 2
---

## Reducciones polinomiales

Una **reducción de muchos a uno en tiempo polinomial** (mapping reduction) de A a B es una función f computable en tiempo polinomial tal que:

```
w ∈ A  ↔  f(w) ∈ B

Notación: A ≤ₚ B  ("A se reduce a B")

Interpretación: B es "al menos tan difícil" como A.
  Si B es fácil (en P), y A ≤ₚ B, entonces A también es fácil.
  Si A es difícil, y A ≤ₚ B, entonces B también es difícil.

La reducción debe ser:
  1. Computable: existe un algoritmo para calcular f
  2. Polinomial: f(w) se calcula en tiempo O(|w|^k) para algún k
  3. Correcta: w ∈ A ↔ f(w) ∈ B  (doble implicación)
```

## Definición de NP-completitud

Un problema L es **NP-completo** si:
1. L ∈ NP (puede verificarse en tiempo polinomial)
2. Todo problema en NP se reduce polinomialmente a L (L es NP-hard)

```
Un problema NP-hard (NP-difícil) es al menos tan difícil como cualquier problema en NP.
Un problema NP-completo es NP-hard Y está en NP.

Si encontramos un algoritmo polinomial para cualquier problema NP-completo:
  → P = NP (todos los problemas NP se reducen a ese, que ahora está en P)
```

## Teorema de Cook-Levin: SAT es NP-completo

**Stephen Cook (1971), Leonid Levin (independientemente)**: SAT fue el primer problema demostrado NP-completo.

```
Teorema: SAT ∈ NP y todo L ∈ NP se reduce a SAT en tiempo polinomial.

SAT = {φ | φ es una fórmula booleana satisfacible}

Parte 1 — SAT ∈ NP:
  El certificado es una asignación de verdad.
  Verificar que la asignación satisface φ toma O(|φ|). ✓

Parte 2 — SAT es NP-hard (la difícil):
  Sea L ∈ NP con verificador V que corre en tiempo nᵏ.
  Construir una reducción f que dado w, produce φ tal que:
    w ∈ L  ↔  φ es satisfacible

  Idea: φ codifica el cómputo de V en w con un certificado.
    - Variables booleanas representan celdas de la tabla de cómputo de V
    - Cláusulas aseguran que la tabla representa un cómputo válido
    - La fórmula es satisfacible ↔ existe certificado c tal que V acepta (w,c)

  |φ| = O(nˢ) para algún s, y f es computable en tiempo polinomial. ✓
```

## La cadena de reducciones de Karp

Richard Karp (1972) demostró que 21 problemas son NP-completos usando reducciones en cadena:

```
SAT → 3-SAT → CLIQUE → INDEPENDENT SET → VERTEX COVER
            ↓
       3-DIMENSIONAL MATCHING
            ↓
       SUBSET SUM → PARTITION → KNAPSACK
            ↓
       HAM-CYCLE → TSP

Cada flecha es una reducción polinomial. El origen es NP-completo → el destino también.
```

## 3-SAT

**3-SAT** es la versión de SAT donde cada cláusula tiene exactamente 3 literales.

```
φ = (x₁ ∨ x₂ ∨ ¬x₃) ∧ (¬x₁ ∨ x₃ ∨ x₄) ∧ (x₂ ∨ ¬x₃ ∨ ¬x₄)

Reducción SAT → 3-SAT:
  Cláusula de 1 literal (l₁):
    Crear y₁, y₂ → (l₁∨y₁∨y₂) ∧ (l₁∨y₁∨¬y₂) ∧ (l₁∨¬y₁∨y₂) ∧ (l₁∨¬y₁∨¬y₂)
    y₁,y₂ se pueden asignar de cualquier manera si l₁ es verdadero
    
  Cláusula de 2 literales (l₁∨l₂):
    Crear y → (l₁∨l₂∨y) ∧ (l₁∨l₂∨¬y)
    
  Cláusula de k > 3 literales (l₁∨...∨lₖ):
    Crear y₂,...,yₖ₋₂ y reemplazar por:
    (l₁∨l₂∨y₂) ∧ (¬y₂∨l₃∨y₃) ∧ ... ∧ (¬yₖ₋₂∨lₖ₋₁∨lₖ)

3-SAT es tan poderoso como SAT y más conveniente para reducciones.

2-SAT: ¡está en P!  (usando componentes fuertemente conexas — Aspvall, Plass, Tarjan 1979)
  Demostración de la brecha entre 2-SAT y 3-SAT: el tercer literal hace toda la diferencia.
```

## Vertex Cover

```
VERTEX COVER:
  Dado: grafo G=(V,E), entero k
  ¿Existe un subconjunto C ⊆ V con |C| ≤ k tal que toda arista tiene al menos un endpoint en C?

Ejemplo:
  G: 1-2, 1-3, 2-4, 3-4
  C = {1, 4}: cubre 1-2 (por 1), 1-3 (por 1), 2-4 (por 4), 3-4 (por 4) ✓ con k=2

Reducción 3-SAT → VERTEX COVER:
  Para cada variable xᵢ: crear gadget xᵢ — ¬xᵢ (la arista entre ellos)
  Para cada cláusula (l₁∨l₂∨l₃): crear triángulo con 3 nodos
  Conectar cada nodo del triángulo con el literal correspondiente
  
  Tamaño del cover: k = n + 2m  (n variables + 2 por cada una de las m cláusulas)
  
  Satisfacibilidad de φ  ↔  G tiene vertex cover de tamaño k
```

## Independent Set y Clique

```
INDEPENDENT SET:
  Dado: grafo G, entero k
  ¿Existe un conjunto independiente de tamaño ≥ k? (ningún par conectado)

CLIQUE:
  Dado: grafo G, entero k
  ¿Existe un clique de tamaño ≥ k? (todos los pares conectados)

Relaciones:
  S es independent set en G  ↔  S es clique en el complemento de G

  Por tanto: CLIQUE ≡ₚ INDEPENDENT SET  (ambos son NP-completos)

  VERTEX COVER ≡ₚ INDEPENDENT SET:
    C es vertex cover de G  ↔  V\C es independent set de G
    (un conjunto cubre todas las aristas ↔ el complemento no tiene aristas internas)
```

## Subset Sum y Knapsack

```
SUBSET SUM:
  Dado: multiconjunto S = {s₁,...,sₙ} de enteros, objetivo t
  ¿Existe S' ⊆ S tal que sum(S') = t?

Reducción 3-SAT → SUBSET SUM (técnica "tabla de verdad en decimal"):
  Crear números que codifican variables y cláusulas
  La suma objetivo codifica "todas las variables asignadas + todas las cláusulas satisfechas"

KNAPSACK (versión decisional):
  Dado: objetos con pesos w[i] y valores v[i], capacidad W, objetivo V
  ¿Existe selección con peso ≤ W y valor ≥ V?
  
  SUBSET SUM ≤ₚ KNAPSACK (Subset Sum es un caso especial donde peso = valor)
```

## Hamiltonian Cycle y TSP

```
HAMILTONIAN CYCLE:
  Dado: grafo G
  ¿Existe un ciclo que visita cada nodo exactamente una vez?

TSP (decisional):
  Dado: grafo completo ponderado, límite k
  ¿Existe un tour Hamiltoniano con costo ≤ k?

  HAM-CYCLE ≤ₚ TSP:
    Si G tiene la arista (u,v): asignar peso 1
    Si no: asignar peso 2
    Preguntar TSP con k = n
    Tour de costo n ↔ solo usa aristas de peso 1 ↔ ciclo Hamiltoniano en G

TSP no solo es NP-completo, es también difícil de aproximar:
  No existe algoritmo de aproximación con ratio < 1.5... (a menos que P=NP)
  [Algoritmo de Christofides da ratio 1.5 para TSP métrico]
```

## Cómo demostrar que un problema es NP-completo

```
Pasos:
  1. Demostrar que el problema está en NP:
     Dar un certificado y un verificador polinomial.
  
  2. Demostrar que es NP-hard:
     Elegir un problema NP-completo conocido (usualmente SAT, 3-SAT o algo cercano)
     Dar una reducción polinomial de ese problema al tuyo.
     Demostrar la corrección: w ∈ L_conocido ↔ f(w) ∈ L_tuyo

Errores comunes:
  ✗ Reducir en la dirección equivocada (debes reducir el problema CONOCIDO al TUYO)
  ✗ No verificar la doble implicación (solo la dirección → o ←)
  ✗ No demostrar que la reducción es polinomial
```

### Ejemplo: GRAPH 3-COLORING es NP-completo

```
3-COLORING:
  Dado: grafo G
  ¿Pueden colorearse los nodos con ≤ 3 colores tal que nodos adyacentes tengan colores distintos?

Paso 1 — 3-COLORING ∈ NP:
  Certificado: la asignación de colores a nodos
  Verificador: revisar que cada arista conecta nodos de distinto color → O(|E|) ✓

Paso 2 — 3-COLORING es NP-hard (3-SAT ≤ₚ 3-COLORING):
  
  Gadget de variable: para cada xᵢ, crear nodo xᵢ y nodo ¬xᵢ, conectarlos.
    → uno recibirá "verdadero" y otro "falso" (en una 3-coloración)
  
  Gadget de base: nodo T (verdadero), F (falso), B (base) — triángulo completo
    Cada par de colores de {T,F,B} es distinto
  
  Conectar xᵢ y ¬xᵢ a B → xᵢ recibe color T o F
  
  Gadget de cláusula: para cada cláusula (l₁∨l₂∨l₃):
    Crear gadget OR que acepta exactamente las coloraciones donde
    al menos un lᵢ recibe el color T
  
  φ es satisfacible  ↔  G es 3-coloreable
```

## Implicaciones prácticas

```
Para un problema NP-completo, las opciones son:

  1. Algoritmos exactos exponenciales (útiles cuando n es pequeño, < 30):
     Backtracking con poda (branch and bound)
     Programación dinámica con bitmask — O(2ⁿ × n)

  2. Algoritmos de aproximación (solución subóptima garantizada):
     Vertex Cover: algoritmo greedy de matching → ratio 2
     TSP métrico: Christofides → ratio 1.5
     MAX-SAT: expectativa de (1-1/k) de las cláusulas satisfechas con random assignment

  3. Algoritmos parametrizados (FPT — Fixed Parameter Tractable):
     Si el parámetro k es pequeño, resolver en O(f(k) × nᶜ)
     Vertex Cover: O(2ᵏ × n) — para k=50, 2⁵⁰ × n ≈ 10¹⁵ × n (todavía difícil)
     k-Coloring con treewidth: lineal si el grafo tiene treewidth pequeña

  4. Heurísticas y metaheurísticas:
     Búsqueda local, simulated annealing, algoritmos genéticos, ant colony
     Sin garantía, pero útiles en práctica para instancias reales

  5. Solvers especializados:
     SAT solvers (CDCL): resuelven instancias industriales con millones de variables
     ILP solvers (Gurobi, CPLEX): combinan branch-and-bound con LP relaxation
     CP solvers: constraint programming
```

## Lista de problemas NP-completos notables

| Problema | Certificado | Relevancia práctica |
|---|---|---|
| SAT | Asignación booleana | Verificación formal, AI planning |
| 3-SAT | Asignación booleana | Reducción a casi todo |
| CLIQUE | k nodos | Análisis de redes sociales |
| Vertex Cover | Subconjunto de nodos | Diseño de redes |
| Independent Set | Subconjunto de nodos | Scheduling |
| Graph Coloring | Asignación de colores | Asignación de registros en compiladores |
| TSP | Permutación | Logística, routing |
| Knapsack | Subconjunto de objetos | Gestión de recursos |
| Subset Sum | Subconjunto | Criptografía, partición |
| Hamiltonian Cycle | Permutación | Bioinformática (genómica) |
| Integer Linear Programming | Asignación | Optimización industrial |
| Bin Packing | Asignación | Cloud scheduling |
