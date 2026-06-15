---
title: "Generics y colecciones"
description: "Tipos genéricos, constraints, List, Dictionary, HashSet, Span y cuándo usar cada colección."
topic: ".NET"
tags: ["csharp", "generics", "colecciones", "list", "dictionary", "span", "performance"]
date: 2026-06-12
order: 6
---

## Tipos genéricos

Los genéricos permiten escribir código que funciona con cualquier tipo sin sacrificar type safety ni rendimiento. El compilador genera una versión especializada del código para cada tipo concreto (monomorphization), sin boxing para value types.

```csharp
// Sin genéricos — necesitas ArrayList o castear desde object
ArrayList lista = new ArrayList();
lista.Add(42);
lista.Add("oops");   // se puede agregar cualquier cosa
int n = (int)lista[0]; // cast explícito, puede fallar en runtime

// Con genéricos — type-safe y sin boxing
List<int> numeros = new List<int>();
numeros.Add(42);
// numeros.Add("oops"); // ← error de compilación
int m = numeros[0];     // sin cast
```

### Definir tipos genéricos propios

```csharp
// Clase genérica con un parámetro
public class Resultado<T>
{
    public bool Exito { get; }
    public T? Valor   { get; }
    public string? Error { get; }

    private Resultado(bool exito, T? valor, string? error)
    {
        Exito = exito; Valor = valor; Error = error;
    }

    public static Resultado<T> Ok(T valor)       => new(true, valor, null);
    public static Resultado<T> Fallo(string err) => new(false, default, err);

    public Resultado<TNew> Map<TNew>(Func<T, TNew> f) =>
        Exito ? Resultado<TNew>.Ok(f(Valor!)) : Resultado<TNew>.Fallo(Error!);
}

// Uso
Resultado<Usuario> resultado = await AutenticarAsync(email, password);
if (resultado.Exito)
    Console.WriteLine($"Bienvenido, {resultado.Valor!.Nombre}");
else
    Console.WriteLine($"Error: {resultado.Error}");
```

### Constraints (restricciones de tipo)

Los constraints limitan qué tipos pueden usarse como argumento genérico. Esto permite acceder a miembros específicos del tipo.

```csharp
// where T : class — T debe ser un reference type
public T? ObtenerONull<T>(int id) where T : class
    => _cache.TryGetValue(id, out var val) ? (T)val : null;

// where T : struct — T debe ser un value type (elimina posibilidad de null)
public T SumarStruct<T>(T a, T b) where T : struct, IAdditionOperators<T, T, T>
    => a + b;

// where T : new() — T debe tener constructor sin parámetros
public T Crear<T>() where T : new() => new T();

// where T : IComparable<T> — T debe implementar comparación
public T Maximo<T>(T a, T b) where T : IComparable<T>
    => a.CompareTo(b) >= 0 ? a : b;

// Combinación de constraints
public void Guardar<T>(T entidad)
    where T : class, IAuditable, new()
{
    entidad.FechaModificacion = DateTime.UtcNow;
    _db.Set<T>().Add(entidad);
}

// where T : unmanaged — para código unsafe y Span
public unsafe void Escribir<T>(T* puntero, T valor) where T : unmanaged
    => *puntero = valor;
```

## Colecciones de la BCL

### List\<T\> — la lista dinámica

```csharp
var lista = new List<int>(capacity: 100);  // capacity evita resizes
lista.Add(1);
lista.AddRange([2, 3, 4, 5]);
lista.Insert(0, 0);           // inserta en posición (O(n))
lista.Remove(3);              // elimina primera ocurrencia
lista.RemoveAt(0);            // elimina por índice (O(n))
lista.Contains(5);            // búsqueda lineal O(n)
lista.Sort();                 // O(n log n), in-place
lista.BinarySearch(5);        // O(log n), requiere lista ordenada

// Colección expression (C# 12) — evita new List<int>
List<int> nums = [1, 2, 3, 4, 5];
int[] arr      = [1, 2, 3];
Span<int> span = [1, 2, 3];
```

**Complejidad**: Acceso por índice O(1), insertar/eliminar en medio O(n), agregar al final O(1) amortizado.

### Dictionary\<TKey, TValue\>

```csharp
var inventario = new Dictionary<string, int>
{
    ["Teclado"]  = 50,
    ["Monitor"]  = 12,
    ["Ratón"]    = 75
};

// Acceso seguro
if (inventario.TryGetValue("Auriculares", out int stock))
    Console.WriteLine($"Stock: {stock}");

// GetValueOrDefault (C# 8)
int stockTeclado = inventario.GetValueOrDefault("Teclado", defaultValue: 0);

// Agregar o actualizar con CollectionsMarshal (sin double lookup)
ref int entry = ref CollectionsMarshal.GetValueRefOrAddDefault(inventario, "Webcam", out _);
entry++;  // incrementa sin buscar dos veces

// Iterar
foreach (var (producto, cantidad) in inventario)
    Console.WriteLine($"{producto}: {cantidad}");

// Transformar con LINQ
var agotados = inventario
    .Where(kv => kv.Value == 0)
    .Select(kv => kv.Key)
    .ToList();
```

**Complejidad**: O(1) amortizado para Get/Set/Add, O(n) en caso degenerado de colisiones.

### HashSet\<T\>

