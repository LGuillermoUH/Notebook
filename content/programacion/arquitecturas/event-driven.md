---
title: "Event-Driven Architecture"
description: "Event Sourcing, CQRS a escala, el patrón Outbox para garantía de entrega, y consistencia eventual en sistemas event-driven."
topic: "Sistemas Distribuidos"
tags: ["event-sourcing", "event-driven", "outbox", "kafka", "cqrs", "consistency"]
date: 2026-06-12
order: 3
---

## Dos formas de persistir estado

**State-Based (tradicional)**: la BD almacena el estado actual. Al actualizar, el estado anterior se sobrescribe.

```sql
UPDATE Pedidos SET Estado = 'Enviado', FechaEnvio = NOW() WHERE Id = 42;
-- El estado "Confirmado" previo desaparece para siempre
```

**Event-Based (Event Sourcing)**: la BD almacena la secuencia de eventos que llevaron al estado actual. El estado actual se deriva reproduciendo los eventos.

```sql
INSERT INTO EventosPedido (PedidoId, Tipo, Datos, FechaOcurrencia) VALUES
  (42, 'PedidoCreado',    '{"clienteId": 5, "items": [...]}', '2026-06-01 10:00'),
  (42, 'PedidoConfirmado','{}',                               '2026-06-01 10:05'),
  (42, 'PedidoEnviado',   '{"tracking": "ES123456"}',        '2026-06-02 09:00');

-- El estado actual es el resultado de aplicar todos los eventos en orden
```

## Event Sourcing: los eventos como fuente de verdad

En Event Sourcing, nunca borras ni modificas. Solo añades nuevos eventos. El estado actual es una **proyección** de la secuencia de eventos.

```csharp
// Evento de dominio — inmutable, solo datos, sin lógica
public abstract record DomainEvent
{
    public Guid EventId       { get; } = Guid.NewGuid();
    public DateTime OccurredAt { get; } = DateTime.UtcNow;
    public int Version         { get; init; }
}

public record PedidoCreadoEvent(
    Guid PedidoId,
    Guid ClienteId,
    List<LineaEventDto> Lineas) : DomainEvent;

public record PedidoConfirmadoEvent(
    Guid PedidoId,
    decimal Total) : DomainEvent;

public record PedidoEnviadoEvent(
    Guid PedidoId,
    string NumeroTracking) : DomainEvent;

public record PedidoCanceladoEvent(
    Guid PedidoId,
    string Motivo) : DomainEvent;

// El aggregate reconstruye su estado desde los eventos
public class Pedido
{
    public Guid Id          { get; private set; }
    public Guid ClienteId   { get; private set; }
    public EstadoPedido Estado { get; private set; }
    public decimal Total    { get; private set; }
    public string? Tracking { get; private set; }

    private readonly List<DomainEvent> _cambiosPendientes = [];
    public IReadOnlyList<DomainEvent> CambiosPendientes => _cambiosPendientes;
    public int Version { get; private set; }

    // Reconstruir desde eventos históricos
    public static Pedido Reconstituir(IEnumerable<DomainEvent> eventos)
    {
        var pedido = new Pedido();
        foreach (var evento in eventos)
            pedido.Aplicar(evento);
        return pedido;
    }

    // Crear (genera evento, no modifica BD directamente)
    public static Pedido Crear(Guid clienteId, List<LineaEventDto> lineas)
    {
        var pedido = new Pedido();
        pedido.AplicarYRegistrar(new PedidoCreadoEvent(Guid.NewGuid(), clienteId, lineas));
        return pedido;
    }

    public void Confirmar()
    {
        if (Estado != EstadoPedido.Borrador)
            throw new DomainException("Solo se pueden confirmar pedidos en borrador");
        AplicarYRegistrar(new PedidoConfirmadoEvent(Id, Total));
    }

    public void Enviar(string tracking)
    {
        if (Estado != EstadoPedido.Confirmado)
            throw new DomainException("Solo se pueden enviar pedidos confirmados");
        AplicarYRegistrar(new PedidoEnviadoEvent(Id, tracking));
    }

    // Aplica el evento al estado interno Y lo registra como pendiente
    private void AplicarYRegistrar(DomainEvent evento)
    {
        Aplicar(evento);
        _cambiosPendientes.Add(evento);
    }

    // Modifica el estado — puro, sin efectos secundarios
    private void Aplicar(DomainEvent evento)
    {
        Version++;
        switch (evento)
        {
            case PedidoCreadoEvent e:
                Id = e.PedidoId; ClienteId = e.ClienteId;
                Estado = EstadoPedido.Borrador;
                Total  = e.Lineas.Sum(l => l.Precio * l.Cantidad);
                break;
            case PedidoConfirmadoEvent:
                Estado = EstadoPedido.Confirmado;
                break;
            case PedidoEnviadoEvent e:
                Estado = EstadoPedido.Enviado; Tracking = e.NumeroTracking;
                break;
            case PedidoCanceladoEvent:
                Estado = EstadoPedido.Cancelado;
                break;
        }
    }
}
```

