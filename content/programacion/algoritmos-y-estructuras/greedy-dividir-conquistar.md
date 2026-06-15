---
title: "Greedy y Dividir y Conquistar"
description: "Master Theorem para recurrencias, análisis de Merge/Quick Sort, y algoritmos greedy: selección de actividades, Huffman, Kruskal con Union-Find."
topic: "Algoritmos"
tags: ["greedy", "dividir-conquistar", "master-theorem", "huffman", "union-find", "kruskal"]
date: 2026-06-12
order: 9
---

## Dividir y Conquistar

La estrategia de dividir y conquistar descompone el problema en subproblemas **disjuntos** (no solapados — a diferencia de la DP), los resuelve recursivamente y combina los resultados.

```
Esquema general:
  DivideYConquista(problema):
    si problema es pequeño: resolver directamente
    subproblemas = dividir(problema)
    soluciones   = [DivideYConquista(p) para p en subproblemas]
    retornar     combinar(soluciones)
```

## Master Theorem

El teorema maestro resuelve recurrencias de la forma `T(n) = a·T(n/b) + f(n)`:

- `a` = número de subproblemas
- `b` = factor de reducción del tamaño
- `f(n)` = costo de dividir y combinar

```
Sea c_crit = log_b(a) = log(a)/log(b)

Caso 1: f(n) = O(n^(c_crit - ε)) para ε > 0
  → el trabajo en los subproblemas domina
  → T(n) = Θ(n^c_crit)

Caso 2: f(n) = Θ(n^c_crit · log^k(n)) para k ≥ 0
  → el trabajo en cada nivel es similar
  → T(n) = Θ(n^c_crit · log^(k+1)(n))

Caso 3: f(n) = Ω(n^(c_crit + ε)) para ε > 0 (y condición de regularidad)
  → el trabajo en la raíz domina
  → T(n) = Θ(f(n))
```

### Aplicaciones del Master Theorem

```
Merge Sort: T(n) = 2T(n/2) + O(n)
  a=2, b=2 → c_crit = log_2(2) = 1
  f(n) = O(n) = O(n^1) → Caso 2 (k=0)
  T(n) = Θ(n log n)  ✅

Binary Search: T(n) = 1·T(n/2) + O(1)
  a=1, b=2 → c_crit = log_2(1) = 0
  f(n) = O(1) = O(n^0) → Caso 2 (k=0)
  T(n) = Θ(log n)  ✅

Strassen (multiplicación de matrices):
  T(n) = 7T(n/2) + O(n²)
  a=7, b=2 → c_crit = log_2(7) ≈ 2.807
  f(n) = O(n²) = O(n^(2.807-ε)) → Caso 1
  T(n) = Θ(n^2.807)  ← mejor que O(n³) del algoritmo naïve

Quick Sort (mejor caso):
  T(n) = 2T(n/2) + O(n)
  → Θ(n log n) igual que Merge Sort

Quick Sort (peor caso — pivote siempre extremo):
  T(n) = T(n-1) + O(n)
  a=1, b=no aplica (no divide a la mitad)
  → Recurrencia telescópica: T(n) = n + (n-1) + ... + 1 = O(n²)
```

### Implementaciones de dividir y conquistar

```csharp
// Máximo del subarreglo (Kadane es O(n) con DP, pero el D&C es un buen ejemplo)
int MaxSubarrayDivideConquista(int[] arr, int izq, int der)
{
    if (izq == der) return arr[izq]; // caso base

    int mid = izq + (der - izq) / 2;
    int maxIzq = MaxSubarrayDivideConquista(arr, izq, mid);
    int maxDer = MaxSubarrayDivideConquista(arr, mid + 1, der);

    // Máximo subarreglo que cruza el punto medio
    int sumIzq = int.MinValue, suma = 0;
    for (int i = mid; i >= izq; i--) { suma += arr[i]; sumIzq = Math.Max(sumIzq, suma); }

    int sumDer = int.MinValue; suma = 0;
    for (int i = mid + 1; i <= der; i++) { suma += arr[i]; sumDer = Math.Max(sumDer, suma); }

    return Math.Max(Math.Max(maxIzq, maxDer), sumIzq + sumDer);
}
// O(n log n) — Kadane's algorithm es O(n) y preferible en práctica

// Multiplicación de enteros grandes (Karatsuba)
// Para x = a·10^m + b y y = c·10^m + d:
// x·y = ac·10^2m + (ad+bc)·10^m + bd
// Observación de Karatsuba: ad+bc = (a+b)(c+d) - ac - bd (solo 3 multiplicaciones, no 4)
// T(n) = 3T(n/2) + O(n) → Θ(n^log_2(3)) ≈ Θ(n^1.585)

// Closest pair of points — par más cercano de puntos en 2D
// Naïve: O(n²). D&C: O(n log n)
// 1. Ordenar por x
// 2. Dividir en dos mitades verticales
// 3. Resolver recursivamente → d = min(dIzq, dDer)
// 4. Revisar la franja de ancho 2d alrededor del punto medio (O(n) comparaciones por nivel)
```

