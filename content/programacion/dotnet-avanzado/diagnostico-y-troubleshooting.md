---
title: "Diagnóstico y Troubleshooting en Producción"
description: "Cómo encontrar memory leaks, CPU spikes y requests lentas en .NET: dotnet-trace, dotnet-dump, EventCounters, logging estructurado y OpenTelemetry."
topic: ".NET Avanzado"
tags: ["diagnostico", "troubleshooting", "memory-leak", "dotnet-trace", "profiling", "logging", "opentelemetry", "serilog"]
date: 2026-06-20
order: 12
---

## El ciclo de diagnóstico

Los problemas de producción siguen un patrón: **observar → medir → hipótesis → verificar**. Sin métricas y logs estructurados, estás adivinando. Con las herramientas correctas, los problemas dejan rastros claros.

```
Síntoma observable (lento, crashea, consume memoria)
        ↓
Métricas & logs → ¿Qué está pasando? ¿Cuándo empezó?
        ↓
Profiling → ¿Dónde exactamente? (traza de CPU, heap dump)
        ↓
Hipótesis → causa probable
        ↓
Fix → verificar que las métricas mejoran
```

## Logging estructurado con Serilog

Los logs de texto plano son inútiles a escala. Los logs estructurados son datos consultables.

```csharp
// Program.cs
builder.Host.UseSerilog((ctx, services, config) => config
    .ReadFrom.Configuration(ctx.Configuration)
    .ReadFrom.Services(services)
    .Enrich.FromLogContext()
    .Enrich.WithMachineName()
    .Enrich.WithEnvironmentName()
    .Enrich.WithProperty("Application", "MiApi")
    .WriteTo.Console(new RenderedCompactJsonFormatter())  // JSON en consola → CloudWatch/Datadog lo parsea
    .WriteTo.Seq("http://seq:5341")                       // Seq para búsqueda local
    .MinimumLevel.Override("Microsoft.EntityFrameworkCore.Database.Command", LogEventLevel.Warning)
    .MinimumLevel.Override("Microsoft.AspNetCore.Hosting", LogEventLevel.Warning));
```

```csharp
// No uses string interpolation — usa propiedades nombradas
// ❌ Texto plano — no se puede filtrar por PedidoId
_logger.LogInformation($"Pedido {pedidoId} creado por usuario {userId}");

// ✅ Log estructurado — el motor de búsqueda puede filtrar: PedidoId = '...'
_logger.LogInformation(
    "Pedido {PedidoId} creado por usuario {UserId} con total {Total:C}",
    pedidoId, userId, total);

// Con scope — propaga contexto a todos los logs del request
using var scope = _logger.BeginScope(new Dictionary<string, object>
{
    ["PedidoId"]  = pedidoId,
    ["OperacionId"] = correlationId
});

// Todos los logs dentro del scope incluyen PedidoId automáticamente
_logger.LogInformation("Verificando stock...");
_logger.LogInformation("Procesando pago...");
_logger.LogInformation("Pedido confirmado");
```

### Correlation ID: rastrear un request de punta a punta

```csharp
// Middleware que asigna o propaga un CorrelationId
public class CorrelationIdMiddleware(RequestDelegate next)
{
    private const string Header = "X-Correlation-Id";

    public async Task InvokeAsync(HttpContext context, ILogger<CorrelationIdMiddleware> logger)
    {
        var correlationId = context.Request.Headers[Header].FirstOrDefault()
                            ?? Guid.NewGuid().ToString("N");

        context.Response.Headers[Header] = correlationId;

        // Agregar al contexto de Serilog — todos los logs de este request lo incluyen
        using (LogContext.PushProperty("CorrelationId", correlationId))
        {
            await next(context);
        }
    }
}

app.UseMiddleware<CorrelationIdMiddleware>();
```

## Request Logging — medir el tiempo de cada endpoint

```csharp
// Middleware de timing — loguea duración de cada request
public class RequestTimingMiddleware(RequestDelegate next)
{
    public async Task InvokeAsync(HttpContext context, ILogger<RequestTimingMiddleware> logger)
    {
        var sw = Stopwatch.StartNew();
        try
        {
            await next(context);
        }
        finally
        {
            sw.Stop();
            var level = sw.ElapsedMilliseconds switch
            {
                < 100  => LogEventLevel.Debug,
                < 500  => LogEventLevel.Information,
                < 2000 => LogEventLevel.Warning,
                _      => LogEventLevel.Error          // > 2 segundos es un problema
            };

            logger.Write(level,
                "HTTP {Method} {Path} respondió {StatusCode} en {ElapsedMs}ms",
                context.Request.Method,
                context.Request.Path,
                context.Response.StatusCode,
                sw.ElapsedMilliseconds);
        }
    }
}
```

