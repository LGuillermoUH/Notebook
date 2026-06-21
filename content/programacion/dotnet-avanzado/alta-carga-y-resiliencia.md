---
title: "APIs bajo Alta Carga y Resiliencia"
description: "Rate limiting, circuit breakers con Polly, backpressure con Channels, graceful degradation, load shedding y health checks para APIs que sobreviven picos de tráfico."
topic: ".NET Avanzado"
tags: ["rate-limiting", "polly", "circuit-breaker", "resiliencia", "backpressure", "channels", "health-checks", "graceful-degradation"]
date: 2026-06-20
order: 11
---

## El problema de la alta carga

Una API en producción recibe tráfico irregular: el 90% del tiempo está cómoda, y el 10% restante llega un pico que multiplica las requests por 10x. Sin estrategias de resiliencia, ese pico puede colapsar todo el sistema — la API, la BD y los servicios downstream.

El objetivo no es procesar infinitas requests. Es **fallar de forma controlada**: rechazar lo que no se puede procesar, proteger los recursos críticos y recuperarse solo cuando la carga baje.

## Rate Limiting — limitar requests por cliente

ASP.NET Core 7+ incluye rate limiting integrado sin librerías externas.

### Rate Limiting con múltiples políticas

```csharp
builder.Services.AddRateLimiter(opts =>
{
    opts.RejectionStatusCode = StatusCodes.Status429TooManyRequests;

    // Política global: Fixed Window — máximo 100 req/minuto por IP
    opts.AddFixedWindowLimiter("global", config =>
    {
        config.Window            = TimeSpan.FromMinutes(1);
        config.PermitLimit       = 100;
        config.QueueProcessingOrder = QueueProcessingOrder.OldestFirst;
        config.QueueLimit        = 10;   // hasta 10 en cola, el resto → 429
    });

    // Política API Key: Sliding Window — 1000 req/minuto por API key
    opts.AddSlidingWindowLimiter("apikey", config =>
    {
        config.Window            = TimeSpan.FromMinutes(1);
        config.SegmentsPerWindow = 6;    // ventanas de 10 segundos
        config.PermitLimit       = 1000;
        config.QueueLimit        = 50;
    });

    // Política para endpoints de escritura: Token Bucket — permite bursts cortos
    opts.AddTokenBucketLimiter("escritura", config =>
    {
        config.TokenLimit          = 20;   // capacidad del bucket
        config.ReplenishmentPeriod = TimeSpan.FromSeconds(10);
        config.TokensPerPeriod     = 5;    // agrega 5 tokens cada 10 segundos
        config.QueueLimit          = 5;
    });

    // Concurrency limiter — máximo N requests simultáneas a un endpoint costoso
    opts.AddConcurrencyLimiter("reportes", config =>
    {
        config.PermitLimit  = 3;   // máximo 3 generaciones de reporte simultáneas
        config.QueueLimit   = 2;
    });
});

app.UseRateLimiter();
```

### Partición por identidad del cliente

```csharp
// Limitar por usuario autenticado (no por IP — las IPs pueden ser compartidas)
opts.AddFixedWindowLimiter("porUsuario", config =>
{
    config.PermitLimit = 60;
    config.Window      = TimeSpan.FromMinutes(1);
})
// Crear una partición diferente por usuario
.AddPolicy<string, UserRateLimiterPolicy>("porUsuarioDinamico");

// La política extrae el identificador del HttpContext
public class UserRateLimiterPolicy : IRateLimiterPolicy<string>
{
    public RateLimitPartition<string> GetPartition(HttpContext context)
    {
        var userId = context.User.FindFirst(ClaimTypes.NameIdentifier)?.Value
                     ?? context.Connection.RemoteIpAddress?.ToString()
                     ?? "anon";

        // Admins tienen límite más alto
        if (context.User.IsInRole("Admin"))
            return RateLimitPartition.GetFixedWindowLimiter(userId, _ => new()
            {
                PermitLimit = 10_000,
                Window      = TimeSpan.FromMinutes(1)
            });

        return RateLimitPartition.GetFixedWindowLimiter(userId, _ => new()
        {
            PermitLimit = 100,
            Window      = TimeSpan.FromMinutes(1)
        });
    }

    public Func<OnRejectedContext, CancellationToken, ValueTask>? OnRejected =>
        async (context, ct) =>
        {
            context.HttpContext.Response.StatusCode = 429;
            context.HttpContext.Response.Headers["Retry-After"] = "60";
            await context.HttpContext.Response.WriteAsync("Rate limit excedido. Espera 60 segundos.", ct);
        };
}
```

