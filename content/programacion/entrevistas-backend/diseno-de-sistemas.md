---
title: "Preguntas de Entrevista — Diseño de Sistemas"
description: "Preguntas de system design para entrevistas backend: cómo diseñar un rate limiter, un sistema de caché, una URL shortener, un sistema de notificaciones y otros escenarios comunes. Marco de respuesta y trade-offs."
topic: "Entrevistas"
tags: ["entrevista", "system-design", "arquitectura", "escalabilidad", "cache", "rate-limiting", "notificaciones", "diseno-sistemas"]
date: 2026-06-20
order: 3
---

## Cómo responder una pregunta de diseño de sistemas

El entrevistador no busca la respuesta correcta — busca cómo piensas. Usa este marco:

```
1. CLARIFICAR (2-3 min)
   → ¿Cuántos usuarios? ¿Qué escala? ¿Qué latencia se espera?
   → ¿Es lectura intensiva o escritura intensiva?
   → ¿Necesita consistencia fuerte o toleramos eventual consistency?
   → ¿Hay restricciones tecnológicas?

2. ESTIMAR (1-2 min)
   → Usuarios: 10M DAU × 10 requests/día = 100M requests/día = ~1,200 RPS
   → Almacenamiento: 100 bytes × 100M = 10 GB/día
   → Bandwidth: 1 KB × 1,200 RPS = 1.2 MB/s

3. DISEÑO DE ALTO NIVEL (5-7 min)
   → Dibuja los componentes principales
   → Flujo de un request de escritura y uno de lectura
   → No entres en detalles todavía

4. PROFUNDIZAR en los componentes críticos
   → La DB: qué esquema, qué índices, cómo escalar
   → La caché: qué cachear, TTL, invalidación
   → El componente que tiene el trade-off más interesante

5. TRADE-OFFS Y MEJORAS
   → ¿Qué sacrificarías para escalar más?
   → ¿Qué mejorarías si tuvieras más tiempo?
   → Puntos de fallo únicos (SPOF) y cómo mitigarlos
```

---

## ❓ Diseña un sistema de Rate Limiter

### Clarificaciones típicas
- ¿Global o por usuario? ¿Por IP o por API key?
- ¿Cuántas RPS soportar? ¿Latencia máxima aceptable?
- ¿Debe funcionar en un solo servicio o distribuido?

### Diseño

**Para un solo servicio (ASP.NET Core):**
```csharp
builder.Services.AddRateLimiter(options => {
    options.AddSlidingWindowLimiter("por-usuario", o => {
        o.PermitLimit       = 100;
        o.Window            = TimeSpan.FromMinutes(1);
        o.SegmentsPerWindow = 6;   // ventana dividida en 6 segmentos de 10s
        o.QueueLimit        = 0;
    });
});
```

**Para múltiples instancias (distribuido con Redis):**

```
Arquitectura:
  Cliente → Load Balancer → Instancia A  ─┐
                          → Instancia B  ─┼─→ Redis (contador compartido)
                          → Instancia C  ─┘

Algoritmo Token Bucket en Redis (Lua script atómico):
  1. Obtener tokens actuales y timestamp del último llenado
  2. Calcular tokens ganados desde el último llenado
  3. Si tokens disponibles >= 1: decrementar y permitir
  4. Si no: rechazar con 429 y Retry-After = (1 / tasa) segundos
```

```lua
-- Script Lua en Redis (atómico — no hay race condition)
local key        = KEYS[1]
local now        = tonumber(ARGV[1])
local rate       = tonumber(ARGV[2])   -- tokens por segundo
local capacity   = tonumber(ARGV[3])   -- capacidad máxima del bucket
local requested  = tonumber(ARGV[4])   -- tokens pedidos (normalmente 1)

local bucket     = redis.call('HMGET', key, 'tokens', 'last_refill')
local tokens     = tonumber(bucket[1]) or capacity
local last_refill = tonumber(bucket[2]) or now

local delta      = math.max(0, now - last_refill)
local refill     = delta * rate
tokens           = math.min(capacity, tokens + refill)

if tokens >= requested then
    tokens = tokens - requested
    redis.call('HMSET', key, 'tokens', tokens, 'last_refill', now)
    redis.call('EXPIRE', key, math.ceil(capacity / rate) + 1)
    return 1   -- permitido
else
    redis.call('HMSET', key, 'tokens', tokens, 'last_refill', now)
    return 0   -- rechazado
end
```

**Trade-offs:**
- Token Bucket permite ráfagas controladas (hasta `capacity`) — bueno para APIs de usuario
- Sliding Window es más preciso pero más caro en Redis (ZADD + ZREMRANGEBYSCORE por request)
- Si Redis cae: fail-open (permitir todas) vs fail-closed (rechazar todas) — depende del negocio

---

## ❓ Diseña un acortador de URLs (URL Shortener)

