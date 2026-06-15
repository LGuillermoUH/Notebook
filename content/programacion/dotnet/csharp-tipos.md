---
title: "C# — Tipos y flujo de control"
description: "Value types vs reference types, el stack y el heap, nullable, pattern matching, records y expresiones switch."
topic: ".NET"
tags: ["csharp", "tipos", "value-type", "reference-type", "nullable", "records", "pattern-matching"]
date: 2026-06-12
order: 2
---

## Value types vs reference types

Esta distinción es fundamental y causa la mayoría de las confusiones en C#.

**Value types** (tipos por valor): la variable *contiene* el dato. Al asignar o pasar como parámetro, se hace una **copia**.

```csharp
int a = 5;
int b = a;   // copia independiente
b = 10;
Console.WriteLine(a); // 5 — a no cambió
```

Son value types: `int`, `double`, `bool`, `char`, `float`, `decimal`, `long`, `DateTime`, `Guid`, y cualquier `struct` que definas.

**Reference types** (tipos por referencia): la variable contiene una **referencia** (puntero) al objeto en el heap. Al asignar, se copian las referencias, no el objeto.

```csharp
var lista1 = new List<int> { 1, 2, 3 };
var lista2 = lista1;   // misma referencia
lista2.Add(4);
Console.WriteLine(lista1.Count); // 4 — ambas apuntan al mismo objeto
```

Son reference types: `class`, `string`, `array`, `object`, `dynamic`, `delegate`.

### Stack vs Heap

- **Stack**: memoria LIFO, muy rápida, tamaño limitado (~1 MB por thread). Los value types locales viven aquí.
- **Heap**: memoria administrada por el GC, más lenta pero sin límite práctico. Los reference types siempre viven aquí.

```csharp
void Metodo()
{
    int x = 42;              // stack — se libera al salir del scope
    var persona = new Persona("Luis");  // referencia en stack, objeto en heap
}   // ← x se destruye aquí; persona (referencia) también, el GC reclamará el heap
```

### struct vs class

```csharp
// struct — value type, copiado por valor, sin herencia, ideal para datos pequeños e inmutables
public readonly struct Punto
{
    public double X { get; }
    public double Y { get; }
    public Punto(double x, double y) => (X, Y) = (x, y);
    public double Distancia => Math.Sqrt(X * X + Y * Y);
}

// class — reference type, identidad por referencia, herencia
public class Circulo
{
    public Punto Centro { get; set; }
    public double Radio { get; set; }
}
```

Usa `struct` cuando: el tipo es pequeño (< 16 bytes), semánticamente es un valor (un color, un punto, una coordenada), y se crea y destruye con frecuencia para evitar presión en el GC.

## Nullable Reference Types

Antes de C# 8, cualquier variable de tipo referencia podía ser `null`. Esto causaba `NullReferenceException` en runtime. Con `<Nullable>enable</Nullable>` en el proyecto, el compilador sabe qué puede ser null y qué no:

```csharp
// Con nullable habilitado:
string nombre = "Luis";   // NO puede ser null — error de compilación si asignas null
string? apellido = null;  // PUEDE ser null — tienes que verificar antes de usar

// El compilador te avisa:
Console.WriteLine(apellido.Length); // ⚠️ Warning: posible NullReferenceException

// Opciones para manejar nullables:
int len1 = apellido?.Length ?? 0;      // null-conditional + null-coalescing
int len2 = apellido is null ? 0 : apellido.Length;
if (apellido is not null) Console.WriteLine(apellido.Length); // guard check
apellido!.Length;                       // ← null-forgiving (le dices al compilador "confía en mí")
```

El operador `!` (null-forgiving) desactiva el warning pero no previene la excepción en runtime. Úsalo solo cuando estés seguro y el contexto lo justifique.

## Records: inmutabilidad por defecto

Los records son tipos diseñados para datos inmutables. C# genera automáticamente `Equals`, `GetHashCode`, `ToString` y un constructor posicional.

```csharp
// Record posicional (la sintaxis más concisa)
public record Producto(int Id, string Nombre, decimal Precio);

var prod = new Producto(1, "Teclado", 49.99m);
Console.WriteLine(prod); // Producto { Id = 1, Nombre = Teclado, Precio = 49,99 }

// Igualdad por valor (no por referencia)
var prod2 = new Producto(1, "Teclado", 49.99m);
Console.WriteLine(prod == prod2); // true

// "Mutación" con with — crea una copia con un campo diferente
var prodActualizado = prod with { Precio = 59.99m };
Console.WriteLine(prod.Precio);          // 49,99 — original intacto
Console.WriteLine(prodActualizado.Precio); // 59,99

// Record class (explícito) vs record struct
public record class Usuario(string Email, string Nombre);  // heap, referencia
public record struct Coordenada(double Lat, double Lon);    // stack, valor
```