```csharp
// Aplicar a endpoints específicos
app.MapGet("/api/catalogo", GetCatalogo).RequireRateLimiting("global");
app.MapPost("/api/pedidos", CrearPedido).RequireRateLimiting("escritura");
app.MapGet("/api/reportes/{id}", GenerarReporte).RequireRateLimiting("reportes");

// Deshabilitar en un endpoint específico (override de política global)
app.MapGet("/api/health", () => "ok").DisableRateLimiting();
```

## Polly — resiliencia contra fallos en servicios externos

Polly es la librería estándar para resiliencia en .NET. Wrap tus llamadas HTTP con pipelines de resiliencia:

```csharp
// Registro con HttpClient
builder.Services
    .AddHttpClient<IPagoService, PagoService>(client =>
    {
        client.BaseAddress = new Uri(builder.Configuration["Pagos:Url"]!);
        client.Timeout     = TimeSpan.FromSeconds(30);
    })
    .AddResilienceHandler("pagos", pipeline =>
    {
        // 1. Timeout por llamada individual
        pipeline.AddTimeout(TimeSpan.FromSeconds(10));

        // 2. Retry con backoff exponencial + jitter
        pipeline.AddRetry(new RetryStrategyOptions<HttpResponseMessage>
        {
            MaxRetryAttempts = 3,
            Delay            = TimeSpan.FromMilliseconds(200),
            BackoffType      = DelayBackoffType.Exponential,
            UseJitter        = true,  // variación aleatoria — evita que todos reintenten igual
            ShouldHandle     = new PredicateBuilder<HttpResponseMessage>()
                .Handle<HttpRequestException>()
                .Handle<TimeoutRejectedException>()
                .HandleResult(r => r.StatusCode is
                    HttpStatusCode.TooManyRequests or
                    HttpStatusCode.InternalServerError or
                    HttpStatusCode.ServiceUnavailable),
            OnRetry = args =>
            {
                Console.WriteLine($"Retry #{args.AttemptNumber} en {args.RetryDelay.TotalMs}ms");
                return ValueTask.CompletedTask;
            }
        });

        // 3. Circuit Breaker — deja de intentar cuando hay muchos fallos
        pipeline.AddCircuitBreaker(new CircuitBreakerStrategyOptions<HttpResponseMessage>
        {
            FailureRatio      = 0.5,                       // abre cuando el 50% falla
            SamplingDuration  = TimeSpan.FromSeconds(30),  // ventana de muestreo
            MinimumThroughput = 10,                        // al menos 10 llamadas antes de evaluar
            BreakDuration     = TimeSpan.FromSeconds(30),  // cuánto permanece abierto
            ShouldHandle      = new PredicateBuilder<HttpResponseMessage>()
                .Handle<Exception>()
                .HandleResult(r => !r.IsSuccessStatusCode),
            OnOpened  = args => { Console.WriteLine("Circuit ABIERTO — servicio de pagos caído"); return ValueTask.CompletedTask; },
            OnClosed  = args => { Console.WriteLine("Circuit CERRADO — servicio recuperado");     return ValueTask.CompletedTask; },
            OnHalfOpened = args => { Console.WriteLine("Circuit SEMI-ABIERTO — probando...");    return ValueTask.CompletedTask; }
        });
    });
```

### Estados del Circuit Breaker

```
CERRADO (normal)
│  Las llamadas pasan
│  Si la tasa de fallo > umbral →
▼
ABIERTO (servicio caído)
│  Las llamadas fallan INMEDIATAMENTE sin intentarlo
│  (no saturamos un servicio ya caído)
│  Después de BreakDuration →
▼
SEMI-ABIERTO (probando)
│  Deja pasar UNA llamada de prueba
│  Si tiene éxito → volver a CERRADO
│  Si falla → volver a ABIERTO
```

### Fallback: respuesta degradada cuando el servicio falla

```csharp
// Pipeline con fallback incluido
pipeline.AddFallback(new FallbackStrategyOptions<HttpResponseMessage>
{
    ShouldHandle   = new PredicateBuilder<HttpResponseMessage>()
        .Handle<BrokenCircuitException>()  // circuit abierto
        .Handle<TimeoutRejectedException>(),
    FallbackAction = args =>
    {
        // Respuesta degradada: datos de caché, respuesta vacía, o error informativo
        var response = new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = JsonContent.Create(new PagoResultadoDto
            {
                Exito   = false,
                Mensaje = "El servicio de pagos no está disponible. Intenta en unos minutos."
            })
        };
        return ValueTask.FromResult(response);
    }
});
```

## Backpressure con System.Threading.Channels

Cuando recibes más trabajo del que puedes procesar, necesitas backpressure: rechazar trabajo de forma controlada en lugar de acumularlo hasta que explota la memoria.