### Estimaciones
```
100M URLs nuevas/día = ~1,200 writes/seg
1,000M redirects/día = ~11,600 reads/seg  (lectura intensiva 10:1)
Cada URL: ~100 bytes → 100M × 100 = 10 GB/día
Retención 5 años → ~18 TB total
```

### Diseño

```
Write path:
  POST /api/shorten → API → generar código → guardar en DB → responder

Read path:
  GET /{código} → API → buscar en Redis (cache) → si miss: buscar en DB
              → 301 Redirect a la URL original

Generar el código corto (6 caracteres base62 = 62^6 = ~56B posibilidades):
  Opción A: hash MD5 de la URL → tomar primeros 6 chars → colisión → incrementar
  Opción B: ID auto-increment de DB → convertir a base62 → sin colisiones
  Opción C: pre-generar bloques de IDs en un servicio de tickets (Twitter Snowflake)

Base62 = [0-9] + [a-z] + [A-Z]
```

```csharp
private const string Chars = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

public static string ToBase62(long id) {
    var sb = new StringBuilder();
    while (id > 0) {
        sb.Insert(0, Chars[(int)(id % 62)]);
        id /= 62;
    }
    return sb.ToString().PadLeft(6, '0');
}
```

**Esquema DB:**
```sql
CREATE TABLE Urls (
    Id          BIGINT IDENTITY PRIMARY KEY,   -- base del código corto
    Codigo      VARCHAR(8) NOT NULL UNIQUE,
    UrlOriginal VARCHAR(2048) NOT NULL,
    UsuarioId   INT,
    CreadoEn    DATETIME2 DEFAULT GETUTCDATE(),
    ExpiraEn    DATETIME2,
    Clicks      BIGINT DEFAULT 0
);
CREATE INDEX IX_Urls_Codigo ON Urls(Codigo);   -- búsqueda por código
```

**Caché:**
```
Redis: clave = código, valor = URL original, TTL = 24h
Cache-aside: primero Redis, si miss → DB → rellenar Redis
Invalidar en Redis si la URL se elimina o modifica
```

**Trade-offs:**
- 301 vs 302: 301 (permanent) → el browser cachea → menos tráfico al servidor; 302 (temporary) → cada redirect pasa por tu servidor → puedes contar clicks
- Sharding de DB por código (por rango de ID) si la escala lo requiere

---

## ❓ Diseña un sistema de notificaciones (email, push, SMS)

### Clarificaciones
- ¿Cuántas notificaciones/día? ¿Inmediatas o programadas?
- ¿Múltiples canales (email + push + SMS)?
- ¿Garantía de entrega? ¿Deduplicación?

### Diseño

```
Productores → Notif Service → Cola (Service Bus) → Workers por canal

              ┌─────────────────────────────────────┐
  API/Event → │  Notification Service               │
              │  1. Valida y normaliza la notificación│
              │  2. Decide qué canales usar          │
              │     (preferencias del usuario)       │
              │  3. Publica un mensaje por canal     │
              └────────────────┬────────────────────┘
                               │ Service Bus Topics
              ┌────────────────┼────────────────┐
              ▼                ▼                ▼
         Email Worker    Push Worker       SMS Worker
         (SendGrid)     (FCM/APNs)        (Twilio)
              │                │                │
              └────────────────┼────────────────┘
                               ▼
                        Delivery Log DB
                        (intentos, estado, timestamps)
```

```csharp
// Mensaje en Service Bus
public record NotificacionMensaje(
    string UsuarioId,
    string Canal,        // "email" | "push" | "sms"
    string Plantilla,
    Dictionary<string, string> Variables,
    string IdempotencyKey  // para deduplicación
);

// Worker con idempotencia
public async Task ProcessMessageAsync(ServiceBusReceivedMessage message) {
    var notif = JsonSerializer.Deserialize<NotificacionMensaje>(message.Body)!;

    // Verificar si ya se procesó (idempotencia)
    if (await _log.YaEnviadoAsync(notif.IdempotencyKey)) {
        await _processor.CompleteMessageAsync(message);
        return;
    }

    try {
        await _canal.EnviarAsync(notif);
        await _log.MarcarEnviadoAsync(notif.IdempotencyKey);
        await _processor.CompleteMessageAsync(message);
    } catch (Exception ex) {
        // Service Bus reintentará automáticamente hasta MaxDeliveryCount veces
        // Después va al DLQ para inspección manual
        await _processor.AbandonMessageAsync(message);
    }
}
```

**Problemas que el entrevistador espera que menciones:**
- **Rate limits de proveedores:** SendGrid/Twilio tienen límites → necesitas throttling y queue
- **Idempotencia:** si el worker crashea tras enviar pero antes de `Complete()`, el mensaje se reintenta → el usuario recibe duplicado → usar idempotency key en DB
- **Preferencias de usuario:** respetar horarios (no mandar SMS a las 3 AM), frecuencia máxima, opt-outs
- **Dead Letter Queue:** notificaciones fallidas → alertar al equipo, no perderlas silenciosamente

