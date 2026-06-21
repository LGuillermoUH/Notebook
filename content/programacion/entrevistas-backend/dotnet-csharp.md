---
title: "Preguntas de Entrevista — C# y .NET"
description: "Preguntas comunes sobre C#, CLR, garbage collector, async/await, dependency injection, Entity Framework Core y performance. Con respuestas detalladas y trampas frecuentes."
topic: "Entrevistas"
tags: ["entrevista", "csharp", "dotnet", "clr", "async", "ef-core", "di", "performance", "gc"]
date: 2026-06-20
order: 1
---

## C# — Tipos y lenguaje

---

### ❓ ¿Cuál es la diferencia entre `struct` y `class` en C#?

**Respuesta:**

| | `struct` (value type) | `class` (reference type) |
|---|---|---|
| Almacenamiento | Stack (o inline en el objeto padre) | Heap |
| Asignación | Copia el valor completo | Copia la referencia |
| Herencia | No puede heredar (solo implementar interfaces) | Sí |
| Nullable por defecto | No (`int` no puede ser null) | Sí |
| GC | No participa (en el stack) | El GC lo gestiona |

```csharp
// struct — cada asignación es una copia independiente
Point p1 = new Point(1, 2);
Point p2 = p1;       // copia
p2.X = 99;
Console.WriteLine(p1.X);  // sigue siendo 1

// class — ambas variables apuntan al mismo objeto
var u1 = new Usuario { Nombre = "Ana" };
var u2 = u1;         // misma referencia
u2.Nombre = "Luis";
Console.WriteLine(u1.Nombre);  // "Luis" — sorpresa!
```

**Trampa:** usa `struct` para tipos pequeños (< 16 bytes), inmutables y que se comparen por valor. Si el struct es grande, copiarlo es más caro que pasar una referencia.

---

### ❓ ¿Qué es `record` y cuándo usarlo en vez de `class`?

**Respuesta:**

`record` es una clase con igualdad por valor, inmutabilidad por defecto e implementaciones automáticas de `ToString`, `Equals`, `GetHashCode` y deconstrucción.

```csharp
// record class (referencia, igualdad por valor)
public record Punto(double X, double Y);

var p1 = new Punto(1, 2);
var p2 = new Punto(1, 2);
Console.WriteLine(p1 == p2);  // true — igualdad por valor, no por referencia

// with — crear copia modificada (non-destructive mutation)
var p3 = p1 with { X = 99 };
Console.WriteLine(p1.X);  // sigue siendo 1

// record struct — valor + igualdad por valor
public readonly record struct Color(byte R, byte G, byte B);
```

**Cuándo usar:**
- DTOs, modelos de dominio inmutables, objetos de configuración
- Cuando quieras igualdad por valor sin escribirla manualmente
- Evita records para entidades de EF Core (EF necesita setters y rastreo de cambios)

---

### ❓ ¿Qué es boxing y unboxing? ¿Por qué es un problema de performance?

**Respuesta:**

**Boxing** convierte un value type a `object` (se mueve al heap). **Unboxing** hace lo inverso.

```csharp
int numero = 42;
object boxed = numero;      // boxing — se copia al heap, asignación
int unboxed = (int)boxed;   // unboxing — se copia de vuelta al stack, cast

// Dónde ocurre sin que te des cuenta:
ArrayList lista = new ArrayList();
lista.Add(42);              // boxing implícito — ❌

// Solución: usar genéricos
List<int> listaGen = new List<int>();
listaGen.Add(42);           // sin boxing ✅

// Otro lugar común: string.Format vs interpolación con structs
Console.WriteLine("Valor: " + numero);    // boxing de `numero`
Console.WriteLine($"Valor: {numero}");    // NO hace boxing en C# moderno (usa spans internamente)
```

**Por qué importa:** boxing genera allocations en el heap → presión en el GC → pausas de recolección. En hot paths (bucles tight, parseo de alta frecuencia) es crítico eliminarlo.

---

### ❓ Explica la diferencia entre `==` y `Equals()` en C#.

**Respuesta:**

- `==` es un operador — puede ser sobrecargado. Para `string` compara valor; para clases sin sobrecarga compara referencia.
- `Equals()` es un método virtual — puede ser sobrerideen cualquier clase para igualdad personalizada.
- `object.ReferenceEquals(a, b)` — siempre compara referencias, nunca se puede sobrecargar.

