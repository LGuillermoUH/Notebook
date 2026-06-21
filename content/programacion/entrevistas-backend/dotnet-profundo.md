---
title: "Preguntas de Entrevista — .NET Avanzado y ASP.NET Core"
description: "Preguntas profundas sobre threading, LINQ internals, Expression Trees, middleware vs filters, minimal APIs, gRPC, SignalR, Background Services, patrones de memoria y más."
topic: "Entrevistas"
tags: ["entrevista", "dotnet", "aspnet-core", "threading", "linq", "expression-trees", "signalr", "grpc", "background-service", "memoria"]
date: 2026-06-20
order: 5
---

## Threading y concurrencia

---

### ❓ ¿Cuál es la diferencia entre `lock`, `Monitor`, `Mutex` y `SemaphoreSlim`?

**Respuesta:**

```csharp
// lock — azúcar sintáctica sobre Monitor.Enter/Exit
// Solo funciona en el mismo proceso y mismo thread
private readonly object _lockObj = new();

lock (_lockObj) {
    // solo un thread a la vez puede estar aquí
}

// Monitor — más control: TryEnter con timeout, Pulse/Wait para señalización
bool acquired = Monitor.TryEnter(_lockObj, TimeSpan.FromMilliseconds(500));
if (acquired) {
    try { /* trabajo */ }
    finally { Monitor.Exit(_lockObj); }
}

// Mutex — funciona entre procesos (named mutex = visible en todo el sistema operativo)
// Mucho más lento que lock (es un objeto del kernel de OS)
using var mutex = new Mutex(initiallyOwned: false, name: "Global\\MiAppMutex");
if (mutex.WaitOne(TimeSpan.FromSeconds(5))) {
    try { /* solo un proceso a la vez */ }
    finally { mutex.ReleaseMutex(); }
}

// SemaphoreSlim — permite N threads simultáneos (no solo 1), ASYNC-compatible
private readonly SemaphoreSlim _sem = new(initialCount: 3, maxCount: 3);  // max 3 threads

await _sem.WaitAsync(cancellationToken);
try {
    await TrabajoAsync();
} finally {
    _sem.Release();
}

// Tabla de decisión:
// ¿Necesitas async?              → SemaphoreSlim
// ¿Un solo hilo a la vez (sync)?  → lock
// ¿N hilos a la vez?              → SemaphoreSlim(N, N)
// ¿Entre procesos distintos?      → Mutex (named)
```

---

### ❓ ¿Qué es `volatile` y cuándo usarlo?

**Respuesta:**

`volatile` garantiza que las lecturas y escrituras de un campo no sean reordenadas por el compilador o la CPU, y que siempre lean el valor más reciente de memoria principal (no de caché de CPU).

```csharp
// Sin volatile — el compilador puede optimizar y leer _running desde registro de CPU
// El loop podría nunca ver el cambio si otro thread lo modifica
private bool _running = true;

public void Detener() { _running = false; }

public void Loop() {
    while (_running) {  // podría ser un loop infinito en Release mode
        HacerAlgo();
    }
}

// Con volatile — garantiza que cada lectura va a memoria
private volatile bool _running = true;

// Pero volatile NO es suficiente para operaciones compuestas:
// ❌ volatile no garantiza atomicidad de read-modify-write
_counter++;  // volatile no protege esto (es read + increment + write, 3 ops)

// ✅ Para operaciones atómicas usar Interlocked
private int _counter = 0;
Interlocked.Increment(ref _counter);     // atómico: ++
Interlocked.Add(ref _counter, 5);        // atómico: += 5
Interlocked.CompareExchange(ref _counter, newVal, expected);  // CAS — Compare And Swap
long actual = Interlocked.Read(ref _counter64);  // lectura atómica de int64 en 32-bit
```

---

### ❓ ¿Qué es un deadlock en código async y cómo ocurre?

**Respuesta:**

El deadlock async clásico ocurre cuando se bloquea sincrónicamente un `Task` en un contexto que tiene `SynchronizationContext` (ASP.NET Classic, WPF, WinForms).

