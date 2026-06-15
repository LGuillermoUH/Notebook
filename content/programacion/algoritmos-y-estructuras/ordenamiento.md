---
title: "Algoritmos de Ordenamiento"
description: "Bubble, Insertion, Merge Sort, Quick Sort, Heap Sort, Counting Sort y Radix Sort: análisis, implementación y cuándo usar cada uno."
topic: "Algoritmos"
tags: ["ordenamiento", "sorting", "merge-sort", "quick-sort", "heap-sort", "counting-sort"]
date: 2026-06-12
order: 6
---

## El problema del ordenamiento

Ordenar un array de n elementos es uno de los problemas más estudiados en ciencias de la computación. Impacta directamente en la búsqueda binaria, en el rendimiento de bases de datos y en algoritmos que dependen de datos ordenados.

**Cota inferior teórica**: cualquier algoritmo de ordenamiento basado en comparaciones necesita al menos **O(n log n)** comparaciones en el peor caso. Esto se demuestra porque el árbol de decisión de comparaciones tiene n! hojas y una altura mínima de log₂(n!).

## Estabilidad

Un algoritmo de ordenamiento es **estable** si mantiene el orden relativo de elementos iguales:

```
Entrada:  [(3,A), (1,B), (3,C), (2,D)]
Estable:  [(1,B), (2,D), (3,A), (3,C)]  ← A sigue antes que C (mismo key=3)
Inestable: [(1,B), (2,D), (3,C), (3,A)] ← podría invertirse
```

Esto importa al ordenar por múltiples criterios (primero por precio, luego por nombre).

## Algoritmos simples — O(n²)

### Bubble Sort

```csharp
// Compara pares adyacentes y los intercambia si están en orden incorrecto
// Cada pasada "burbujea" el máximo al final
// O(n²) tiempo, O(1) espacio, estable
void BubbleSort(int[] arr)
{
    int n = arr.Length;
    for (int i = 0; i < n - 1; i++)
    {
        bool intercambio = false;
        for (int j = 0; j < n - 1 - i; j++)
        {
            if (arr[j] > arr[j + 1])
            {
                (arr[j], arr[j + 1]) = (arr[j + 1], arr[j]);
                intercambio = true;
            }
        }
        if (!intercambio) break; // si no hubo intercambios, ya está ordenado
    }
}
// Mejor caso: O(n) — array ya ordenado (sin intercambios)
// Peor caso: O(n²) — array invertido
```

### Insertion Sort

```csharp
// Construye el array ordenado de izquierda a derecha, insertando cada elemento en su posición
// O(n²) tiempo, O(1) espacio, estable
// Excelente para arrays pequeños o casi ordenados (mejor que Quick Sort < 10-20 elementos)
void InsertionSort(int[] arr)
{
    for (int i = 1; i < arr.Length; i++)
    {
        int clave = arr[i];
        int j = i - 1;
        while (j >= 0 && arr[j] > clave)
        {
            arr[j + 1] = arr[j]; // desplazar a la derecha
            j--;
        }
        arr[j + 1] = clave;
    }
}
// Mejor caso: O(n) — array ya ordenado (el while nunca entra)
// Útil: .NET usa Insertion Sort internamente cuando el subarreglo es < 16 elementos
```

### Selection Sort

```csharp
// En cada paso, encuentra el mínimo del subarreglo no ordenado y lo pone en su lugar
// O(n²) siempre (mismo número de comparaciones independientemente del orden)
// O(1) espacio, NO estable
void SelectionSort(int[] arr)
{
    for (int i = 0; i < arr.Length - 1; i++)
    {
        int minIdx = i;
        for (int j = i + 1; j < arr.Length; j++)
            if (arr[j] < arr[minIdx]) minIdx = j;
        (arr[i], arr[minIdx]) = (arr[minIdx], arr[i]);
    }
}
// Ventaja: mínimos intercambios posibles (O(n) swaps)
// Útil cuando el costo de swap es muy alto (ej. datos en disco)
```

