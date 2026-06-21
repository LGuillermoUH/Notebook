---
title: "Preguntas de Entrevista — Azure y Arquitectura"
description: "Preguntas comunes sobre servicios de Azure, diseño de sistemas distribuidos, bases de datos, seguridad y arquitectura de APIs. Con respuestas detalladas y patrones reales."
topic: "Entrevistas"
tags: ["entrevista", "azure", "arquitectura", "microservices", "bases-de-datos", "seguridad", "sistema-distribuido"]
date: 2026-06-20
order: 2
---

## Azure — Cómputo y Hosting

---

### ❓ ¿Cuándo usarías App Service, Container Apps, AKS o Azure Functions?

**Respuesta:**

```
App Service
  → API REST o webapp sin contenedores, equipo sin experiencia en K8s
  → Necesitas deployment slots (blue/green con swap)
  → Sin gestión de infra — Microsoft gestiona el OS y el runtime
  → Límite: un solo container por app, sin orquestación

Azure Container Apps
  → Microservices en contenedores sin querer gestionar K8s
  → KEDA integrado — escala a 0 según eventos (Service Bus, HTTP, etc.)
  → Dapr sidecar para service discovery, pub/sub, state management
  → Sin gestión de nodos ni planos de control

AKS (Azure Kubernetes Service)
  → Control total sobre el cluster: node pools, networking, políticas
  → Cargas de trabajo CPU/GPU intensivas con nodos especializados
  → Más de 20-30 microservices donde Container Apps ya no es suficiente
  → Equipo con experiencia en K8s

Azure Functions (Consumption)
  → Responder a eventos de forma serverless (timer, cola, blob, HTTP)
  → Cargas esporádicas — pagas solo por ejecución
  → Cold start aceptable (< 2s) — no para APIs de baja latencia
  → Duración máxima en Consumption: 10 minutos
```

**Pregunta de seguimiento frecuente:** "¿Cómo harías zero-downtime deployment en App Service?"

Deployment slots: deploy a `staging`, correr tests, luego swap con `production`. El swap es atómico desde el punto de vista del usuario — no hay downtime.

---

### ❓ ¿Cuál es la diferencia entre Azure Service Bus y Event Hub?

**Respuesta:**

```
Service Bus — mensajería de empresa
  Modelo: message broker — garantía de entrega, orden y procesamiento exactly-once
  Casos: órdenes de compra, pagos, notificaciones, workflows
  Concurrentes: millones de mensajes, bajo throughput sostenido
  Retención: hasta 14 días, con DLQ
  Sesiones: FIFO por session ID
  Filtros SQL en suscripciones de topics

Event Hub — ingesta de eventos de alta velocidad
  Modelo: log distribuido (como Kafka) — el consumidor gestiona su offset
  Casos: telemetría IoT, logs de aplicación, clickstream, métricas
  Throughput: millones de eventos por segundo con particiones
  Retención: 1-90 días (o Capture a ADLS/Blob para histórico)
  NO garantiza entrega individual ni tiene DLQ
  API Kafka compatible
```

**Mnemónico:** Service Bus = **comando** (alguien debe procesar esto exactamente una vez). Event Hub = **hecho** (esto ocurrió, quién quiera que lo procese).

---

### ❓ ¿Qué es Managed Identity y por qué es mejor que un client secret?

**Respuesta:**

Managed Identity es una identidad en Entra ID que Azure asigna automáticamente a un recurso (VM, Container App, Function, App Service). No hay credenciales que gestionar — Azure rota las claves internamente.

```
Client Secret:
  - Tú creas el secret → lo guardas en Key Vault → lo rotas cada 6-12 meses
  - Si se filtra (logs, error, repo público) → comprometido hasta que lo rotes
  - Overhead de gestión: rotación, monitoreo de expiración

Managed Identity:
  - Sin secrets → nada que filtrar, nada que rotar
  - Azure gestiona las credenciales automáticamente
  - Funciona con DefaultAzureCredential → mismo código en local y producción
```

