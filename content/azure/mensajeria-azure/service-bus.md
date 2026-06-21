---
title: "Azure Service Bus"
description: "Queues, Topics y Subscriptions, Sessions para FIFO garantizado, Dead Letter Queue y patrones de mensajería empresarial con el SDK de .NET."
topic: "Mensajería"
tags: ["azure", "service-bus", "queue", "topic", "session", "dlq", "mensajeria", "dotnet"]
date: 2026-06-20
order: 2
---

## Por qué Service Bus

Service Bus está diseñado para escenarios donde **perder un mensaje es inaceptable**. Garantiza entrega at-least-once, ordena mensajes por sesión, y tiene un Dead Letter Queue para mensajes que no se pueden procesar.

Es la elección correcta cuando integras sistemas de negocio: ERP, CRM, procesamiento de pedidos, pagos.

## Queues vs Topics

```
Queue — competencia entre consumidores:
Sender → [Queue] → Consumer A  (uno de los consumers recibe cada mensaje)
                 → Consumer B
                 → Consumer C
Útil para: distribuir trabajo entre N workers idénticos

Topic — fanout con filtros:
         ┌── Subscription A (filtro: tipo = "Pedido") → Consumer A
Sender → Topic
         └── Subscription B (filtro: total > 1000)   → Consumer B
         └── Subscription C (sin filtro)             → Consumer C
Útil para: notificar a múltiples sistemas distintos del mismo evento
```

## Tiers: Standard vs Premium

```
Standard   → shared, hasta 256 KB por mensaje, sin VNet, sin sesiones en topics
             ~$10/mes base

Premium    → dedicado, hasta 100 MB por mensaje, VNet integration, geo-DR
             ~$677/mes
```

## SDK: enviar mensajes

```csharp
// Configuración recomendada con DefaultAzureCredential (sin connection string en código)
var client = new ServiceBusClient(
    "mi-namespace.servicebus.windows.net",
    new DefaultAzureCredential());

// Sender para una queue
await using var sender = client.CreateSender("pedidos");

// Mensaje simple
await sender.SendMessageAsync(new ServiceBusMessage(
    BinaryData.FromObjectAsJson(new PedidoCreadoDto { PedidoId = id, Total = 500m }))
{
    ContentType       = "application/json",
    Subject           = "PedidoCreado",       // como un "tipo de evento"
    CorrelationId     = correlationId,         // para trazar el mensaje
    MessageId         = Guid.NewGuid().ToString(),  // para deduplicación
    TimeToLive        = TimeSpan.FromDays(1),  // expira si no se procesa en 24h
});

// Envío en batch — más eficiente para múltiples mensajes
using var batch = await sender.CreateMessageBatchAsync();
foreach (var pedido in pedidos)
{
    var msg = new ServiceBusMessage(BinaryData.FromObjectAsJson(pedido));
    if (!batch.TryAddMessage(msg))
    {
        // El batch está lleno — enviar el actual y crear uno nuevo
        await sender.SendMessagesAsync(batch);
    }
}
await sender.SendMessagesAsync(batch);

// Mensaje programado — aparece en la queue en el futuro
var seqNumber = await sender.ScheduleMessageAsync(
    new ServiceBusMessage("procesar después"),
    scheduledEnqueueTime: DateTimeOffset.UtcNow.AddHours(2));

// Cancelar si es necesario
await sender.CancelScheduledMessageAsync(seqNumber);
```

## SDK: recibir mensajes con ServiceBusProcessor