## Merge Sort — Divide y Conquista

```
Estrategia:
1. Dividir el array en dos mitades
2. Ordenar cada mitad recursivamente
3. Fusionar (merge) las dos mitades ordenadas

T(n) = 2T(n/2) + O(n) → T(n) = O(n log n) por el Master Theorem
```

```csharp
// O(n log n) en todos los casos, O(n) espacio auxiliar, estable
void MergeSort(int[] arr, int izq, int der)
{
    if (izq >= der) return; // caso base: 0 o 1 elemento

    int mid = izq + (der - izq) / 2; // evitar overflow con (izq+der)/2
    MergeSort(arr, izq, mid);
    MergeSort(arr, mid + 1, der);
    Merge(arr, izq, mid, der);
}

void Merge(int[] arr, int izq, int mid, int der)
{
    // Copiar a arrays auxiliares
    int[] L = arr[izq..(mid + 1)];
    int[] R = arr[(mid + 1)..(der + 1)];

    int i = 0, j = 0, k = izq;
    while (i < L.Length && j < R.Length)
        arr[k++] = L[i] <= R[j] ? L[i++] : R[j++]; // <= para mantener estabilidad

    while (i < L.Length) arr[k++] = L[i++];
    while (j < R.Length) arr[k++] = R[j++];
}

// Uso:
int[] arr = [5, 3, 8, 1, 9, 2, 7, 4, 6];
MergeSort(arr, 0, arr.Length - 1);
```

### Merge Sort iterativo (bottom-up)

```csharp
// Evita la recursión y el overhead de la pila de llamadas
void MergeSortIterativo(int[] arr)
{
    int n = arr.Length;
    for (int tamaño = 1; tamaño < n; tamaño *= 2) // subarrays de tamaño 1, 2, 4, 8...
    {
        for (int izq = 0; izq < n - tamaño; izq += 2 * tamaño)
        {
            int mid = izq + tamaño - 1;
            int der = Math.Min(izq + 2 * tamaño - 1, n - 1);
            Merge(arr, izq, mid, der);
        }
    }
}
```

## Quick Sort — Divide y Conquista

```
Estrategia:
1. Elegir un pivote
2. Particionar: elementos < pivote a la izquierda, > pivote a la derecha
3. Ordenar recursivamente las dos particiones
```

```csharp
// O(n log n) promedio, O(n²) peor caso (pivote siempre extremo), O(log n) espacio (pila)
// In-place, NO estable (en la implementación estándar)
void QuickSort(int[] arr, int izq, int der)
{
    if (izq >= der) return;
    int p = Particionar(arr, izq, der);
    QuickSort(arr, izq, p - 1);
    QuickSort(arr, p + 1, der);
}

// Lomuto partition scheme — más simple
int Particionar(int[] arr, int izq, int der)
{
    // Pivote aleatorio — evita el peor caso en arrays ya ordenados
    int pivoteIdx = Random.Shared.Next(izq, der + 1);
    (arr[pivoteIdx], arr[der]) = (arr[der], arr[pivoteIdx]);
    int pivote = arr[der];

    int i = izq - 1; // índice del último elemento ≤ pivote
    for (int j = izq; j < der; j++)
    {
        if (arr[j] <= pivote)
        {
            i++;
            (arr[i], arr[j]) = (arr[j], arr[i]);
        }
    }
    (arr[i + 1], arr[der]) = (arr[der], arr[i + 1]);
    return i + 1;
}

// Hoare partition scheme — más eficiente (menos swaps)
int ParticionarHoare(int[] arr, int izq, int der)
{
    int pivote = arr[izq + (der - izq) / 2]; // pivote del medio
    int i = izq - 1, j = der + 1;
    while (true)
    {
        do i++; while (arr[i] < pivote);
        do j--; while (arr[j] > pivote);
        if (i >= j) return j;
        (arr[i], arr[j]) = (arr[j], arr[i]);
    }
}
```

