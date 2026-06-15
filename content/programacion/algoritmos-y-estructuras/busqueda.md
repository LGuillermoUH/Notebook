---
title: "Búsqueda"
description: "Búsqueda lineal, binaria, interpolación, exponencial, búsqueda en arrays rotados y KMP para strings."
topic: "Algoritmos"
tags: ["busqueda", "binary-search", "kmp", "interpolacion", "busqueda-cadenas"]
date: 2026-06-12
order: 7
---

## Búsqueda lineal

La más simple: recorrer el array elemento por elemento.

```csharp
// O(n) tiempo, O(1) espacio
// Único algoritmo válido en colecciones NO ordenadas
int BusquedaLineal<T>(T[] arr, T target) where T : IEquatable<T>
{
    for (int i = 0; i < arr.Length; i++)
        if (arr[i].Equals(target)) return i;
    return -1;
}

// Con predicado
int BuscarPrimero<T>(T[] arr, Func<T, bool> predicado)
{
    for (int i = 0; i < arr.Length; i++)
        if (predicado(arr[i])) return i;
    return -1;
}
// Equivale a arr.Select((x,i) => (x,i)).FirstOrDefault(t => predicado(t.x)).i
```

## Búsqueda binaria

**Precondición**: el array debe estar ordenado. Divide el espacio de búsqueda a la mitad en cada paso.

```csharp
// O(log n) tiempo, O(1) espacio
int BusquedaBinaria(int[] arr, int target)
{
    int izq = 0, der = arr.Length - 1;
    while (izq <= der)
    {
        int mid = izq + (der - izq) / 2; // ← NO (izq+der)/2 porque puede desbordarse
        if      (arr[mid] == target) return mid;
        else if (arr[mid] <  target) izq = mid + 1;
        else                         der = mid - 1;
    }
    return -1;
}

// Versión recursiva — O(log n) tiempo, O(log n) espacio (pila)
int BusquedaBinariaRec(int[] arr, int target, int izq, int der)
{
    if (izq > der) return -1;
    int mid = izq + (der - izq) / 2;
    if      (arr[mid] == target) return mid;
    else if (arr[mid] < target)  return BusquedaBinariaRec(arr, target, mid + 1, der);
    else                          return BusquedaBinariaRec(arr, target, izq, mid - 1);
}

// En .NET:
int idx = Array.BinarySearch(arr, target); // devuelve índice o negativo si no existe
// Si el valor es negativo, ~idx da la posición de inserción
```

### Lower Bound y Upper Bound

```csharp
// Lower bound: primer índice donde arr[i] >= target
// Upper bound: primer índice donde arr[i] > target
// Útiles para encontrar rangos de elementos iguales

int LowerBound(int[] arr, int target)
{
    int izq = 0, der = arr.Length;
    while (izq < der)
    {
        int mid = izq + (der - izq) / 2;
        if (arr[mid] < target) izq = mid + 1;
        else                    der = mid;
    }
    return izq; // primer índice donde arr[i] >= target
}

int UpperBound(int[] arr, int target)
{
    int izq = 0, der = arr.Length;
    while (izq < der)
    {
        int mid = izq + (der - izq) / 2;
        if (arr[mid] <= target) izq = mid + 1;
        else                     der = mid;
    }
    return izq; // primer índice donde arr[i] > target
}

// Contar ocurrencias de target en array ordenado
int ContarOcurrencias(int[] arr, int target)
    => UpperBound(arr, target) - LowerBound(arr, target);

// Ejemplo:
// arr = [1, 2, 2, 2, 3, 4], target = 2
// LowerBound = 1, UpperBound = 4 → 4-1 = 3 ocurrencias
```

### Búsqueda binaria en array rotado