## EventCounters — métricas en tiempo real del runtime

.NET expone contadores del runtime accesibles sin profiler ni deployment especial:

```bash
# Ver contadores en tiempo real de un proceso corriendo
dotnet-counters monitor --process-id <PID> --counters \
  System.Runtime,\
  Microsoft.AspNetCore.Hosting,\
  Microsoft.AspNetCore.Http.Connections

# Output:
# [System.Runtime]
#   GC Heap Size (MB)                              128.4    ← memoria del heap
#   Gen 0 GC Count (Count / 1 sec)                  2      ← GC frecuente → problema de allocations
#   Gen 2 GC Count (Count / 1 sec)                  0      ← Gen 2 costoso
#   ThreadPool Queue Length                          45     ← cola de thread pool
#   ThreadPool Thread Count                          32
#   Exception Count (Count / 1 sec)                  3     ← excepciones en hot path → lento
# [Microsoft.AspNetCore.Hosting]
#   Current Requests                                 78     ← requests simultáneas
#   Failed Requests (Count / 1 sec)                  0
#   Request Rate (Count / 1 sec)                    234
#   Total Requests (Count)                       45823
```

### EventCounters personalizados en el código

```csharp
// Define tus propias métricas
[EventSource(Name = "MiApi.Metricas")]
public class MisMetricas : EventSource
{
    public static readonly MisMetricas Log = new();

    private readonly EventCounter _tiempoProcesamientoCounter;
    private readonly IncrementingEventCounter _pedidosCounter;
    private readonly PollingCounter _colaLengthCounter;

    private static int _itemsEnCola;

    private MisMetricas()
    {
        _tiempoProcesamientoCounter = new EventCounter("procesamiento-ms", this)
        {
            DisplayName = "Tiempo de procesamiento (ms)"
        };

        _pedidosCounter = new IncrementingEventCounter("pedidos-por-segundo", this)
        {
            DisplayName = "Pedidos procesados"
        };

        _colaLengthCounter = new PollingCounter("cola-length", this,
            () => Volatile.Read(ref _itemsEnCola))
        {
            DisplayName = "Items en cola"
        };
    }

    public void RegistrarProcesamiento(double ms) => _tiempoProcesamientoCounter.WriteMetric(ms);
    public void PedidoProcesado()                 => _pedidosCounter.Increment();
    public static void ActualizarCola(int items)  => Volatile.Write(ref _itemsEnCola, items);
}

// Uso en el código
var sw = Stopwatch.StartNew();
await ProcesarPedidoAsync(pedido);
MisMetricas.Log.RegistrarProcesamiento(sw.Elapsed.TotalMilliseconds);
MisMetricas.Log.PedidoProcesado();
```

## dotnet-trace — profiling de CPU sin reiniciar

Cuando la API consume CPU al 90% y no sabes por qué:

```bash
# Instalar
dotnet tool install --global dotnet-trace

# Capturar 30 segundos de actividad CPU del proceso
dotnet-trace collect --process-id <PID> \
  --duration 00:00:30 \
  --providers Microsoft-DotNETCore-SampleProfiler \
  --output trace.nettrace

# Ver en Visual Studio / PerfView / SpeedScope
# → muestra qué métodos consumen más CPU (flame graph)
```

```bash
# O capturar durante una operación específica
dotnet-trace collect -p <PID> --providers \
  "Microsoft-DotNETCore-SampleProfiler:0xF00000000000:5,\
   Microsoft-Windows-DotNETRuntime:0x14c14fccbd:5"
```

Qué buscar en el trace:
- **Métodos en el tope del flame graph** → dónde se va el CPU
- **`System.Text.Json` o serialización** → puede ser el cuello de botella en APIs de alto volumen
- **LINQ sobre colecciones grandes en memoria** → mover el trabajo a SQL
- **Expresiones regulares complejas** → compilarlas una vez con `RegexOptions.Compiled`

## dotnet-dump — diagnóstico de memory leaks