```csharp
// El Processor maneja concurrencia, lock renewal y retry automáticamente
await using var processor = client.CreateProcessor("pedidos", new ServiceBusProcessorOptions
{
    MaxConcurrentCalls           = 8,      // 8 mensajes procesados en paralelo
    AutoCompleteMessages         = false,  // completar manualmente
    MaxAutoLockRenewalDuration   = TimeSpan.FromMinutes(10),  // para operaciones largas
    ReceiveMode                  = ServiceBusReceiveMode.PeekLock  // default — seguro
});

processor.ProcessMessageAsync += async args =>
{
    var body = args.Message.Body.ToObjectFromJson<PedidoCreadoDto>();

    try
    {
        await procesarPedidoAsync(body);

        // ✅ Éxito — eliminar de la queue
        await args.CompleteMessageAsync(args.Message);
    }
    catch (PedidoDuplicadoException)
    {
        // El mensaje ya fue procesado — eliminar sin error
        await args.CompleteMessageAsync(args.Message);
    }
    catch (ValidacionException ex)
    {
        // Error de negocio permanente — DLQ con motivo
        await args.DeadLetterMessageAsync(args.Message,
            deadLetterReason: "ErrorValidacion",
            deadLetterErrorDescription: ex.Message);
    }
    catch (Exception)
    {
        // Error transitorio — devolver a la queue para reintento
        await args.AbandonMessageAsync(args.Message);
        // El mensaje se reencola. Después de MaxDeliveryCount intentos → DLQ automáticamente
    }
};

processor.ProcessErrorAsync += args =>
{
    logger.LogError(args.Exception,
        "Error en Service Bus processor: {Source}", args.ErrorSource);
    return Task.CompletedTask;
};

await processor.StartProcessingAsync();
// ... la aplicación corre ...
await processor.StopProcessingAsync();
```

## Sessions — FIFO garantizado

Las sesiones permiten procesar mensajes en orden estricto por clave, incluso con múltiples consumers. Todos los mensajes de la misma sesión van al mismo consumer en el orden en que llegaron.

```csharp
// Enviar con SessionId — mensajes del mismo pedido en orden
await sender.SendMessageAsync(new ServiceBusMessage(
    BinaryData.FromObjectAsJson(new { Tipo = "PedidoCreado", PedidoId = "P001" }))
{
    SessionId = "pedido-P001"
});

await sender.SendMessageAsync(new ServiceBusMessage(
    BinaryData.FromObjectAsJson(new { Tipo = "PedidoPagado", PedidoId = "P001" }))
{
    SessionId = "pedido-P001"   // mismo SessionId → mismo consumer, en orden
});
```

```csharp
// Session Processor — garantiza orden por sesión
await using var sessionProcessor = client.CreateSessionProcessor("pedidos-ordenados",
    new ServiceBusSessionProcessorOptions
    {
        MaxConcurrentSessions       = 10,  // hasta 10 sesiones activas en paralelo
        MaxConcurrentCallsPerSession = 1,  // un mensaje a la vez por sesión (garantiza orden)
        SessionIdleTimeout          = TimeSpan.FromSeconds(30)
    });

sessionProcessor.ProcessMessageAsync += async args =>
{
    // args.SessionId garantiza que este handler procesa SOLO mensajes de esta sesión
    var evento = args.Message.Body.ToObjectFromJson<EventoPedidoDto>();

    // Estado de sesión — persistir estado entre mensajes de la misma sesión
    var estadoBytes = await args.GetSessionStateAsync();
    var estado = estadoBytes is null
        ? new EstadoSesion()
        : JsonSerializer.Deserialize<EstadoSesion>(estadoBytes);

    await aplicarEventoAsync(estado!, evento);

    await args.SetSessionStateAsync(
        BinaryData.FromObjectAsJson(estado));  // guardar el estado actualizado

    await args.CompleteMessageAsync(args.Message);
};
```

## Dead Letter Queue (DLQ)

La DLQ recibe automáticamente los mensajes que:
- Excedieron `MaxDeliveryCount` intentos fallidos
- Fueron enviados explícitamente con `DeadLetterAsync`
- Expiraron su TTL

```csharp
// Leer mensajes de la DLQ para diagnóstico o reproceso manual
await using var dlqReceiver = client.CreateReceiver(
    "pedidos",
    new ServiceBusReceiverOptions
    {
        SubQueue = SubQueue.DeadLetter  // leer de la DLQ
    });

var dlqMessages = await dlqReceiver.ReceiveMessagesAsync(maxMessages: 100);
foreach (var msg in dlqMessages)
{
    logger.LogWarning(
        "Mensaje en DLQ: {Id} | Motivo: {Reason} | Error: {Error}",
        msg.MessageId,
        msg.DeadLetterReason,
        msg.DeadLetterErrorDescription);

    // Después de diagnosticar: reenviar al topic/queue principal para reprocesar
    var nuevoMensaje = new ServiceBusMessage(msg)
    {
        // Limpiar el DeliveryCount reiniciando el MessageId
        MessageId = Guid.NewGuid().ToString()
    };
    await sender.SendMessageAsync(nuevoMensaje);
    await dlqReceiver.CompleteMessageAsync(msg);
}
```

