---
title: "Microservices"
description: "Cómo descomponer un sistema en servicios, patrones de comunicación, resiliencia, service mesh y los tradeoffs reales."
topic: "Sistemas Distribuidos"
tags: ["microservices", "arquitectura", "api-gateway", "service-mesh", "resiliencia", "descomposicion"]
date: 2026-06-12
order: 2
---

## Qué son los microservices

Un microservicio es un proceso independiente que encapsula una capacidad de negocio, tiene su propia base de datos, y se comunica con otros servicios a través de una API o mensajes.

```
Monolito:
┌────────────────────────────────────────┐
│  Usuarios │ Pedidos │ Catálogo │ Pagos │  ← un proceso, una BD
└────────────────────────────────────────┘

Microservices:
┌───────────┐  ┌───────────┐  ┌───────────┐  ┌───────────┐
│ Servicio  │  │ Servicio  │  │ Servicio  │  │ Servicio  │
│ Usuarios  │  │ Pedidos   │  │ Catálogo  │  │ Pagos     │
│   BD:     │  │   BD:     │  │   BD:     │  │   BD:     │
│ PostgreSQL│  │ SQL Server│  │ MongoDB   │  │ Redis+SQL │
└───────────┘  └───────────┘  └───────────┘  └───────────┘
```

## Cuándo tiene sentido (y cuándo no)

### Razones válidas para microservices

- Partes del sistema tienen **requisitos de escala muy distintos** (catálogo se lee 1000x por segundo; administración de usuarios rara vez).
- Diferentes equipos necesitan **desplegar de forma independiente** sin coordinación.
- Partes del sistema necesitan **tecnologías diferentes** (ML en Python, procesamiento en Rust, UI en Node).
- El dominio es suficientemente grande y claro para dividirse en **bounded contexts** bien definidos.

### Cuándo NO usar microservices

- El equipo tiene menos de 10 ingenieros. La sobrecarga operacional te matará.
- El dominio no está suficientemente entendido. Dividir mal es peor que no dividir.
- No tienes DevOps maduro (CI/CD, observabilidad, service discovery). Los microservices lo requieren.
- **Monolith first**: Amazon, Netflix y Uber empezaron con monolitos. Los descompusieron cuando tenían los límites del dominio claros.

## Bounded Context: la unidad de descomposición

El concepto central de DDD (Domain-Driven Design) que define dónde trazar los límites de cada servicio. Un bounded context tiene su propio modelo de dominio, lenguaje ubicuo y BD.

```
El concepto "Cliente" en diferentes bounded contexts:

Contexto Pedidos:
  Cliente { Id, DireccionEnvio, MetodoPago }

Contexto Soporte:
  Cliente { Id, Email, Telefono, HistorialIncidencias }

Contexto Marketing:
  Cliente { Id, Segmento, FechaRegistro, UltimaCompra }

Son el MISMO cliente del mundo real, pero cada contexto
solo necesita los datos relevantes para su responsabilidad.
Intentar compartir un solo modelo de "Cliente" produce acoplamiento.
```

## Comunicación entre servicios

### Comunicación sincrónica (HTTP/gRPC)