```csharp
// string — tiene == y Equals sobrecargados para valor
string a = "hola";
string b = new string("hola".ToCharArray());
Console.WriteLine(a == b);              // true — mismo contenido
Console.WriteLine(ReferenceEquals(a, b)); // false — distintos objetos

// clase sin sobrecarga
var u1 = new Usuario { Id = 1 };
var u2 = new Usuario { Id = 1 };
Console.WriteLine(u1 == u2);     // false — compara referencia
Console.WriteLine(u1.Equals(u2)); // false — implementación base de object

// record — sobrerides automáticos
var p1 = new Punto(1, 2);
var p2 = new Punto(1, 2);
Console.WriteLine(p1 == p2);     // true — igualdad por valor
```

---

### ❓ ¿Qué es `IDisposable` y el patrón `using`?

**Respuesta:**

`IDisposable.Dispose()` libera recursos no gestionados (conexiones de red, handles de archivos, handles de sistema operativo) de forma determinista — sin esperar al GC.

```csharp
// using — llama Dispose() automáticamente al salir del bloque, aunque haya excepción
using var conn = new SqlConnection(connectionString);
await conn.OpenAsync();
// ... al salir del scope, conn.Dispose() se llama

// Equivalente a:
var conn = new SqlConnection(connectionString);
try { await conn.OpenAsync(); ... }
finally { conn.Dispose(); }

// Implementación correcta del patrón Dispose
public class RecursoGestionado : IDisposable {
    private bool _disposed = false;
    private SqlConnection? _conn;
    private SafeHandle? _handle;  // recurso no gestionado

    public void Dispose() {
        Dispose(disposing: true);
        GC.SuppressFinalize(this);  // evitar que el GC llame al finalizer si ya dispusimos
    }

    protected virtual void Dispose(bool disposing) {
        if (_disposed) return;
        if (disposing) {
            _conn?.Dispose();   // liberar recursos gestionados
        }
        _handle?.Dispose();     // siempre liberar no gestionados
        _disposed = true;
    }

    ~RecursoGestionado() { Dispose(disposing: false); }  // finalizer como red de seguridad
}
```

**Trampa:** `Dispose()` no es lo mismo que destruir el objeto — el objeto sigue en memoria hasta que el GC lo recolecta. `Dispose` libera los recursos que el objeto sostiene.

---

## CLR y Garbage Collector

---

### ❓ ¿Cómo funciona el Garbage Collector de .NET?

**Respuesta:**

El GC de .NET es generacional. Divide el heap en 3 generaciones:

```
Gen 0 — objetos nuevos (< ~256 KB)
         Recolectado frecuentemente y rápido
         La mayoría de objetos muere aquí (hipótesis generacional)

Gen 1 — objetos que sobrevivieron una recolección de Gen 0
         Buffer entre Gen 0 y Gen 2

Gen 2 — objetos de larga vida (caches, singletons, statics)
         Recolectado raramente — pausas más largas

LOH    — objetos grandes (≥ 85,000 bytes)
         No se compacta por defecto → fragmentación
         Solo se recolecta con Gen 2
```

```csharp
// Forzar GC (nunca en producción — solo para tests)
GC.Collect(generation: 2, GCCollectionMode.Forced, blocking: true);

// Ver cuántas veces se recolectó cada generación
Console.WriteLine(GC.CollectionCount(0));  // gen 0
Console.WriteLine(GC.CollectionCount(1));  // gen 1
Console.WriteLine(GC.CollectionCount(2));  // gen 2

// Presión del GC — clave para performance
GC.GetTotalMemory(forceFullCollection: false)
GC.GetAllocatedBytesForCurrentThread()
```

**Lo que busca el entrevistador:** que entiendas por qué evitar allocations en hot paths (BenchmarkDotNet, ArrayPool, Span\<T\>) y que las pausas de GC son el coste oculto de crear muchos objetos.

---

### ❓ ¿Qué es `Span<T>` y cuándo usarlo?

**Respuesta:**

`Span<T>` es una vista sobre memoria contigua (array, stack, memoria no gestionada) sin copiar datos. Es un `ref struct` — solo puede vivir en el stack.

