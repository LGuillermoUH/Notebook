---
title: "Async / Await"
description: "Programación asíncrona en .NET: Task, CancellationToken, deadlocks, ValueTask y los errores más comunes."
topic: ".NET"
tags: ["csharp", "async", "await", "task", "concurrencia", "cancellationtoken"]
date: 2026-06-12
order: 5
---

## Por qué async

Cuando un programa hace una operación de I/O (red, disco, base de datos), el thread queda bloqueado esperando la respuesta. En un servidor con 1000 peticiones concurrentes, bloquear threads es un desperdicio enorme.

Con async/await, el thread **no se bloquea**: mientras espera la I/O, queda libre para procesar otras peticiones. El runtime retoma la ejecución en el punto correcto cuando la I/O termina.

```
Thread bloqueado (sync):
 Thread 1: [════ trabajo ════][█████████ espera I/O █████████][════ trabajo ════]

Thread liberado (async):
 Thread 1: [════ trabajo ════][awaits...][otras peticiones...][════ continúa ════]
```

## Task y Task\<T\>

`Task` representa una operación asíncrona que no devuelve valor. `Task<T>` devuelve un valor de tipo `T` cuando completa.

```csharp
// Método async — siempre devuelve Task, Task<T>, void (evitar) o ValueTask
public async Task<string> ObtenerHtmlAsync(string url)
{
    using var client = new HttpClient();
    string html = await client.GetStringAsync(url);   // libera el thread aquí
    return html;  // el compilador envuelve esto en Task<string>
}

// Llamar a un método async — siempre con await
public async Task ProcesarAsync()
{
    string html = await ObtenerHtmlAsync("https://ejemplo.com");
    Console.WriteLine(html.Length);
}
```

El modificador `async` en la firma le dice al compilador que transforme el método en una máquina de estados. El `await` es el punto de suspensión: el método devuelve el control al llamador y se reanuda cuando el Task completa.

## ConfigureAwait

Cuando `await` reanuda un método, por defecto intenta continuar en el **mismo contexto de sincronización** (el UI thread en WinForms/WPF, o el contexto de petición en ASP.NET clásico). Esto puede causar deadlocks.

```csharp
// En bibliotecas de clase — siempre usar ConfigureAwait(false)
public async Task<byte[]> LeerArchivoAsync(string ruta)
{
    return await File.ReadAllBytesAsync(ruta).ConfigureAwait(false);
    // false = no necesito volver al contexto original, cualquier thread vale
}

// En código de aplicación (controllers, UI) — puedes omitir ConfigureAwait
// porque necesitas el contexto (acceder a HttpContext, actualizar UI, etc.)
public async Task<IActionResult> GetAsync(int id)
{
    var item = await _repo.ObtenerAsync(id);  // sin ConfigureAwait(false)
    return Ok(item);
}
```

En ASP.NET Core (no ASP.NET clásico) no hay SynchronizationContext, así que `ConfigureAwait` no importa para deadlocks. Pero en bibliotecas de NuGet que pueden usarse en cualquier contexto, siempre ponlo.

## CancellationToken

Toda operación asíncrona larga debería aceptar un `CancellationToken` para permitir cancelación cooperativa.

```csharp
public async Task<List<Producto>> BuscarAsync(
    string termino,
    CancellationToken cancellationToken = default)
{
    // Pasa el token a TODAS las operaciones asíncronas internas
    return await _db.Productos
        .Where(p => p.Nombre.Contains(termino))
        .ToListAsync(cancellationToken);
}

// En un controller — ASP.NET Core pasa automáticamente el token de la petición
[HttpGet]
public async Task<IActionResult> Buscar(string q, CancellationToken ct)
{
    var resultados = await _servicio.BuscarAsync(q, ct);
    return Ok(resultados);
}

// Cancelación manual con timeout
using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(30));
try
{
    var datos = await ObtenerDatosAsync(cts.Token);
}
catch (OperationCanceledException)
{
    Console.WriteLine("Operación cancelada por timeout");
}
```

Cuando el usuario cancela la petición (cierra el navegador), ASP.NET Core cancela automáticamente el token. Si tus métodos lo propagan, la query a la DB se cancela, liberando recursos.

## Ejecutar operaciones en paralelo

```csharp
// ❌ Secuencial — cada await espera al anterior
var usuario  = await ObtenerUsuarioAsync(id);        // 200ms
var pedidos  = await ObtenerPedidosAsync(id);        // 300ms
var historial = await ObtenerHistorialAsync(id);     // 150ms
// Total: ~650ms

// ✅ Paralelo — los tres inician al mismo tiempo
var taskUsuario   = ObtenerUsuarioAsync(id);
var taskPedidos   = ObtenerPedidosAsync(id);
var taskHistorial = ObtenerHistorialAsync(id);

await Task.WhenAll(taskUsuario, taskPedidos, taskHistorial);
// Total: ~300ms (el más lento)

var usuario   = await taskUsuario;
var pedidos   = await taskPedidos;
var historial = await taskHistorial;
```

