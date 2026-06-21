---
title: "Event Hub y Event Grid"
description: "Event Hub para streaming de millones de eventos por segundo con API Kafka, y Event Grid para webhooks reactivos y eventos de infraestructura Azure."
topic: "Mensajería"
tags: ["azure", "event-hub", "event-grid", "kafka", "streaming", "iot", "webhooks", "particiones"]
date: 2026-06-20
order: 3
---

## Los dos servicios de eventos

Aunque ambos tienen "Event" en el nombre, resuelven problemas opuestos:

```
Event Hub    → INGESTA masiva de datos en streaming
               Millones de eventos/segundo de telemetría, IoT, logs
               Los consumidores leen a su propio ritmo (pull)
               Retención hasta 90 días → reprocesar el stream

Event Grid   → NOTIFICACIÓN de que algo ocurrió
               Bajo volumen, alto fanout
               Push — Event Grid llama a los suscriptores (webhooks)
               Retención 24 horas, retry incorporado
```

## Event Hub — streaming a escala

### Conceptos clave

```
Namespace        → contenedor de Event Hubs (como un servidor de Kafka)
Event Hub        → equivalente a un Topic de Kafka
Partición        → unidad de paralelismo. Orden garantizado dentro de una partición.
Consumer Group   → perspectiva independiente del stream. Cada grupo tiene su propio offset.
Offset           → posición de lectura en una partición (como un cursor)
Checkpoint       → guardar el offset para continuar desde ahí si el consumer reinicia
Capture          → archivar automáticamente el stream a Blob Storage / Data Lake
```

```
Productores (sensores, apps)
      │
      ▼
  Event Hub
  ┌─────────────────────────────────────────┐
  │ Partición 0: [E1][E3][E5][E7][E9]...   │
  │ Partición 1: [E2][E4][E6][E8][E10]...  │
  │ Partición 2: [E11][E13]...             │
  └─────────────────────────────────────────┘
       │                    │
  Consumer Group A     Consumer Group B
  (procesamiento        (analytics con
   en tiempo real)       Spark Streaming)

  Cada consumer group lee el stream de forma independiente
  Grupo A en el evento 8, Grupo B en el evento 3 → no interfieren
```

### Tiers y límites

```
Basic     → 1 consumer group, retención 1 día, sin Capture
            $0.028/hora por Throughput Unit (1 TU = 1 MB/s entrada)

Standard  → 20 consumer groups, retención 7 días, Capture disponible
            $0.028/hora por TU + $0.028/hora por Capture

Premium   → particiones dedicadas, retención 90 días, JIT access
            precio por Processing Unit (PU)

Dedicated → clúster propio, máximo throughput garantizado
            ~$0.31/CU/hora (8 TUs por CU)
```

### SDK .NET — Producer

```csharp
await using var producer = new EventHubProducerClient(
    "mi-namespace.servicebus.windows.net",
    "telemetria",
    new DefaultAzureCredential());

// Opción 1: batch automático (Event Hub elige la partición)
using var batch = await producer.CreateBatchAsync();

for (int i = 0; i < 1000; i++)
{
    var evento = new EventData(BinaryData.FromObjectAsJson(new
    {
        SensorId    = $"sensor-{i % 50}",
        Temperatura = 20 + Random.Shared.NextDouble() * 10,
        Timestamp   = DateTime.UtcNow
    }));

    if (!batch.TryAddMessage(evento))  // batch lleno
    {
        await producer.SendAsync(batch);  // enviar batch actual
        // Crear nuevo batch y agregar el evento que no cupo
    }
}
await producer.SendAsync(batch);

// Opción 2: partición específica (garantiza orden para un sensorId)
var options = new CreateBatchOptions { PartitionKey = "sensor-42" };
// Todos los eventos con el mismo PartitionKey van a la misma partición → orden garantizado
using var batchOrdenado = await producer.CreateBatchAsync(options);
```

### SDK .NET — Consumer con EventProcessorClient

El `EventProcessorClient` es la forma recomendada para producción: maneja múltiples particiones, checkpointing y rebalanceo automático cuando hay múltiples instancias.