Un proceso que crece en memoria sin parar tiene un leak. El dump es una foto del heap en un momento dado.

```bash
# Instalar
dotnet tool install --global dotnet-dump

# Capturar un dump del proceso vivo (sin reiniciarlo)
dotnet-dump collect --process-id <PID> --output dump.dmp

# Analizar el dump
dotnet-dump analyze dump.dmp
```

```
# Comandos dentro del análisis:
> dumpheap -stat
# Muestra objetos en el heap agrupados por tipo y tamaño
# MT          Count   TotalSize  Class Name
# 7f8a3c2b10    45723   3,658,472  System.String
# 7f8a3c2100    12458   1,994,240  MyApp.Models.Pedido   ← 12.458 pedidos en memoria?

> dumpheap -type MyApp.Models.Pedido -stat
# Cuántos hay, dónde viven

> gcroot <address>
# Muestra por qué un objeto NO es recolectado por el GC
# Traza la cadena de referencias desde el objeto hasta el GC root

# Causas comunes de memory leak:
# - Event handlers sin unsubscribe (IDisposable no implementado)
# - Static collections que crecen sin límite
# - HttpClient instanciado con new() en lugar de IHttpClientFactory
# - DbContext en Singleton (nunca se libera)
# - CancellationTokenSource sin Dispose
```

### Detectar leaks con métricas antes de necesitar el dump

```csharp
// Monitorear el tamaño del heap en tiempo real
builder.Services.AddSingleton<IHostedService, MemoryMonitor>();

public class MemoryMonitor(ILogger<MemoryMonitor> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            var info = GC.GetGCMemoryInfo();
            var heapMb = GC.GetTotalMemory(forceFullCollection: false) / 1_048_576;

            logger.LogInformation(
                "Heap: {HeapMB}MB | Gen0: {Gen0} | Gen1: {Gen1} | Gen2: {Gen2} | LOH: {LOH}MB",
                heapMb,
                GC.CollectionCount(0),
                GC.CollectionCount(1),
                GC.CollectionCount(2),
                info.HeapSizeBytes / 1_048_576);

            if (heapMb > 500)
                logger.LogWarning("Heap supera 500MB — posible memory leak");

            await Task.Delay(TimeSpan.FromMinutes(1), ct);
        }
    }
}
```

## OpenTelemetry — trazabilidad distribuida estándar

En lugar de logs dispersos, OpenTelemetry propaga un `TraceId` a través de todos los servicios para reconstruir el camino completo de un request:

```csharp
builder.Services.AddOpenTelemetry()
    .WithTracing(tracing => tracing
        .SetResourceBuilder(ResourceBuilder.CreateDefault()
            .AddService("mi-api", serviceVersion: "1.0.0"))
        .AddAspNetCoreInstrumentation(opts =>
        {
            opts.RecordException = true;
            opts.Filter = ctx => !ctx.Request.Path.StartsWithSegments("/health");
        })
        .AddHttpClientInstrumentation(opts => opts.RecordException = true)
        .AddEntityFrameworkCoreInstrumentation(opts =>
        {
            opts.SetDbStatementForText = true;  // ← incluye el SQL en el span (solo en dev)
        })
        .AddOtlpExporter(opts =>
            opts.Endpoint = new Uri("http://otel-collector:4317")))

    .WithMetrics(metrics => metrics
        .AddAspNetCoreInstrumentation()
        .AddHttpClientInstrumentation()
        .AddRuntimeInstrumentation()     // métricas del GC, ThreadPool, etc.
        .AddPrometheusExporter());       // expone /metrics para Prometheus

// Endpoint para Prometheus
app.MapPrometheusScrapingEndpoint("/metrics");
```

```csharp
// Spans personalizados — trazar operaciones importantes
public class PedidoService(Tracer tracer, AppDbContext db)
{
    public async Task<Guid> ConfirmarPedidoAsync(Guid pedidoId, CancellationToken ct)
    {
        using var span = tracer.StartActiveSpan("pedido.confirmar");
        span.SetAttribute("pedido.id", pedidoId.ToString());

        try
        {
            var pedido = await db.Pedidos.FindAsync(pedidoId, ct)
                ?? throw new NotFoundException(pedidoId);

            using (tracer.StartActiveSpan("pedido.verificar-stock"))
            {
                await VerificarStockAsync(pedido, ct);
            }

            using (tracer.StartActiveSpan("pedido.procesar-pago"))
            {
                await ProcesarPagoAsync(pedido, ct);
            }

            pedido.Confirmar();
            await db.SaveChangesAsync(ct);

            span.SetAttribute("pedido.total", (double)pedido.Total);
            span.SetStatus(Status.Ok);
            return pedido.Id;
        }
        catch (Exception ex)
        {
            span.SetStatus(Status.Error, ex.Message);
            span.RecordException(ex);
            throw;
        }
    }
}
```