Ideal cuando necesitas pertenencia sin duplicados y sin importar el orden.

```csharp
var permisosUsuario = new HashSet<string> { "leer", "escribir" };
var permisosRequeridos = new HashSet<string> { "leer", "admin" };

bool tieneAcceso = permisosRequeridos.IsSubsetOf(permisosUsuario);  // false
var faltantes    = permisosRequeridos.Except(permisosUsuario);       // ["admin"]

permisosUsuario.Add("leer");     // false — no agrega duplicados, no lanza
permisosUsuario.Contains("leer"); // O(1) — mucho más rápido que List.Contains

// Operaciones de conjuntos
var union        = new HashSet<string>(set1.Union(set2));
var interseccion = new HashSet<string>(set1.Intersect(set2));
var diferencia   = new HashSet<string>(set1.Except(set2));
```

### SortedDictionary vs SortedList

```csharp
// SortedDictionary<K,V> — árbol rojo-negro, O(log n) insert/delete, más eficiente al modificar
var ranking = new SortedDictionary<int, string>();
ranking[100] = "Oro";
ranking[75]  = "Plata";
ranking[50]  = "Bronce";
// Itera en orden ascendente por clave

// SortedList<K,V> — array interno, O(log n) búsqueda, más memoria eficiente para lecturas
// Mejor cuando construyes una vez y lees muchas veces
```

### Queue y Stack

```csharp
// Queue<T> — FIFO
var cola = new Queue<string>();
cola.Enqueue("primero");
cola.Enqueue("segundo");
string siguiente = cola.Dequeue();  // "primero"
string vistazo   = cola.Peek();     // "segundo" sin extraer

// Stack<T> — LIFO
var pila = new Stack<int>();
pila.Push(1); pila.Push(2); pila.Push(3);
int tope = pila.Pop();   // 3
int cima = pila.Peek();  // 2
```

### ConcurrentDictionary — thread-safe sin locks

```csharp
var cache = new ConcurrentDictionary<string, string>();

// GetOrAdd — atómico, evita race conditions
string valor = cache.GetOrAdd("key", k => ComputarValor(k));

// AddOrUpdate — atómico
cache.AddOrUpdate(
    "contador",
    addValue:    "1",
    updateValueFactory: (key, viejo) => (int.Parse(viejo) + 1).ToString()
);
```

## Span\<T\> y Memory\<T\>

`Span<T>` es un tipo que representa una región contigua de memoria, sin alocaciones. Puede apuntar a un array, un segmento de array, memoria en el stack o memoria no administrada.

```csharp
// Span sobre array existente — sin copias
int[] array = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
Span<int> primerosMitad = array.AsSpan(0, 5);   // [1,2,3,4,5]
Span<int> segundaMitad  = array.AsSpan(5);       // [6,7,8,9,10]

// Modificar a través del Span modifica el array original
primerosMitad[0] = 99;
Console.WriteLine(array[0]); // 99

// stackalloc — alocación en el stack (0 presión en el GC)
Span<byte> buffer = stackalloc byte[256];
// Procesar datos sin alocar en el heap

// Parsear sin alocaciones
ReadOnlySpan<char> texto = "Hola Mundo";
var partes = texto.Split(' ');  // no crea strings intermedios

// Span en métodos — el compilador verifica que no escape el scope
void Procesar(Span<int> datos)
{
    for (int i = 0; i < datos.Length; i++)
        datos[i] *= 2;
}
```

`Memory<T>` es la versión que sí puede cruzar boundaries de async (Span no puede porque vive en el stack):

```csharp
public async Task ProcesarAsync(Memory<byte> buffer, CancellationToken ct)
{
    int bytesLeidos = await _stream.ReadAsync(buffer, ct);
    // Procesar buffer[..bytesLeidos]
}
```

## ImmutableCollections

Para colecciones que nunca cambian después de crearse (thread-safe sin locks):

```csharp
using System.Collections.Immutable;

var lista = ImmutableList.Create(1, 2, 3);
var nueva = lista.Add(4);  // devuelve una NUEVA lista, la original no cambia

var dict = ImmutableDictionary.Create<string, int>()
    .Add("uno", 1)
    .Add("dos", 2);

// ImmutableArray<T> — mejor rendimiento que ImmutableList para acceso por índice
ImmutableArray<int> arr = [1, 2, 3, 4, 5];
```

Útiles para configuración, constantes compartidas entre threads y datos de referencia que se inicializan al arrancar.

## Cuándo usar qué colección

| Necesidad | Colección |
|---|---|
| Lista ordenada, acceso por índice | `List<T>` |
| Clave → valor, búsqueda O(1) | `Dictionary<TKey, TValue>` |
| Comprobar pertenencia, sin duplicados | `HashSet<T>` |
| Clave → valor, siempre ordenado | `SortedDictionary<K,V>` |
| FIFO (cola de trabajo) | `Queue<T>` |
| LIFO (undo stack) | `Stack<T>` |
| Thread-safe, múltiples writers | `ConcurrentDictionary<K,V>` |
| Buffer sin alocaciones | `Span<T>` / `stackalloc` |
| Colección inmutable y compartida | `ImmutableList<T>` / `ImmutableArray<T>` |
| Elementos únicos con orden de inserción | `LinkedHashSet` (no existe en BCL; usa `Dictionary<T, bool>`) |