```csharp
// Checkpoints en Blob Storage — permite continuar donde se dejó si el proceso reinicia
var blobClient = new BlobContainerClient(storageConnectionString, "event-hub-checkpoints");
await blobClient.CreateIfNotExistsAsync();

var processor = new EventProcessorClient(
    blobClient,
    "$Default",                    // consumer group
    "mi-namespace.servicebus.windows.net",
    "telemetria",
    new DefaultAzureCredential());

processor.ProcessEventAsync += async args =>
{
    if (args.CancellationToken.IsCancellationRequested)
        return;

    var sensor = args.Data.EventBody.ToObjectFromJson<SensorDataDto>();

    // Procesar el evento
    await almacenarTelemetriaAsync(sensor);

    // Checkpoint cada N eventos — balance entre durabilidad y rendimiento
    if (args.Data.SequenceNumber % 100 == 0)
        await args.UpdateCheckpointAsync();
};

processor.ProcessErrorAsync += args =>
{
    if (args.Exception is not OperationCanceledException)
        logger.LogError(args.Exception, "Error procesando partición {Partition}", args.PartitionId);
    return Task.CompletedTask;
};

processor.PartitionInitializingAsync += args =>
{
    // Empezar desde el evento más antiguo si es la primera vez
    // args.DefaultStartingPosition = EventPosition.Earliest;
    logger.LogInformation("Procesando partición {Id}", args.PartitionId);
    return Task.CompletedTask;
};

await processor.StartProcessingAsync();
```

### Compatibilidad con Apache Kafka

Event Hub tiene una API compatible con Kafka — puedes usarlo como reemplazo de Kafka sin cambiar el código del productor/consumer:

```csharp
// Producer Kafka apuntando a Event Hub
var config = new ProducerConfig
{
    BootstrapServers = "mi-namespace.servicebus.windows.net:9093",
    SecurityProtocol = SecurityProtocol.SaslSsl,
    SaslMechanism    = SaslMechanism.Plain,
    SaslUsername     = "$ConnectionString",
    SaslPassword     = connectionString
};

using var kafkaProducer = new ProducerBuilder<string, string>(config).Build();
await kafkaProducer.ProduceAsync("telemetria",
    new Message<string, string> { Key = "sensor-1", Value = jsonPayload });
```

### Event Hub Capture — archivar el stream automáticamente

```bash
# Activar Capture — archiva el stream en Blob Storage cada N minutos o MB
az eventhubs eventhub update \
  --namespace-name mi-namespace \
  --name telemetria \
  --enable-capture true \
  --capture-interval 300 \      # cada 5 minutos
  --capture-size-limit 10485760 \  # o cada 10 MB
  --destination-name EventHubArchive.AzureBlockBlob \
  --storage-account /subscriptions/.../storageAccounts/mi-storage \
  --blob-container telemetria-archive \
  --archive-name-format "{Namespace}/{EventHub}/{PartitionId}/{Year}/{Month}/{Day}/{Hour}/{Minute}/{Second}"

# Los archivos se guardan en formato Avro — legibles con Spark, Databricks, Synapse
```

---

## Event Grid — eventos reactivos y webhooks

### Cómo funciona

```
Fuente del evento (Azure o custom)
        │
        ▼
  [Event Grid Topic o System Topic]
        │
  Filtrado por suscripción
        │
  ┌─────┴──────┬──────────────┐
  ▼            ▼              ▼
Webhook    Azure Function   Service Bus
(HTTP)     (sin server)     (cola)
```

Event Grid hace **push**: cuando ocurre un evento, llama activamente al endpoint del suscriptor. Si el suscriptor falla, Event Grid reintenta con backoff exponencial hasta 24 horas.

### System Topics — eventos de Azure

Muchos servicios Azure publican eventos automáticamente en Event Grid:

```bash
# Crear suscripción para eventos de Blob Storage
az eventgrid event-subscription create \
  --name on-blob-created \
  --source-resource-id /subscriptions/.../storageAccounts/mi-storage \
  --endpoint-type azurefunction \
  --endpoint /subscriptions/.../functions/ProcesarImagen \
  --included-event-types Microsoft.Storage.BlobCreated \
  --subject-begins-with /blobServices/default/containers/uploads/
```

Eventos de sistema disponibles:
- **Blob Storage**: `BlobCreated`, `BlobDeleted`
- **Resource Group**: `ResourceWritten`, `ResourceDeleted` (auditoría)
- **App Service**: `BackupCompleted`, `SlotSwapCompleted`
- **Entra ID**: `UserCreated`, `GroupDeleted`
- **Container Registry**: `ImagePushed`, `ImageDeleted`
- **API Management**: `GatewayAPIAdded`, `SubscriptionCreated`

