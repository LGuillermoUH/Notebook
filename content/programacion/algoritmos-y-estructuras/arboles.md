---
title: "Árboles"
description: "Binary Search Tree, AVL, Heap y Trie: estructura, operaciones, balanceo y recorridos con análisis de complejidad."
topic: "Algoritmos"
tags: ["arbol", "bst", "avl", "heap", "trie", "recorridos", "balanceo"]
date: 2026-06-12
order: 3
---

## Conceptos fundamentales

Un **árbol** es una estructura jerárquica no lineal. Cada nodo tiene un padre (excepto la raíz) y cero o más hijos.

```
Terminología:
                 [10]          ← raíz (root)
                /    \
             [5]      [15]     ← nodos internos
            /   \    /    \
          [3]  [7] [12]  [20]  ← hojas (leaves)

Altura del árbol: 2 (número de aristas desde raíz hasta la hoja más lejana)
Profundidad de [7]: 1 (distancia desde la raíz)
Grado de [5]: 2 (número de hijos)
Árbol binario: cada nodo tiene a lo sumo 2 hijos
```

## Binary Search Tree (BST)

**Invariante BST**: para cualquier nodo N, todos los valores en el subárbol izquierdo son menores que N, y todos los del derecho son mayores.

```csharp
public class NodoBST<T> where T : IComparable<T>
{
    public T Valor;
    public NodoBST<T>? Izquierdo, Derecho;
    public NodoBST(T v) => Valor = v;
}

public class BST<T> where T : IComparable<T>
{
    private NodoBST<T>? _raiz;

    // O(log n) promedio, O(n) peor caso (árbol degenerado)
    public void Insertar(T valor) => _raiz = InsertarRec(_raiz, valor);

    private NodoBST<T> InsertarRec(NodoBST<T>? nodo, T valor)
    {
        if (nodo is null) return new NodoBST<T>(valor);
        int cmp = valor.CompareTo(nodo.Valor);
        if      (cmp < 0) nodo.Izquierdo = InsertarRec(nodo.Izquierdo, valor);
        else if (cmp > 0) nodo.Derecho   = InsertarRec(nodo.Derecho,   valor);
        // Si cmp == 0: duplicado, ignorar (o según la política del BST)
        return nodo;
    }

    // O(log n) promedio
    public bool Contiene(T valor) => ContienesRec(_raiz, valor);

    private bool ContienesRec(NodoBST<T>? nodo, T valor)
    {
        if (nodo is null) return false;
        int cmp = valor.CompareTo(nodo.Valor);
        return cmp == 0 || ContienesRec(cmp < 0 ? nodo.Izquierdo : nodo.Derecho, valor);
    }

    // O(log n) — el mínimo siempre está en el extremo izquierdo
    public T Minimo()
    {
        if (_raiz is null) throw new InvalidOperationException("BST vacío");
        var n = _raiz;
        while (n.Izquierdo is not null) n = n.Izquierdo;
        return n.Valor;
    }

    // Eliminar — el caso más complejo en BST
    public void Eliminar(T valor) => _raiz = EliminarRec(_raiz, valor);

    private NodoBST<T>? EliminarRec(NodoBST<T>? nodo, T valor)
    {
        if (nodo is null) return null;
        int cmp = valor.CompareTo(nodo.Valor);

        if (cmp < 0) { nodo.Izquierdo = EliminarRec(nodo.Izquierdo, valor); return nodo; }
        if (cmp > 0) { nodo.Derecho   = EliminarRec(nodo.Derecho,   valor); return nodo; }

        // Encontramos el nodo a eliminar
        if (nodo.Izquierdo is null) return nodo.Derecho;  // caso 1: sin hijo izq
        if (nodo.Derecho   is null) return nodo.Izquierdo; // caso 2: sin hijo der

        // Caso 3: dos hijos — reemplazar con el sucesor in-order (mínimo del subárbol derecho)
        var sucesor = nodo.Derecho;
        while (sucesor.Izquierdo is not null) sucesor = sucesor.Izquierdo;
        nodo.Valor  = sucesor.Valor;
        nodo.Derecho = EliminarRec(nodo.Derecho, sucesor.Valor);
        return nodo;
    }
}
```

### Recorridos de árbol