### El Event Store

```csharp
public interface IEventStore
{
    Task AgregarEventosAsync(Guid streamId, IEnumerable<DomainEvent> eventos, int versionEsperada, CancellationToken ct);
    Task<IEnumerable<DomainEvent>> LeerEventosAsync(Guid streamId, CancellationToken ct);
    Task<IEnumerable<DomainEvent>> LeerEventosDesdeAsync(Guid streamId, int desde, CancellationToken ct);
}

// Optimistic concurrency: si alguien ya escribió desde que leíste, el append falla
// versionEsperada = el número de versión que tenía el aggregate cuando lo leíste
await eventStore.AgregarEventosAsync(
    pedido.Id,
    pedido.CambiosPendientes,
    versionEsperada: versionOriginal,
    ct);
// Si entre tu lectura y tu escritura alguien más escribió, lanzará una excepción
// El handler debe releer, reaplicar y reintentar
```

### Ventajas del Event Sourcing

- **Audit log completo gratis**: el historial completo de cambios está en los eventos.
- **Debugging temporal**: puedes reproducir el estado del sistema en cualquier punto del pasado.
- **Nuevas proyecciones**: puedes construir nuevas vistas de los datos leyendo los eventos históricos.
- **Integración natural**: los eventos son el mecanismo de comunicación entre servicios.

### Cuándo NO usar Event Sourcing

- Dominios CRUD simples sin lógica de negocio compleja.
- Equipos sin experiencia previa (la curva de aprendizaje es significativa).
- Cuando no necesitas el historial de cambios.

## Proyecciones: de eventos a vistas optimizadas para lectura

Un Event Store es pésimo para queries (¿todos los pedidos de Madrid con total > 100€?). Las **proyecciones** leen los eventos y construyen vistas optimizadas para lectura.

```csharp
// Proyección: construye una tabla de resumen de pedidos
public class ProyeccionResumenPedidos
{
    private readonly ResumenPedidosRepository _repo;

    public async Task HandleAsync(PedidoCreadoEvent e)
    {
        await _repo.InsertarAsync(new ResumenPedido
        {
            Id = e.PedidoId,
            ClienteId = e.ClienteId,
            Estado = "Borrador",
            Total = e.Lineas.Sum(l => l.Precio * l.Cantidad),
            FechaCreacion = e.OccurredAt
        });
    }

    public async Task HandleAsync(PedidoConfirmadoEvent e)
    {
        await _repo.ActualizarEstadoAsync(e.PedidoId, "Confirmado");
    }

    public async Task HandleAsync(PedidoEnviadoEvent e)
    {
        await _repo.ActualizarAsync(e.PedidoId, "Enviado", e.NumeroTracking);
    }
}
```

Las proyecciones pueden rehacerse desde cero leyendo todos los eventos históricos. Si hay un bug en la proyección, lo corriges y la reconstruyes.

## El patrón Outbox: garantía de entrega

**El problema**: guardar en la BD Y publicar un mensaje son dos operaciones separadas. ¿Qué pasa si guardas en la BD pero fallas antes de publicar el mensaje?

```
// ❌ No atómico — puede publicar el mensaje pero fallar antes de guardar, o viceversa
await db.SaveChangesAsync();       // Paso 1: guardar en BD
await bus.PublishAsync(evento);    // Paso 2: publicar mensaje
                                   // Si el proceso muere aquí, el mensaje se perdió
```

**La solución**: el patrón **Outbox**. Guarda el mensaje en la misma transacción de BD. Un proceso separado lo publica y confirma.

