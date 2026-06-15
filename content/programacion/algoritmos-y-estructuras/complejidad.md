---
title: "Complejidad Algorítmica"
description: "Big O, Omega y Theta: cómo medir la eficiencia de un algoritmo, análisis de casos y complejidad amortizada."
topic: "Algoritmos"
tags: ["big-o", "complejidad", "tiempo", "espacio", "analisis", "amortizado"]
date: 2026-06-12
order: 1
---

## Por qué necesitamos una medida formal

Medir tiempo en milisegundos no sirve: depende del hardware, el lenguaje, la carga del sistema. Necesitamos una medida que describa el comportamiento del algoritmo independientemente de la máquina: **cómo crece el tiempo (o la memoria) en función del tamaño de la entrada**.

## Las tres notaciones

### Big O — cota superior (peor caso)

`O(f(n))` dice: "el tiempo de ejecución **no crece más rápido** que f(n) para entradas grandes".

Es la notación más útil en la práctica porque da garantías: "este algoritmo nunca será peor que esto".

```
O(1)       → constante       — no depende del tamaño de la entrada
O(log n)   → logarítmica     — duplicar la entrada añade un paso fijo
O(n)       → lineal          — trabajo proporcional a la entrada
O(n log n) → linealítmica    — la mayoría de los buenos ordenamientos
O(n²)      → cuadrática      — bucles anidados sobre los mismos datos
O(n³)      → cúbica          — raramente aceptable
O(2ⁿ)      → exponencial     — backtracking sin podar
O(n!)      → factorial       — permutaciones, prácticamente inutilizable > n=15
```

### Ω (Omega) — cota inferior (mejor caso)

`Ω(f(n))` dice: el algoritmo tarda **al menos** f(n). Para búsqueda lineal en una lista no ordenada, Ω(1) si el elemento está al principio, pero el peor caso sigue siendo O(n).

### Θ (Theta) — cota exacta

`Θ(f(n))` = O(f(n)) y Ω(f(n)) simultáneamente. Significa que el algoritmo crece exactamente como f(n). Merge Sort es Θ(n log n) en todos los casos.

## Análisis de código

### Reglas básicas

```csharp
// O(1) — operaciones constantes
int x = arr[5];              // acceso por índice
dict["clave"] = valor;       // inserción en Dictionary

// O(log n) — cada paso reduce el problema a la mitad
// Búsqueda binaria:
int left = 0, right = n - 1;
while (left <= right)
{
    int mid = left + (right - left) / 2;
    if (arr[mid] == target) return mid;
    if (arr[mid] < target) left  = mid + 1;
    else                   right = mid - 1;
}

// O(n) — un bucle sobre todos los elementos
for (int i = 0; i < n; i++) procesar(arr[i]);

// O(n²) — bucle anidado sobre el mismo conjunto
for (int i = 0; i < n; i++)
    for (int j = 0; j < n; j++)
        comparar(arr[i], arr[j]);

// O(n²) también — aunque no es un doble for explícito
for (int i = 0; i < n; i++)
    lista.Contains(arr[i]);  // Contains es O(n), llamado n veces → O(n²)

// O(n log n) — bucle O(n) * operación O(log n) dentro
for (int i = 0; i < n; i++)
    arbol.Insert(arr[i]);    // Insert en BST: O(log n) → total O(n log n)
```

### Multiplicación y suma de términos

```
Bucles secuenciales → SUMA las complejidades:
  O(n) + O(n²) = O(n²)  (el término dominante prevalece)

Bucles anidados → MULTIPLICA:
  O(n) × O(m) = O(n×m)
  Si n == m:  O(n²)

Descartar constantes:
  O(3n) → O(n)
  O(n/2) → O(n)
  O(100) → O(1)

Descartar términos no dominantes:
  O(n² + n) → O(n²)
  O(n + log n) → O(n)
```

### Ejemplo complejo

```csharp
// ¿Cuál es la complejidad de este método?
int BuscarDuplicado(int[] arr)
{
    // Paso 1: ordenar → O(n log n)
    Array.Sort(arr);

    // Paso 2: un solo recorrido → O(n)
    for (int i = 0; i < arr.Length - 1; i++)
        if (arr[i] == arr[i + 1]) return arr[i];

    return -1;
}
// Total: O(n log n) + O(n) = O(n log n)
```

## Las complejidades más comunes y lo que significan

```
n = 1.000.000 elementos:

O(1)       → ~1 operación → instantáneo
O(log n)   → ~20 operaciones → instantáneo
O(n)       → 1.000.000 operaciones → ~1ms
O(n log n) → 20.000.000 operaciones → ~20ms
O(n²)      → 1.000.000.000.000 → ~16 minutos
O(2ⁿ)      → número inimaginablemente grande → nunca termina
```