## Topics y filtros de suscripción

```bash
# Crear topic
az servicebus topic create \
  --resource-group rg-apis \
  --namespace-name mi-namespace \
  --name pedidos-topic \
  --max-size-in-megabytes 5120 \
  --default-message-time-to-live P1D  # mensajes expiran en 1 día

# Subscription para el servicio de inventario — todos los pedidos
az servicebus topic subscription create \
  --topic-name pedidos-topic \
  --name inventario-sub \
  --max-delivery-count 5 \
  --dead-lettering-on-message-expiration true

# Subscription para notificaciones — solo pedidos con total > 1000
az servicebus topic subscription rule create \
  --topic-name pedidos-topic \
  --subscription-name notificaciones-sub \
  --name FiltroMontoAlto \
  --filter-sql-expression "Total > 1000 AND Moneda = 'EUR'"

# Subscription para analytics — pedidos internacionales
az servicebus topic subscription rule create \
  --topic-name pedidos-topic \
  --subscription-name analytics-sub \
  --name FiltroInternacional \
  --filter-sql-expression "PaisOrigen <> 'ES'"
```

```csharp
// Enviar al topic — Service Bus filtra y enruta automáticamente
await using var topicSender = client.CreateSender("pedidos-topic");

await topicSender.SendMessageAsync(new ServiceBusMessage(
    BinaryData.FromObjectAsJson(new PedidoDto { Id = id, Total = 1500m, Moneda = "EUR", PaisOrigen = "DE" }))
{
    ApplicationProperties =
    {
        ["Total"]      = 1500m,
        ["Moneda"]     = "EUR",
        ["PaisOrigen"] = "DE"
    }
});
// → inventario-sub recibe (todos los pedidos)
// → notificaciones-sub recibe (Total 1500 > 1000 y Moneda EUR ✓)
// → analytics-sub recibe (PaisOrigen DE ≠ ES ✓)
```

## Idempotencia con MessageId

Service Bus garantiza at-least-once delivery: un mensaje puede llegar más de una vez en casos de fallo. El handler debe ser idempotente.

```csharp
// Opción 1: deduplicación en la BD
public async Task ProcesarPedidoAsync(ServiceBusReceivedMessage message)
{
    var msgId = message.MessageId;

    // Intentar insertar el MessageId en una tabla de mensajes procesados
    var yaProcessado = await db.MensajesProcesados
        .AnyAsync(m => m.MessageId == msgId);

    if (yaProcessado)
    {
        await args.CompleteMessageAsync(message);
        return;  // idempotente: el segundo proceso no hace nada
    }

    using var tx = await db.Database.BeginTransactionAsync();
    await ProcesarNegocioAsync(message.Body.ToObjectFromJson<PedidoDto>());
    db.MensajesProcesados.Add(new MensajeProcesado { MessageId = msgId });
    await db.SaveChangesAsync();
    await tx.CommitAsync();
}

// Opción 2: operaciones naturalmente idempotentes
// En lugar de: Saldo += cantidad (no idempotente)
// Usar: SET Saldo = @nuevoSaldo WHERE Saldo = @saldoAnterior (optimistic concurrency)
```

## Configurar MaxDeliveryCount y lockDuration

```bash
# MaxDeliveryCount: cuántos intentos antes de ir a DLQ
az servicebus queue update \
  --namespace-name mi-namespace \
  --name pedidos \
  --max-delivery-count 5       # después de 5 intentos → DLQ

# LockDuration: cuánto tiempo tiene el consumer para completar
az servicebus queue update \
  --lock-duration PT5M         # 5 minutos para procesar el mensaje
                               # si no complete/abandon → vuelve a la queue
```