```csharp
// In-order (izq → raíz → der): devuelve elementos ORDENADOS en un BST
void InOrder(NodoBST<T>? nodo, Action<T> visitar)
{
    if (nodo is null) return;
    InOrder(nodo.Izquierdo, visitar);
    visitar(nodo.Valor);
    InOrder(nodo.Derecho, visitar);
}

// Pre-order (raíz → izq → der): útil para copiar el árbol
void PreOrder(NodoBST<T>? nodo, Action<T> visitar)
{
    if (nodo is null) return;
    visitar(nodo.Valor);
    PreOrder(nodo.Izquierdo, visitar);
    PreOrder(nodo.Derecho, visitar);
}

// Post-order (izq → der → raíz): útil para eliminar el árbol
void PostOrder(NodoBST<T>? nodo, Action<T> visitar)
{
    if (nodo is null) return;
    PostOrder(nodo.Izquierdo, visitar);
    PostOrder(nodo.Derecho, visitar);
    visitar(nodo.Valor);
}

// Level-order / BFS: nivel por nivel
void LevelOrder(NodoBST<T>? raiz, Action<T> visitar)
{
    if (raiz is null) return;
    var queue = new Queue<NodoBST<T>>();
    queue.Enqueue(raiz);
    while (queue.Count > 0)
    {
        var nodo = queue.Dequeue();
        visitar(nodo.Valor);
        if (nodo.Izquierdo is not null) queue.Enqueue(nodo.Izquierdo);
        if (nodo.Derecho   is not null) queue.Enqueue(nodo.Derecho);
    }
}
```

### El problema del BST degenerado

Si insertas valores ordenados (1, 2, 3, 4, 5...) el BST se convierte en una lista enlazada:

```
1
 \
  2
   \
    3       ← altura n, búsqueda O(n), no O(log n)
     \
      4
```

La solución: árboles auto-balanceados.

## AVL Tree

El AVL garantiza que la diferencia de altura entre el subárbol izquierdo y derecho (factor de balance) de cualquier nodo sea como máximo 1. Las operaciones siguen siendo O(log n) en todos los casos.

```csharp
public class NodoAVL<T> where T : IComparable<T>
{
    public T Valor;
    public NodoAVL<T>? Izquierdo, Derecho;
    public int Altura = 1;
    public NodoAVL(T v) => Valor = v;
}

public class AVLTree<T> where T : IComparable<T>
{
    private NodoAVL<T>? _raiz;

    private int Altura(NodoAVL<T>? n)  => n?.Altura ?? 0;
    private int Balance(NodoAVL<T>? n) => n is null ? 0 : Altura(n.Izquierdo) - Altura(n.Derecho);

    private void ActualizarAltura(NodoAVL<T> n)
        => n.Altura = 1 + Math.Max(Altura(n.Izquierdo), Altura(n.Derecho));

    // Rotación simple a la derecha
    private NodoAVL<T> RotarDerecha(NodoAVL<T> y)
    {
        var x  = y.Izquierdo!;
        var T2 = x.Derecho;
        x.Derecho   = y;
        y.Izquierdo = T2;
        ActualizarAltura(y);
        ActualizarAltura(x);
        return x;
    }

    // Rotación simple a la izquierda
    private NodoAVL<T> RotarIzquierda(NodoAVL<T> x)
    {
        var y  = x.Derecho!;
        var T2 = y.Izquierdo;
        y.Izquierdo = x;
        x.Derecho   = T2;
        ActualizarAltura(x);
        ActualizarAltura(y);
        return y;
    }

    public void Insertar(T valor) => _raiz = InsertarRec(_raiz, valor);

    private NodoAVL<T> InsertarRec(NodoAVL<T>? nodo, T valor)
    {
        // BST normal
        if (nodo is null) return new NodoAVL<T>(valor);
        int cmp = valor.CompareTo(nodo.Valor);
        if      (cmp < 0) nodo.Izquierdo = InsertarRec(nodo.Izquierdo, valor);
        else if (cmp > 0) nodo.Derecho   = InsertarRec(nodo.Derecho,   valor);
        else return nodo; // duplicado

        // Actualizar altura
        ActualizarAltura(nodo);

        // Verificar y corregir balance
        int balance = Balance(nodo);

        // Caso Left-Left: rotar a la derecha
        if (balance > 1 && valor.CompareTo(nodo.Izquierdo!.Valor) < 0)
            return RotarDerecha(nodo);

        // Caso Right-Right: rotar a la izquierda
        if (balance < -1 && valor.CompareTo(nodo.Derecho!.Valor) > 0)
            return RotarIzquierda(nodo);

        // Caso Left-Right: rotar izquierda primero, luego derecha
        if (balance > 1 && valor.CompareTo(nodo.Izquierdo!.Valor) > 0)
        {
            nodo.Izquierdo = RotarIzquierda(nodo.Izquierdo);
            return RotarDerecha(nodo);
        }

        // Caso Right-Left: rotar derecha primero, luego izquierda
        if (balance < -1 && valor.CompareTo(nodo.Derecho!.Valor) < 0)
        {
            nodo.Derecho = RotarDerecha(nodo.Derecho);
            return RotarIzquierda(nodo);
        }

        return nodo;
    }
}
```