```csharp
// Canal acotado — si está lleno, los productores esperan o fallan rápido
public class ColaProcesamientoService : BackgroundService
{
    // Bounded: máximo 500 items en cola. Cuando esté lleno, la escritura falla.
    private readonly Channel<OrdenProcesamientoDto> _canal =
        Channel.CreateBounded<OrdenProcesamientoDto>(new BoundedChannelOptions(500)
        {
            FullMode            = BoundedChannelFullMode.Wait,  // o DropOldest, DropNewest, DropWrite
            SingleWriter        = false,  // múltiples writers (threads de request)
            SingleReader        = false,  // múltiples readers (workers)
        });

    public ChannelWriter<OrdenProcesamientoDto> Writer => _canal.Writer;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // N workers procesando en paralelo
        var workers = Enumerable.Range(0, Environment.ProcessorCount)
            .Select(_ => ProcesarAsync(stoppingToken));

        await Task.WhenAll(workers);
    }

    private async Task ProcesarAsync(CancellationToken ct)
    {
        await foreach (var item in _canal.Reader.ReadAllAsync(ct))
        {
            try
            {
                await ProcesarOrdenAsync(item, ct);
            }
            catch (Exception ex)
            {
                // Loguear y continuar — no tirar el worker
                Console.WriteLine($"Error procesando orden {item.Id}: {ex.Message}");
            }
        }
    }
}

// En el controller/endpoint
public class OrdenesController(ColaProcesamientoService cola) : ControllerBase
{
    [HttpPost("async")]
    public async Task<IActionResult> EncolarOrden(NuevaOrdenRequest req, CancellationToken ct)
    {
        var orden = new OrdenProcesamientoDto(Guid.NewGuid(), req.Datos, DateTime.UtcNow);

        // TryWrite falla inmediatamente si el canal está lleno (backpressure)
        if (!cola.Writer.TryWrite(orden))
            return StatusCode(503, new { mensaje = "Sistema ocupado. Intenta en unos segundos." });

        return Accepted(new { ordenId = orden.Id, estado = "encolado" });
    }
}
```

### BoundedChannelFullMode: qué hacer cuando el canal está lleno

```
Wait        → el writer espera hasta que haya espacio (backpressure bloqueante)
DropWrite   → descarta el item nuevo — el writer recibe false en TryWrite
DropOldest  → descarta el item más viejo en la cola para hacer espacio
DropNewest  → descarta el item más reciente en la cola
```

## Health Checks — visibilidad para load balancers y orquestadores

Los health checks le dicen al load balancer si una instancia puede recibir tráfico:

```csharp
builder.Services
    .AddHealthChecks()
    .AddSqlServer(
        connectionString: builder.Configuration.GetConnectionString("Default")!,
        name: "base-de-datos",
        tags: ["db", "sql"])
    .AddRedis(
        redisConnectionString: builder.Configuration.GetConnectionString("Redis")!,
        name: "redis",
        tags: ["cache"])
    .AddUrlGroup(
        uri: new Uri(builder.Configuration["Pagos:Url"] + "/health"),
        name: "servicio-pagos",
        tags: ["external"])
    .AddCheck<ColaProcesamientoHealthCheck>("cola-procesamiento");

// Endpoint /health — para el load balancer (rápido: solo liveness)
app.MapHealthChecks("/health", new HealthCheckOptions
{
    Predicate      = _ => false,   // no ejecuta ningún check — solo responde 200 OK
    ResponseWriter = HealthCheckResponseWriter.WriteMinimalPlaintext
});

// Endpoint /health/ready — readiness (ejecuta todos los checks)
app.MapHealthChecks("/health/ready", new HealthCheckOptions
{
    Predicate      = check => check.Tags.Contains("db") || check.Tags.Contains("cache"),
    ResponseWriter = UIResponseWriter.WriteHealthCheckUIResponse
});

// Endpoint /health/detail — para monitoreo interno (todas las dependencias)
app.MapHealthChecks("/health/detail", new HealthCheckOptions
{
    ResponseWriter = UIResponseWriter.WriteHealthCheckUIResponse
}).RequireAuthorization("internal");
```

```csharp
// Health check personalizado — verifica que la cola no está saturada
public class ColaProcesamientoHealthCheck(ColaProcesamientoService cola) : IHealthCheck
{
    public Task<HealthCheckResult> CheckHealthAsync(
        HealthCheckContext context, CancellationToken ct = default)
    {
        var pendientes = cola.ItemsPendientes;

        return pendientes switch
        {
            < 400 => Task.FromResult(HealthCheckResult.Healthy($"Cola: {pendientes}/500")),
            < 480 => Task.FromResult(HealthCheckResult.Degraded($"Cola casi llena: {pendientes}/500")),
            _     => Task.FromResult(HealthCheckResult.Unhealthy($"Cola saturada: {pendientes}/500"))
        };
    }
}
```