```csharp
// Task.WhenAny — el primero que complete
var tareas = new[] { BuscarEnCacheAsync(), BuscarEnBDAsync() };
var primera = await Task.WhenAny(tareas);
var resultado = await primera;  // obtener el valor de la tarea ganadora
```

## Los errores más comunes

### async void — el peor antipatrón

```csharp
// ❌ async void — las excepciones no se pueden capturar, crashea el proceso
public async void ManejarEventoClick(object sender, EventArgs e)
{
    await HacerAlgoAsync(); // si lanza, nadie lo atrapa
}

// ✅ Siempre async Task (excepto event handlers donde no hay alternativa)
public async Task ManejarEventoAsync()
{
    await HacerAlgoAsync();
}

// Para event handlers, captura la excepción internamente
private async void Button_Click(object sender, EventArgs e)
{
    try { await ProcesarAsync(); }
    catch (Exception ex) { MostrarError(ex); }
}
```

### Bloqueo síncrono sobre código async — deadlock

```csharp
// ❌ .Result y .Wait() bloquean el thread síncrono mientras esperan el Task
// En contextos con SynchronizationContext esto causa DEADLOCK
var resultado = ObtenerDatosAsync().Result;  // deadlock potencial
ObtenerDatosAsync().Wait();                  // deadlock potencial

// ✅ Si DEBES llamar async desde sync (código legado), usa GetAwaiter().GetResult()
// solo desde threads sin SynchronizationContext
var resultado = Task.Run(() => ObtenerDatosAsync()).GetAwaiter().GetResult();
// o mejor: haz el método llamador también async
```

### No awaitar y perder excepciones

```csharp
// ❌ Fire-and-forget — si lanza, nadie lo sabe
_ = EnviarEmailAsync(usuario);  // si falla, silencio total

// ✅ Si de verdad quieres fire-and-forget, maneja la excepción
_ = EnviarEmailAsync(usuario).ContinueWith(t =>
{
    if (t.IsFaulted)
        _logger.LogError(t.Exception, "Error enviando email");
}, TaskContinuationOptions.OnlyOnFaulted);
```

## ValueTask: para hot paths

`Task` siempre aloja en el heap, incluso cuando el resultado está disponible de forma síncrona (cache hit). `ValueTask` evita esa alocación.

```csharp
public async ValueTask<string?> ObtenerDeCache(string key)
{
    // Si está en caché, retorno síncrono sin alocación de Task
    if (_cache.TryGetValue(key, out var valor))
        return valor;

    // Si no está en caché, operación asíncrona normal
    var resultado = await _db.ObtenerAsync(key);
    _cache.Set(key, resultado);
    return resultado;
}
```

Usa `ValueTask` solo cuando el path síncrono sea frecuente y el rendimiento sea crítico. Para el 90% del código, `Task` es mejor por su API más completa y menos restricciones.

## Sincronización en código concurrente

Cuando múltiples tasks acceden a estado compartido, necesitas sincronización:

```csharp
// SemaphoreSlim — el mutex async de .NET
private readonly SemaphoreSlim _semaforo = new(1, 1);

public async Task<string> ObtenerConLock(string key)
{
    await _semaforo.WaitAsync();
    try
    {
        if (_cache.TryGetValue(key, out var cached)) return cached;
        var valor = await _db.ObtenerAsync(key);
        _cache[key] = valor;
        return valor;
    }
    finally
    {
        _semaforo.Release();
    }
}

// Para limitar concurrencia máxima
var semaforo = new SemaphoreSlim(10);  // máximo 10 operaciones paralelas

var tareas = urls.Select(async url =>
{
    await semaforo.WaitAsync();
    try    { return await DescargarAsync(url); }
    finally { semaforo.Release(); }
});

var resultados = await Task.WhenAll(tareas);
```

## IAsyncEnumerable: streams asíncronos

Para devolver secuencias de datos que se producen de forma asíncrona:

```csharp
// Produce elementos uno a uno sin esperar a tener todos
public async IAsyncEnumerable<Producto> StreamProductosAsync(
    [EnumeratorCancellation] CancellationToken ct = default)
{
    await foreach (var batch in _db.Productos.AsAsyncEnumerable().WithCancellation(ct))
    {
        yield return batch;
    }
}

// Consumir el stream
await foreach (var producto in StreamProductosAsync(cancellationToken))
{
    await ProcesarAsync(producto);
}
```

Ideal para exportaciones masivas, procesamiento de archivos grandes y feeds en tiempo real donde no puedes (o no quieres) cargar todo en memoria.