## Algoritmos Greedy

Un algoritmo greedy toma en cada paso la decisión **localmente óptima** esperando que lleve a la **solución globalmente óptima**. No siempre funciona, pero cuando sí, es muy eficiente.

**Condición para que Greedy funcione:**
- Propiedad de elección greedy: una solución óptima global puede construirse haciendo elecciones localmente óptimas.
- Subestructura óptima: la solución óptima al problema contiene soluciones óptimas a subproblemas.

### Selección de actividades

```csharp
// Problema: n actividades con inicio[i] y fin[i].
// Seleccionar el máximo número de actividades que no se solapen.

// Greedy: elegir siempre la actividad que termina más pronto
List<int> SeleccionActividades(int[] inicio, int[] fin)
{
    int n = inicio.Length;
    var indices = Enumerable.Range(0, n).OrderBy(i => fin[i]).ToArray();

    var seleccionados = new List<int> { indices[0] };
    int ultimoFin = fin[indices[0]];

    for (int k = 1; k < n; k++)
    {
        int i = indices[k];
        if (inicio[i] >= ultimoFin) // no se solapa con la última seleccionada
        {
            seleccionados.Add(i);
            ultimoFin = fin[i];
        }
    }
    return seleccionados;
}
// O(n log n) por el ordenamiento
// Demostración de correctitud: si hay una solución óptima que no empieza con la actividad
// de menor fin, podemos reemplazar su primera actividad por esa sin perder ninguna otra.
```

### Problema de la mochila fraccionaria

```csharp
// A diferencia del 0/1 Knapsack, podemos tomar fracciones de los objetos.
// Greedy funciona: ordenar por valor/peso y tomar los de mayor ratio primero.
double MochilaFraccional(int[] pesos, int[] valores, int capacidad)
{
    int n = pesos.Length;
    var items = Enumerable.Range(0, n)
                          .OrderByDescending(i => (double)valores[i] / pesos[i])
                          .ToArray();

    double valorTotal = 0;
    int capRestante = capacidad;

    foreach (int i in items)
    {
        if (capRestante <= 0) break;
        int tomar = Math.Min(pesos[i], capRestante);
        valorTotal += (double)valores[i] / pesos[i] * tomar;
        capRestante -= tomar;
    }
    return valorTotal;
}
// O(n log n)
// Greedy falla en 0/1 Knapsack porque elegir el mejor ratio puede dejar
// espacio desperdiciado que DP aprovecha combinando objetos peores.
```

### Codificación de Huffman

La codificación de Huffman construye un árbol de prefijos óptimo para compresión de datos. Los símbolos más frecuentes reciben códigos más cortos.

```csharp
// Paso 1: construir el árbol de Huffman
public record NodoHuffman(char? Simbolo, int Frecuencia, NodoHuffman? Izq, NodoHuffman? Der)
{
    public bool EsHoja => Izq is null && Der is null;
}

NodoHuffman ConstruirArbolHuffman(Dictionary<char, int> frecuencias)
{
    // Min-heap ordenado por frecuencia
    var pq = new PriorityQueue<NodoHuffman, int>();
    foreach (var (simbolo, freq) in frecuencias)
        pq.Enqueue(new NodoHuffman(simbolo, freq, null, null), freq);

    while (pq.Count > 1)
    {
        // Extraer los dos nodos de menor frecuencia
        pq.TryDequeue(out var izq, out _);
        pq.TryDequeue(out var der, out _);

        // Combinar en un nodo interno
        var padre = new NodoHuffman(null, izq!.Frecuencia + der!.Frecuencia, izq, der);
        pq.Enqueue(padre, padre.Frecuencia);
    }

    pq.TryDequeue(out var raiz, out _);
    return raiz!;
}

// Paso 2: generar los códigos recorriendo el árbol
Dictionary<char, string> GenerarCodigos(NodoHuffman raiz)
{
    var codigos = new Dictionary<char, string>();

    void Recorrer(NodoHuffman nodo, string codigo)
    {
        if (nodo.EsHoja) { codigos[nodo.Simbolo!.Value] = codigo; return; }
        Recorrer(nodo.Izq!, codigo + "0");
        Recorrer(nodo.Der!, codigo + "1");
    }

    Recorrer(raiz, "");
    return codigos;
}

// Ejemplo:
// Texto: "AABBBCCCC" → A:2, B:3, C:4
// Árbol:    [9]
//          /   \
//        [4]   C(4)
//       /   \
//     A(2)  B(3)
// Códigos: C="0", A="10", B="11"
// Longitud total: 4×1 + 2×2 + 3×2 = 14 bits (vs 9×2=18 bits con código uniforme de 2 bits)
```

### Scheduling de tareas con plazos

