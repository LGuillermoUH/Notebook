---
title: "Tablas Hash"
description: "Funciones hash, resolución de colisiones (chaining y open addressing), load factor, rehashing y consistent hashing."
topic: "Algoritmos"
tags: ["hash", "tabla-hash", "diccionario", "colisiones", "open-addressing", "chaining"]
date: 2026-06-12
order: 4
---

## Qué es una tabla hash

Una tabla hash mapea **claves a valores** en O(1) promedio. El truco: una función hash convierte la clave en un índice de array.

```
clave "luis" → hash("luis") = 1523 → 1523 % 8 = 3 → bucket[3]

Buckets:  [0]  [1]  [2]  [3]        [4]  [5]  [6]  [7]
               ↑         ↑
          nada       "luis" → valor
```

La velocidad de acceso es O(1) porque acceder a `array[3]` es instantáneo — sea cual sea el tamaño de la tabla.

## Funciones hash

Una buena función hash debe ser:
1. **Determinista**: la misma clave siempre produce el mismo hash.
2. **Uniforme**: distribuye las claves de manera uniforme entre los buckets.
3. **Rápida**: calcular el hash no debe costar más que lo que se ahorra.

```csharp
// djb2 — simple y efectivo para strings
uint Djb2(string s)
{
    uint hash = 5381;
    foreach (char c in s)
        hash = hash * 33 ^ c;  // hash * 33 + c, escrito como XOR shift
    return hash;
}

// FNV-1a (Fowler-Noll-Vo) — mejor distribución que djb2
uint Fnv1a(string s)
{
    const uint prime  = 16777619;
    const uint offset = 2166136261;
    uint hash = offset;
    foreach (char c in s)
    {
        hash ^= c;
        hash *= prime;
    }
    return hash;
}

// Para obtener el índice del bucket:
int Bucket(string clave, int tamaño) => (int)(Fnv1a(clave) % (uint)tamaño);

// En .NET, GetHashCode() ya implementa un buen hash:
// Dictionary<TKey, TValue> lo usa internamente
"luis".GetHashCode()  // depende del runtime, pero es consistente en la misma ejecución
```

### Por qué se usa el módulo con números primos

```
Si tamaño = 16 (potencia de 2) y los hashes terminan en múltiplos de 4:
  hash mod 16 → siempre usará solo 4 de los 16 buckets → cluster

Si tamaño = 17 (primo):
  El patrón de colisiones es mucho menos probable → mejor distribución
```

.NET usa el tamaño como potencia de 2 pero aplica transformaciones adicionales al hash para mitigar el problema.

## Colisiones

Dos claves distintas pueden producir el mismo bucket. Siempre ocurrirá — el **principio del palomar** lo garantiza si hay más claves posibles que buckets. La resolución de colisiones define el rendimiento real.

## Chaining (encadenamiento)

Cada bucket es una lista enlazada. Los elementos con el mismo hash se encadenan.

```csharp
public class HashTableChaining<TKey, TValue> where TKey : notnull
{
    private readonly List<(TKey key, TValue value)>[] _buckets;
    private int _count;

    public HashTableChaining(int capacidad = 16)
        => _buckets = Enumerable.Range(0, capacidad)
                                .Select(_ => new List<(TKey, TValue)>())
                                .ToArray();

    private int BucketFor(TKey key)
        => Math.Abs(key.GetHashCode()) % _buckets.Length;

    // O(1) promedio, O(n) peor caso (todas en el mismo bucket)
    public void Set(TKey key, TValue value)
    {
        int i = BucketFor(key);
        var bucket = _buckets[i];
        for (int j = 0; j < bucket.Count; j++)
        {
            if (EqualityComparer<TKey>.Default.Equals(bucket[j].key, key))
            {
                bucket[j] = (key, value); // actualizar
                return;
            }
        }
        bucket.Add((key, value));
        _count++;
        if ((double)_count / _buckets.Length > 0.75) Rehash();
    }

    // O(1) promedio
    public bool TryGet(TKey key, out TValue value)
    {
        int i = BucketFor(key);
        foreach (var (k, v) in _buckets[i])
        {
            if (EqualityComparer<TKey>.Default.Equals(k, key))
            {
                value = v;
                return true;
            }
        }
        value = default!;
        return false;
    }

    // Rehash cuando el load factor supera 0.75
    private void Rehash()
    {
        var anterior = _buckets;
        var nueva = new HashTableChaining<TKey, TValue>(_buckets.Length * 2);
        foreach (var bucket in anterior)
            foreach (var (k, v) in bucket)
                nueva.Set(k, v);
        // Copiar estado interno
        Array.Copy(nueva._buckets, _buckets, nueva._buckets.Length);
        _count = nueva._count;
    }
}
```

**Ventajas del chaining:**
- Simple de implementar
- Funciona bien con load factors altos (> 0.7)
- Las colisiones no bloquean otros elementos

**Desventajas:**
- Overhead de memoria por los nodos enlazados
- Mala localidad de caché (los nodos están dispersos en memoria)

## Open Addressing (direccionamiento abierto)