```csharp
// DefaultAzureCredential intenta en orden:
// Local: EnvironmentCredential → VisualStudioCredential → AzureCliCredential
// Azure: ManagedIdentityCredential

var client = new SecretClient(
    new Uri("https://mi-kv.vault.azure.net/"),
    new DefaultAzureCredential()  // funciona en dev (az login) y prod (Managed Identity)
);
```

**Cómo funciona:** el recurso en Azure tiene una identidad en Entra ID. Tú le asignas roles RBAC. El SDK de Azure obtiene tokens temporales del endpoint de metadata de la VM/app automáticamente.

---

### ❓ ¿Qué es Azure Front Door y cuándo lo usarías?

**Respuesta:**

Azure Front Door es un CDN+WAF+load balancer global que opera en la capa de aplicación (L7) usando la red backbone de Microsoft (anycast).

```
¿Cuándo usarlo?

✅ App con usuarios en múltiples regiones → routing al origin más cercano
✅ Protección DDoS + WAF (OWASP, rate limiting) para APIs públicas
✅ CDN para assets estáticos con caché en los PoPs de borde
✅ SSL offloading + certificados gestionados
✅ Failover automático entre regiones (primary + failover con health probes)
✅ Blue/Green deployment mediante traffic weights entre origins

❌ No necesario si todos tus usuarios están en una región y no necesitas WAF
   → Application Gateway (regional) es suficiente
```

**Diferencia con Application Gateway:**

```
Application Gateway → regional (una región, una VNET)
Front Door          → global (múltiples regiones, anycast a nivel mundial)
```

---

## Azure — Seguridad y Networking

---

### ❓ ¿Qué es un Private Endpoint y por qué importa?

**Respuesta:**

Un Private Endpoint expone un servicio de Azure (Blob Storage, SQL, Service Bus, etc.) con una IP privada dentro de tu VNET. El tráfico nunca sale a internet.

```
Sin Private Endpoint:
  Tu app → internet público → Storage Account (endpoint público)
  Aunque uses TLS, el tráfico pasa por internet y el storage es accesible públicamente

Con Private Endpoint:
  Tu app (en VNET) → red privada de Azure → Storage Account
  El storage account solo acepta conexiones desde la VNET
  Puedes deshabilitar el endpoint público completamente
```

```bash
# Crear Private Endpoint para SQL Server
az network private-endpoint create \
  --name pe-sqlserver \
  --resource-group mi-rg \
  --vnet-name mi-vnet \
  --subnet private-endpoints \
  --private-connection-resource-id $(az sql server show -n mi-sql -g mi-rg --query id -o tsv) \
  --group-id sqlServer \
  --connection-name conn-sqlserver

# Configurar DNS privado para que el nombre resuelva a la IP privada
az network private-dns zone create -g mi-rg -n "privatelink.database.windows.net"
az network private-dns link vnet create -g mi-rg -z "privatelink.database.windows.net" \
  -n mi-vnet-link --virtual-network mi-vnet --registration-enabled false
```

---

### ❓ ¿Cuándo usar Azure Key Vault vs variables de entorno?

**Respuesta:**

```
Variables de entorno:
  ✅ Configuración no sensible (connection strings en desarrollo, feature flags)
  ✅ Simple y sin dependencias externas
  ❌ Visibles en los logs de deployment, env dumps, panel de Azure
  ❌ Sin rotación automática, sin auditoría de acceso

Azure Key Vault:
  ✅ Secrets sensibles en producción (connection strings, API keys, certificados)
  ✅ Rotación automática de secrets
  ✅ Audit log completo de quién leyó qué y cuándo
  ✅ Control de acceso por identidad (Managed Identity o RBAC)
  ✅ Referenciable desde App Service config sin hardcodear el valor
  ❌ Dependencia de red — si Key Vault no está disponible, tu app tampoco

Patrón recomendado:
  Desarrollo local → appsettings.Development.json + Secret Manager de dotnet
  CI/CD           → secrets de GitHub Actions / Azure DevOps (nunca en código)
  Producción       → Key Vault + Managed Identity (sin client secrets)
```