**En .NET**: `SortedSet<T>` y `SortedDictionary<TK,TV>` usan un árbol rojo-negro (variante del AVL) internamente — O(log n) garantizado en búsqueda, inserción y eliminación.

## Heap (Montículo)

Un heap es un árbol binario casi completo donde el padre siempre es mayor (max-heap) o menor (min-heap) que sus hijos. Se implementa eficientemente como array.

```
Max-Heap:
         [90]
        /    \
     [75]    [80]
    /    \  /   \
  [55] [60][70] [65]

Array: [90, 75, 80, 55, 60, 70, 65]
Índice:  0   1   2   3   4   5   6

Para el nodo en índice i:
  Padre:     (i - 1) / 2
  Hijo izq:  2i + 1
  Hijo der:  2i + 2
```

```csharp
public class MaxHeap
{
    private readonly List<int> _datos = [];

    public int Count => _datos.Count;
    public int Max   => _datos.Count > 0 ? _datos[0] : throw new InvalidOperationException();

    // O(log n)
    public void Insertar(int valor)
    {
        _datos.Add(valor);
        SubirBurbuja(_datos.Count - 1);
    }

    // O(log n)
    public int ExtraerMax()
    {
        if (_datos.Count == 0) throw new InvalidOperationException("Heap vacío");
        int max = _datos[0];
        int ultimo = _datos[^1];
        _datos.RemoveAt(_datos.Count - 1);
        if (_datos.Count > 0)
        {
            _datos[0] = ultimo;
            BajarBurbuja(0);
        }
        return max;
    }

    // Subir el elemento hasta su posición correcta
    private void SubirBurbuja(int i)
    {
        while (i > 0)
        {
            int padre = (i - 1) / 2;
            if (_datos[i] <= _datos[padre]) break;
            (_datos[i], _datos[padre]) = (_datos[padre], _datos[i]);
            i = padre;
        }
    }

    // Bajar el elemento hasta su posición correcta
    private void BajarBurbuja(int i)
    {
        int n = _datos.Count;
        while (true)
        {
            int mayor = i;
            int izq = 2 * i + 1, der = 2 * i + 2;

            if (izq < n && _datos[izq] > _datos[mayor]) mayor = izq;
            if (der < n && _datos[der] > _datos[mayor]) mayor = der;

            if (mayor == i) break;
            (_datos[i], _datos[mayor]) = (_datos[mayor], _datos[i]);
            i = mayor;
        }
    }

    // Heapify: construir heap desde un array en O(n)
    public static MaxHeap Desde(int[] arr)
    {
        var heap = new MaxHeap();
        heap._datos.AddRange(arr);
        // Heapify: empezar desde el último nodo interno y bajar cada uno
        for (int i = arr.Length / 2 - 1; i >= 0; i--)
            heap.BajarBurbuja(i);
        return heap;
    }
}
```

### Aplicaciones del Heap

```csharp
// 1. Heap Sort — O(n log n), in-place, no estable
void HeapSort(int[] arr)
{
    int n = arr.Length;
    // Construir max-heap
    for (int i = n / 2 - 1; i >= 0; i--)
        BajarHeap(arr, n, i);
    // Extraer máximos y colocarlos al final
    for (int i = n - 1; i > 0; i--)
    {
        (arr[0], arr[i]) = (arr[i], arr[0]);
        BajarHeap(arr, i, 0);
    }
}

// 2. K elementos más grandes — O(n log k)
List<int> KMayores(int[] arr, int k)
{
    var minHeap = new PriorityQueue<int, int>(); // min heap con tamaño k
    foreach (var n in arr)
    {
        minHeap.Enqueue(n, n);
        if (minHeap.Count > k) minHeap.Dequeue();
    }
    return minHeap.UnorderedItems.Select(x => x.Element).ToList();
}

// 3. Merge de K listas ordenadas — O(n log k)
List<int> MergeKListas(List<List<int>> listas)
{
    var resultado = new List<int>();
    // (valor, índice de lista, índice de elemento)
    var pq = new PriorityQueue<(int val, int lista, int elem), int>();

    for (int i = 0; i < listas.Count; i++)
        if (listas[i].Count > 0)
            pq.Enqueue((listas[i][0], i, 0), listas[i][0]);

    while (pq.Count > 0)
    {
        var (val, li, ei) = pq.Dequeue();
        resultado.Add(val);
        if (ei + 1 < listas[li].Count)
            pq.Enqueue((listas[li][ei + 1], li, ei + 1), listas[li][ei + 1]);
    }
    return resultado;
}
```

