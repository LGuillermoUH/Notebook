---
title: "Cuándo Usar Qué Servicio de Mensajería en Azure"
description: "Guía de decisión completa: Storage Queue vs Service Bus vs Event Hub vs Event Grid. Casos de uso, límites y código para elegir bien."
topic: "Mensajería"
tags: ["azure", "service-bus", "event-hub", "event-grid", "storage-queue", "mensajeria", "decision"]
date: 2026-06-20
order: 1
---

## Los cuatro servicios, lado a lado

```
                    Storage Queue   Service Bus     Event Grid      Event Hub
─────────────────────────────────────────────────────────────────────────────
Modelo              Pull            Push / Pull     Push (webhook)  Pull
Throughput max      ~20.000 msg/s   ~10 MB/s        10M event/s     1M event/s
Tamaño máximo msg   64 KB           256 KB (std)    1 MB            1 MB
                                    100 MB (prem)
Retención           7 días          14 días         24 horas        90 días
FIFO garantizado    No              Sí (sesiones)   No              Dentro de partición
Dead Letter Queue   No              Sí              No (retry)      No
Transacciones       No              Sí              No              No
Coste               Muy bajo        Medio           Bajo por evento Alto (throughput)
Caso de uso         Tareas simples  Workflows B2B   Infraestructura Telemetría / IoT
```

## Storage Queue — el más simple

La opción más barata y directa. Almacena mensajes en una cuenta de Storage, los consumidores hacen polling para recibirlos.

**Cuándo elegirlo:**
- No necesitas garantías avanzadas (FIFO, sesiones, DLQ)
- El volumen es moderado y el coste importa
- Los mensajes son pequeños (< 64 KB)
- Necesitas un historial de auditoría de mensajes (los mensajes persisten hasta que se eliminan)

**Cuándo NO elegirlo:**
- Necesitas garantías de orden (FIFO)
- Los mensajes son grandes
- Necesitas pub/sub con múltiples suscriptores
- Necesitas DLQ para mensajes fallidos

```csharp
// .NET SDK — Storage Queue
var client = new QueueClient(connectionString, "mi-cola");
await client.CreateIfNotExistsAsync();

// Enviar
await client.SendMessageAsync(
    Convert.ToBase64String(JsonSerializer.SerializeToUtf8Bytes(new { PedidoId = "123" })));

// Recibir (polling)
var mensaje = await client.ReceiveMessageAsync(visibilityTimeout: TimeSpan.FromSeconds(30));
if (mensaje.Value is not null)
{
    var contenido = JsonSerializer.Deserialize<dynamic>(
        Convert.FromBase64String(mensaje.Value.MessageText));

    // Procesar...

    // Eliminar tras procesar exitosamente
    await client.DeleteMessageAsync(mensaje.Value.MessageId, mensaje.Value.PopReceipt);
}
```

## Service Bus — mensajería empresarial

El servicio más completo. Diseñado para workflows de negocio donde la fiabilidad y el orden importan.

**Cuándo elegirlo:**
- Necesitas orden garantizado (FIFO con sesiones)
- Necesitas Dead Letter Queue para mensajes que no se pueden procesar
- Tienes múltiples suscriptores con filtros distintos (Topics)
- Necesitas transacciones (enviar/recibir atómicamente)
- Comunicación entre sistemas heterogéneos (ERP, CRM, legacy)
- El consumidor puede estar caído temporalmente (Service Bus lo guarda hasta 14 días)

### Queue vs Topic

```
Queue: un mensaje → un consumidor (compete consuming)
       ┌──────────┐     ┌───────────┐
Sender →│  Queue   │───→ │ Consumer  │ (uno de varios compite)
       └──────────┘     └───────────┘

Topic: un mensaje → múltiples suscriptores independientes
       ┌──────────┐     ┌──────────────┐ → Consumer A (todos los pedidos)
Sender →│  Topic   │───→ │ Subscription │ → Consumer B (pedidos > 1000€)
       └──────────┘     └──────────────┘ → Consumer C (pedidos internacionales)
```

```csharp
// Service Bus — sender
await using var client = new ServiceBusClient(connectionString);
await using var sender = client.CreateSender("pedidos-topic");

await sender.SendMessageAsync(new ServiceBusMessage(
    BinaryData.FromObjectAsJson(new PedidoCreadoEvent
    {
        PedidoId = Guid.NewGuid(),
        ClienteId = clienteId,
        Total = 1500m
    }))
{
    Subject            = "PedidoCreado",
    CorrelationId      = correlationId,
    ContentType        = "application/json",
    TimeToLive         = TimeSpan.FromDays(1),    // expira si no se procesa
    ScheduledEnqueueTime = DateTimeOffset.UtcNow.AddSeconds(5)  // delay opcional
});
```

