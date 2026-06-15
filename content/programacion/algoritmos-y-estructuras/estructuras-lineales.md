---
title: "Estructuras de Datos Lineales"
description: "Arrays, listas enlazadas, stacks, queues y deques: implementación, complejidad y cuándo usar cada una."
topic: "Algoritmos"
tags: ["array", "linked-list", "stack", "queue", "deque", "estructuras-datos"]
date: 2026-06-12
order: 2
---

## Array: la estructura base

Un array almacena elementos en posiciones **contiguas** de memoria. El acceso por índice es O(1) porque la dirección de cualquier elemento se calcula directamente: `base + índice × tamaño_elemento`.

```csharp
// Array estático en C#
int[] arr = new int[5];         // [0, 0, 0, 0, 0]
arr[0] = 10;
arr[4] = 50;
int x = arr[2];                 // O(1) — directo a la dirección de memoria

// Array dinámico: List<T> (internamente es un array que se redimensiona)
var lista = new List<int>();
lista.Add(1);                   // O(1) amortizado
lista.Insert(0, 99);            // O(n) — desplaza todos los elementos
lista.RemoveAt(0);              // O(n) — desplaza todos los elementos
lista[2] = 42;                  // O(1) — acceso por índice
```

### Cuándo usar un array

- Acceso aleatorio frecuente (índice conocido)
- Tamaño conocido de antemano
- Iteración secuencial (locality of reference → cache-friendly)
- Operaciones al final (append): O(1) amortizado con List\<T\>

### Cuándo NO usar un array

- Inserciones/eliminaciones frecuentes en el medio: O(n) cada una
- Tamaño impredecible con cambios frecuentes

## Lista enlazada simple (Singly Linked List)

Cada nodo contiene un valor y un puntero al siguiente nodo. Los nodos están dispersos en memoria (no contiguos).

```csharp
public class Nodo<T>
{
    public T Valor;
    public Nodo<T>? Siguiente;
    public Nodo(T valor) => Valor = valor;
}

public class ListaEnlazada<T>
{
    private Nodo<T>? _cabeza;
    private Nodo<T>? _cola;
    public int Cuenta { get; private set; }

    // O(1) — insertar al frente
    public void InsertarAlFrente(T valor)
    {
        var nodo = new Nodo<T>(valor) { Siguiente = _cabeza };
        _cabeza = nodo;
        _cola ??= nodo;
        Cuenta++;
    }

    // O(1) — insertar al final (con referencia a la cola)
    public void InsertarAlFinal(T valor)
    {
        var nodo = new Nodo<T>(valor);
        if (_cola is null) { _cabeza = _cola = nodo; }
        else { _cola.Siguiente = nodo; _cola = nodo; }
        Cuenta++;
    }

    // O(1) — eliminar del frente
    public T EliminarDelFrente()
    {
        if (_cabeza is null) throw new InvalidOperationException("Lista vacía");
        var valor = _cabeza.Valor;
        _cabeza = _cabeza.Siguiente;
        if (_cabeza is null) _cola = null;
        Cuenta--;
        return valor;
    }

    // O(n) — buscar por valor
    public Nodo<T>? Buscar(T valor)
    {
        var actual = _cabeza;
        while (actual is not null)
        {
            if (EqualityComparer<T>.Default.Equals(actual.Valor, valor))
                return actual;
            actual = actual.Siguiente;
        }
        return null;
    }

    // O(n) — eliminar por valor
    public bool Eliminar(T valor)
    {
        if (_cabeza is null) return false;

        if (EqualityComparer<T>.Default.Equals(_cabeza.Valor, valor))
        {
            EliminarDelFrente();
            return true;
        }

        var actual = _cabeza;
        while (actual.Siguiente is not null)
        {
            if (EqualityComparer<T>.Default.Equals(actual.Siguiente.Valor, valor))
            {
                if (actual.Siguiente == _cola) _cola = actual;
                actual.Siguiente = actual.Siguiente.Siguiente;
                Cuenta--;
                return true;
            }
            actual = actual.Siguiente;
        }
        return false;
    }

    // O(n) — invertir in-place (algoritmo clásico de entrevista)
    public void Invertir()
    {
        Nodo<T>? prev = null;
        var actual = _cabeza;
        _cola = _cabeza;
        while (actual is not null)
        {
            var siguiente = actual.Siguiente;
            actual.Siguiente = prev;
            prev    = actual;
            actual  = siguiente;
        }
        _cabeza = prev;
    }

    // Detectar ciclo — algoritmo de Floyd (tortoise and hare)
    public bool TieneCiclo()
    {
        var lento  = _cabeza;
        var rapido = _cabeza;
        while (rapido?.Siguiente is not null)
        {
            lento  = lento!.Siguiente;
            rapido = rapido.Siguiente.Siguiente;
            if (lento == rapido) return true;
        }
        return false;
    }
}
```