```csharp
// ASP.NET Framework (NO Core) — tiene SynchronizationContext por request
public ActionResult MiAccion() {
    // .Result bloquea el thread actual esperando que la Task termine
    var datos = ObtenerDatosAsync().Result;  // ❌ DEADLOCK
    return View(datos);
}

public async Task<List<Dato>> ObtenerDatosAsync() {
    await Task.Delay(100);  // cuando completa, quiere reanudar en el SynchronizationContext
    // PERO el SynchronizationContext está bloqueado por .Result arriba → deadlock
    return new List<Dato>();
}

// ¿Por qué NO ocurre en ASP.NET Core?
// ASP.NET Core NO tiene SynchronizationContext → await reanuda en cualquier ThreadPool thread
// → .Result no deadlock (aunque sigue siendo mala práctica)

// Cómo prevenir:
// 1. Siempre propagar async (la mejor solución)
public async Task<ActionResult> MiAccion() {
    var datos = await ObtenerDatosAsync();  // ✅
    return View(datos);
}

// 2. ConfigureAwait(false) en el método llamado
public async Task<List<Dato>> ObtenerDatosAsync() {
    await Task.Delay(100).ConfigureAwait(false);  // no intenta volver al SynchronizationContext
    return new List<Dato>();
}
```

---

### ❓ ¿Qué es `Channel<T>` y cuándo usarlo vs `ConcurrentQueue`?

**Respuesta:**

`Channel<T>` es una estructura de productor-consumidor async-first con backpressure integrada. `ConcurrentQueue<T>` es thread-safe pero no async — requiere polling.

```csharp
// ConcurrentQueue — necesitas poll activo (sleep/spin) para detectar nuevos items
var cola = new ConcurrentQueue<Trabajo>();

// Productor
cola.Enqueue(new Trabajo());

// Consumidor — necesita poll (ineficiente)
while (true) {
    if (cola.TryDequeue(out var trabajo)) {
        ProcesarAsync(trabajo);
    } else {
        await Task.Delay(100);  // polling → desperdicia CPU o añade latencia
    }
}

// Channel<T> — async nativo, sin polling, backpressure opcional
var channel = Channel.CreateBounded<Trabajo>(new BoundedChannelOptions(capacity: 1000) {
    FullMode = BoundedChannelFullMode.Wait   // el escritor espera si está lleno (backpressure)
    // FullMode = BoundedChannelFullMode.DropOldest  // descarta el más viejo si está lleno
});

// Productor (en controller)
[HttpPost("procesar")]
public async Task<IActionResult> Encolar([FromBody] SolicitudDto dto, CancellationToken ct) {
    if (!channel.Writer.TryWrite(new Trabajo(dto))) {
        return StatusCode(503, "Cola llena — intenta más tarde");  // backpressure → 503
    }
    return Accepted();
}

// Consumidor (BackgroundService)
await foreach (var trabajo in channel.Reader.ReadAllAsync(stoppingToken)) {
    await ProcesarAsync(trabajo);
}
```

---

## LINQ e Expression Trees

---

### ❓ ¿Cuál es la diferencia entre `IEnumerable<T>` e `IQueryable<T>`?

**Respuesta:**

```csharp
// IEnumerable<T> — ejecuta en memoria (LINQ to Objects)
IEnumerable<Usuario> usuarios = db.Usuarios.ToList();  // ← trae TODOS a memoria
var mayores = usuarios.Where(u => u.Edad > 30);        // filtra en C# (en memoria)
// SQL generado: SELECT * FROM Usuarios  (sin WHERE)

// IQueryable<T> — construye un árbol de expresión, traducido a SQL por el provider
IQueryable<Usuario> queryable = db.Usuarios;           // no ejecuta nada aún
var mayores = queryable.Where(u => u.Edad > 30);       // añade al árbol
var lista   = await mayores.ToListAsync();             // AHORA ejecuta el SQL
// SQL generado: SELECT * FROM Usuarios WHERE Edad > 30

// La diferencia en composición:
public IQueryable<Usuario> GetActivos() => db.Usuarios.Where(u => u.Activo);

// ✅ Composición eficiente — se añade al mismo query SQL
var admins = await GetActivos()
    .Where(u => u.Rol == "admin")
    .OrderBy(u => u.Nombre)
    .Take(10)
    .ToListAsync();
// SQL: SELECT TOP 10 * FROM Usuarios WHERE Activo=1 AND Rol='admin' ORDER BY Nombre

// ❌ Si hubiera retornado IEnumerable<Usuario>:
// public IEnumerable<Usuario> GetActivos() => db.Usuarios.Where(u => u.Activo).AsEnumerable();
// → Trae TODOS los usuarios activos a memoria, luego filtra en C#
```