En lugar de una lista por bucket, todos los elementos viven en el mismo array. Cuando hay colisión, se prueba la siguiente posición disponible según una estrategia de **probing**.

### Linear Probing

```csharp
public class HashTableLinearProbing<TKey, TValue> where TKey : notnull
{
    private record struct Entrada(TKey Key, TValue Value, bool Ocupada, bool Eliminada);
    private Entrada[] _tabla;
    private int _count;

    public HashTableLinearProbing(int capacidad = 16)
        => _tabla = new Entrada[capacidad];

    private int HashInicial(TKey key)
        => Math.Abs(key.GetHashCode()) % _tabla.Length;

    // O(1) promedio con buena distribución
    public void Set(TKey key, TValue value)
    {
        if ((double)_count / _tabla.Length >= 0.5) Rehash();

        int i = HashInicial(key);
        while (_tabla[i].Ocupada && !_tabla[i].Eliminada)
        {
            if (EqualityComparer<TKey>.Default.Equals(_tabla[i].Key, key))
            {
                _tabla[i] = new Entrada(key, value, true, false);
                return;
            }
            i = (i + 1) % _tabla.Length; // linear probe
        }
        _tabla[i] = new Entrada(key, value, true, false);
        _count++;
    }

    public bool TryGet(TKey key, out TValue value)
    {
        int i = HashInicial(key);
        int intentos = 0;
        while (_tabla[i].Ocupada || _tabla[i].Eliminada)
        {
            if (_tabla[i].Ocupada && !_tabla[i].Eliminada
                && EqualityComparer<TKey>.Default.Equals(_tabla[i].Key, key))
            {
                value = _tabla[i].Value;
                return true;
            }
            i = (i + 1) % _tabla.Length;
            if (++intentos == _tabla.Length) break; // tabla llena
        }
        value = default!;
        return false;
    }

    // Eliminación lógica — marcar como eliminado en lugar de borrar
    // Si se borra la celda, se rompe la cadena de probing
    public bool Remove(TKey key)
    {
        int i = HashInicial(key);
        while (_tabla[i].Ocupada || _tabla[i].Eliminada)
        {
            if (_tabla[i].Ocupada && EqualityComparer<TKey>.Default.Equals(_tabla[i].Key, key))
            {
                _tabla[i] = _tabla[i] with { Ocupada = false, Eliminada = true }; // "tombstone"
                _count--;
                return true;
            }
            i = (i + 1) % _tabla.Length;
        }
        return false;
    }

    private void Rehash()
    {
        var vieja = _tabla;
        _tabla = new Entrada[vieja.Length * 2];
        _count = 0;
        foreach (var e in vieja)
            if (e.Ocupada && !e.Eliminada)
                Set(e.Key, e.Value);
    }
}
```

### Clustering: el problema del linear probing

Cuando los elementos se agrupan en zonas contiguas ("primary clustering"), las búsquedas se degeneran:

```
Insertar A → bucket 3
Insertar B → bucket 3 ocupado → bucket 4
Insertar C → bucket 3 ocupado → 4 ocupado → 5
Insertar D → 3→4→5→6

El cluster crece y cada nueva inserción en esa zona lo empeora
```

### Quadratic Probing

Reduce el clustering primario usando saltos cuadráticos: `h(k, i) = (h(k) + i²) mod m`

```csharp
int Sondeo(int hashBase, int intento, int tamaño)
    => (hashBase + intento * intento) % tamaño;

// Pros: elimina primary clustering
// Contras: puede haber "secondary clustering" — dos claves con el mismo hash inicial
//          siguen el mismo camino de probing
```

### Double Hashing

Usa una segunda función hash para determinar el tamaño del salto:

```csharp
// h(k, i) = (h1(k) + i * h2(k)) mod m
// La segunda función garantiza que el paso sea distinto para cada clave
int h2(TKey key, int tamaño)
    => 1 + (Math.Abs(key.GetHashCode()) % (tamaño - 1));

int Sondeo(TKey key, int intento, int tamaño)
    => (Math.Abs(key.GetHashCode()) + intento * h2(key, tamaño)) % tamaño;

// El mejor de los tres: sin primary ni secondary clustering
// Comportamiento casi aleatorio con la función h2 correcta
```

## Load Factor (factor de carga)

El load factor `α = n / m` (elementos / buckets) determina el rendimiento:

```
Load factor y rendimiento esperado de búsqueda fallida:

Chaining:        1 + α/2 comparaciones en promedio
Linear Probing:  0.5 * (1 + 1/(1-α)²) comparaciones

α = 0.5 → linear: ~2.5 comparaciones   (bueno)
α = 0.7 → linear: ~6  comparaciones    (aceptable)
α = 0.9 → linear: ~55 comparaciones    (muy malo)

Por eso la mayoría de implementaciones hacen rehash cuando α > 0.75
```

En .NET, `Dictionary<TKey, TValue>` usa una variante de chaining y hace rehash aproximadamente al 72% de capacidad.

## Rehashing