```csharp
// Service Bus — receiver con processor (la manera recomendada)
await using var processor = client.CreateProcessor("pedidos-topic", "inventario-subscription",
    new ServiceBusProcessorOptions
    {
        MaxConcurrentCalls = 4,          // 4 mensajes en paralelo
        AutoCompleteMessages = false,    // completar manualmente tras procesar
        MaxAutoLockRenewalDuration = TimeSpan.FromMinutes(5)  // para procesamiento largo
    });

processor.ProcessMessageAsync += async args =>
{
    var evento = args.Message.Body.ToObjectFromJson<PedidoCreadoEvent>();

    try
    {
        await reservarStockAsync(evento);
        await args.CompleteMessageAsync(args.Message);  // ✅ éxito — eliminar de la cola
    }
    catch (StockInsuficienteException)
    {
        // ❌ Error de negocio — mandar a Dead Letter Queue con motivo
        await args.DeadLetterMessageAsync(args.Message,
            deadLetterReason: "StockInsuficiente",
            deadLetterErrorDescription: $"No hay stock para pedido {evento.PedidoId}");
    }
    catch (Exception)
    {
        // ❌ Error transitorio — soltar para que otro consumidor lo intente (abandon)
        await args.AbandonMessageAsync(args.Message);
    }
};

processor.ProcessErrorAsync += args =>
{
    logger.LogError(args.Exception, "Error en el processor de Service Bus");
    return Task.CompletedTask;
};

await processor.StartProcessingAsync();
```

### Sessions — FIFO garantizado por clave

```csharp
// Enviar mensajes con SessionId — todos los del mismo pedido van al mismo consumidor en orden
await sender.SendMessageAsync(new ServiceBusMessage(payload)
{
    SessionId = $"pedido-{pedidoId}"  // todos los eventos de este pedido, en orden
});

// Processor con sesiones
var sessionProcessor = client.CreateSessionProcessor("pedidos", new ServiceBusSessionProcessorOptions
{
    MaxConcurrentSessions = 8
});

sessionProcessor.ProcessMessageAsync += async args =>
{
    // args.SessionId garantiza que este handler procesa SOLO mensajes de esta sesión
    // y en el orden en que llegaron
    var evento = args.Message.Body.ToObjectFromJson<EventoPedido>();
    await procesarEventoAsync(evento);
    await args.CompleteMessageAsync(args.Message);
};
```

## Event Grid — eventos de infraestructura y webhooks

Event Grid es para **notificar que algo ocurrió**, no para transferir cargas de trabajo. Orientado a integración reactiva: cuando un blob se sube, un recurso Azure cambia, o tu aplicación publica un evento personalizado.

**Cuándo elegirlo:**
- Reaccionar a eventos de recursos Azure (blob creado, VM iniciada, cambio de config)
- Notificar a múltiples suscriptores de forma fanout con filtrado
- Webhooks entre aplicaciones (bajo volumen, alto fanout)
- Arquitecturas event-driven donde los consumidores son webhooks HTTP o Azure Functions

**Cuándo NO elegirlo:**
- Alto volumen (> 10 M eventos/día con lógica compleja) → Event Hub
- Necesitas retener mensajes más de 24 horas → Service Bus
- Los consumidores son lentos y necesitan pull → Service Bus

```csharp
// Publicar evento personalizado a Event Grid
var topicEndpoint = new Uri("https://mi-topic.eastus-1.eventgrid.azure.net/api/events");
var credential    = new DefaultAzureCredential();
var client        = new EventGridPublisherClient(topicEndpoint, credential);

await client.SendEventsAsync(new[]
{
    new EventGridEvent(
        subject:       $"/pedidos/{pedidoId}",
        eventType:     "Pedidos.Confirmado",
        dataVersion:   "1.0",
        data:          new { PedidoId = pedidoId, Total = 1500m, ClienteId = clienteId })
    {
        Id   = Guid.NewGuid().ToString(),
        Time = DateTimeOffset.UtcNow
    }
});
```

```csharp
// Azure Function que reacciona al evento (Push — Event Grid llama a la función)
[Function("OnPedidoConfirmado")]
public async Task Run(
    [EventGridTrigger] CloudEvent cloudEvent,
    FunctionContext context)
{
    var logger = context.GetLogger<OnPedidoConfirmadoFunction>();
    var datos  = cloudEvent.Data!.ToObjectFromJson<PedidoConfirmadoData>();

    logger.LogInformation("Pedido {Id} confirmado por {Total}",
        datos.PedidoId, datos.Total);

    await enviarEmailConfirmacionAsync(datos);
}
```