---

## Arquitectura y Diseño de Sistemas

---

### ❓ ¿Cómo diseñarías un sistema de rate limiting?

**Respuesta:**

Depende del alcance:

**En un solo servicio:** `AddRateLimiter` de ASP.NET Core (in-process, no funciona con múltiples instancias).

**Distribuido (múltiples pods/instancias):**

```
Algoritmos:
  Fixed Window   → límite por ventana fija (12:00:00–12:01:00)
                   Problema: rafaga justo antes/después del límite (2x el límite)
  Sliding Window → ventana móvil — más preciso, más caro en Redis
  Token Bucket   → tokens que se recargan a ritmo fijo — permite pequeñas ráfagas
  Leaky Bucket   → cola de salida a ritmo fijo — más smooth, mayor latencia
```

```
Implementación con Redis:
  1. Cada request incrementa un contador en Redis con TTL
  2. Si contador > límite → 429 Too Many Requests con Retry-After header
  3. INCR + EXPIRE en Lua script (atómico — no race condition)

  O usar Redis ZSET para sliding window:
  - Añadir timestamp del request
  - Eliminar timestamps fuera de la ventana
  - Contar los restantes

  O Redis + APIM/Front Door WAF rule → fuera de tu código
```

---

### ❓ ¿Cuándo elegirías microservices vs monolito modular?

**Respuesta:**

```
Empieza con monolito modular:
  - El dominio no está bien comprendido todavía
  - Equipo pequeño (< 10 personas)
  - No puedes operar múltiples servicios con observabilidad, CI/CD por servicio
  - Deadline cercano

Migra a microservices cuando:
  - Un módulo tiene requisitos de escalado muy distintos al resto
  - Distintos módulos necesitan tecnologías distintas (ML en Python, API en .NET)
  - Equipos autónomos que se bloquean mutuamente en el mismo repo
  - Requisitos de despliegue independiente por área de negocio

Costes reales de microservices:
  - Latencia de red entre servicios (de microsegundos a milisegundos)
  - Consistencia eventual — no puedes hacer una transacción ACID cross-servicio
  - Complejidad operacional: 1 app → N deployments, N pipelines, N monitores
  - Distributed tracing es imprescindible y caro de implementar bien
```

**Lo que el entrevistador quiere oír:** que no hagas microservices por moda, que conozcas los costes reales y que sepas que el monolito modular es un paso intermedio válido.

---

### ❓ ¿Qué es el patrón Outbox y para qué sirve?

**Respuesta:**

El Outbox Pattern garantiza que un cambio en la DB y un evento publicado al broker de mensajes ocurran de forma atómica — sin mensajes perdidos ni mensajes duplicados ante un crash.

```
Problema sin Outbox:
  1. Guardar pedido en DB
  2. Publicar evento "PedidoCreado" a Service Bus
  → Si la app crashea entre 1 y 2, el evento nunca se publica
  → Si la app publica pero la DB falla, el evento se publicó sin el pedido

Solución Outbox:
  1. Guardar pedido en DB
  2. Guardar evento en tabla "Outbox" en la MISMA transacción
  → Si crashea, los dos rolls back juntos
  3. Un proceso background lee la tabla Outbox y publica al broker
  4. Marca el evento como publicado
  → Exactly-once: si el publicador crashea entre 3 y 4, reintenta con idempotency key
```