```csharp
string texto = "2026-06-20";

// ❌ Substring — crea una nueva string en el heap (allocation)
string año = texto.Substring(0, 4);

// ✅ Span — vista sobre los primeros 4 chars sin allocation
ReadOnlySpan<char> año = texto.AsSpan(0, 4);
int parsed = int.Parse(año);  // la mayoría de APIs de parsing aceptan Span<char>

// Parsear CSV sin allocations
void ProcesarLinea(ReadOnlySpan<char> linea) {
    int comma = linea.IndexOf(',');
    var nombre = linea[..comma];
    var edad   = linea[(comma + 1)..];
    Console.WriteLine($"{nombre}: {int.Parse(edad)}");
}

// ArrayPool — reutilizar arrays del pool en vez de allocarlos
byte[] buffer = ArrayPool<byte>.Shared.Rent(4096);
try {
    int leidos = await stream.ReadAsync(buffer.AsMemory(0, 4096));
    ProcesarBuffer(buffer.AsSpan(0, leidos));
} finally {
    ArrayPool<byte>.Shared.Return(buffer);
}
```

**Cuándo NO usar:** cuando necesitas almacenar la referencia en un campo de clase o pasar a un método async — usa `Memory<T>` en su lugar.

---

## Async / Await

---

### ❓ ¿Cuál es la diferencia entre `Task` y `ValueTask`?

**Respuesta:**

`Task` siempre aloca un objeto en el heap. `ValueTask` puede completarse sin allocation si el resultado ya está disponible de forma sincrónica.

```csharp
// Task — siempre aloca aunque el resultado esté en caché
public async Task<int> ObtenerAsync() {
    if (_cache.TryGetValue("key", out int valor)) return valor;  // allocation de Task de todas formas
    return await _db.ObtenerAsync();
}

// ValueTask — sin allocation cuando el resultado ya está disponible
public async ValueTask<int> ObtenerAsync() {
    if (_cache.TryGetValue("key", out int valor)) return valor;  // sin allocation
    return await _db.ObtenerAsync();
}

// ValueTask<T> — puede retornarse con un valor sin async machinery:
public ValueTask<int> ObtenerRapido(bool usarCache) {
    if (usarCache) return ValueTask.FromResult(42);  // sin Task, sin allocation
    return new ValueTask<int>(ObtenerDesdeDBAync());
}
```

**Regla:** usa `Task` por defecto. Usa `ValueTask` en APIs de alta frecuencia donde el camino sincrónico (cache hit, etc.) ocurre frecuentemente.

**Trampa:** nunca awaites un `ValueTask` más de una vez — no está diseñado para eso.

---

### ❓ ¿Qué hace `ConfigureAwait(false)` y cuándo usarlo?

**Respuesta:**

Por defecto, `await` captura el `SynchronizationContext` actual y reanuda la ejecución en ese contexto (en ASP.NET Framework antiguo era el context HTTP; en WPF es el UI thread).

`ConfigureAwait(false)` dice "no necesito reanudar en el contexto original — reanudar en cualquier thread del pool".

```csharp
// ✅ En librerías y código de librería — siempre usar ConfigureAwait(false)
public async Task<Data> ObtenerDatosAsync() {
    var response = await _http.GetAsync(url).ConfigureAwait(false);
    var content  = await response.Content.ReadAsStringAsync().ConfigureAwait(false);
    return JsonSerializer.Deserialize<Data>(content);
}

// En ASP.NET Core — no hay SynchronizationContext, así que ConfigureAwait(false)
// no hace diferencia funcional, pero es buena práctica para librerías
```

**Deadlock clásico (ASP.NET Framework / WPF):**

```csharp
// ❌ Deadlock: el thread UI espera bloqueado, pero el await quiere reanudar en el thread UI
var resultado = ObtenerDatosAsync().Result;  // .Result bloquea el thread UI
// El await de dentro necesita el thread UI para reanudar → deadlock

// ✅ Solución A: propagar async hasta arriba
var resultado = await ObtenerDatosAsync();

// ✅ Solución B: ConfigureAwait(false) dentro del método
var resultado = ObtenerDatosAsync().Result;  // funciona si el método usa ConfigureAwait(false)
```

---

### ❓ ¿Cuándo usar `CancellationToken`?

**Respuesta:**

En toda operación async que pueda tardar tiempo indefinido. Permite cancelar la operación de forma cooperativa desde el llamador.