## Problemas comunes y su diagnóstico

### Problema: API lenta — requests que tardan más de lo esperado

```
Síntoma: P99 latencia > 2s

Checklist:
1. Ver logs de timing del RequestTimingMiddleware
   → ¿Qué endpoints son lentos? ¿Siempre o bajo carga?

2. Revisar N+1 con EF Core logging
   → ¿Se hacen muchas queries por request?

3. Ver EventCounters: ThreadPool Queue Length
   → Si Queue Length > 0 constantemente → thread pool saturado
   → Causa: código síncrono en async, .Result o .Wait() en hot path

4. Traza con OpenTelemetry
   → ¿Cuánto tiempo pasa en BD vs servicio externo vs código propio?
```

### Problema: High CPU — proceso al 90%+

```
Síntoma: CPU constante alto sin requests inusuales

Checklist:
1. dotnet-counters: Exception Count/sec
   → Excepciones como control de flujo (try/catch en hot loop) → costoso

2. dotnet-trace → flame graph
   → ¿Qué método está en el tope?

3. Buscar: serialización JSON en cada request, RegEx no compiladas,
   LINQ.ToList() en colecciones grandes, hashing costoso en hot path
```

### Problema: Memory leak — proceso crece sin parar

```
Síntoma: memoria sube 50MB/hora y no baja

Checklist:
1. dotnet-counters: GC Heap Size tendencia ascendente
   → Gen 2 GC Count bajo pero heap alto → hay objetos de larga vida que crecen

2. Buscar en el código:
   → static List/Dictionary que se agregan pero nunca se limpian
   → Event handlers (+=) sin unsubscribe (-=) en objetos de corta vida
   → IDisposable sin using/Dispose (DbContext, HttpClient, Stream, Timer)
   → IMemoryCache sin SizeLimit — puede crecer indefinidamente

3. dotnet-dump → dumpheap -stat
   → Identificar el tipo con más instancias/memoria
   → gcroot <address> → quién mantiene viva la referencia
```

### Problema: Deadlock en async — requests que nunca responden

```csharp
// ❌ Deadlock clásico — el código síncrono espera el resultado del async
// El método async necesita el thread que está bloqueado en .Result → deadlock

// En ASP.NET Core con configuración default:
var resultado = servicioAsync.ObtenerAsync().Result;       // ← DEADLOCK
var resultado = servicioAsync.ObtenerAsync().GetAwaiter().GetResult(); // ← DEADLOCK

// En cualquier lugar:
Task.Run(() => servicioAsync.ObtenerAsync()).Result;   // ← puede funcionar pero es feo

// ✅ Hacer todo el camino async
var resultado = await servicioAsync.ObtenerAsync();

// Si estás en un contexto donde no puedes hacer await:
// Usa Task.Run para mover a un thread del threadpool sin SynchronizationContext
var resultado = Task.Run(servicioAsync.ObtenerAsync).Result; // no hay deadlock aquí
```

## Herramientas de diagnóstico: resumen

| Herramienta | Qué diagnóstica | Cuándo usar |
|---|---|---|
| `dotnet-counters` | CPU, memoria, GC, ThreadPool, requests | Siempre — sin impacto, en tiempo real |
| `dotnet-trace` | CPU profiling — qué método consume más | CPU alto misterioso |
| `dotnet-dump` | Memory dump — qué hay en el heap | Memory leak confirmado |
| Serilog + logs estructurados | Comportamiento de la aplicación | Siempre — base de todo diagnóstico |
| OpenTelemetry + Jaeger | Qué pasa en cada request distribuido | Latencia alta, errores intermitentes |
| EF Core logging | Queries generadas, N+1 | Lentitud relacionada con BD |
| `EXPLAIN ANALYZE` (PG) / `SET STATISTICS IO ON` (SQL Server) | Plan de ejecución SQL | Query específica lenta |