```csharp
// En el handler de CreatePedido
await using var tx = await db.Database.BeginTransactionAsync();

db.Pedidos.Add(pedido);
db.OutboxMensajes.Add(new OutboxMensaje {
    Id        = Guid.NewGuid(),
    Tipo      = "PedidoCreado",
    Payload   = JsonSerializer.Serialize(new PedidoCreadoEvent(pedido.Id)),
    CreadoEn  = DateTime.UtcNow,
    Publicado = false
});

await db.SaveChangesAsync();
await tx.CommitAsync();

// Background service (relay)
var pendientes = await db.OutboxMensajes
    .Where(m => !m.Publicado)
    .OrderBy(m => m.CreadoEn)
    .Take(100)
    .ToListAsync();

foreach (var msg in pendientes) {
    await _sender.SendMessageAsync(new ServiceBusMessage(msg.Payload) {
        MessageId = msg.Id.ToString()  // Service Bus deduplica por MessageId
    });
    msg.Publicado    = true;
    msg.PublicadoEn  = DateTime.UtcNow;
}
await db.SaveChangesAsync();
```

---

### ❓ ¿Cuándo usarías CQRS?

**Respuesta:**

CQRS (Command Query Responsibility Segregation) separa las operaciones de lectura de las de escritura.

```
Cuándo tiene sentido:
  ✅ Las lecturas tienen requisitos muy distintos a las escrituras
     (el 90% del tráfico lee, el 10% escribe)
  ✅ Las lecturas necesitan datos desnormalizados (reportes, listados con joins complejos)
  ✅ Necesitas escalar lectura y escritura de forma independiente
  ✅ Event sourcing — el estado es la proyección de eventos, las lecturas son proyecciones

Cuándo NO vale la pena:
  ❌ CRUD simple sin lógica de dominio compleja
  ❌ Equipo pequeño sin experiencia — la curva de aprendizaje es alta
  ❌ Cuando la consistencia eventual es inaceptable para el negocio

Implementación simple con MediatR (sin read store separado):
  Command → handler → escribir en DB principal
  Query   → handler → leer de DB con proyección optimizada (AsNoTracking + Select)

Implementación avanzada (con read store):
  Command → handler → escribir en DB de escritura → publicar evento
  Evento  → proyector → actualizar read model (Redis, Elasticsearch, tabla desnormalizada)
  Query   → leer directamente del read model → sin joins, ultra rápido
```

---

## Bases de Datos en entrevistas

---

### ❓ ¿Cómo solucionarías una query lenta?

**Respuesta:** Proceso sistemático:

```
1. MEDIR — ejecutar con EXPLAIN ANALYZE (PG) o SET STATISTICS IO ON (SQL Server)
   → ¿Cuántas rows lee? ¿Hay full table scan? ¿Qué índices usa?

2. ÍNDICES — el problema más común
   → ¿Hay índice en la columna del WHERE?
   → ¿El índice es cubriente (todas las columnas del SELECT están en el índice)?
   → ¿La columna tiene baja cardinalidad (poca variedad)? → el índice no ayudará

3. QUERY — ¿está escrita eficientemente?
   → ¿Usa funciones en el WHERE? WHERE YEAR(fecha) = 2026  ← no usa índice
      → WHERE fecha >= '2026-01-01' AND fecha < '2027-01-01'  ← sí usa índice
   → ¿SELECT *? → reemplazar por las columnas necesarias
   → ¿Hay N+1 implícito?

4. PAGINACIÓN — ¿usa OFFSET para páginas grandes?
   → OFFSET 900000 LIMIT 10 → lee 900,010 rows y descarta 900,000
   → Keyset pagination: WHERE id > :ultimoId LIMIT 10

5. ESTADÍSTICAS — ¿están actualizadas?
   → El plan de query depende de estadísticas de distribución de datos
   → ANALYZE (PG) / UPDATE STATISTICS (SQL Server)

6. HARDWARE — si todo lo anterior está bien
   → ¿Hay contención de locks? → sys.dm_exec_requests / pg_stat_activity
   → ¿Es un problema de I/O? → añadir más IOPS (Premium SSD v2)
   → ¿Read replica para descargar lectura del primary?
```