---

## ❓ Diseña un sistema de caché distribuida

### El problema central: consistencia vs performance

```
Estrategias de caché:

Cache-Aside (Lazy Loading):                 Write-Through:
  Read: check cache → miss → DB → fill        Write: → DB y caché simultáneamente
  Write: → DB → invalidar caché              Read: siempre desde caché
  ✅ Solo cachea lo que se lee                ✅ Caché siempre actualizada
  ❌ Cache miss en primer acceso              ❌ Caché tiene datos que quizás nunca se lean
  ❌ Posible stale data hasta TTL

Write-Behind (Write-Back):                  Read-Through:
  Write: → caché → DB asíncronamente         Read: miss → caché llena automáticamente desde DB
  ✅ Muy rápido para escrituras              ✅ La caché gestiona el llenado
  ❌ Riesgo de pérdida si la caché falla     ❌ Complejidad: el cliente llama a la caché, no a la DB
```

**El problema de invalidación:**

```
¿Cuándo invalidas el caché?

1. TTL (Time-To-Live): simple, eventual consistency garantizada
   → Para datos que pueden estar algo desactualizados (perfiles, catálogos)

2. Invalidación explícita: al actualizar la DB, borrar la clave en Redis
   → Para datos que deben ser actuales (inventario, precio)
   → Problema: si la DB guarda pero falla el DELETE en Redis → stale data

3. Event-driven: publicar evento → suscriptor invalida la caché
   → Más robusto, más complejo

4. Versionado de clave: incluir la versión en la clave del caché
   → "producto:123:v5" → al actualizar, guardar "producto:123:v6"
   → Las claves viejas expiran por TTL
   → Sin race conditions de invalidación, pero acumula claves obsoletas
```

---

## ❓ ¿Cómo escalarías una base de datos que ya no da abasto?

**Respuesta sistemática:**

```
Nivel 1 — Read replicas (más rápido de implementar)
  → Las lecturas van a replicas, las escrituras al primary
  → En Azure SQL: Geo-Replication o Hyperscale
  → Consistencia eventual en replicas (lag de segundos)
  → Cubre el 80-90% de los problemas (la mayoría del tráfico es lectura)

Nivel 2 — Caché
  → Redis delante de las queries más frecuentes
  → Reduce la carga en DB sin tocar el esquema
  → Implementable sin downtime

Nivel 3 — Optimización de queries e índices
  → Muchas veces el problema no es la DB sino las queries
  → EXPLAIN ANALYZE, índices cubrientes, reescribir queries N+1

Nivel 4 — Particionado (Partitioning)
  → Dividir una tabla grande en particiones físicas por rango (fecha, región)
  → Las queries con filtro de fecha solo tocan la partición relevante
  → Soportado nativo en PostgreSQL y SQL Server

Nivel 5 — Sharding
  → Distribuir datos entre múltiples instancias de DB
  → Shard key: UserID % N → cada shard tiene un subconjunto de usuarios
  → Muy complejo: joins cross-shard imposibles, redistribuir shards es costoso
  → Solo si los niveles anteriores no son suficientes

Nivel 6 — Migrar a otra tecnología
  → Si el modelo relacional ya no encaja
  → Cosmos DB para lectura masiva con particionado horizontal nativo
  → Cassandra para writes masivos con eventual consistency
```

---

## Preguntas de diseño rápido

| Diseña... | Claves a mencionar |
|---|---|
| **Un sistema de login con sesiones** | Token + cookie HttpOnly, refresh con rotación, revocación en Redis por jti, BCrypt |
| **Un feed de noticias (Twitter/LinkedIn)** | Push vs pull model; fanout-on-write para usuarios con pocos seguidores; fanout-on-read para celebrities; caché del feed en Redis |
| **Un sistema de archivos compartidos (Dropbox)** | Chunking de archivos, deduplicación por hash, metadata DB separada del blob storage, S3/Blob Storage, CDN, delta sync |
| **Un sistema de búsqueda** | Elasticsearch/Azure AI Search; indexación asíncrona vía eventos; ranking, facetas, typo tolerance |
| **Un job scheduler (cron distribuido)** | Leader election (Redis SETNX o etcd), idempotencia de jobs, DLQ para jobs fallidos, at-least-once vs exactly-once |
| **Un sistema de pagos** | Idempotency keys, saga para rollback distribuido, auditoría inmutable, PCI DSS compliance (no guardar CVV), tokenización |
| **Un chat en tiempo real** | WebSockets o SignalR, particionado por sala en pods con Redis Pub/Sub, historial en DB con paginación por cursor |