## Trie (Árbol de Prefijos)

Un Trie almacena strings de forma que los prefijos comunes comparten nodos. Búsqueda, inserción y eliminación son O(L) donde L es la longitud del string.

```csharp
public class Trie
{
    private class NodoTrie
    {
        public Dictionary<char, NodoTrie> Hijos = [];
        public bool EsFinDePalabra;
        public int ContadorPasos; // cuántas palabras pasan por aquí (para autocompletado)
    }

    private readonly NodoTrie _raiz = new();

    // O(L) donde L = longitud de la palabra
    public void Insertar(string palabra)
    {
        var actual = _raiz;
        foreach (char c in palabra)
        {
            if (!actual.Hijos.TryGetValue(c, out var hijo))
                actual.Hijos[c] = hijo = new NodoTrie();
            actual = hijo;
            actual.ContadorPasos++;
        }
        actual.EsFinDePalabra = true;
    }

    // O(L)
    public bool Contiene(string palabra)
    {
        var actual = _raiz;
        foreach (char c in palabra)
        {
            if (!actual.Hijos.TryGetValue(c, out actual!)) return false;
        }
        return actual.EsFinDePalabra;
    }

    // O(L)
    public bool EmpiezaCon(string prefijo)
    {
        var actual = _raiz;
        foreach (char c in prefijo)
        {
            if (!actual.Hijos.TryGetValue(c, out actual!)) return false;
        }
        return true;
    }

    // O(L + K) donde K = número de sugerencias
    public List<string> Autocompletar(string prefijo, int maxSugerencias = 10)
    {
        var actual = _raiz;
        foreach (char c in prefijo)
        {
            if (!actual.Hijos.TryGetValue(c, out actual!)) return [];
        }

        var sugerencias = new List<string>();
        BuscarPalabras(actual, new StringBuilder(prefijo), sugerencias, maxSugerencias);
        return sugerencias;
    }

    private void BuscarPalabras(NodoTrie nodo, StringBuilder sb, List<string> resultado, int max)
    {
        if (resultado.Count >= max) return;
        if (nodo.EsFinDePalabra) resultado.Add(sb.ToString());

        foreach (var (c, hijo) in nodo.Hijos.OrderBy(kv => kv.Key))
        {
            sb.Append(c);
            BuscarPalabras(hijo, sb, resultado, max);
            sb.Length--;
        }
    }

    // O(L)
    public void Eliminar(string palabra)
    {
        EliminarRec(_raiz, palabra, 0);
    }

    private bool EliminarRec(NodoTrie nodo, string palabra, int i)
    {
        if (i == palabra.Length)
        {
            if (!nodo.EsFinDePalabra) return false;
            nodo.EsFinDePalabra = false;
            return nodo.Hijos.Count == 0;
        }
        if (!nodo.Hijos.TryGetValue(palabra[i], out var hijo)) return false;

        bool debeEliminarHijo = EliminarRec(hijo, palabra, i + 1);
        if (debeEliminarHijo)
        {
            nodo.Hijos.Remove(palabra[i]);
            return !nodo.EsFinDePalabra && nodo.Hijos.Count == 0;
        }
        return false;
    }
}

// Ejemplo de uso
var trie = new Trie();
trie.Insertar("programar");
trie.Insertar("programa");
trie.Insertar("programacion");
trie.Insertar("problema");

Console.WriteLine(trie.Contiene("programa"));      // true
Console.WriteLine(trie.EmpiezaCon("pro"));         // true
var sugerencias = trie.Autocompletar("progra");     // ["programa", "programacion", "programar"]
```

### Cuándo usar un Trie

- Autocompletado / typeahead
- Verificación ortográfica
- Búsqueda de palabras con prefijo común
- Routing de URLs (los routers HTTP modernos usan tries o variantes)
- Diccionarios de compresión (LZW)

## Comparación de árboles

| | BST | AVL | Red-Black | Heap | Trie |
|---|---|---|---|---|---|
| Búsqueda | O(log n)* | O(log n) | O(log n) | O(n) | O(L) |
| Inserción | O(log n)* | O(log n) | O(log n) | O(log n) | O(L) |
| Eliminación | O(log n)* | O(log n) | O(log n) | O(log n) | O(L) |
| Min/Max | O(log n)* | O(log n) | O(log n) | **O(1)** | — |
| Ordenado | ✅ | ✅ | ✅ | ❌ | ✅ |
| Balanceado | ❌ | ✅ | ✅ | ✅ | N/A |

*promedio; O(n) en peor caso para BST sin balanceo