### 3-Way Quick Sort (para duplicados)

```csharp
// Maneja bien arrays con muchos duplicados — O(n log n) incluso con todos iguales
// Partición en tres: [< pivote] [= pivote] [> pivote]
void QuickSort3Way(int[] arr, int izq, int der)
{
    if (izq >= der) return;
    int lt = izq, gt = der, i = izq;
    int pivote = arr[izq];

    while (i <= gt)
    {
        int cmp = arr[i].CompareTo(pivote);
        if      (cmp < 0) { (arr[lt], arr[i]) = (arr[i], arr[lt]); lt++; i++; }
        else if (cmp > 0) { (arr[gt], arr[i]) = (arr[i], arr[gt]); gt--; }
        else                i++;
    }
    // [izq, lt-1] < pivote, [lt, gt] == pivote, [gt+1, der] > pivote
    QuickSort3Way(arr, izq, lt - 1);
    QuickSort3Way(arr, gt + 1, der);
}
```

## Heap Sort

```csharp
// Combina la eficiencia de Merge Sort con el uso de espacio in-place de Quick Sort
// O(n log n) siempre, O(1) espacio, NO estable
void HeapSort(int[] arr)
{
    int n = arr.Length;

    // Fase 1: Construir max-heap en O(n)
    // Los nodos internos están en posiciones [0, n/2-1]
    for (int i = n / 2 - 1; i >= 0; i--)
        Heapify(arr, n, i);

    // Fase 2: Extraer máximos uno a uno
    for (int i = n - 1; i > 0; i--)
    {
        (arr[0], arr[i]) = (arr[i], arr[0]); // mover máximo al final
        Heapify(arr, i, 0); // restaurar heap en el subarreglo restante
    }
}

void Heapify(int[] arr, int n, int i)
{
    int mayor = i, izq = 2 * i + 1, der = 2 * i + 2;
    if (izq < n && arr[izq] > arr[mayor]) mayor = izq;
    if (der < n && arr[der] > arr[mayor]) mayor = der;
    if (mayor != i)
    {
        (arr[i], arr[mayor]) = (arr[mayor], arr[i]);
        Heapify(arr, n, mayor);
    }
}
```

## Counting Sort — O(n + k)

```csharp
// No basado en comparaciones — O(n + k) donde k = rango de valores
// Solo para enteros en un rango conocido
// Estable cuando se implementa correctamente
void CountingSort(int[] arr, int maxValor)
{
    var conteo = new int[maxValor + 1];
    foreach (int x in arr) conteo[x]++;

    // Acumulación de prefijos (para versión estable)
    for (int i = 1; i <= maxValor; i++)
        conteo[i] += conteo[i - 1];

    var salida = new int[arr.Length];
    for (int i = arr.Length - 1; i >= 0; i--) // iterar de atrás hacia adelante → estable
    {
        salida[conteo[arr[i]] - 1] = arr[i];
        conteo[arr[i]]--;
    }

    Array.Copy(salida, arr, arr.Length);
}

// Útil cuando:
// n = 1.000.000 elementos, maxValor = 1000 → O(1.001.000) >> O(n² = 10¹²)
// Inútil cuando: n = 100, maxValor = 1.000.000 → O(1.000.100) vs O(n log n ≈ 665)
```

## Radix Sort — O(d × n)