---

### ❓ ¿Qué es un Expression Tree y cómo los usa EF Core?

**Respuesta:**

Un `Expression<Func<T, bool>>` no es código ejecutable — es una descripción en forma de árbol de la operación, que puede ser inspeccionada y traducida a otro lenguaje (SQL).

```csharp
// Func<T, bool> — código compilado ejecutable, no se puede traducir a SQL
Func<Usuario, bool> predFunc = u => u.Edad > 30;
// EF Core no puede saber qué significa — solo puede ejecutarlo en C#

// Expression<Func<T, bool>> — árbol de expresión, EF Core lo traduce a SQL
Expression<Func<Usuario, bool>> predExpr = u => u.Edad > 30;
// EF Core inspecciona el árbol: BinaryExpression(Property(u, Edad), GreaterThan, Constant(30))
// → Genera: WHERE Edad > 30

// Inspeccionar un Expression Tree
Expression<Func<int, int>> expr = x => x * 2 + 1;
// expr.Body → BinaryExpression (Add)
//   Left → BinaryExpression (Multiply)
//     Left → ParameterExpression (x)
//     Right → ConstantExpression (2)
//   Right → ConstantExpression (1)

// Construir Expression Trees en tiempo de ejecución — para filtros dinámicos
public IQueryable<T> AplicarFiltros<T>(IQueryable<T> query, Dictionary<string, object> filtros) {
    var parameter = Expression.Parameter(typeof(T), "x");

    foreach (var (campo, valor) in filtros) {
        var propiedad  = Expression.Property(parameter, campo);
        var constante  = Expression.Constant(valor);
        var igualdad   = Expression.Equal(propiedad, constante);
        var lambda     = Expression.Lambda<Func<T, bool>>(igualdad, parameter);
        query          = query.Where(lambda);
    }
    return query;
}

// Uso de Specification Pattern con Expression Trees
public class UsuariosActivosMayores30 : ISpecification<Usuario> {
    public Expression<Func<Usuario, bool>> Criteria =>
        u => u.Activo && u.Edad > 30;
}
```

---

### ❓ ¿Cuál es la diferencia entre `Select` y `SelectMany` en LINQ?

**Respuesta:**

```csharp
// Select — transforma cada elemento en un elemento (1:1)
var nombres = usuarios.Select(u => u.Nombre);  // IEnumerable<string>
var dtos    = usuarios.Select(u => new UsuarioDto(u.Id, u.Nombre));  // IEnumerable<UsuarioDto>

// SelectMany — aplana una secuencia de secuencias (1:N → aplanado)
var pedidosPorUsuario = usuarios.Select(u => u.Pedidos);  // IEnumerable<IEnumerable<Pedido>>
var todosPedidos = usuarios.SelectMany(u => u.Pedidos);   // IEnumerable<Pedido> — aplanado

// Ejemplo real: todas las etiquetas de todos los artículos (sin duplicados)
var todasEtiquetas = articulos
    .SelectMany(a => a.Tags)
    .Distinct()
    .OrderBy(t => t)
    .ToList();

// SelectMany con resultado compuesto (cartesiano)
var combinaciones = categorias.SelectMany(
    c => productos,
    (categoria, producto) => new { categoria.Nombre, producto.Id }
);

// En EF Core — SelectMany genera un JOIN
var itemsDeUsuario = db.Usuarios
    .Where(u => u.Id == userId)
    .SelectMany(u => u.Pedidos)
    .SelectMany(p => p.Items)
    .Where(i => i.Cantidad > 0)
    .ToListAsync();
// SQL: SELECT i.* FROM Usuarios u JOIN Pedidos p ON... JOIN PedidoItems i ON... WHERE...
```

---

## ASP.NET Core — Avanzado

---

### ❓ ¿Cuál es la diferencia entre Middleware y Filters?

**Respuesta:**