```csharp
// En el controlador — ASP.NET Core inyecta el token que se cancela si el cliente desconecta
[HttpGet("datos")]
public async Task<IActionResult> GetDatos(CancellationToken ct) {
    var datos = await _repo.ObtenerAsync(ct);
    return Ok(datos);
}

// En el repo — propagar el token
public async Task<List<Dato>> ObtenerAsync(CancellationToken ct = default) {
    return await _db.Datos
        .AsNoTracking()
        .ToListAsync(ct);  // EF Core, HttpClient, etc. aceptan CancellationToken
}

// Crear tokens con timeout
using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(5));
try {
    var resultado = await OperacionLentaAsync(cts.Token);
} catch (OperationCanceledException) {
    // timeout o cancelación
}

// Combinar tokens — si cualquiera cancela, el combinado también
using var linked = CancellationTokenSource.CreateLinkedTokenSource(ct, otroToken);
```

---

### ❓ ¿Por qué `async void` es peligroso?

**Respuesta:**

`async void` no puede ser awaited. Las excepciones que lanza no pueden ser capturadas por el llamador — caen al `SynchronizationContext` de la aplicación y crashean el proceso.

```csharp
// ❌ async void — excepción no capturable
async void ProcesarAsync() {
    await Task.Delay(100);
    throw new Exception("Error!");  // nadie puede capturar esto desde fuera
}

try {
    ProcesarAsync();  // no se puede await
} catch {
    // NUNCA llega aquí — la excepción ocurre en otro contexto
}

// ✅ async Task — excepción propagada correctamente
async Task ProcesarAsync() {
    await Task.Delay(100);
    throw new Exception("Error!");
}

try {
    await ProcesarAsync();  // la excepción se captura aquí
} catch (Exception ex) { ... }

// Única excepción válida para async void: event handlers
button.Click += async (sender, e) => {
    await GuardarAsync();  // aquí es aceptable porque la firma del evento lo requiere
};
```

---

## Dependency Injection

---

### ❓ ¿Cuál es la diferencia entre Singleton, Scoped y Transient?

**Respuesta:**

```
Singleton  → una sola instancia para toda la vida de la aplicación
Scoped     → una instancia por request HTTP (o por scope creado manualmente)
Transient  → nueva instancia cada vez que se pide
```

```csharp
builder.Services.AddSingleton<IConfigService, ConfigService>();    // una para siempre
builder.Services.AddScoped<IDbContext, AppDbContext>();             // una por request
builder.Services.AddTransient<IEmailSender, EmailSender>();        // nueva cada vez
```

**El Captive Dependency — trampa más común:**

```csharp
// ❌ Un Singleton tiene una dependencia Scoped → problema
// El Scoped se crea UNA vez y queda capturado en el Singleton
// → la conexión a DB nunca se renueva, EF Core rompe
public class CacheService {  // Singleton
    private readonly AppDbContext _db;  // Scoped ← CAPTIVE DEPENDENCY
    public CacheService(AppDbContext db) => _db = db;
}

// ✅ Usar IServiceScopeFactory para crear scopes manualmente desde un Singleton
public class CacheService {  // Singleton
    private readonly IServiceScopeFactory _factory;
    public CacheService(IServiceScopeFactory factory) => _factory = factory;

    public async Task RefrescarAsync() {
        await using var scope = _factory.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        _datos = await db.Datos.ToListAsync();
    }
}
```

---

### ❓ ¿Cómo funciona el pipeline de middleware en ASP.NET Core?

**Respuesta:**

El middleware forma una cadena. Cada pieza puede ejecutar código antes y después de llamar a `next()`. El orden en que se registran importa.

```csharp
// El orden correcto en ASP.NET Core importa
app.UseExceptionHandler("/error");  // 1. primero — captura excepciones de todo lo que sigue
app.UseHttpsRedirection();          // 2.
app.UseStaticFiles();               // 3.
app.UseRouting();                   // 4. antes de autenticación
app.UseCors();                      // 5. antes de auth
app.UseAuthentication();            // 6. identifica al usuario
app.UseAuthorization();             // 7. verifica permisos
app.MapControllers();               // 8. ejecuta el endpoint

// Middleware personalizado
public class TimingMiddleware {
    private readonly RequestDelegate _next;
    public TimingMiddleware(RequestDelegate next) => _next = next;

    public async Task InvokeAsync(HttpContext context) {
        var sw = Stopwatch.StartNew();
        await _next(context);              // llamar al siguiente — aquí "pasan" todos los demás
        sw.Stop();
        context.Response.Headers["X-Elapsed"] = sw.ElapsedMilliseconds.ToString();
    }
}

// Diferencia entre middleware y filter:
// Middleware: opera sobre cualquier request (incluyendo statics, no-routing)
// Filter: opera dentro del pipeline de MVC/controllers (conoce el contexto de acción)
```