```csharp
// Problema: n tareas con ganancia[i] y plazo[i] (en unidades de tiempo).
// Cada tarea ocupa exactamente 1 unidad. Maximizar ganancia total.
// Greedy: ordenar por ganancia descendente y asignar cada tarea al último slot libre antes de su plazo.
int[] SchedulingConPlazos(int[] ganancias, int[] plazos)
{
    int n = ganancias.Length;
    var indices = Enumerable.Range(0, n).OrderByDescending(i => ganancias[i]).ToArray();

    int maxPlazo = plazos.Max();
    var slots = new int?[maxPlazo + 1]; // slots[t] = tarea asignada al tiempo t

    foreach (int i in indices)
    {
        // Buscar el slot más tarde disponible antes del plazo (para dejar espacio a otras)
        for (int t = plazos[i]; t >= 1; t--)
        {
            if (slots[t] is null)
            {
                slots[t] = i;
                break;
            }
        }
    }

    return slots.Where(s => s.HasValue).Select(s => s!.Value).ToArray();
}
```

## Kruskal con Union-Find (revisado)

Kruskal es un algoritmo greedy para el MST: elegir en cada paso la arista de menor peso que no forme ciclo.

```csharp
// Union-Find con path compression y union by rank
public class UnionFind
{
    private readonly int[] _padre, _rango;

    public UnionFind(int n)
    {
        _padre = Enumerable.Range(0, n).ToArray();
        _rango = new int[n];
    }

    // Path compression: aplanar el árbol en cada Find
    public int Find(int x)
    {
        if (_padre[x] != x) _padre[x] = Find(_padre[x]);
        return _padre[x];
    }

    // Union by rank: el árbol más bajo se une al más alto
    // Garantiza que los árboles tengan altura O(log n)
    // Con path compression: O(α(n)) ≈ O(1) amortizado (α = función de Ackermann inversa)
    public bool Union(int x, int y)
    {
        int rx = Find(x), ry = Find(y);
        if (rx == ry) return false;
        if (_rango[rx] < _rango[ry]) (rx, ry) = (ry, rx);
        _padre[ry] = rx;
        if (_rango[rx] == _rango[ry]) _rango[rx]++;
        return true;
    }

    public bool Conectados(int x, int y) => Find(x) == Find(y);
}

record Arista(int U, int V, int Peso);

List<Arista> Kruskal(int vertices, List<Arista> aristas)
{
    // Greedy: ordenar por peso ascendente
    aristas.Sort((a, b) => a.Peso.CompareTo(b.Peso));

    var uf  = new UnionFind(vertices);
    var mst = new List<Arista>();

    foreach (var arista in aristas)
    {
        if (uf.Union(arista.U, arista.V)) // no forma ciclo → agregar al MST
        {
            mst.Add(arista);
            if (mst.Count == vertices - 1) break; // MST completo (V-1 aristas)
        }
    }

    return mst; // peso total = mst.Sum(a => a.Peso)
}
// O(E log E) por el ordenamiento, O(E × α(V)) por Union-Find ≈ O(E log E) total
```

## Cuándo Greedy falla: Coin Change revisado

```
Monedas: [1, 6, 9], monto = 11

Greedy (mayor moneda primero):
  9 + 1 + 1 = 11 → 3 monedas

Óptimo (DP):
  6 + 5? No, 5 no existe
  6 + 6? = 12, no
  Correcto: necesitamos probar todas las combinaciones
  6 + 1 + 1 + 1 + 1 + 1 = 6 monedas? No...
  Hmm, 9 + 1 + 1 = 11 → 3 monedas
  Pero con monedas [1,5,6,9] y monto=11:
    Greedy: 9+1+1 = 3
    Óptimo: 6+5 = 2 ← Greedy falla

La diferencia entre Greedy y DP:
  Greedy: elige lo mejor ahora, no reconsider
  DP:     prueba todas las posibilidades, garantiza el óptimo
```

## Tabla de referencia: cuándo usar cada paradigma

| Problema | Greedy | DP | D&C |
|---|---|---|---|
| MST | ✅ Kruskal/Prim | — | — |
| Camino más corto (sin negativos) | ✅ Dijkstra | — | — |
| Selección de actividades | ✅ | — | — |
| Huffman | ✅ | — | — |
| 0/1 Knapsack | ❌ | ✅ | — |
| Coin Change | ❌ (general) | ✅ | — |
| LCS / Edit Distance | ❌ | ✅ | — |
| Merge/Quick Sort | — | — | ✅ |
| Binary Search | — | — | ✅ |
| FFT | — | — | ✅ |

## Análisis de recurrencias comunes

| Recurrencia | Algoritmo | Solución |
|---|---|---|
| T(n) = T(n/2) + O(1) | Binary Search | O(log n) |
| T(n) = 2T(n/2) + O(n) | Merge Sort | O(n log n) |
| T(n) = 2T(n/2) + O(n log n) | — | O(n log²n) |
| T(n) = T(n-1) + O(n) | Selection Sort | O(n²) |
| T(n) = 2T(n-1) + O(1) | Torres de Hanoi | O(2ⁿ) |
| T(n) = 3T(n/2) + O(n²) | Strassen | O(n^log₂7) ≈ O(n^2.807) |
| T(n) = aT(n/b) + O(n^c_crit) | — | O(n^c_crit log n) |
