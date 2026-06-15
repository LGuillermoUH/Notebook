---
title: "Delegates, Eventos y Programación Funcional"
description: "Func, Action, Predicate, multicast delegates, el patrón de eventos de C#, closures y composición funcional."
topic: ".NET Avanzado"
tags: ["csharp", "delegates", "eventos", "func", "action", "functional", "closures"]
date: 2026-06-12
order: 9
---

## Qué es un delegate

Un delegate es un tipo que representa una referencia a un método. Es type-safe, soporta invocación y puede apuntar a métodos de instancia o estáticos.

```csharp
// Declarar un tipo delegate
delegate int Operacion(int a, int b);

// Crear una instancia que apunta a un método
Operacion sumar   = (a, b) => a + b;
Operacion restar  = (a, b) => a - b;
Operacion product = (a, b) => a * b;

// Invocar
Console.WriteLine(sumar(3, 4));    // 7
Console.WriteLine(restar(10, 3));  // 7

// El mismo método puede pasarse como parámetro
void Aplicar(int x, int y, Operacion op) => Console.WriteLine(op(x, y));
Aplicar(5, 3, sumar);
Aplicar(5, 3, (a, b) => Math.Pow(a, b)); // lambda inline
```

## Func, Action y Predicate

En .NET no necesitas declarar tus propios delegates casi nunca. La BCL provee tipos genéricos que cubren todos los casos:

```csharp
// Func<TResult> — sin parámetros, devuelve TResult
Func<DateTime> ahora = () => DateTime.UtcNow;

// Func<T, TResult> — un parámetro, devuelve TResult
Func<string, int> longitud = s => s.Length;
Func<int, bool> esPar      = n => n % 2 == 0;

// Func<T1, T2, TResult> — dos parámetros
Func<int, int, int> suma   = (a, b) => a + b;
Func<string, string, bool> empiezaCon = (s, prefix) => s.StartsWith(prefix);

// Func con hasta 16 parámetros: Func<T1,...,T16, TResult>

// Action — no devuelve valor (void)
Action log            = () => Console.WriteLine("Ejecutado");
Action<string> print  = s => Console.WriteLine(s);
Action<int, int> swap = (a, b) => (a, b) = (b, a);

// Predicate<T> — equivalente a Func<T, bool>, usado en List.FindAll y similares
Predicate<int> esMayor = n => n > 100;
var grandes = lista.FindAll(esMayor);
```

### Higher-Order Functions

Las funciones de orden superior reciben o devuelven funciones. Es el núcleo de la programación funcional:

```csharp
// Recibe una función como parámetro
T EjecutarConLog<T>(string nombre, Func<T> operacion)
{
    Console.WriteLine($"→ Iniciando {nombre}");
    var resultado = operacion();
    Console.WriteLine($"← {nombre} devolvió: {resultado}");
    return resultado;
}

var suma = EjecutarConLog("sumar", () => 3 + 4);

// Devuelve una función (factory de funciones / currying)
Func<int, int> MultiplicadorDe(int factor)
    => numero => numero * factor;

var doble  = MultiplicadorDe(2);
var triple = MultiplicadorDe(3);
Console.WriteLine(doble(5));   // 10
Console.WriteLine(triple(5));  // 15

// Composición de funciones
Func<T1, T3> Componer<T1, T2, T3>(Func<T1, T2> f, Func<T2, T3> g)
    => x => g(f(x));

Func<string, string>  normalizar  = s => s.Trim().ToLowerInvariant();
Func<string, bool>    esEmail     = s => s.Contains('@');
Func<string, bool>    validarInput = Componer(normalizar, esEmail);

Console.WriteLine(validarInput("  LUIS@EMAIL.COM  ")); // true
```

## Multicast Delegates

Los delegates en C# son multicast por defecto: pueden apuntar a múltiples métodos y los invocan todos en secuencia.

```csharp
Action<string> pipeline = null!;
pipeline += s => Console.WriteLine($"1. Normalizar: {s.Trim()}");
pipeline += s => Console.WriteLine($"2. Validar: {s.Contains('@')}");
pipeline += s => Console.WriteLine($"3. Guardar: {s}");

pipeline("  luis@email.com  ");
// Ejecuta los tres en orden

// Eliminar un método del delegate
pipeline -= s => Console.WriteLine($"2. Validar: {s.Contains('@')}");

// Inspeccionar los métodos registrados
foreach (var m in pipeline.GetInvocationList())
    Console.WriteLine(m.Method.Name);
```

## El sistema de eventos de C#

Los eventos son delegates con restricciones:
1. Solo el tipo que declara el evento puede invocarlo (`=` y llamar).
2. Desde fuera solo puedes suscribirte (`+=`) y desuscribirte (`-=`).