---

## Entity Framework Core

---

### ❓ ¿Cuál es la diferencia entre tracking y no-tracking en EF Core?

**Respuesta:**

EF Core rastrea los objetos que devuelve para detectar cambios al llamar `SaveChanges()`. `AsNoTracking()` desactiva ese rastreo.

```csharp
// ❌ Con tracking — EF crea un ChangeTracker entry por cada entidad
// Coste: memoria + CPU para comparar estado en SaveChanges
var usuarios = await db.Usuarios.ToListAsync();  // rastreados

// ✅ Sin tracking — para consultas de solo lectura (GET endpoints, reportes)
var usuarios = await db.Usuarios
    .AsNoTracking()
    .ToListAsync();  // ~30% más rápido en consultas grandes

// AsNoTrackingWithIdentityResolution — sin tracking pero sin entidades duplicadas
// (si la misma entidad aparece en múltiples relaciones, EF la instancia una sola vez)
var pedidos = await db.Pedidos
    .Include(p => p.Items)
    .AsNoTrackingWithIdentityResolution()
    .ToListAsync();
```

**Regla:**
- `AsNoTracking()` para toda consulta de lectura (GET)
- Con tracking solo cuando vayas a modificar y llamar `SaveChanges()`

---

### ❓ ¿Cómo evitar el problema N+1 en EF Core?

**Respuesta:**

El N+1 ocurre cuando cargas una lista y luego accedes a una propiedad de navegación de cada elemento, generando 1 query para la lista + N queries adicionales.

```csharp
// ❌ N+1 — lazy loading activado, genera 1 + N queries
var pedidos = await db.Pedidos.ToListAsync();
foreach (var p in pedidos) {
    Console.WriteLine(p.Cliente.Nombre);  // cada acceso genera otra query
}

// ✅ Eager loading con Include — 1 query con JOIN
var pedidos = await db.Pedidos
    .Include(p => p.Cliente)
    .Include(p => p.Items)
        .ThenInclude(i => i.Producto)
    .ToListAsync();

// ✅ Proyección con Select — solo traer los campos necesarios
var dto = await db.Pedidos
    .Select(p => new PedidoResumenDto {
        Id           = p.Id,
        ClienteNombre = p.Cliente.Nombre,  // EF genera el JOIN automáticamente
        Total        = p.Items.Sum(i => i.Precio * i.Cantidad)
    })
    .ToListAsync();

// Detectar N+1 — habilitar logging de EF Core
builder.Services.AddDbContext<AppDbContext>(options => options
    .UseSqlServer(cs)
    .LogTo(Console.WriteLine, LogLevel.Information)
    .EnableSensitiveDataLogging());  // solo en desarrollo
```

---

### ❓ ¿Cómo manejas transacciones en EF Core?

**Respuesta:**

```csharp
// Opción A — SaveChanges es atómico para un solo DbContext
// Múltiples cambios al mismo DbContext → una sola transacción
db.Pedidos.Add(nuevoPedido);
db.Inventario.Update(stock);
await db.SaveChangesAsync();  // todo o nada

// Opción B — transacción explícita (para múltiples SaveChanges o múltiples contextos)
await using var transaction = await db.Database.BeginTransactionAsync();
try {
    db.Pedidos.Add(nuevoPedido);
    await db.SaveChangesAsync();

    db.Inventario.Update(stock);
    await db.SaveChangesAsync();

    await transaction.CommitAsync();
} catch {
    await transaction.RollbackAsync();
    throw;
}

// Opción C — IDbContextTransaction con savepoints
await using var tx = await db.Database.BeginTransactionAsync();
try {
    // ... operaciones ...
    await tx.CreateSavepointAsync("antes_del_email");
    await EnviarEmailAsync();  // si esto falla, rollback al savepoint
    await tx.CommitAsync();
} catch (EmailException) {
    await tx.RollbackToSavepointAsync("antes_del_email");
    await tx.CommitAsync();  // guardar el resto aunque el email fallara
}
```