```csharp
// Tabla Outbox en la misma BD
public class MensajeOutbox
{
    public Guid Id            { get; set; } = Guid.NewGuid();
    public string Tipo        { get; set; } = "";
    public string Payload     { get; set; } = "";
    public DateTime CreadoEn  { get; set; } = DateTime.UtcNow;
    public DateTime? PublicadoEn { get; set; }  // null = pendiente
}

// En el handler — todo en una sola transacción ACID
using var tx = await db.Database.BeginTransactionAsync();

// Guardar el estado del dominio
db.Pedidos.Update(pedido);

// Guardar el mensaje en la outbox (misma transacción)
db.MensajesOutbox.Add(new MensajeOutbox
{
    Tipo    = nameof(PedidoConfirmadoEvent),
    Payload = JsonSerializer.Serialize(evento)
});

await db.SaveChangesAsync(); // atómico: ambos se guardan o ninguno
await tx.CommitAsync();

// Un proceso separado (OutboxProcessor) publica los mensajes pendientes
public class OutboxProcessor(AppDbContext db, IMessageBus bus) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            var pendientes = await db.MensajesOutbox
                .Where(m => m.PublicadoEn == null)
                .OrderBy(m => m.CreadoEn)
                .Take(100)
                .ToListAsync(ct);

            foreach (var msg in pendientes)
            {
                await bus.PublishAsync(msg.Tipo, msg.Payload, ct);
                msg.PublicadoEn = DateTime.UtcNow;
            }

            if (pendientes.Any())
                await db.SaveChangesAsync(ct);

            await Task.Delay(TimeSpan.FromSeconds(1), ct);
        }
    }
}
```

El outbox garantiza **at-least-once delivery**: el mensaje se publica al menos una vez (puede publicarse más de una vez si el proceso falla después de publicar pero antes de marcar como publicado). Los consumidores deben ser idempotentes.

## Idempotencia: manejar mensajes duplicados

```csharp
public class ReservarStockConsumer(IInventarioRepo repo, IOutboxRepo outbox)
    : IConsumer<PedidoConfirmadoEvent>
{
    public async Task Consume(ConsumeContext<PedidoConfirmadoEvent> ctx)
    {
        var msgId = ctx.MessageId!.Value;

        // Si ya procesamos este mensaje, ignorarlo
        if (await outbox.FueProcesadoAsync(msgId))
        {
            return; // idempotente: el segundo procesado no hace nada
        }

        // Procesar el mensaje
        foreach (var linea in ctx.Message.Lineas)
            await repo.ReservarStockAsync(linea.ProductoId, linea.Cantidad);

        // Registrar que fue procesado (en la misma transacción que la reserva)
        await outbox.MarcarProcesadoAsync(msgId);
    }
}
```

## Kafka: el bus de eventos a escala

Apache Kafka es la plataforma de streaming de eventos más usada para EDA a escala:

```
Productor → [Topic: pedidos-eventos] → Consumidor Grupo A (inventario)
                                    → Consumidor Grupo B (notificaciones)
                                    → Consumidor Grupo C (analytics)

El Topic retiene los eventos N días → los consumidores pueden releer
Los eventos están ordenados dentro de una partición
```

Propiedades clave:
- **Retención**: los eventos persisten N días (configurable). Puedes releer el pasado.
- **Consumer Groups**: múltiples consumidores leen el mismo topic de forma independiente.
- **Particiones**: el paralelismo se logra con particiones. Orden garantizado dentro de una partición.
- **At-least-once**: Kafka garantiza que el mensaje llega al menos una vez. El consumidor debe ser idempotente.

```csharp
// Con MassTransit + Kafka
builder.Services.AddMassTransit(x =>
{
    x.UsingKafka((ctx, k) =>
    {
        k.Host("kafka:9092");

        k.TopicEndpoint<PedidoConfirmadoEvent>(
            topicName: "pedidos-confirmados",
            groupId:   "inventario-consumer-group",
            configure: e =>
            {
                e.Consumer<ReservarStockConsumer>(ctx);
                e.AutoOffsetReset = AutoOffsetReset.Earliest;
            });
    });
});
```

## Consistencia eventual en la práctica

En un sistema EDA, la consistencia es eventual: después de que un pedido se confirma, el stock puede tardar 100ms en actualizarse. Esto es aceptable en la mayoría de los casos, pero debes diseñar la UX para ello:

```
❌ UX incorrecta: "El stock está reservado" (inmediatamente tras confirmar)
   → Puede no ser verdad todavía

✅ UX correcta: "Tu pedido está confirmado. Recibirás un email cuando esté listo para envío."
   → El usuario entiende que hay un proceso

✅ Compensación si falla: si el stock no se puede reservar, se cancela el pedido
   y se notifica al usuario. No se promete algo que no se puede cumplir.
```