### Lista enlazada doble (Doubly Linked List)

Cada nodo apunta también al anterior. Permite eliminación O(1) dado el nodo (sin buscar el anterior) y recorrido en ambas direcciones.

```csharp
public class NodoDoble<T>
{
    public T Valor;
    public NodoDoble<T>? Anterior;
    public NodoDoble<T>? Siguiente;
    public NodoDoble(T v) => Valor = v;
}

// .NET tiene LinkedList<T> que es una lista enlazada doble
var ll = new LinkedList<int>();
var nodo3 = ll.AddLast(3);
var nodo1 = ll.AddFirst(1);
var nodo2 = ll.AddAfter(nodo1, 2);

// O(1) eliminar dado el nodo — ventaja sobre la simple
ll.Remove(nodo2);

// Recorrer hacia atrás
for (var n = ll.Last; n is not null; n = n.Previous)
    Console.Write(n.Value + " ");
```

### Comparación Array vs Lista enlazada

| Operación | Array | Lista enlazada |
|---|---|---|
| Acceso por índice | O(1) ✅ | O(n) ❌ |
| Insertar al principio | O(n) ❌ | O(1) ✅ |
| Insertar al final | O(1)* ✅ | O(1)† ✅ |
| Insertar en medio | O(n) ❌ | O(1)† / O(n)‡ |
| Eliminar por valor | O(n) | O(n) |
| Eliminar dado nodo | — | O(1)† |
| Uso de memoria | Compacto ✅ | Extra por punteros ❌ |
| Cache locality | Excelente ✅ | Pobre ❌ |

*amortizado †dado el nodo ‡hay que buscar la posición

**En la práctica**: `List<T>` (array dinámico) supera a `LinkedList<T>` en casi todos los casos reales por la localidad de caché. Usa `LinkedList<T>` cuando necesitas inserción/eliminación O(1) frecuente en posiciones arbitrarias con nodos ya conocidos.

## Stack (Pila)

LIFO — Last In, First Out. Solo acceso por la cima.

```csharp
public class Stack<T>
{
    private readonly List<T> _datos = [];

    public void Push(T item) => _datos.Add(item);          // O(1) amortizado
    public T Pop()                                          // O(1)
    {
        if (_datos.Count == 0) throw new InvalidOperationException("Stack vacío");
        var item = _datos[^1];
        _datos.RemoveAt(_datos.Count - 1);
        return item;
    }
    public T Peek() => _datos.Count > 0                    // O(1)
        ? _datos[^1]
        : throw new InvalidOperationException("Stack vacío");
    public bool IsEmpty => _datos.Count == 0;
    public int Count    => _datos.Count;
}
```

### Aplicaciones del Stack

```csharp
// 1. Verificar paréntesis balanceados
bool ParentesisBalanceados(string s)
{
    var stack = new Stack<char>();
    var pares = new Dictionary<char, char> { [')'] = '(', [']'] = '[', ['}'] = '{' };

    foreach (char c in s)
    {
        if ("([{".Contains(c))
            stack.Push(c);
        else if (pares.TryGetValue(c, out var apertura))
        {
            if (stack.Count == 0 || stack.Pop() != apertura) return false;
        }
    }
    return stack.Count == 0;
}

// 2. Evaluar expresión en notación postfija (RPN)
// "3 4 + 5 *" = (3+4)*5 = 35
int EvaluarPostfija(string[] tokens)
{
    var stack = new Stack<int>();
    foreach (var token in tokens)
    {
        if (int.TryParse(token, out int n)) { stack.Push(n); continue; }
        int b = stack.Pop(), a = stack.Pop();
        stack.Push(token switch
        {
            "+" => a + b, "-" => a - b,
            "*" => a * b, "/" => a / b,
            _   => throw new ArgumentException($"Operador inválido: {token}")
        });
    }
    return stack.Pop();
}

// 3. Implementar Undo/Redo (ya visto en el patrón Command)
// 4. Recorrido DFS de un grafo iterativo (en lugar de recursión)
// 5. Conversión de recursión a iteración
```

## Queue (Cola)

FIFO — First In, First Out. Inserta al final, extrae del principio.