```
Middleware:
  → Intercepta CUALQUIER request antes de que llegue al routing
  → Opera sobre HttpContext directamente
  → No sabe nada de MVC/controllers/acciones
  → Ideal para: logging, autenticación, rate limiting, CORS, compresión

Filters:
  → Solo operan dentro del pipeline de MVC (controllers y actions)
  → Tienen acceso al contexto de MVC (ActionContext, ActionDescriptor, ModelState)
  → Tipos: Authorization, Resource, Action, Result, Exception
  → Ideal para: validación de modelo, logging de acciones, transformar resultados

Orden de ejecución:
  Request →
    [Middleware 1]
    [Middleware 2: UseAuthentication]
    [Middleware 3: UseAuthorization]
    [Middleware 4: UseRouting + MapControllers]
      [Authorization Filter]
      [Resource Filter - before]
        [Model Binding]
        [Action Filter - before]
          [Action Method]
        [Action Filter - after]
        [Result Filter - before]
          [IActionResult.ExecuteResultAsync]
        [Result Filter - after]
      [Resource Filter - after]
    [Exception Filter]
  Response ←
```

```csharp
// Action Filter — para lógica antes/después de una action específica
public class AuditFilterAttribute : ActionFilterAttribute {
    public override async Task OnActionExecutionAsync(
        ActionExecutingContext context,
        ActionExecutionDelegate next)
    {
        var usuario = context.HttpContext.User.Identity?.Name;
        var accion  = context.ActionDescriptor.DisplayName;
        _logger.LogInformation("Usuario {User} ejecuta {Action}", usuario, accion);

        var resultado = await next();  // ejecutar la action

        if (resultado.Exception is not null) {
            _logger.LogError(resultado.Exception, "Error en {Action}", accion);
        }
    }
}

// Exception Filter — para manejar excepciones de dominio y convertirlas a respuestas HTTP
public class DomainExceptionFilter : IExceptionFilter {
    public void OnException(ExceptionContext context) {
        if (context.Exception is NotFoundException ex) {
            context.Result = new NotFoundObjectResult(new ProblemDetails {
                Title  = "No encontrado",
                Detail = ex.Message,
                Status = 404
            });
            context.ExceptionHandled = true;
        }
    }
}
```

---

### ❓ ¿Cuándo usar Minimal APIs vs Controllers?

**Respuesta:**

```
Minimal APIs (app.MapGet, app.MapPost...):
  ✅ Endpoints simples con poca lógica
  ✅ Microservices pequeños, mejor rendimiento (menos overhead de MVC)
  ✅ Lógica en handlers inline o en clases ligeras
  ✅ OpenAPI/Swagger funciona bien con .WithOpenApi()
  ❌ Organización más difícil cuando hay muchos endpoints
  ❌ Filters de MVC no disponibles directamente (usar endpoint filters)
  ❌ Model binding avanzado requiere más trabajo manual

Controllers:
  ✅ Proyectos grandes con muchos endpoints y equipos grandes
  ✅ Model binding complejo, validación con [ApiController]
  ✅ Filters y attributes establecidos
  ✅ Más familiar para la mayoría de equipos .NET
  ❌ Más overhead (~15-20% más lento que Minimal APIs en benchmarks)
  ❌ Requiere más boilerplate
```

```csharp
// Minimal API con endpoint group (para organización)
var pedidosGroup = app.MapGroup("/api/pedidos")
    .RequireAuthorization()
    .WithTags("Pedidos")
    .AddEndpointFilter<ValidationFilter>();

pedidosGroup.MapGet("/",     async (IPedidoService svc) => await svc.GetAllAsync());
pedidosGroup.MapGet("/{id}", async (int id, IPedidoService svc) => {
    var pedido = await svc.GetByIdAsync(id);
    return pedido is null ? Results.NotFound() : Results.Ok(pedido);
});
pedidosGroup.MapPost("/",    async ([FromBody] CrearPedidoDto dto, IPedidoService svc) => {
    var id = await svc.CrearAsync(dto);
    return Results.CreatedAtRoute("GetPedido", new { id }, new { id });
});
```

---

### ❓ ¿Cómo implementarías un Background Service que use DbContext?

**Respuesta:**

`DbContext` es `Scoped` — no puede inyectarse en un `BackgroundService` que es `Singleton`. Hay que crear el scope manualmente.

