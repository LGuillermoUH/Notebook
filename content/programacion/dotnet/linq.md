---
title: "LINQ"
description: "Language Integrated Query: consultas expresivas sobre colecciones, ejecución diferida, proyecciones y rendimiento."
topic: ".NET"
tags: ["csharp", "linq", "colecciones", "consultas", "ienumerable", "ejecucion-diferida"]
date: 2026-06-12
order: 4
---

## Qué es LINQ

LINQ (Language Integrated Query) es un conjunto de extensiones de C# que permite escribir consultas sobre cualquier fuente de datos — colecciones en memoria, bases de datos (a través de IQueryable), XML, CSV — usando la misma sintaxis integrada en el lenguaje.

Hay dos sintaxis equivalentes:

```csharp
var productos = new List<Producto>
{
    new("Teclado",   49.99m, "Periféricos"),
    new("Monitor",  299.99m, "Monitores"),
    new("Ratón",     29.99m, "Periféricos"),
    new("Webcam",    89.99m, "Periféricos"),
    new("Auriculares", 79.99m, "Audio"),
};

// Sintaxis de consulta (query syntax) — parecida a SQL
var consulta1 =
    from p in productos
    where p.Categoria == "Periféricos"
    orderby p.Precio descending
    select new { p.Nombre, p.Precio };

// Sintaxis de método (method syntax) — más común en la práctica
var consulta2 = productos
    .Where(p => p.Categoria == "Periféricos")
    .OrderByDescending(p => p.Precio)
    .Select(p => new { p.Nombre, p.Precio });
```

Ambas generan el mismo IL. La sintaxis de método es más usada porque los IDEs la completan mejor y permite encadenar operadores sin equivalente en query syntax (como `Aggregate`, `Zip`, `Chunk`).

## Ejecución diferida (Deferred Execution)

Esta es la parte que más sorprende a los nuevos en LINQ. La mayoría de los operadores **no ejecutan la consulta** cuando los llamas — devuelven un `IEnumerable<T>` que se ejecuta cuando iteras.

```csharp
int llamadas = 0;

IEnumerable<int> consulta = Enumerable
    .Range(1, 10)
    .Where(n =>
    {
        llamadas++;
        return n % 2 == 0;
    });

Console.WriteLine($"Llamadas antes de iterar: {llamadas}"); // 0

foreach (var n in consulta)   // ← aquí se ejecuta el Where
    Console.Write(n + " ");    // 2 4 6 8 10

Console.WriteLine($"\nLlamadas tras iterar: {llamadas}"); // 10
```

Esto tiene consecuencias importantes:

```csharp
// ⚠️ Cada vez que iteras, re-ejecutas la consulta
var pares = numeros.Where(n => n % 2 == 0);
int cuenta1 = pares.Count();  // itera
int cuenta2 = pares.Count();  // itera de nuevo — dos consultas a la DB si es IQueryable

// ✅ Materializa la consulta una vez con ToList() o ToArray()
var paresLista = numeros.Where(n => n % 2 == 0).ToList();
int c1 = paresLista.Count;  // propiedad, no consulta
int c2 = paresLista.Count;  // misma lista
```

**Operadores que ejecutan inmediatamente** (materializan): `ToList()`, `ToArray()`, `ToDictionary()`, `ToHashSet()`, `Count()`, `Sum()`, `Max()`, `Min()`, `Average()`, `First()`, `Single()`, `Any()`, `All()`, `Contains()`.

## Operadores esenciales

### Filtrado y proyección

```csharp
// Where — filtrar
var caros = productos.Where(p => p.Precio > 100);

// Select — proyectar (transformar cada elemento)
var nombres = productos.Select(p => p.Nombre);
var dtos    = productos.Select(p => new ProductoDto(p.Id, p.Nombre, p.Precio));

// SelectMany — "aplanar" colecciones anidadas
var pedidos   = db.Pedidos.ToList();
var todosItems = pedidos.SelectMany(p => p.Items);
// equivale a: [item1, item2, item3, item4, ...] (no [[items_pedido1], [items_pedido2]])
```

### Ordenación

```csharp
var ordenados = productos
    .OrderBy(p => p.Categoria)
    .ThenByDescending(p => p.Precio);

// Con índice (C# con Index)
var top3 = productos.OrderByDescending(p => p.Precio).Take(3);
```

### Agrupación

```csharp
// GroupBy — agrupa elementos
var porCategoria = productos
    .GroupBy(p => p.Categoria)
    .Select(g => new
    {
        Categoria = g.Key,
        Total     = g.Sum(p => p.Precio),
        Cantidad  = g.Count(),
        Productos = g.OrderBy(p => p.Nombre).ToList()
    });

foreach (var grupo in porCategoria)
    Console.WriteLine($"{grupo.Categoria}: {grupo.Cantidad} items, {grupo.Total:C2}");
```

### Join