```csharp
public class Queue<T>
{
    // Implementación eficiente con LinkedList<T>: O(1) en ambos extremos
    private readonly LinkedList<T> _datos = new();

    public void Enqueue(T item) => _datos.AddLast(item);   // O(1)
    public T Dequeue()                                       // O(1)
    {
        if (_datos.Count == 0) throw new InvalidOperationException("Cola vacía");
        var valor = _datos.First!.Value;
        _datos.RemoveFirst();
        return valor;
    }
    public T Peek()     => _datos.First?.Value ?? throw new InvalidOperationException();
    public bool IsEmpty => _datos.Count == 0;
    public int Count    => _datos.Count;
}

// .NET tiene Queue<T> en la BCL — usa un array circular internamente (más eficiente)
var queue = new Queue<string>();
queue.Enqueue("primero");
queue.Enqueue("segundo");
queue.Dequeue(); // "primero"
queue.TryDequeue(out var siguiente); // sin lanzar excepción
```

### Cola circular con array (implementación eficiente)

```csharp
public class ColaCircular<T>
{
    private readonly T[] _buffer;
    private int _cabeza, _cola, _cuenta;

    public ColaCircular(int capacidad) => _buffer = new T[capacidad];

    public bool EstaLlena  => _cuenta == _buffer.Length;
    public bool EstaVacia  => _cuenta == 0;

    public void Enqueue(T item)
    {
        if (EstaLlena) throw new InvalidOperationException("Cola llena");
        _buffer[_cola] = item;
        _cola = (_cola + 1) % _buffer.Length; // aritmética modular
        _cuenta++;
    }

    public T Dequeue()
    {
        if (EstaVacia) throw new InvalidOperationException("Cola vacía");
        var item = _buffer[_cabeza];
        _cabeza = (_cabeza + 1) % _buffer.Length;
        _cuenta--;
        return item;
    }
}
```

### Aplicaciones de la Queue

- BFS (Breadth-First Search) en grafos
- Sistemas de procesamiento por orden de llegada (work queues)
- Buffer entre productor y consumidor
- Scheduling de procesos en SO

## Priority Queue (Cola de prioridad)

Siempre extrae el elemento de **mayor** (o menor) prioridad. Implementada con un heap.

```csharp
// .NET 6+ tiene PriorityQueue<TElement, TPriority>
var pq = new PriorityQueue<string, int>();
pq.Enqueue("bajo", 10);
pq.Enqueue("urgente", 1);    // menor número = mayor prioridad
pq.Enqueue("medio", 5);

while (pq.Count > 0)
    Console.WriteLine(pq.Dequeue()); // urgente, medio, bajo

// Implementación manual con MinHeap (ver artículo de Árboles)
```

## Deque (Double-Ended Queue)

Inserción y extracción en ambos extremos. Combina Stack y Queue.

```csharp
// .NET no tiene Deque en la BCL; usa LinkedList<T> o implementa con array circular doble

public class Deque<T>
{
    private readonly LinkedList<T> _datos = new();

    public void PushFront(T item) => _datos.AddFirst(item);   // O(1)
    public void PushBack(T item)  => _datos.AddLast(item);    // O(1)
    public T PopFront()  { var v = _datos.First!.Value; _datos.RemoveFirst(); return v; }
    public T PopBack()   { var v = _datos.Last!.Value;  _datos.RemoveLast();  return v; }
    public T PeekFront() => _datos.First!.Value;
    public T PeekBack()  => _datos.Last!.Value;
    public bool IsEmpty  => _datos.Count == 0;
}

// Aplicación clásica: sliding window maximum
// ¿Cuál es el máximo en cada ventana de k elementos?
int[] SlidingWindowMax(int[] arr, int k)
{
    var resultado = new int[arr.Length - k + 1];
    var deque     = new Deque<int>(); // almacena índices

    for (int i = 0; i < arr.Length; i++)
    {
        // Eliminar índices fuera de la ventana
        while (!deque.IsEmpty && deque.PeekFront() < i - k + 1)
            deque.PopFront();

        // Eliminar índices de elementos menores que arr[i]
        while (!deque.IsEmpty && arr[deque.PeekBack()] < arr[i])
            deque.PopBack();

        deque.PushBack(i);

        if (i >= k - 1)
            resultado[i - k + 1] = arr[deque.PeekFront()];
    }
    return resultado;
}
// Complejidad: O(n) — cada elemento entra y sale del deque a lo sumo una vez
```

## Elección de estructura: árbol de decisión

```
¿Necesito acceso por índice (posición)?
  ✅ → Array / List<T>

¿Inserto/elimino frecuentemente en el principio o en posiciones arbitrarias?
  ✅ → LinkedList<T>

¿Necesito LIFO (último en entrar, primero en salir)?
  ✅ → Stack<T>

¿Necesito FIFO (primero en entrar, primero en salir)?
  ✅ → Queue<T>

¿Necesito el elemento con mayor/menor prioridad?
  ✅ → PriorityQueue<T, TPriority>

¿Necesito insertar/extraer por ambos extremos?
  ✅ → Deque<T> / LinkedList<T>
```