```csharp
// ❌ NUNCA inyectar DbContext directamente en un BackgroundService
public class MiWorker : BackgroundService {
    private readonly AppDbContext _db;  // ❌ DbContext es Scoped, Worker es Singleton
    public MiWorker(AppDbContext db) => _db = db;
}

// ✅ Usar IServiceScopeFactory
public class PedidosWorker : BackgroundService {
    private readonly IServiceScopeFactory _factory;
    private readonly ILogger<PedidosWorker> _logger;

    public PedidosWorker(IServiceScopeFactory factory, ILogger<PedidosWorker> logger) {
        _factory = factory;
        _logger  = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken) {
        while (!stoppingToken.IsCancellationRequested) {
            await using var scope = _factory.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();

            var pedidosPendientes = await db.Pedidos
                .Where(p => p.Estado == "Pendiente" && p.CreadoEn < DateTime.UtcNow.AddMinutes(-5))
                .Take(100)
                .ToListAsync(stoppingToken);

            foreach (var pedido in pedidosPendientes) {
                try {
                    await ProcesarPedidoAsync(pedido, db, stoppingToken);
                } catch (Exception ex) {
                    _logger.LogError(ex, "Error procesando pedido {Id}", pedido.Id);
                }
            }

            await Task.Delay(TimeSpan.FromSeconds(30), stoppingToken);
        }
    }
}

// Registrar:
builder.Services.AddHostedService<PedidosWorker>();
```

---

### ❓ ¿Qué es la Output Cache y en qué se diferencia de Response Cache?

**Respuesta:**

```
Response Cache (cabeceras HTTP Cache-Control):
  → El CLIENTE (browser o proxy) cachea la respuesta
  → El servidor sigue recibiendo el request si la caché del cliente no tiene la respuesta
  → La caché vive fuera del servidor — no la puedes invalidar programáticamente
  → Funciona para: assets estáticos, datos públicos que cambian poco

Output Cache (ASP.NET Core 7+):
  → El SERVIDOR cachea la respuesta en memoria (o Redis)
  → El servidor devuelve la respuesta cacheada sin ejecutar el controlador
  → La puedes invalidar programáticamente por tag
  → Funciona para: APIs con datos que cambian pero quieres aliviar DB, dashboard público
```

```csharp
// Output Cache
builder.Services.AddOutputCache(options => {
    options.AddPolicy("productosPolicy", b => b
        .Expire(TimeSpan.FromMinutes(10))
        .SetVaryByQuery("categoria", "pagina")  // cachés distintos por query params
        .Tag("productos")  // para invalidación por grupo
    );
});

app.UseOutputCache();

[HttpGet]
[OutputCache(PolicyName = "productosPolicy")]
public async Task<IActionResult> GetProductos([FromQuery] string? categoria) {
    return Ok(await _repo.GetAsync(categoria));
}

// Invalidar el caché de productos cuando se actualiza uno
[HttpPut("{id}")]
public async Task<IActionResult> Update(int id, [FromBody] ProductoDto dto,
    IOutputCacheStore cacheStore, CancellationToken ct) {
    await _repo.UpdateAsync(id, dto);
    await cacheStore.EvictByTagAsync("productos", ct);  // invalida todos con tag "productos"
    return NoContent();
}
```

---

### ❓ ¿Cuándo usarías gRPC vs REST vs GraphQL?

**Respuesta:**

```
REST:
  ✅ APIs públicas o consumidas por clientes que no controlas
  ✅ El estándar de la industria — cualquier cliente puede consumirlo
  ✅ Fácil de cachear (GET), de explorar (Swagger)
  ❌ Over-fetching (traes más campos de los que necesitas)
  ❌ Under-fetching (necesitas múltiples requests para datos relacionados)

gRPC:
  ✅ Comunicación interna entre microservices (mismo datacenter)
  ✅ Muy alto rendimiento: HTTP/2 + Protobuf (binario, más pequeño que JSON)
  ✅ Streaming bidireccional nativo
  ✅ Contratos fuertes con .proto (code generation)
  ❌ No soportado directamente por browsers (necesita gRPC-Web proxy)
  ❌ Más difícil de debuggear (binario)
  ❌ Overhead de setup inicial

GraphQL:
  ✅ Cuando múltiples clientes (mobile, web, partner) necesitan subconjuntos distintos de datos
  ✅ El cliente especifica exactamente qué campos quiere → elimina over/under-fetching
  ✅ Ideal para BFFs (Backend For Frontend)
  ❌ Complejidad alta: N+1 en resolvers, caché más difícil, seguridad compleja
  ❌ Overhead de parsing y validación de queries

Regla práctica:
  Microservice interno → gRPC
  API pública/partner → REST
  App con múltiples tipos de cliente → GraphQL o BFF con REST
```

---