### Suscripciones con filtros

```json
// Solo recibir eventos de pedidos con total > 1000
{
  "filter": {
    "advancedFilters": [
      {
        "operatorType": "NumberGreaterThan",
        "key": "data.Total",
        "value": 1000
      }
    ]
  }
}
```

## Event Hub — streaming de alta velocidad

Event Hub es el Kafka de Azure. Diseñado para ingerir millones de eventos por segundo de sensores IoT, telemetría de aplicaciones, logs de seguridad o streams de datos.

**Cuándo elegirlo:**
- IoT: millones de dispositivos enviando telemetría
- Telemetría de aplicaciones a muy alto volumen
- Stream processing con Apache Spark, Azure Stream Analytics o Flink
- Migración de Kafka (Event Hub tiene API compatible con Kafka)
- Necesitas retener el stream para reprocesarlo (hasta 90 días)

**Cuándo NO elegirlo:**
- Mensajes individuales de negocio que necesitan DLQ o sesiones → Service Bus
- Bajo volumen con alta fiabilidad empresarial → Service Bus
- Simplemente necesitas notificar eventos → Event Grid

```csharp
// Productor — enviar telemetría de dispositivo
await using var producer = new EventHubProducerClient(connectionString, "telemetria-hub");

var eventos = new List<EventData>
{
    new(BinaryData.FromObjectAsJson(new
    {
        DispositivoId = "sensor-001",
        Temperatura   = 23.5,
        Timestamp     = DateTime.UtcNow
    })),
    new(BinaryData.FromObjectAsJson(new
    {
        DispositivoId = "sensor-002",
        Temperatura   = 24.1,
        Timestamp     = DateTime.UtcNow
    }))
};

// Batch para eficiencia — Event Hub cobra por tráfico, no por mensaje
using var batch = await producer.CreateBatchAsync();
foreach (var ev in eventos)
    batch.TryAdd(ev);

await producer.SendAsync(batch);
```

```csharp
// Consumidor con EventProcessorClient — checkpoint en Blob Storage
var storageClient = new BlobContainerClient(storageConnectionString, "checkpoints");
var processor     = new EventProcessorClient(storageClient, "mi-grupo",
                        connectionString, "telemetria-hub");

processor.ProcessEventAsync += async args =>
{
    var telemetria = args.Data.EventBody.ToObjectFromJson<TelemetriaDto>();

    await procesarTelemetriaAsync(telemetria);

    // Checkpoint — si el proceso reinicia, continúa desde aquí
    await args.UpdateCheckpointAsync();
};

processor.ProcessErrorAsync += args =>
{
    logger.LogError(args.Exception, "Error en Event Hub processor");
    return Task.CompletedTask;
};

await processor.StartProcessingAsync();
```

## Matriz de decisión definitiva

| Pregunta | Respuesta | Servicio |
|---|---|---|
| ¿Necesitas < 64 KB, polling simple y bajo coste? | Sí | **Storage Queue** |
| ¿Necesitas FIFO, DLQ, sesiones o transacciones? | Sí | **Service Bus** |
| ¿Tienes múltiples suscriptores con lógica diferente? | Sí | **Service Bus Topic** |
| ¿Reaccionas a eventos de recursos Azure (Blob, VM...)? | Sí | **Event Grid** |
| ¿Quieres notificar webhooks/Functions con poco volumen? | Sí | **Event Grid** |
| ¿Ingestas telemetría/logs a alto volumen? | Sí | **Event Hub** |
| ¿Tienes dispositivos IoT o streams de datos? | Sí | **Event Hub** |
| ¿Necesitas API compatible con Kafka? | Sí | **Event Hub** |
| ¿Necesitas retener el stream y reprocesarlo? | Sí | **Event Hub** |

## Patrón híbrido: Event Hub + Service Bus

En sistemas reales, los servicios se complementan:

```
Dispositivos IoT
      │ millones de eventos/s
      ▼
  Event Hub          ← ingesta masiva (streaming)
      │
  Stream Analytics   ← filtrar, agregar, detectar anomalías
      │
  ┌───┴──────────────────┐
  │                      │
Service Bus           Blob Storage
(alertas urgentes)    (datos fríos)
  │
Functions / API       ← lógica de negocio con DLQ, sesiones
```