---

## Performance

---

### ❓ ¿Cuándo usar `IMemoryCache` vs `IDistributedCache`?

**Respuesta:**

```
IMemoryCache:
  ✅ In-process — el más rápido (nanosegundos)
  ✅ Puede cachear cualquier tipo (objetos .NET)
  ❌ Local a cada instancia — en múltiples pods, cada uno tiene su propia caché
  ❌ Se pierde al reiniciar la app
  → Usar para datos que cada instancia puede calcular independientemente
    (configuraciones, catálogos pequeños, resultados de cálculos)

IDistributedCache (Redis):
  ✅ Compartida entre todas las instancias — consistente en un cluster
  ✅ Persiste reinicios
  ❌ Más lenta (microsegundos de red)
  ❌ Solo bytes — hay que serializar/deserializar
  → Usar para sesiones de usuario, tokens, datos que deben ser consistentes
    entre instancias
```

```csharp
// IMemoryCache — directo
_cache.Set("clave", valor, TimeSpan.FromMinutes(5));
_cache.TryGetValue("clave", out MiTipo? valor);

// IDistributedCache — serialización manual
var bytes = JsonSerializer.SerializeToUtf8Bytes(valor);
await _cache.SetAsync("clave", bytes, new DistributedCacheEntryOptions {
    AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(5)
});
var stored = await _cache.GetAsync("clave");
var obj = stored is null ? null : JsonSerializer.Deserialize<MiTipo>(stored);
```

---

### ❓ ¿Cómo evitar el Cache Stampede?

**Respuesta:**

Ocurre cuando muchas peticiones llegan a la vez con la caché vacía → todas van a DB simultáneamente → la DB se satura.

```csharp
// SemaphoreSlim por clave — solo un thread reconstruye la caché a la vez
private readonly ConcurrentDictionary<string, SemaphoreSlim> _locks = new();

public async Task<T?> GetOrCreateAsync<T>(string key, Func<Task<T>> factory, TimeSpan ttl) {
    if (_cache.TryGetValue(key, out T? cached)) return cached;

    var semaphore = _locks.GetOrAdd(key, _ => new SemaphoreSlim(1, 1));
    await semaphore.WaitAsync();
    try {
        // Double-check tras adquirir el lock — otro thread puede haber llenado la caché
        if (_cache.TryGetValue(key, out cached)) return cached;

        var valor = await factory();
        _cache.Set(key, valor, ttl);
        return valor;
    } finally {
        semaphore.Release();
        _locks.TryRemove(key, out _);
    }
}
```

---

## Preguntas de concepto rápido

| Pregunta | Respuesta clave |
|---|---|
| ¿Diferencia entre `throw` y `throw ex`? | `throw` preserva el stack trace original; `throw ex` lo resetea al punto actual |
| ¿Qué es covarianza y contravarianza? | `IEnumerable<out T>` covariante (puedes devolver subtipo); `Action<in T>` contravariante (puedes aceptar supertipo) |
| ¿Para qué sirve `yield return`? | Crea un iterador lazy — el cuerpo se ejecuta a demanda al iterar, sin materializar toda la colección |
| ¿Diferencia entre `IEnumerable` e `IQueryable`? | `IEnumerable` ejecuta en memoria; `IQueryable` traduce expresiones a SQL (EF Core) |
| ¿Qué hace `sealed`? | Impide que una clase sea heredada; también puede usarse en métodos override para impedir que subclases lo overrideen |
| ¿Para qué es `partial class`? | Dividir la definición de una clase en múltiples archivos — usado por source generators y el diseñador de WinForms |
| ¿Qué es `HttpClientFactory`? | Gestiona el ciclo de vida de `HttpClient` para evitar socket exhaustion; recicla los handlers subyacentes |
| ¿Diferencia entre `Task.Run` y `Task.Factory.StartNew`? | `Task.Run` usa el ThreadPool con opciones seguras por defecto; `StartNew` tiene más opciones pero requiere conocer sus defaults peligrosos |
| ¿Qué es el `IHostedService`? | Permite ejecutar trabajo en background durante la vida de la aplicación; `BackgroundService` es su implementación base |
| ¿Para qué sirve `IOptions<T>`? | Patrón de configuración tipada — inyecta secciones de `appsettings.json` como objetos POCO con validación |