### ❓ ¿Qué es SignalR y cómo funciona internamente?

**Respuesta:**

SignalR es una librería de ASP.NET Core para comunicación bidireccional en tiempo real entre servidor y clientes. Abstrae el transporte subyacente.

```
Transportes que SignalR usa (en orden de preferencia):
  1. WebSockets — bidireccional full-duplex (mejor opción si disponible)
  2. Server-Sent Events — unidireccional servidor→cliente
  3. Long Polling — fallback: el cliente hace poll constante

SignalR elige automáticamente el mejor transporte disponible.

Escalado en múltiples instancias:
  Problema: el cliente A está conectado al Pod 1, el cliente B al Pod 2
  → El servidor no puede hacer broadcast a todos los clientes desde un solo pod
  Solución: Azure SignalR Service o Redis Backplane
  → Todos los pods publican a Redis → Redis distribuye a todos los pods → llega a todos los clientes
```

```csharp
// Hub — el punto central de comunicación
public class ChatHub : Hub {
    public async Task EnviarMensaje(string sala, string mensaje) {
        // Enviar a todos en el grupo "sala"
        await Clients.Group(sala).SendAsync("RecibirMensaje", new {
            Usuario  = Context.UserIdentifier,
            Mensaje  = mensaje,
            Timestamp = DateTime.UtcNow
        });
    }

    public override async Task OnConnectedAsync() {
        var sala = Context.GetHttpContext()?.Request.Query["sala"];
        if (!string.IsNullOrEmpty(sala)) await Groups.AddToGroupAsync(Context.ConnectionId, sala!);
        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception) {
        // Limpiar recursos del usuario desconectado
        await base.OnDisconnectedAsync(exception);
    }
}

// Enviar desde fuera del Hub (ej. desde un controller o BackgroundService)
public class NotificacionService {
    private readonly IHubContext<ChatHub> _hub;
    public async Task NotificarAsync(string usuarioId, string mensaje) {
        await _hub.Clients.User(usuarioId).SendAsync("Notificacion", mensaje);
    }
}

// Escalar con Azure SignalR Service
builder.Services.AddSignalR().AddAzureSignalR(connectionString);
```

---

### ❓ ¿Cómo implementas health checks en ASP.NET Core?

**Respuesta:**

```csharp
builder.Services.AddHealthChecks()
    // Check de la DB — ejecuta una query simple
    .AddSqlServer(
        connectionString: cs,
        healthQuery:      "SELECT 1",
        name:             "sql-server",
        tags:             ["readiness", "db"])
    // Check de Redis
    .AddRedis(redisCs, name: "redis", tags: ["readiness", "cache"])
    // Check de un servicio externo
    .AddUrlGroup(new Uri("https://api.externa.com/health"), name: "api-externa", tags: ["readiness"])
    // Check personalizado
    .AddCheck<DiskSpaceHealthCheck>("disk-space", tags: ["liveness"]);

// Dos endpoints: liveness (está vivo?) y readiness (puede recibir tráfico?)
app.MapHealthChecks("/health", new HealthCheckOptions {
    Predicate = _ => false  // sin checks — solo "el proceso está vivo"
});
app.MapHealthChecks("/health/ready", new HealthCheckOptions {
    Predicate = hc => hc.Tags.Contains("readiness"),
    ResponseWriter = UIResponseWriter.WriteHealthCheckUIResponse  // respuesta detallada JSON
}).RequireAuthorization("internal");

// Check personalizado
public class DiskSpaceHealthCheck : IHealthCheck {
    public Task<HealthCheckResult> CheckHealthAsync(
        HealthCheckContext context,
        CancellationToken ct = default)
    {
        var drive      = DriveInfo.GetDrives().FirstOrDefault(d => d.IsReady && d.Name == "C:\\");
        var porcentaje = drive is null ? 100 : (1.0 - (double)drive.AvailableFreeSpace / drive.TotalSize) * 100;

        return Task.FromResult(porcentaje switch {
            < 80 => HealthCheckResult.Healthy($"Disco al {porcentaje:F0}%"),
            < 95 => HealthCheckResult.Degraded($"Disco al {porcentaje:F0}% — espacio bajo"),
            _    => HealthCheckResult.Unhealthy($"Disco al {porcentaje:F0}% — crítico")
        });
    }
}
```

---

### ❓ ¿Cómo manejas la versión de APIs REST en ASP.NET Core?