```csharp
// Un array ordenado rotado se ve así: [4, 5, 6, 7, 0, 1, 2]
// (era [0, 1, 2, 4, 5, 6, 7], rotado a partir del índice 3)
// La clave: siempre hay una mitad que está ordenada

int BuscarEnRotado(int[] arr, int target)
{
    int izq = 0, der = arr.Length - 1;
    while (izq <= der)
    {
        int mid = izq + (der - izq) / 2;
        if (arr[mid] == target) return mid;

        // ¿La mitad izquierda está ordenada?
        if (arr[izq] <= arr[mid])
        {
            // ¿El target está en la mitad izquierda ordenada?
            if (arr[izq] <= target && target < arr[mid])
                der = mid - 1;
            else
                izq = mid + 1;
        }
        else // La mitad derecha está ordenada
        {
            if (arr[mid] < target && target <= arr[der])
                izq = mid + 1;
            else
                der = mid - 1;
        }
    }
    return -1;
}

// Encontrar el punto de rotación (el mínimo del array rotado)
int EncontrarMinimo(int[] arr)
{
    int izq = 0, der = arr.Length - 1;
    while (izq < der)
    {
        int mid = izq + (der - izq) / 2;
        if (arr[mid] > arr[der]) izq = mid + 1; // mínimo en la derecha
        else                      der = mid;     // mínimo en la izquierda o en mid
    }
    return arr[izq];
}
```

## Búsqueda por interpolación

```csharp
// O(log log n) promedio para distribuciones uniformes, O(n) peor caso
// Funciona como buscar en una guía telefónica: si buscas "García" no empiezas por la mitad

int BusquedaInterpolacion(int[] arr, int target)
{
    int izq = 0, der = arr.Length - 1;
    while (izq <= der && target >= arr[izq] && target <= arr[der])
    {
        if (izq == der)
            return arr[izq] == target ? izq : -1;

        // Estimar posición por interpolación lineal
        int pos = izq + (int)((long)(der - izq) * (target - arr[izq]) / (arr[der] - arr[izq]));

        if      (arr[pos] == target) return pos;
        else if (arr[pos] < target)  izq = pos + 1;
        else                          der = pos - 1;
    }
    return -1;
}

// Comparación con binaria:
// arr uniforme [1..1000], buscar 950:
//   Binaria: empieza en 500, luego 750, 875, 937, 968, 953, 945, 950 → 8 pasos
//   Interpolación: pos = 0 + 999*(950-1)/(1000-1) ≈ 949 → casi directo → 2 pasos
```

## Búsqueda exponencial

```csharp
// Útil cuando no conocemos el tamaño del array o es muy grande
// Primero encuentra el rango donde podría estar el elemento, luego aplica binaria
// O(log n) tiempo

int BusquedaExponencial(int[] arr, int target)
{
    if (arr[0] == target) return 0;

    int i = 1;
    while (i < arr.Length && arr[i] <= target)
        i *= 2; // doblar hasta superar o alcanzar el target

    // Búsqueda binaria en el rango [i/2, min(i, n-1)]
    return BusquedaBinaria(arr[..(Math.Min(i, arr.Length))],
                           target);
}

// También útil para: arrays infinitos (ej. iteradores de BD paginados)
// y como primer paso antes de binaria cuando el array es muy grande y el elemento está al inicio
```

## Técnica: "Búsqueda binaria en la respuesta"

La búsqueda binaria no solo se aplica a arrays. Se puede aplicar a cualquier espacio de búsqueda **monótono**:

```csharp
// Problema: "mínima velocidad para leer k libros en h horas"
// (LeetCode 1011 / 875 — Koko Eating Bananas)
// Si una velocidad funciona, cualquier velocidad mayor también funciona → monótono
int VelocidadMinima(int[] paginas, int horasDisponibles)
{
    int izq = 1, der = paginas.Max();

    while (izq < der)
    {
        int mid = izq + (der - izq) / 2;
        long horasNecesarias = paginas.Sum(p => (p + mid - 1) / mid); // ceil(p/mid)

        if (horasNecesarias <= horasDisponibles)
            der = mid; // esta velocidad funciona, buscar una menor
        else
            izq = mid + 1; // muy lento, necesita más velocidad
    }
    return izq;
}

// Patrón general:
// 1. Definir el espacio de búsqueda [lo, hi]
// 2. Definir una función de factibilidad f(mid): ¿esta respuesta es válida?
// 3. Aplicar búsqueda binaria sobre el espacio
// 4. Encontrar la frontera entre válido/inválido

// Problema: "mínimo número de días para hacer m pedidos con capacidades dadas"
// Problema: "dividir array en k partes con suma máxima mínima"
// → Todos siguen el mismo patrón
```