Los records son ideales para DTOs, resultados de consultas, eventos de dominio y cualquier cosa que no deba mutar después de crearse.

## Pattern matching

Pattern matching permite desestructurar e inspeccionar tipos de forma expresiva. Es una de las features más poderosas del C# moderno.

```csharp
// Type pattern
object obj = "hola";
if (obj is string s)
    Console.WriteLine(s.ToUpper()); // s es string aquí

// Property pattern
var persona = new Persona { Nombre = "Luis", Edad = 30 };
if (persona is { Edad: >= 18, Nombre: not null })
    Console.WriteLine("Adulto con nombre");

// Nested pattern
if (persona is { Direccion: { Ciudad: "Madrid" } })
    Console.WriteLine("Vive en Madrid");

// List patterns (C# 11)
int[] nums = [1, 2, 3, 4, 5];
if (nums is [1, 2, ..]) Console.WriteLine("Empieza con 1, 2");
if (nums is [.., 4, 5])  Console.WriteLine("Termina con 4, 5");
if (nums is [var primero, .., var ultimo])
    Console.WriteLine($"Primero: {primero}, Último: {ultimo}");
```

## Switch expressions

El `switch` clásico de C# ha evolucionado en una expresión compacta y exhaustiva:

```csharp
// Forma antigua
string GetDescripcion(EstadoPedido estado)
{
    switch (estado)
    {
        case EstadoPedido.Pendiente: return "Pendiente de confirmación";
        case EstadoPedido.Confirmado: return "Confirmado, en preparación";
        case EstadoPedido.Enviado: return "En camino";
        case EstadoPedido.Entregado: return "Entregado";
        default: throw new ArgumentOutOfRangeException();
    }
}

// Forma moderna — switch expression
string GetDescripcion(EstadoPedido estado) => estado switch
{
    EstadoPedido.Pendiente   => "Pendiente de confirmación",
    EstadoPedido.Confirmado  => "Confirmado, en preparación",
    EstadoPedido.Enviado     => "En camino",
    EstadoPedido.Entregado   => "Entregado",
    _                        => throw new ArgumentOutOfRangeException(nameof(estado))
};

// Con pattern matching en el switch
decimal CalcularImpuesto(object producto) => producto switch
{
    Libro libro when libro.EsDigital      => 0m,
    Libro                                 => 0.04m,
    AlimentoBasico                        => 0m,
    { } p when p.GetType() == typeof(Lujo) => 0.21m,
    _                                      => 0.10m
};
```

El compilador verifica exhaustividad: si no cubres todos los casos de un enum, genera un warning o error. El `_` (discard) actúa como `default`.

## Tipos numéricos: cuándo usar cuál

```csharp
int      x = 42;          // 32-bit, -2B a +2B — el más común
long     y = 42L;         // 64-bit — IDs de BD, timestamps
double   d = 3.14;        // 64-bit IEEE 754 — cálculos científicos
float    f = 3.14f;       // 32-bit IEEE 754 — gráficos, rendimiento
decimal  m = 19.99m;      // 128-bit precisión exacta — ¡SIEMPRE para dinero!
```

```csharp
// Por qué decimal para dinero:
double  error  = 0.1 + 0.2;  // 0.30000000000000004 ← ERROR silencioso
decimal correcto = 0.1m + 0.2m; // 0.3 ← exacto
```

## Interpolación de strings y raw strings

```csharp
string nombre = "Luis";
int edad      = 30;

// Interpolación básica
string msg1 = $"Hola {nombre}, tienes {edad} años";

// Con formato
string msg2 = $"Precio: {19.99m:C2}";        // Precio: 19,99 €
string msg3 = $"Fecha: {DateTime.Now:dd/MM/yyyy}";
string msg4 = $"Hex: {255:X2}";              // FF

// Raw string literals (C# 11) — sin escapes
string json = """
    {
        "nombre": "Luis",
        "ciudad": "Madrid"
    }
    """;

// Interpolated raw strings
string query = $"""
    SELECT *
    FROM usuarios
    WHERE nombre = '{nombre}'
    """;
```

## Operadores modernos de C#

```csharp
// Null-coalescing assignment
string? config = null;
config ??= "valor-por-defecto";  // asigna solo si es null

// Range y Index
int[] arr = [10, 20, 30, 40, 50];
int ultimo      = arr[^1];     // 50 (desde el final)
int[] mitad     = arr[1..3];   // [20, 30] (exclusivo el final)
int[] sinUltimo = arr[..^1];   // [10, 20, 30, 40]

// Deconstruction
var (lat, lon) = ObtenerCoordenadas();  // si devuelve (double, double)
var (nombre2, _, precio) = ("Teclado", "Negro", 49.99m);  // _ descarta
```