---

### ❓ ¿Cuál es la diferencia entre índice clustered y non-clustered?

**Respuesta:**

```
Clustered Index:
  - Los datos de la tabla están ordenados FÍSICAMENTE según el índice
  - Solo puede haber UNO por tabla
  - En SQL Server, la Primary Key es clustered por defecto
  - Búsqueda por PK → el índice ES los datos → una sola lectura

Non-Clustered Index:
  - Estructura separada que apunta a la fila real (row locator / RID / clustered key)
  - Puede haber muchos por tabla
  - Búsqueda → encontrar en el índice → ir a la fila real (key lookup) → 2 lecturas

Índice cubriente (covering index):
  - Non-clustered que incluye todas las columnas que la query necesita
  - No necesita ir a la tabla → igual de rápido que clustered para esa query
```

```sql
-- Covering index — incluye columnas que no están en la clave del índice
CREATE INDEX IX_Pedidos_ClienteId_Estado
    ON Pedidos (ClienteId, Estado)
    INCLUDE (Total, FechaCreacion)
-- Una query SELECT Total, FechaCreacion WHERE ClienteId = X AND Estado = 'Pendiente'
-- se resuelve completamente en el índice sin ir a la tabla principal
```

---

### ❓ ¿Qué es el teorema CAP y cómo afecta a las decisiones de diseño?

**Respuesta:**

El teorema CAP dice que un sistema distribuido solo puede garantizar 2 de estas 3 propiedades simultáneamente:

```
C — Consistency:   todos los nodos ven el mismo dato al mismo tiempo
A — Availability:  toda request recibe una respuesta (no necesariamente con el dato más actual)
P — Partition tolerance: el sistema funciona aunque haya particiones de red

Como las particiones de red son inevitables en sistemas distribuidos,
la elección real es: CP vs AP

CP (Consistency + Partition tolerance):
  → Redis, HBase, Zookeeper, etcd
  → Ante una partición: devuelve error en vez de dato potencialmente desactualizado
  → Para: datos financieros, inventario, locks distribuidos

AP (Availability + Partition tolerance):
  → Cassandra, DynamoDB, CouchDB, DNS
  → Ante una partición: responde con el dato que tiene (puede ser stale)
  → Para: perfiles de usuario, analytics, sistemas de recomendación

PACELC (extensión de CAP):
  También considera el trade-off durante operación normal (sin partición):
  Latencia vs Consistencia
  → Cassandra: tunable consistency (ONE/QUORUM/ALL) — elige el trade-off por query
```

---

## Seguridad en entrevistas

---

### ❓ ¿Cómo protegerías una API REST contra ataques comunes?

**Respuesta:**

```
OWASP API Top 10 — los más preguntados:

1. Broken Object Level Authorization (BOLA / IDOR)
   Ataque: GET /api/pedidos/456 → accede al pedido de otro usuario
   Solución: siempre filtrar por el userId del token
   db.Pedidos.Where(p => p.UsuarioId == currentUserId && p.Id == id)

2. Broken Authentication
   Solución: access token corto (15 min) + refresh token con rotación
             BCrypt/Argon2 para contraseñas
             Rate limiting en login (máx 5 intentos/min por IP)
             MFA

3. SQL Injection
   Solución: NUNCA concatenar SQL; usar parámetros o EF Core (parametriza automáticamente)

4. Sensitive Data Exposure
   Solución: no devolver más campos de los necesarios (proyección en Select)
             No loguear tokens, contraseñas, PII
             TLS everywhere

5. Rate Limiting insuficiente
   Solución: rate limiter en APIM o Azure Front Door WAF
             También en el código con AddRateLimiter de ASP.NET Core

Headers de seguridad (con middleware):
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  Content-Security-Policy: default-src 'self'
```

---

### ❓ ¿Cuál es el flujo completo de un login con JWT?

**Respuesta:**