### Custom Topics — tus propios eventos

```csharp
// Publicar evento a un Custom Topic
var topicEndpoint  = new Uri("https://mi-topic.eastus-1.eventgrid.azure.net/api/events");
var publisherClient = new EventGridPublisherClient(topicEndpoint, new DefaultAzureCredential());

// CloudEvents (formato estándar CNCF — recomendado)
var cloudEvent = new CloudEvent(
    source:    "/pedidos/servicio",
    type:      "com.mi-empresa.pedidos.confirmado",
    data:      new PedidoConfirmadoDto { PedidoId = id, Total = 750m })
{
    Id      = Guid.NewGuid().ToString(),
    Time    = DateTimeOffset.UtcNow,
    Subject = $"/pedidos/{id}"
};

await publisherClient.SendEventAsync(cloudEvent);

// O formato EventGridEvent (legacy)
await publisherClient.SendEventAsync(new EventGridEvent(
    subject:      $"/pedidos/{id}",
    eventType:    "Pedidos.Confirmado",
    dataVersion:  "1.0",
    data:         new { PedidoId = id, Total = 750m }));
```

```csharp
// Azure Function que recibe el evento (Push — Event Grid llama a la función)
[Function("OnPedidoConfirmado")]
public async Task Run(
    [EventGridTrigger] CloudEvent cloudEvent,
    FunctionContext ctx)
{
    var datos = cloudEvent.Data!.ToObjectFromJson<PedidoConfirmadoDto>();
    logger.LogInformation("Pedido {Id} confirmado, total {Total}", datos.PedidoId, datos.Total);
    await enviarEmailAsync(datos);
}

// Webhook HTTP puro (cualquier tecnología)
[HttpPost("/webhooks/pedido-confirmado")]
public async Task<IActionResult> RecibirEvento(
    [FromHeader(Name = "aeg-event-type")] string eventType,
    [FromBody] CloudEvent[] eventos)  // Event Grid envía un array
{
    // Validar la suscripción (solo la primera vez que Event Grid llama)
    if (eventType == "SubscriptionValidation")
    {
        var validacion = eventos[0].Data!.ToObjectFromJson<SubscriptionValidationData>();
        return Ok(new { validationResponse = validacion.ValidationCode });
    }

    foreach (var ev in eventos)
    {
        var datos = ev.Data!.ToObjectFromJson<PedidoConfirmadoDto>();
        await procesarAsync(datos);
    }

    return Ok();
}
```

### Filtros en suscripciones

```bash
# Suscripción con filtros avanzados — solo eventos de pedidos internacionales > 500€
az eventgrid event-subscription create \
  --name sub-pedidos-internacionales \
  --source-resource-id /subscriptions/.../resourceGroups/rg-apis/providers/Microsoft.EventGrid/topics/mi-topic \
  --endpoint https://mi-api.azurewebsites.net/webhooks/pedidos \
  --included-event-types "Pedidos.Confirmado" \
  --subject-begins-with "/pedidos/" \
  --advanced-filter data.Total NumberGreaterThanOrEquals 500 \
  --advanced-filter data.PaisOrigen StringNotIn ES PT
```

### Retry y Dead Letter en Event Grid

```bash
# Event Grid reintenta durante 24h con backoff exponencial (1m, 10m, 30m, 1h, 3h)
# Si el suscriptor sigue fallando → Dead Letter a Blob Storage

az eventgrid event-subscription update \
  --name mi-sub \
  --deadletter-endpoint /subscriptions/.../blobServices/default/containers/dlq \
  --max-delivery-attempts 10 \
  --event-ttl 1440           # 24 horas (en minutos)
```

## Event Hub vs Event Grid: tabla de decisión

| | Event Hub | Event Grid |
|---|---|---|
| Modelo | Pull (consumer lee) | Push (Event Grid llama) |
| Volumen | Millones/segundo | Miles/segundo |
| Retención | Hasta 90 días | 24 horas |
| Fanout | Por consumer group | Ilimitado por suscripción |
| Filtrado | Solo por partición | Filtros avanzados por campos |
| Orden | Dentro de partición | No garantizado |
| Reintentos | El consumer controla | Event Grid reintenta automáticamente |
| Compatible con Kafka | ✅ Sí | No |
| Captura a Storage | ✅ Sí | No |
| Cuándo usarlo | IoT, telemetría, streaming | Webhooks reactivos, eventos de infra Azure |