**Respuesta:**

```csharp
// NuGet: Asp.Versioning.Mvc
builder.Services.AddApiVersioning(options => {
    options.DefaultApiVersion              = new ApiVersion(1, 0);
    options.AssumeDefaultVersionWhenUnspecified = true;
    options.ReportApiVersions              = true;  // X-API-Supported-Versions header
    options.ApiVersionReader               = ApiVersionReader.Combine(
        new UrlSegmentApiVersionReader(),           // /api/v1/usuarios
        new HeaderApiVersionReader("X-Api-Version"), // header
        new QueryStringApiVersionReader("api-version") // ?api-version=1.0
    );
}).AddApiExplorer(options => {
    options.GroupNameFormat           = "'v'VVV";  // v1, v2
    options.SubstituteApiVersionInUrl = true;
});

// Controller con versiones múltiples
[ApiController]
[Route("api/v{version:apiVersion}/[controller]")]
[ApiVersion("1.0")]
[ApiVersion("2.0")]
public class UsuariosController : ControllerBase {
    [HttpGet]
    [MapToApiVersion("1.0")]
    public async Task<IActionResult> GetV1() {
        return Ok(await _svc.GetV1Async());
    }

    [HttpGet]
    [MapToApiVersion("2.0")]
    public async Task<IActionResult> GetV2() {
        return Ok(await _svc.GetV2Async());  // respuesta enriquecida
    }
}

// Deprecar una versión (avisa al cliente pero sigue funcionando)
[ApiVersion("1.0", Deprecated = true)]
```

---

## Preguntas rápidas — .NET Avanzado

| Pregunta | Respuesta clave |
|---|---|
| ¿Qué es `IMemoryOwner<T>`? | Patrón de ownership para buffers de memoria. El owner es responsable de hacer Dispose, que devuelve el buffer al pool. Evita tener que rastrear manualmente quién posee el buffer. |
| ¿Diferencia entre `Task.WhenAll` y `Task.WhenAny`? | `WhenAll` espera que TODAS terminen (falla si alguna falla). `WhenAny` devuelve cuando la PRIMERA termina. Usar WhenAny para timeouts: `await Task.WhenAny(taskReal, Task.Delay(timeout))` |
| ¿Qué es `IAsyncEnumerable<T>`? | Permite `await foreach` sobre una secuencia que produce elementos de forma asíncrona. Ideal para streaming de datos de DB o APIs sin cargar todo en memoria. EF Core lo soporta con `.AsAsyncEnumerable()`. |
| ¿Para qué sirve `[ApiController]`? | Habilita: validación automática de ModelState (400 automático), binding de [FromBody] implícito, Problem Details automático en errores de validación, inferencia de fuente de binding. |
| ¿Qué hace `UseExceptionHandler` vs un try-catch global? | `UseExceptionHandler` captura excepciones de cualquier parte del pipeline, las loguea y devuelve una respuesta controlada. Es el punto correcto para centralizarlo — no middleware custom con try-catch. |
| ¿Qué es Polly y sus principales políticas? | Librería de resiliencia. Políticas: Retry (reintentar con backoff), CircuitBreaker (abrir tras N fallos), Timeout, Bulkhead (limitar concurrencia), Fallback (respuesta alternativa). En .NET 8+ integrado en Microsoft.Extensions.Http.Resilience. |
| ¿Para qué sirve `IHttpClientFactory`? | Gestiona el lifetime de los HttpMessageHandler subyacentes para evitar socket exhaustion (el problema de instanciar HttpClient directamente). También permite named/typed clients con configuración centralizada. |
| ¿Qué es el patrón Decorator en DI? | Envolver una implementación de una interfaz con otra que añade comportamiento (logging, caché, validación) sin modificar la original. En .NET se registra usando `services.Decorate<IServicio, ServicioConLogging>()` (con Scrutor). |
| ¿Qué es `IStartupFilter`? | Permite a librerías añadir middleware automáticamente al pipeline sin que el usuario tenga que llamar `app.UseX()`. Se ejecuta antes de `Configure`. |
| ¿Diferencia entre Singleton registrado en DI vs static? | Singleton DI: vida gestionada por el contenedor, reemplazable en tests con mock, puede tener dependencias inyectadas. Static: vive toda la vida del proceso, no reemplazable, no puede recibir dependencias por inyección. |