```
1. Cliente → POST /api/auth/login { email, password }

2. API:
   a. Buscar usuario por email
   b. Verificar password con BCrypt.Verify(inputPassword, storedHash)
   c. Si falla: devolver 401 con mensaje genérico (mismo msg si user no existe o pwd mala)
   d. Generar access token (JWT firmado, exp: 15 min, contiene sub + roles + jti)
   e. Generar refresh token (bytes aleatorios, 64 bytes, SHA-256 del mismo guardado en DB)
   f. Respuesta:
      - Body: { "accessToken": "eyJ..." }
      - Cookie HttpOnly+Secure: refresh_token=abc123; Path=/api/auth/refresh

3. Cliente guarda el accessToken EN MEMORIA (no localStorage → vulnerable a XSS)

4. Cada request: Authorization: Bearer eyJ...

5. API valida:
   a. Firma válida
   b. exp no expirado (ClockSkew ≤ 30s)
   c. iss y aud correctos
   d. jti no está en el denylist de Redis

6. Cuando el access token expira:
   Cliente → POST /api/auth/refresh (con la cookie HttpOnly automáticamente)
   API:
   a. Buscar refresh token por SHA-256(tokenRecibido) en DB
   b. Verificar que no está revocado ni expirado
   c. REVOCAR el refresh token actual (rotación — un solo uso)
   d. Generar nuevos access + refresh tokens
   e. Responder igual que en el login

7. Logout:
   a. Añadir jti del access token al denylist de Redis (TTL = tiempo restante del token)
   b. Revocar el refresh token en DB
   c. Borrar la cookie
```

---

## Preguntas de concepto rápido — Azure y Arquitectura

| Pregunta | Respuesta clave |
|---|---|
| ¿Qué es un Circuit Breaker? | Patrón de resiliencia — tras N fallos consecutivos "abre el circuito" y devuelve respuesta de fallback sin intentar llamar al servicio caído, dando tiempo a que se recupere |
| ¿Diferencia entre horizontal y vertical scaling? | Vertical: más CPU/RAM a la misma máquina (límite físico). Horizontal: más instancias en paralelo (escala infinita teóricamente) |
| ¿Qué es idempotencia en APIs? | Una operación es idempotente si llamarla múltiples veces tiene el mismo efecto que llamarla una vez. GET, PUT, DELETE son idempotentes. POST generalmente no. |
| ¿Qué es Azure APIM y para qué sirve? | Proxy para APIs — añade autenticación, rate limiting, caché, transformación de requests, versionado y un developer portal, sin tocar el código del backend |
| ¿Qué es KEDA? | Kubernetes Event-Driven Autoscaler — escala pods según métricas externas (mensajes en Service Bus, ítems en una cola, métricas de Prometheus) incluyendo scale-to-0 |
| ¿Qué es un Saga pattern? | Coordina transacciones distribuidas entre microservices mediante una secuencia de eventos/comandos. Si un paso falla, ejecuta transacciones compensatorias para deshacer los pasos anteriores |
| ¿Qué hace la cláusula `NOLOCK` en SQL Server? | Lee filas sin adquirir shared locks — puede devolver datos "sucios" (uncommitted de otra transacción) o incluso filas que luego hacen rollback. Evitar en casi todos los casos |
| ¿Qué es el Dead Letter Queue (DLQ)? | Cola especial donde van los mensajes que no pudieron procesarse tras el máximo de reintentos. Permite inspeccionar y reprocessar mensajes fallidos sin perderlos |
| ¿Diferencia entre autenticación y autorización? | Autenticación: verificar *quién* eres (login, JWT). Autorización: verificar *qué puedes hacer* (roles, políticas, permisos) |
| ¿Qué es eventual consistency? | En sistemas distribuidos, las réplicas convergen al mismo estado con el tiempo, pero en un instante dado pueden diferir. Aceptable para lectura de perfiles, no para saldos bancarios |