## KMP — Knuth-Morris-Pratt (búsqueda en strings)

El algoritmo más eficiente para encontrar un patrón dentro de un texto. Evita retroceder en el texto usando una tabla de prefijos.

```csharp
// O(n + m) donde n = longitud del texto, m = longitud del patrón
// El enfoque ingenuo es O(n×m)

// Paso 1: construir la tabla LPS (Longest Proper Prefix which is also Suffix)
// LPS[i] = longitud del prefijo más largo del patrón[0..i] que también es sufijo
int[] CalcularLPS(string patron)
{
    int m = patron.Length;
    var lps = new int[m];
    int longitud = 0; // longitud del prefijo/sufijo previo más largo
    int i = 1;

    while (i < m)
    {
        if (patron[i] == patron[longitud])
        {
            longitud++;
            lps[i] = longitud;
            i++;
        }
        else
        {
            if (longitud != 0)
                longitud = lps[longitud - 1]; // retroceder sin decrementar i
            else
            {
                lps[i] = 0;
                i++;
            }
        }
    }
    return lps;
}

// Paso 2: buscar usando LPS
List<int> BuscarKMP(string texto, string patron)
{
    var posiciones = new List<int>();
    int n = texto.Length, m = patron.Length;
    var lps = CalcularLPS(patron);

    int i = 0, j = 0; // i = índice en texto, j = índice en patrón
    while (i < n)
    {
        if (texto[i] == patron[j])
        {
            i++; j++;
        }

        if (j == m) // encontramos una ocurrencia
        {
            posiciones.Add(i - j);
            j = lps[j - 1]; // retroceder en el patrón usando LPS (no en el texto)
        }
        else if (i < n && texto[i] != patron[j])
        {
            if (j != 0) j = lps[j - 1]; // saltar en el patrón
            else        i++;              // avanzar en el texto
        }
    }
    return posiciones;
}

// Ejemplo:
// texto  = "ABABDABACDABABCABAB"
// patrón = "ABABCABAB"
// LPS    = [0, 0, 1, 2, 0, 1, 2, 3, 4]
// Resultado: posición 10 (0-based)
```

### Visualizando el LPS

```
Patrón: "AAACAAAA"
         A  A  A  C  A  A  A  A
         0  1  2  3  4  5  6  7

LPS[0] = 0  (sin prefijo propio)
LPS[1] = 1  "A" es prefijo y sufijo de "AA"
LPS[2] = 2  "AA" es prefijo y sufijo de "AAA"
LPS[3] = 0  "AAAC" no tiene prefijo=sufijo
LPS[4] = 1  "A" es prefijo y sufijo de "AAACA"
LPS[5] = 2  "AA" es prefijo y sufijo de "AAACAA"
LPS[6] = 3  "AAA" es prefijo y sufijo de "AAACAAA"
LPS[7] = 3  "AAA" es prefijo y sufijo de "AAACAAAA" (no "AAAA" porque no es sufijo propio)
```

## Cuándo usar cada algoritmo

| Situación | Algoritmo |
|---|---|
| Array NO ordenado | Búsqueda lineal O(n) |
| Array ordenado | Búsqueda binaria O(log n) |
| Array ordenado con distribución uniforme | Interpolación O(log log n) |
| Array rotado | Binaria modificada O(log n) |
| Buscar en string | KMP O(n+m) |
| Espacio de respuesta monótono | Binaria en la respuesta |
| Tamaño desconocido o muy grande | Exponencial + binaria |

## Búsqueda en .NET

```csharp
// Array — O(log n)
int idx = Array.BinarySearch(arr, valor);

// List — O(log n) (solo si está ordenada)
int idx2 = lista.BinarySearch(valor);

// SortedSet/SortedDictionary — O(log n), siempre ordenado
var set = new SortedSet<int> { 3, 1, 4, 1, 5, 9 }; // { 1, 3, 4, 5, 9 }
set.Contains(4);    // O(log n)
set.Min;            // O(log n) = 1
set.GetViewBetween(3, 7); // O(log n + k) → { 3, 4, 5 }

// String — usa Boyer-Moore-Horspool en la BCL
"hello world".IndexOf("world"); // O(n×m) en teoría, O(n/m) en práctica con BMH
```