```csharp
// Ordena dígito por dígito (del menos al más significativo)
// d = número de dígitos, estable, O(d×(n+k)) donde k es la base
void RadixSort(int[] arr)
{
    int max = arr.Max();
    for (int exp = 1; max / exp > 0; exp *= 10)
        CountingSortPorDigito(arr, exp);
}

void CountingSortPorDigito(int[] arr, int exp)
{
    var salida = new int[arr.Length];
    var conteo = new int[10]; // dígitos 0-9

    foreach (int x in arr) conteo[(x / exp) % 10]++;
    for (int i = 1; i < 10; i++) conteo[i] += conteo[i - 1];

    for (int i = arr.Length - 1; i >= 0; i--)
    {
        int digito = (arr[i] / exp) % 10;
        salida[conteo[digito] - 1] = arr[i];
        conteo[digito]--;
    }
    Array.Copy(salida, arr, arr.Length);
}

// Ejemplo: [170, 45, 75, 90, 802, 24, 2, 66]
// Pasada exp=1  (unidades): [170, 90, 802, 2, 24, 45, 75, 66]
// Pasada exp=10 (decenas):  [802, 2, 24, 45, 66, 170, 75, 90]
// Pasada exp=100 (centenas): [2, 24, 45, 66, 75, 90, 170, 802]
```

## Array.Sort en .NET — Introsort

.NET no usa un solo algoritmo — usa **Introsort**, un híbrido de tres:

```
1. Quick Sort    — para subarrays grandes (> 16 elementos)
2. Heap Sort     — fallback si la profundidad de recursión > 2 × log₂(n)
                   (evita el peor caso O(n²) de Quick Sort)
3. Insertion Sort — para subarrays pequeños (≤ 16 elementos)

Resultado: O(n log n) garantizado con buen rendimiento en práctica.

Span.Sort y CollectionsMarshal dan acceso directo sin boxing para tipos de valor.
```

```csharp
// El Array.Sort estándar es excelente — úsalo en producción
int[] arr = [5, 3, 8, 1, 9];
Array.Sort(arr);                           // O(n log n), in-place

// Span.Sort para subarrays sin copiar
arr.AsSpan(1, 3).Sort();                   // ordena solo arr[1..3]

// Con comparer personalizado
Array.Sort(arr, (a, b) => b.CompareTo(a)); // orden descendente

// List.Sort usa el mismo Introsort
var lista = new List<int> { 5, 3, 8 };
lista.Sort();
lista.Sort(Comparer<int>.Create((a, b) => b - a)); // descendente

// LINQ OrderBy — crea nuevo IEnumerable, no modifica original, O(n log n)
var ordenado = arr.OrderBy(x => x).ToArray();
// OrderBy usa un MergeSort estable internamente
```

## Cuándo usar qué

| Situación | Algoritmo |
|---|---|
| Caso general | `Array.Sort` (Introsort) |
| Necesitas estabilidad y no in-place | Merge Sort |
| Enteros en rango pequeño | Counting Sort |
| Enteros grandes, muchos dígitos | Radix Sort |
| Array casi ordenado | Insertion Sort |
| Array pequeño (< 10 elementos) | Insertion Sort |
| Garantía de O(n log n) sin overhead | Heap Sort |
| Máximo rendimiento en práctica | Quick Sort con pivote aleatorio |

## Tabla resumen

| Algoritmo | Mejor | Promedio | Peor | Espacio | Estable | In-place |
|---|---|---|---|---|---|---|
| Bubble Sort | O(n) | O(n²) | O(n²) | O(1) | ✅ | ✅ |
| Insertion Sort | O(n) | O(n²) | O(n²) | O(1) | ✅ | ✅ |
| Selection Sort | O(n²) | O(n²) | O(n²) | O(1) | ❌ | ✅ |
| Merge Sort | O(n log n) | O(n log n) | O(n log n) | O(n) | ✅ | ❌ |
| Quick Sort | O(n log n) | O(n log n) | O(n²) | O(log n) | ❌ | ✅ |
| Heap Sort | O(n log n) | O(n log n) | O(n log n) | O(1) | ❌ | ✅ |
| Counting Sort | O(n+k) | O(n+k) | O(n+k) | O(k) | ✅ | ❌ |
| Radix Sort | O(d·n) | O(d·n) | O(d·n) | O(n+k) | ✅ | ❌ |