## Graceful Shutdown — no cortar requests en vuelo

Cuando Kubernetes o el OS envía SIGTERM, el proceso no debe morir inmediatamente:

```csharp
// ASP.NET Core maneja esto automáticamente si configuras el timeout
builder.Services.Configure<HostOptions>(opts =>
{
    opts.ShutdownTimeout = TimeSpan.FromSeconds(30);  // espera hasta 30s antes de forzar cierre
});

// En BackgroundServices — respetar el CancellationToken
protected override async Task ExecuteAsync(CancellationToken stoppingToken)
{
    await foreach (var item in _canal.Reader.ReadAllAsync(stoppingToken))
    {
        // CancellationToken se cancela cuando el host quiere parar
        // ReadAllAsync termina el foreach limpiamente
        await ProcesarAsync(item, stoppingToken);
    }

    // Completar el canal — señala a los writers que no aceptaremos más items
    _canal.Writer.Complete();
}

// Dejar de aceptar nuevas requests durante el shutdown
app.Lifetime.ApplicationStopping.Register(() =>
{
    // Aquí puedes loguear, notificar al load balancer, etc.
    Console.WriteLine("Iniciando graceful shutdown...");
});
```

## Timeout en todas las operaciones externas

Un servicio externo lento puede bloquear todos los threads si no hay timeout:

```csharp
// HttpClient — timeout global
builder.Services.AddHttpClient("externo", client =>
{
    client.Timeout = TimeSpan.FromSeconds(10);  // ← siempre configurar
});

// EF Core — CommandTimeout
builder.Services.AddDbContext<AppDbContext>(opts =>
{
    opts.UseSqlServer(connectionString, sql =>
        sql.CommandTimeout(30));  // queries que tarden más de 30s → excepción
});

// CancellationToken con timeout en operaciones long-running
public async Task<ResultadoDto> OperacionCostosaAsync(CancellationToken ct)
{
    using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
    cts.CancelAfter(TimeSpan.FromSeconds(15));  // máximo 15s para esta operación

    try
    {
        return await HacerTrabajoAsync(cts.Token);
    }
    catch (OperationCanceledException) when (!ct.IsCancellationRequested)
    {
        // El timeout local se disparó — el CancellationToken del request sigue vivo
        throw new TimeoutException("La operación tardó más de 15 segundos");
    }
}
```

## Estrategia de respuesta ante carga extrema

```
Nivel 1: Carga normal
→ Todo normal. Rate limiting no actúa. Circuit breakers cerrados.

Nivel 2: Carga alta (3x normal)
→ Rate limiting rechaza el exceso → 429
→ Cola de procesamiento absorbe el burst
→ Caché reduce presión en BD

Nivel 3: Carga extrema (10x normal)
→ Rate limiting protege recursos críticos
→ Circuit breakers se abren para servicios lentos o caídos
→ Fallbacks devuelven respuestas degradadas (datos de caché, respuestas vacías)
→ Health checks marcan la instancia como Degraded → load balancer reduce tráfico

Nivel 4: Servicio externo caído
→ Circuit breaker abierto → falla inmediata (no wait)
→ Fallback activo → respuesta degradada pero sin error 500
→ Background retry → cuando el circuit cierra, reintenta

Nivel 5: Colapso (la instancia no puede más)
→ Health check marca Unhealthy → load balancer retira la instancia del pool
→ Graceful shutdown → termina los requests en vuelo antes de morir
→ Kubernetes/ECS lanza nueva instancia
```

## Resumen de las herramientas

| Problema | Herramienta | Qué hace |
|---|---|---|
| Demasiadas requests | Rate Limiting | Rechaza el exceso con 429 |
| Servicio externo lento/caído | Circuit Breaker (Polly) | Falla rápido en lugar de esperar |
| Fallo transitorio | Retry con backoff | Reintenta con espera exponencial |
| Acumulación ilimitada de trabajo | Bounded Channel | Rechaza cuando la cola está llena |
| Operación lenta bloquea thread | CancellationToken + timeout | Cancela si tarda demasiado |
| Instancia sobrecargada | Health Check Degraded | Load balancer la pone en reposo |
| Deploy/scale-down | Graceful Shutdown | Termina requests en vuelo antes de morir |
| Servicio caído sin alternativa | Fallback (Polly) | Devuelve respuesta degradada |