```csharp
// El patrón de eventos estándar de .NET
public class DescargadorArchivo
{
    // EventArgs con datos del evento
    public class ProgresoEventArgs(long bytesDescargados, long bytesTotales) : EventArgs
    {
        public long BytesDescargados { get; } = bytesDescargados;
        public long BytesTotales     { get; } = bytesTotales;
        public double Porcentaje     => (double)BytesDescargados / BytesTotales * 100;
    }

    // Declaración del evento
    public event EventHandler<ProgresoEventArgs>? ProgresoActualizado;
    public event EventHandler? Completado;
    public event EventHandler<Exception>? Error;

    // Solo esta clase puede invocar el evento
    protected virtual void OnProgreso(long descargado, long total)
        => ProgresoActualizado?.Invoke(this, new ProgresoEventArgs(descargado, total));

    protected virtual void OnCompletado()
        => Completado?.Invoke(this, EventArgs.Empty);

    public async Task DescargarAsync(string url, string destino, CancellationToken ct)
    {
        try
        {
            using var client   = new HttpClient();
            using var response = await client.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, ct);
            var total          = response.Content.Headers.ContentLength ?? 0;

            using var stream = await response.Content.ReadAsStreamAsync(ct);
            using var file   = File.Create(destino);
            var buffer       = new byte[8192];
            long descargado  = 0;
            int leidos;

            while ((leidos = await stream.ReadAsync(buffer, ct)) > 0)
            {
                await file.WriteAsync(buffer.AsMemory(0, leidos), ct);
                descargado += leidos;
                OnProgreso(descargado, total);
            }
            OnCompletado();
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            Error?.Invoke(this, ex);
        }
    }
}

// Suscribirse
var descargador = new DescargadorArchivo();
descargador.ProgresoActualizado += (_, e) =>
    Console.Write($"\r{e.Porcentaje:F1}%");
descargador.Completado += (_, _) =>
    Console.WriteLine("\nDescarga completada");
descargador.Error += (_, ex) =>
    Console.WriteLine($"\nError: {ex.Message}");

await descargador.DescargarAsync("https://ejemplo.com/archivo.zip", "archivo.zip", ct);
```

### Weak Event Pattern

Los eventos fuertes retienen al suscriptor vivo incluso si nadie más lo referencia (memory leak). El patrón de evento débil lo evita:

```csharp
// Con WeakReference para evitar memory leaks en suscriptores de larga vida
public class EventoDebil<TEventArgs> where TEventArgs : EventArgs
{
    private readonly List<WeakReference<EventHandler<TEventArgs>>> _suscriptores = [];

    public void Suscribir(EventHandler<TEventArgs> handler)
        => _suscriptores.Add(new WeakReference<EventHandler<TEventArgs>>(handler));

    public void Disparar(object sender, TEventArgs args)
    {
        var muertos = new List<WeakReference<EventHandler<TEventArgs>>>();
        foreach (var wr in _suscriptores)
        {
            if (wr.TryGetTarget(out var handler))
                handler(sender, args);
            else
                muertos.Add(wr); // el suscriptor fue recolectado
        }
        foreach (var m in muertos) _suscriptores.Remove(m);
    }
}
```

## Closures: captura de variables

Una closure es una función que captura variables de su scope externo. Entender cómo funciona evita bugs sutiles:

```csharp
// Closure captura la referencia a la variable, no su valor en ese momento
var acciones = new List<Action>();
for (int i = 0; i < 5; i++)
{
    acciones.Add(() => Console.WriteLine(i)); // captura 'i'
}
acciones.ForEach(a => a()); // imprime: 5 5 5 5 5 (¡no 0 1 2 3 4!)

// Para capturar el VALOR en ese momento, usa una variable local
var accionesCorrectas = new List<Action>();
for (int i = 0; i < 5; i++)
{
    int captura = i; // nueva variable por iteración
    accionesCorrectas.Add(() => Console.WriteLine(captura));
}
accionesCorrectas.ForEach(a => a()); // imprime: 0 1 2 3 4

// Con foreach y C# 5+ esto ya no es problema (foreach crea nueva variable por iteración)
// pero con for sí hay que tener cuidado
```

### Closures y allocations

```csharp
// ❌ Cada llamada aloja un closure object en el heap
void ProcesarItems(List<Item> items, int umbral)
{
    items.Where(x => x.Valor > umbral) // closure sobre 'umbral'
         .ToList()
         .ForEach(Procesar);
}

// ✅ En hot paths: evitar closures con static lambda o pasar estado explícito
void ProcesarItems(List<Item> items, int umbral)
{
    // Usando Span y bucle manual sin closure
    foreach (var item in items)
        if (item.Valor > umbral)
            Procesar(item);
}
```

## Composición funcional con LINQ y funciones

```csharp
// Pipeline funcional — cada paso transforma los datos
var resultado = pedidos
    .Where(p => p.Estado == EstadoPedido.Completado)      // filtrar
    .Select(p => new { p.ClienteId, p.Total })             // proyectar
    .GroupBy(x => x.ClienteId)                             // agrupar
    .Select(g => new ResumenCliente(g.Key, g.Sum(x => x.Total), g.Count()))
    .OrderByDescending(r => r.TotalGastado)                // ordenar
    .Take(10);                                             // limitar

// Memoización — cachea el resultado de funciones puras
Func<T, TResult> Memoizar<T, TResult>(Func<T, TResult> f) where T : notnull
{
    var cache = new Dictionary<T, TResult>();
    return input =>
    {
        if (!cache.TryGetValue(input, out var resultado))
        {
            resultado = f(input);
            cache[input] = resultado;
        }
        return resultado;
    };
}

Func<int, long> fibonacci = null!;
fibonacci = Memoizar<int, long>(n =>
    n <= 1 ? n : fibonacci(n - 1) + fibonacci(n - 2));

Console.WriteLine(fibonacci(50)); // rápido gracias a la memoización
```

## Async delegates

```csharp
// Los delegates pueden ser async
Func<string, Task<string>> fetchAsync = async url =>
{
    using var client = new HttpClient();
    return await client.GetStringAsync(url);
};

// Lista de operaciones async a ejecutar en paralelo
var urls = new[] { "https://a.com", "https://b.com", "https://c.com" };
var tareas = urls.Select(fetchAsync);
var resultados = await Task.WhenAll(tareas);

// Event handler async — tricky: los eventos son fire-and-forget
// Usa IAsyncEventHandler o Task.Run si necesitas async en event handlers
```
