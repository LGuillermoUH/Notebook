---
title: "Algoritmos y Estructuras de Datos"
description: "Desde Big O hasta grafos: la base teórica que distingue a un programador que escribe código de uno que resuelve problemas"
topic: "Fundamentos"
tags: ["algoritmos", "estructuras-datos", "big-o", "complejidad", "grafos", "dp"]
date: 2026-06-12
order: 5
---

## Por qué importan los algoritmos

Cualquier framework o librería que uses está construido sobre algoritmos. Entenderlos te permite:

- Elegir la estructura correcta para cada problema (y evitar O(n²) donde es posible O(log n))
- Leer código ajeno y entender sus garantías de rendimiento
- Resolver problemas que no tienen una librería que los solucione
- Pasar entrevistas técnicas en empresas que los evalúan

## Mapa de la serie

| # | Artículo | Conceptos clave |
|---|---|---|
| 1 | **Complejidad algorítmica** | Big O, Ω, Θ, análisis amortizado, casos mejor/peor/promedio |
| 2 | **Estructuras lineales** | Array, Lista enlazada, Stack, Queue, Deque |
| 3 | **Árboles** | BST, AVL, Heap, Trie, recorridos |
| 4 | **Tablas Hash** | Funciones hash, chaining, open addressing, load factor |
| 5 | **Grafos** | BFS, DFS, Dijkstra, Bellman-Ford, Floyd-Warshall, topological sort |
| 6 | **Ordenamiento** | Bubble, Merge Sort, Quick Sort, Heap Sort, Counting Sort |
| 7 | **Búsqueda** | Binaria, interpolación, búsqueda en grafos, KMP en strings |
| 8 | **Programación dinámica** | Memoización, tabulación, Knapsack, LCS, Coin Change |
| 9 | **Greedy y Dividir y Conquistar** | Kruskal, Huffman, Master Theorem, recurrencias |

## La pregunta correcta antes de empezar

Antes de implementar cualquier cosa: ¿qué operaciones necesito? ¿Búsqueda, inserción, eliminación, ordenación, recorrido? La respuesta dicta la estructura.

No existe la estructura "mejor para todo". Existe la estructura correcta para el problema concreto.