```csharp
// Servicio Pedidos llama al Servicio Inventario para verificar stock
// Usando HttpClient tipado + Polly para resiliencia

// Registro en DI
builder.Services
    .AddHttpClient<IInventarioClient, InventarioClient>(client =>
    {
        client.BaseAddress = new Uri("https://inventario-svc/");
        client.Timeout = TimeSpan.FromSeconds(5);
    })
    .AddResilienceHandler("inventario", pipeline =>
    {
        // Retry con backoff exponencial
        pipeline.AddRetry(new RetryStrategyOptions<HttpResponseMessage>
        {
            MaxRetryAttempts = 3,
            Delay = TimeSpan.FromMilliseconds(200),
            BackoffType = DelayBackoffType.Exponential,
            ShouldHandle = new PredicateBuilder<HttpResponseMessage>()
                .Handle<HttpRequestException>()
                .HandleResult(r => r.StatusCode == HttpStatusCode.ServiceUnavailable)
        });

        // Circuit Breaker — deja de intentar cuando el servicio está caído
        pipeline.AddCircuitBreaker(new CircuitBreakerStrategyOptions<HttpResponseMessage>
        {
            FailureRatio = 0.5,        // abre cuando el 50% de las llamadas fallan
            SamplingDuration = TimeSpan.FromSeconds(30),
            MinimumThroughput = 10,    // al menos 10 llamadas antes de evaluar
            BreakDuration = TimeSpan.FromSeconds(60)
        });

        // Timeout por llamada
        pipeline.AddTimeout(TimeSpan.FromSeconds(3));
    });

public class InventarioClient(HttpClient http) : IInventarioClient
{
    public async Task<StockDto?> VerificarStockAsync(Guid productoId, int cantidad, CancellationToken ct)
    {
        var response = await http.GetAsync($"api/stock/{productoId}?cantidad={cantidad}", ct);
        if (response.StatusCode == HttpStatusCode.NotFound) return null;
        response.EnsureSuccessStatusCode();
        return await response.Content.ReadFromJsonAsync<StockDto>(ct);
    }
}
```

### Comunicación asincrónica (mensajes)

```csharp
// Servicio Pedidos publica un evento cuando un pedido se confirma
// Servicio Inventario escucha el evento y reduce el stock
// No hay dependencia directa entre ellos

// Publisher (en Servicio Pedidos)
public class PedidoHandler(IMessageBus bus)
{
    public async Task Handle(ConfirmarPedidoCommand cmd, CancellationToken ct)
    {
        // ... lógica de negocio ...
        await bus.PublishAsync(new PedidoConfirmadoEvent
        {
            PedidoId = pedido.Id,
            Lineas   = pedido.Lineas.Select(l => new LineaEvent(l.ProductoId, l.Cantidad)).ToList()
        }, ct);
    }
}

// Consumer (en Servicio Inventario) — completamente desacoplado
public class PedidoConfirmadoConsumer(IInventarioRepository repo)
    : IConsumer<PedidoConfirmadoEvent>
{
    public async Task Consume(ConsumeContext<PedidoConfirmadoEvent> context)
    {
        foreach (var linea in context.Message.Lineas)
            await repo.ReducirStockAsync(linea.ProductoId, linea.Cantidad);
    }
}
```

### Cuándo usar cada tipo

| Comunicación | Cuándo |
|---|---|
| **Síncrona (HTTP/gRPC)** | Necesitas la respuesta inmediata para continuar (verificar stock antes de confirmar) |
| **Asíncrona (mensajes)** | El resultado no necesita ser inmediato (enviar email, actualizar estadísticas, notificar) |
| **gRPC** | Comunicación interna de alta frecuencia donde el rendimiento de serialización importa |

## API Gateway

El API Gateway es el punto de entrada único para los clientes externos. Encapsula la topología interna.

```
Cliente (browser/app)
         ↓
   [API Gateway]
    /    |    \
   /     |     \
Usuarios Pedidos Catálogo  ← los clientes nunca llaman directamente
```

Responsabilidades del API Gateway:
- **Routing**: dirige /api/pedidos → servicio-pedidos, /api/usuarios → servicio-usuarios
- **Autenticación**: valida JWT una vez aquí, no en cada servicio
- **Rate Limiting**: previene abuso antes de llegar a los servicios
- **SSL Termination**: gestiona TLS, los servicios internos hablan HTTP
- **Load Balancing**: distribuye carga entre instancias del mismo servicio
- **Request Aggregation**: combina múltiples llamadas en una respuesta (BFF pattern)