```csharp
var pedidos  = ObtenerPedidos();
var clientes = ObtenerClientes();

// Inner join
var detalle = pedidos.Join(
    clientes,
    pedido  => pedido.ClienteId,
    cliente => cliente.Id,
    (pedido, cliente) => new
    {
        cliente.Nombre,
        pedido.Total,
        pedido.Fecha
    }
);

// Left join con GroupJoin
var conOpcional = clientes.GroupJoin(
    pedidos,
    c => c.Id,
    p => p.ClienteId,
    (cliente, pedidosCliente) => new
    {
        cliente.Nombre,
        TotalPedidos = pedidosCliente.Sum(p => p.Total),
        NumeroPedidos = pedidosCliente.Count()
    }
);
```

### Aggregación

```csharp
decimal total    = productos.Sum(p => p.Precio);
decimal promedio = productos.Average(p => p.Precio);
decimal maximo   = productos.Max(p => p.Precio);
int     cantidad = productos.Count(p => p.Precio < 100);

// Aggregate — fold/reduce personalizado
string csv = productos
    .Select(p => p.Nombre)
    .Aggregate((acc, nombre) => $"{acc}, {nombre}");

// Acumulador con semilla
decimal descuentoAcumulado = productos.Aggregate(
    seed: 0m,
    (acum, p) => acum + p.Precio * 0.1m
);
```

### Cuantificadores y búsqueda

```csharp
bool hayCaros    = productos.Any(p => p.Precio > 500);
bool todosCaros  = productos.All(p => p.Precio > 10);
bool hayMonitor  = productos.Contains(new Producto("Monitor", 299.99m, "Monitores"));

// First vs FirstOrDefault — la diferencia importa
var primero = productos.First(p => p.Precio > 100);       // lanza si no hay
var primerODefault = productos.FirstOrDefault(p => p.Precio > 100); // null si no hay

// Single — espera exactamente uno
var único = productos.Single(p => p.Nombre == "Monitor");   // lanza si hay 0 o más de 1
```

### Chunking y ventanas (C# 6+)

```csharp
// Chunk — divide en grupos de N
foreach (var lote in productos.Chunk(2))
{
    // procesar lote de máximo 2 productos
}

// Zip — combina dos secuencias en pares
var nombres     = new[] { "Alice", "Bob", "Carol" };
var puntuaciones = new[] { 95, 82, 78 };
var combinados   = nombres.Zip(puntuaciones, (n, p) => $"{n}: {p}");

// Take / Skip — paginación
int pagina   = 2;
int tamanio  = 10;
var paginado = productos
    .OrderBy(p => p.Nombre)
    .Skip((pagina - 1) * tamanio)
    .Take(tamanio)
    .ToList();

// TakeWhile / SkipWhile
var hastaCaros = productos
    .OrderBy(p => p.Precio)
    .TakeWhile(p => p.Precio < 100); // toma mientras el precio sea < 100
```

## IEnumerable vs IQueryable

Aquí es donde muchos errores de rendimiento ocurren:

```csharp
// IEnumerable — ejecuta en memoria (C#)
IEnumerable<Producto> query1 = db.Productos
    .ToList()                            // ← trae TODO a memoria
    .Where(p => p.Precio > 100);        // filtra en C#

// IQueryable — ejecuta en la base de datos (SQL)
IQueryable<Producto> query2 = db.Productos
    .Where(p => p.Precio > 100);        // genera WHERE precio > 100 en SQL
    // .ToList() al final trae solo los filtrados
```

Con EF Core, mientras mantengas `IQueryable`, los operadores LINQ se traducen a SQL. En cuanto llamas `ToList()`, `AsEnumerable()`, o cualquier método que materialice, el resto de la cadena se ejecuta en C# sobre los datos ya descargados.

```csharp
// ❌ Trae 100.000 registros a memoria y luego filtra
var mal = db.Productos.ToList().Where(p => p.Precio > 100);

// ✅ Genera SELECT * FROM Productos WHERE Precio > 100
var bien = db.Productos.Where(p => p.Precio > 100).ToList();
```

## Rendimiento: LINQ vs bucles

LINQ tiene overhead por los delegates y la infraestructura de iteradores. Para hot paths críticos:

```csharp
// Con colecciones grandes, un bucle puede ser más rápido
// LINQ — legible pero con overhead
var suma1 = numeros.Where(n => n > 0).Sum();

// Bucle — más verboso pero sin overhead de lambda
long suma2 = 0;
foreach (var n in numeros)
    if (n > 0) suma2 += n;

// Span + bucle — máximo rendimiento sin allocations
ReadOnlySpan<int> span = numeros;
long suma3 = 0;
foreach (var n in span)
    if (n > 0) suma3 += n;
```

Para la mayoría del código de negocio, el overhead de LINQ es despreciable. Usa bucles manuales solo cuando el profiler indique que LINQ es el cuello de botella.

## LINQ to XML

```csharp
using System.Xml.Linq;

var xml = XDocument.Load("productos.xml");

var nombres = xml
    .Root!
    .Elements("Producto")
    .Where(e => (decimal)e.Element("Precio")! > 50)
    .Select(e => (string)e.Element("Nombre")!);
```

LINQ funciona sobre cualquier fuente que implemente `IEnumerable<T>` o `IQueryable<T>`. Puedes crear tus propias fuentes implementando el patrón de iterador.