```csharp
// El costo del rehash es O(n) pero ocurre log n veces durante la vida de la tabla
// → Costo amortizado de inserción: O(1)

// Secuencia de rehash:
// n=0:  tabla de 4 buckets
// n=3:  load > 0.75 → rehash a 8 buckets (copia 3 elementos)
// n=6:  load > 0.75 → rehash a 16 buckets (copia 6 elementos)
// n=12: rehash a 32 (copia 12)
// Total de copias hasta n elementos: 3 + 6 + 12 + ... ≈ 2n = O(n)
// Amortizado: O(n)/n = O(1) por inserción
```

## Consistent Hashing

En sistemas distribuidos, el hashing normal tiene un problema crítico: al añadir o quitar nodos, casi todos los datos deben reubicarse.

```
Normal hashing con 3 nodos (m=3):
  "user:1" → hash % 3 = 1 → Nodo 1
  "user:2" → hash % 3 = 2 → Nodo 2

Al añadir Nodo 4 (m=4):
  "user:1" → hash % 4 = 1 → Nodo 1 ✅ (suerte)
  "user:2" → hash % 4 = 2 → Nodo 2 ✅ (suerte)
  "user:3" → hash % 4 = ? → cambia el 75% de las claves ❌
```

Consistent hashing minimiza la redistribución:

```csharp
public class ConsistentHash
{
    // Anillo de hash: mapeamos nodos en un círculo de 0 a 2^32
    private readonly SortedDictionary<uint, string> _ring = new();
    private readonly int _réplicas; // réplicas virtuales por nodo (mejor distribución)

    public ConsistentHash(int réplicas = 150) => _réplicas = réplicas;

    public void AgregarNodo(string nodo)
    {
        for (int i = 0; i < _réplicas; i++)
        {
            uint posicion = Hash($"{nodo}#{i}");
            _ring[posicion] = nodo;
        }
    }

    public void EliminarNodo(string nodo)
    {
        for (int i = 0; i < _réplicas; i++)
            _ring.Remove(Hash($"{nodo}#{i}"));
    }

    // O(log n) — buscar el siguiente nodo en el anillo
    public string ObtenerNodo(string clave)
    {
        if (_ring.Count == 0) throw new InvalidOperationException("Sin nodos");
        uint hash = Hash(clave);

        // Primer nodo cuya posición ≥ hash
        var nodo = _ring.FirstOrDefault(kv => kv.Key >= hash);
        // Si no hay ninguno, dar la vuelta al anillo (wraparound)
        return nodo.Value ?? _ring.First().Value;
    }

    private static uint Hash(string s)
    {
        uint h = 2166136261;
        foreach (char c in s) { h ^= c; h *= 16777619; }
        return h;
    }
}

// Uso:
var ch = new ConsistentHash(réplicas: 150);
ch.AgregarNodo("servidor-1");
ch.AgregarNodo("servidor-2");
ch.AgregarNodo("servidor-3");

// Al añadir servidor-4: solo ~25% de las claves se redistribuyen (en lugar del 75%)
ch.AgregarNodo("servidor-4");

string nodo = ch.ObtenerNodo("user:12345"); // → siempre el mismo nodo mientras el cluster no cambie
```

Consistent hashing es usado por: Amazon DynamoDB, Apache Cassandra, Redis Cluster, Varnish, Nginx upstream.

## Dictionary\<TKey, TValue\> en .NET

```csharp
// La implementación estándar — usa chaining con arrays (no LinkedList)
// Internamente tiene tres arrays paralelos: _buckets, _entries, _hashCodes

var dict = new Dictionary<string, int>(capacity: 100); // inicializar con capacidad evita rehashes
dict["a"] = 1;
dict["b"] = 2;
dict.TryGetValue("a", out int v); // O(1) promedio, sin excepción si no existe
dict.ContainsKey("c");            // O(1)
dict.Remove("b");                 // O(1)

// Para modificar durante iteración usa una copia de las claves
foreach (var key in dict.Keys.ToList())
    if (ShouldRemove(key)) dict.Remove(key);

// ConcurrentDictionary — thread-safe con lock por segmento (no lock global)
var cd = new ConcurrentDictionary<string, int>();
cd.TryAdd("x", 1);
cd.AddOrUpdate("x", 1, (k, old) => old + 1);
int valor = cd.GetOrAdd("y", key => ComputeExpensive(key));
```

## Tabla comparativa: estrategias de colisión

| Estrategia | Cache Friendly | Peor Caso | Load Factor Óptimo | Eliminación |
|---|---|---|---|---|
| Chaining | ❌ (punteros) | O(n) | 0.7–1.0 | Simple |
| Linear Probing | ✅ | O(n) | < 0.5 | Tombstones |
| Quadratic Probing | ✅ | O(n) | < 0.5 | Tombstones |
| Double Hashing | ✅ | O(n) | < 0.7 | Tombstones |
| Robin Hood | ✅ | O(log n) * | < 0.9 | Backward shift |

*Robin Hood hashing (usado en HashMap de Rust, absl::flat_hash_map) reubica elementos para minimizar la varianza del desplazamiento — rendimiento más predecible.