Para `n = 20`: O(2²⁰) = 1.048.576 → manejable.
Para `n = 50`: O(2⁵⁰) = 1.125.899.906.842.624 → imposible.

Por eso los algoritmos exponenciales solo son viables para entradas muy pequeñas.

## Complejidad espacial

Tan importante como el tiempo. Describe cuánta memoria adicional usa el algoritmo.

```csharp
// O(1) espacio — solo variables escalares
int Suma(int[] arr)
{
    int total = 0;
    foreach (var n in arr) total += n;
    return total;
}

// O(n) espacio — crea una colección proporcional a la entrada
int[] Copiar(int[] arr) => arr.ToArray();

// O(log n) espacio — la pila de llamadas de una recursión log n de profundidad
int BusquedaBinaria(int[] arr, int target, int left, int right)
{
    if (left > right) return -1;
    int mid = left + (right - left) / 2;
    if (arr[mid] == target) return mid;
    return arr[mid] < target
        ? BusquedaBinaria(arr, target, mid + 1, right)
        : BusquedaBinaria(arr, target, left, mid - 1);
}

// O(n) espacio — pila de recursión de profundidad n (lista enlazada)
void RecorrerLista(Nodo? nodo)
{
    if (nodo is null) return;
    Procesar(nodo.Valor);
    RecorrerLista(nodo.Siguiente); // n llamadas en la pila
}
```

## Análisis de los tres casos

### Búsqueda lineal: los tres casos son distintos

```csharp
int BusquedaLineal(int[] arr, int target)
{
    for (int i = 0; i < arr.Length; i++)
        if (arr[i] == target) return i;
    return -1;
}
// Mejor caso: Ω(1) — el elemento está en la posición 0
// Peor caso:  O(n) — el elemento no existe (revisamos todo)
// Promedio:   Θ(n/2) = Θ(n) — en promedio miramos la mitad
```

### Quick Sort: los casos importan mucho

```
Quick Sort:
  Mejor caso:  Ω(n log n) — pivote divide siempre en mitades iguales
  Peor caso:   O(n²)      — pivote siempre es el mínimo/máximo (array ya ordenado)
  Promedio:    Θ(n log n) — con pivote aleatorio, el promedio es excelente

Por eso Quick Sort usa pivote aleatorio en implementaciones serias.
```

## Análisis amortizado

Algunas operaciones son ocasionalmente caras pero baratas en promedio. El análisis amortizado da el costo por operación promediado sobre una secuencia.

### Ejemplo: List\<T\>.Add en .NET

```
List<T> empieza con capacidad 4.
Al llenarse, duplica su capacidad y copia todos los elementos.

Operación 1:  O(1)  — solo inserta
Operación 2:  O(1)
Operación 3:  O(1)
Operación 4:  O(1)
Operación 5:  O(4)  — copia 4 elementos al nuevo array de tamaño 8
Operación 6:  O(1)
...
Operación 9:  O(8)  — copia 8 elementos al nuevo array de tamaño 16

Costo total para n operaciones:
  n inserciones normales: O(n)
  Copias: 1 + 2 + 4 + 8 + ... ≈ 2n = O(n)

Costo total: O(n) + O(n) = O(n)
Costo amortizado por operación: O(n)/n = O(1)
```

Esto significa que aunque ocasionalmente Add cuesta O(n), su costo amortizado es **O(1)**. Es por eso que `List<T>.Add` se describe como O(1) amortizado.

### Análisis amortizado con código

```csharp
// Stack con operación MultiPop
public class StackAmortizado<T>
{
    private readonly Stack<T> _stack = new();

    public void Push(T item) => _stack.Push(item);

    // MultiPop puede ser O(k) donde k = elementos a extraer
    public void MultiPop(int k)
    {
        while (_stack.Count > 0 && k-- > 0)
            _stack.Pop();
    }
}

// Análisis: para n operaciones Push/MultiPop mezcladas:
// - Cada elemento se puede insertar a lo sumo 1 vez → n Pushes total: O(n)
// - Cada elemento se puede extraer a lo sumo 1 vez → todos los MultiPops: O(n)
// Costo total: O(n) → costo amortizado por operación: O(1)
```

## Tabla de referencia rápida

| Estructura | Acceso | Búsqueda | Inserción | Eliminación |
|---|---|---|---|---|
| Array | O(1) | O(n) | O(n) | O(n) |
| Lista enlazada | O(n) | O(n) | O(1)* | O(1)* |
| Stack/Queue | O(n) | O(n) | O(1) | O(1) |
| Hash Table | — | O(1) | O(1) | O(1) |
| BST (balanceado) | — | O(log n) | O(log n) | O(log n) |
| Heap | O(1)** | O(n) | O(log n) | O(log n) |

*con referencia al nodo; **solo para el máximo/mínimo