```csharp
// YARP (Yet Another Reverse Proxy) — API Gateway en .NET
builder.Services.AddReverseProxy()
    .LoadFromConfig(builder.Configuration.GetSection("ReverseProxy"));

// appsettings.json
{
  "ReverseProxy": {
    "Routes": {
      "pedidos-route": {
        "ClusterId": "pedidos-cluster",
        "Match": { "Path": "/api/pedidos/{**catch-all}" }
      },
      "catalogo-route": {
        "ClusterId": "catalogo-cluster",
        "Match": { "Path": "/api/catalogo/{**catch-all}" }
      }
    },
    "Clusters": {
      "pedidos-cluster": {
        "Destinations": {
          "destino1": { "Address": "http://pedidos-svc:8080/" },
          "destino2": { "Address": "http://pedidos-svc-2:8080/" }
        }
      }
    }
  }
}
```

## Resiliencia: patrones para fallos inevitables

### Circuit Breaker

```
Estado CERRADO (normal): las llamadas pasan
   ↓ si hay muchos fallos
Estado ABIERTO: las llamadas fallan inmediatamente (sin intentarlo)
   ↓ después de un timeout
Estado SEMI-ABIERTO: deja pasar una llamada de prueba
   ↓ si tiene éxito
Estado CERRADO
   ↓ si falla
Estado ABIERTO
```

### Bulkhead (Mamparo)

Aisla los recursos de diferentes clientes o tipos de petición para que el fallo de uno no afecte a otros.

```csharp
// Sin bulkhead: si servicio-lento agota el thread pool, servicio-rápido también falla
// Con bulkhead: cada servicio tiene su propio semáforo
pipeline.AddConcurrencyLimiter(new ConcurrencyLimiterOptions
{
    PermitLimit = 20,   // máximo 20 llamadas concurrentes a este servicio
    QueueLimit  = 10    // 10 peticiones en cola, el resto fallan rápido
});
```

### Fallback

```csharp
pipeline.AddFallback(new FallbackStrategyOptions<StockDto?>
{
    FallbackAction = _ => ValueTask.FromResult<StockDto?>(
        new StockDto { Disponible = false, Mensaje = "Servicio de inventario no disponible" }),
    ShouldHandle = new PredicateBuilder<StockDto?>().Handle<Exception>()
});
```

## Observabilidad en microservices

Con 10 servicios, un error en el servicio A puede ser causado por el servicio B que llama al C que llama al D. Sin trazabilidad distribuida, encontrar el origen es imposible.

```csharp
// OpenTelemetry — el estándar de observabilidad moderno
builder.Services.AddOpenTelemetry()
    .WithTracing(tracing => tracing
        .AddAspNetCoreInstrumentation()
        .AddHttpClientInstrumentation()
        .AddSqlClientInstrumentation()
        .AddOtlpExporter(opts => opts.Endpoint = new Uri("http://jaeger:4317")))
    .WithMetrics(metrics => metrics
        .AddAspNetCoreInstrumentation()
        .AddHttpClientInstrumentation()
        .AddRuntimeInstrumentation()
        .AddPrometheusExporter());

// Cada request lleva un TraceId que se propaga a todos los servicios downstream
// En Jaeger/Zipkin puedes ver el trace completo de principio a fin
```

## El problema de la consistencia distribuida

Con una BD por servicio, no puedes usar transacciones ACID entre servicios. El patrón **Saga** maneja transacciones de larga duración:

```
Confirmar Pedido (Saga coreografiada):

1. Pedido-Svc: crea pedido en BD → publica PedidoCreadoEvent
2. Inventario-Svc: reserva stock → publica StockReservadoEvent
3. Pago-Svc: cobra → publica PagoRealizadoEvent
4. Pedido-Svc: marca pedido como confirmado

Si el pago falla:
4. Pago-Svc: publica PagoFallidoEvent
3. Inventario-Svc: libera la reserva (compensación)
2. Pedido-Svc: cancela el pedido (compensación)
```

Cada paso tiene una **compensación** (acción contraria). Si algo falla, se ejecutan las compensaciones hacia atrás. No es lo mismo que ROLLBACK — las compensaciones son nuevas operaciones, no deshacer en el sentido transaccional.
