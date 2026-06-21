---
title: "Bloqueos, Deadlocks y Concurrencia"
description: "Cómo SQL Server y PostgreSQL bloquean filas y páginas, por qué ocurren los deadlocks, cómo detectarlos y cómo elegir entre concurrencia optimista y pesimista."
topic: "Bases de Datos"
tags: ["sql", "deadlock", "bloqueos", "concurrencia", "locking", "optimistic", "pessimistic", "ef-core"]
date: 2026-06-20
order: 5
---

## El problema de la concurrencia

Dos transacciones leen el mismo dato y ambas intentan modificarlo. ¿Cuál gana? Sin control de concurrencia, ambas podrían "ganar" y los datos quedan corruptos. Los mecanismos de bloqueo son la defensa de la base de datos ante este problema.

Entenderlos no es opcional: una aplicación con tráfico real siempre tiene múltiples transacciones simultáneas. Los bugs de concurrencia aparecen en producción, no en desarrollo, y son difíciles de reproducir.

## Tipos de bloqueos en bases de datos relacionales

```
Granularidad de bloqueo (de menos a más restrictivo):

Row Lock    → bloquea solo la fila afectada. Máxima concurrencia.
Page Lock   → bloquea la página de datos (8 KB en SQL Server, contiene N filas)
Table Lock  → bloquea toda la tabla. Mínima concurrencia.

La BD elige automáticamente la granularidad. Si una transacción bloquea
demasiadas filas individuales, SQL Server hace "lock escalation" a table lock.
```

### Modos de bloqueo

```
Shared Lock (S)      → para lectura. Múltiples lecturas simultáneas permitidas.
                        Bloquea escrituras concurrentes.

Exclusive Lock (X)   → para escritura (INSERT, UPDATE, DELETE).
                        Bloquea otras lecturas y escrituras.

Update Lock (U)      → intención de actualizar. Previene deadlocks en patrones
                        read-then-update. Se convierte en X cuando actualiza.

Intent Locks (IS, IX, SIX) → avisan a niveles superiores que hay bloqueos
                               en niveles inferiores (fila→página→tabla).
```

## El Deadlock: bloqueo circular

Un deadlock ocurre cuando dos transacciones se esperan mutuamente:

```
Transacción A                    Transacción B
─────────────────────────────────────────────
Lock(Cuenta 101) ✓
                                 Lock(Cuenta 202) ✓
UPDATE Cuenta 101...
                                 UPDATE Cuenta 202...

Intentar Lock(Cuenta 202) →      Intentar Lock(Cuenta 101) →
⏳ espera a que B libere          ⏳ espera a que A libere

          DEADLOCK — ambas esperan para siempre
```

La BD detecta el ciclo y mata una de las transacciones (la "víctima del deadlock"), que recibe un error.

### Deadlock real en SQL Server

```sql
-- Sesión 1
BEGIN TRANSACTION;
UPDATE Cuentas SET Saldo = Saldo - 100 WHERE Id = 101;
-- (pausa — sesión 2 actúa aquí)
UPDATE Cuentas SET Saldo = Saldo + 100 WHERE Id = 202;
COMMIT;

-- Sesión 2 (simultánea)
BEGIN TRANSACTION;
UPDATE Cuentas SET Saldo = Saldo - 50 WHERE Id = 202;
-- (sesión 1 ya tiene lock en 101 y quiere 202)
-- (sesión 2 ya tiene lock en 202 y quiere 101)
UPDATE Cuentas SET Saldo = Saldo + 50 WHERE Id = 101;
COMMIT;

-- SQL Server termina una de las sesiones:
-- Msg 1205: Transaction was deadlocked on lock resources with another process
--           and has been chosen as the deadlock victim.
```

### Cómo evitar deadlocks

**Regla 1: Acceder a los recursos siempre en el mismo orden.**

```csharp
// ❌ Orden inconsistente — camino al deadlock
// Transacción A: bloquea cuenta 101, luego 202
// Transacción B: bloquea cuenta 202, luego 101 → deadlock posible

// ✅ Orden consistente — siempre el Id menor primero
public async Task TransferirAsync(Guid origenId, Guid destinoId, decimal cantidad)
{
    // Ordenar para adquirir locks siempre en el mismo orden
    var ids = new[] { origenId, destinoId }.OrderBy(id => id).ToArray();

    await db.Database.ExecuteSqlRawAsync(
        "SELECT Id FROM Cuentas WITH (UPDLOCK) WHERE Id IN ({0}, {1}) ORDER BY Id",
        ids[0], ids[1]);

    // Ahora sí actualizar
    var origen  = await db.Cuentas.FindAsync(origenId);
    var destino = await db.Cuentas.FindAsync(destinoId);
    origen!.Saldo  -= cantidad;
    destino!.Saldo += cantidad;
    await db.SaveChangesAsync();
}
```

**Regla 2: Mantener las transacciones cortas.**

```csharp
// ❌ Transacción larga — mantiene locks mucho tiempo
using var tx = await db.Database.BeginTransactionAsync();
var pedido = await db.Pedidos.FindAsync(id);
pedido!.Estado = EstadoPedido.Procesando;
await db.SaveChangesAsync();

var resultado = await servicioExterno.ProcesarPagoAsync(pedido);  // ← puede tardar segundos
// Todos los que quieran leer/escribir el pedido esperan aquí

pedido.Estado = resultado.Exito ? EstadoPedido.Completado : EstadoPedido.Fallido;
await db.SaveChangesAsync();
await tx.CommitAsync();

// ✅ Sacar la operación lenta fuera de la transacción
var pedido = await db.Pedidos.FindAsync(id);
var resultado = await servicioExterno.ProcesarPagoAsync(pedido);  // fuera de tx

using var tx = await db.Database.BeginTransactionAsync();
var pedidoFresh = await db.Pedidos.FindAsync(id);                 // releer
pedidoFresh!.Estado = resultado.Exito ? EstadoPedido.Completado : EstadoPedido.Fallido;
await db.SaveChangesAsync();
await tx.CommitAsync();
```

**Regla 3: Usar índices en las columnas del WHERE de los UPDATEs.**

```sql
-- Sin índice en ClienteId:
UPDATE Pedidos SET Estado = 'Procesando' WHERE ClienteId = '123';
-- La BD hace Seq Scan → adquiere muchos más locks de los necesarios
-- (potencialmente bloquea filas de otros clientes)

-- Con índice en ClienteId:
-- Index Seek → adquiere solo los locks de las filas exactas del cliente 123
```

## Detectar deadlocks y bloqueos

### SQL Server: Extended Events (el log de deadlocks)

```sql
-- Ver deadlocks recientes en el ring buffer del sistema
SELECT
    xdr.value('@timestamp', 'datetime2') AS OcurrioEn,
    xdr.query('.') AS DeadlockGraph
FROM (
    SELECT CAST(target_data AS XML) AS TargetData
    FROM sys.dm_xe_session_targets t
    JOIN sys.dm_xe_sessions s ON t.event_session_address = s.address
    WHERE s.name = 'system_health'
      AND t.target_name = 'ring_buffer'
) AS Data
CROSS APPLY TargetData.nodes('//RingBufferTarget/event[@name="xml_deadlock_report"]') AS XEventData(xdr)
ORDER BY OcurrioEn DESC;
```

### SQL Server: ver bloqueos actuales

```sql
-- Ver qué sesiones están bloqueando a otras
SELECT
    bloqueado.session_id       AS SesionBloqueada,
    bloqueando.session_id      AS SesionBloqueando,
    bloqueado.wait_time / 1000 AS EsperandoSegundos,
    bloqueado.wait_type,
    req.text                   AS QueryBloqueada
FROM sys.dm_exec_requests bloqueado
JOIN sys.dm_exec_sessions  bloqueando
    ON bloqueado.blocking_session_id = bloqueando.session_id
CROSS APPLY sys.dm_exec_sql_text(bloqueado.sql_handle) req
WHERE bloqueado.blocking_session_id > 0;
```

### PostgreSQL: ver bloqueos y deadlocks

```sql
-- Ver locks activos
SELECT
    pid,
    now() - query_start AS duracion,
    query,
    state,
    wait_event_type,
    wait_event
FROM pg_stat_activity
WHERE wait_event_type = 'Lock'
ORDER BY duracion DESC;

-- Ver qué proceso bloquea a cuál
SELECT
    blocked.pid        AS pid_bloqueado,
    blocked.query      AS query_bloqueada,
    blocking.pid       AS pid_bloqueador,
    blocking.query     AS query_bloqueadora
FROM pg_stat_activity blocked
JOIN pg_stat_activity blocking
    ON blocking.pid = ANY(pg_blocking_pids(blocked.pid))
WHERE cardinality(pg_blocking_pids(blocked.pid)) > 0;
```

## Concurrencia pesimista vs optimista

### Concurrencia pesimista: bloquear antes de leer

Asumes que el conflicto *va a ocurrir*. Bloqueas el recurso cuando lo lees para que nadie más pueda modificarlo.

```csharp
// Pesimista con SELECT ... FOR UPDATE (PostgreSQL) / WITH (UPDLOCK) (SQL Server)
public async Task<bool> ReservarAsientoAsync(Guid vueloId, string asiento)
{
    using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable);

    // Bloqueo exclusivo — nadie más puede leer ni escribir este asiento hasta que commiteemos
    var asientoDb = await db.Asientos
        .FromSqlRaw("SELECT * FROM Asientos WITH (UPDLOCK, ROWLOCK) WHERE VueloId = {0} AND Codigo = {1}",
                    vueloId, asiento)
        .FirstOrDefaultAsync();

    if (asientoDb is null || asientoDb.Reservado)
    {
        await tx.RollbackAsync();
        return false;
    }

    asientoDb.Reservado  = true;
    asientoDb.ReservadoEn = DateTime.UtcNow;
    await db.SaveChangesAsync();
    await tx.CommitAsync();
    return true;
}
```

**Cuándo usar concurrencia pesimista:**
- Los conflictos son frecuentes y la operación de compensar (deshacer) es costosa.
- Reservas, asignaciones de recursos únicos (asientos, números de serie).
- Operaciones donde el usuario lleva tiempo trabajando en un formulario y no queremos decirle "alguien más ya guardó esto".

### Concurrencia optimista: detectar el conflicto al escribir

Asumes que el conflicto *raramente ocurre*. Lees sin bloquear. Al escribir, verificas si nadie modificó el dato mientras tú trabajabas. Si sí lo modificaron, fallas y el llamador decide qué hacer.

```csharp
// Optimista con RowVersion / Timestamp (EF Core)
public class Producto
{
    public Guid Id           { get; set; }
    public string Nombre     { get; set; } = "";
    public decimal Precio    { get; set; }

    // SQL Server: ROWVERSION. PostgreSQL: usa uint (xmin) o un campo version int
    [Timestamp]
    public byte[] RowVersion { get; set; } = [];
}

// EF Core agrega automáticamente WHERE Id = @id AND RowVersion = @rowVersion al UPDATE
// Si entre tu lectura y tu escritura alguien modificó el registro,
// el RowVersion cambió → 0 filas afectadas → EF lanza DbUpdateConcurrencyException
public async Task ActualizarPrecioAsync(Guid id, decimal nuevoPrecio)
{
    try
    {
        var producto = await db.Productos.FindAsync(id)
            ?? throw new NotFoundException(id);

        producto.Precio = nuevoPrecio;
        await db.SaveChangesAsync();   // ← lanza si hubo conflicto
    }
    catch (DbUpdateConcurrencyException ex)
    {
        // El dato fue modificado por alguien más entre tu lectura y escritura
        var entry    = ex.Entries.Single();
        var dbValues = await entry.GetDatabaseValuesAsync();  // el valor actual en BD

        if (dbValues is null)
            throw new DomainException("El producto fue eliminado por otro usuario");

        // Opción 1: re-lanzar para que el usuario sepa y reintente
        throw new ConflictException("El producto fue modificado por otro usuario. Por favor recarga y reintenta.");

        // Opción 2: "last write wins" — sobreescribir con el valor actual de BD como base
        // entry.OriginalValues.SetValues(dbValues);
        // await db.SaveChangesAsync();
    }
}
```

### Optimista con campo Version manual

```csharp
// Alternativa: campo Version int que se incrementa con cada escritura
public class Articulo
{
    public Guid Id      { get; set; }
    public string Texto { get; set; } = "";
    public int Version  { get; set; }  // incrementa con cada update
}

// SQL:
// UPDATE Articulos SET Texto = @texto, Version = Version + 1
// WHERE Id = @id AND Version = @versionQueLeimos
//
// Si 0 filas afectadas → conflicto de concurrencia

public async Task<bool> ActualizarAsync(Guid id, string nuevoTexto, int versionEsperada)
{
    var filas = await db.Database.ExecuteSqlRawAsync(
        "UPDATE Articulos SET Texto = {0}, Version = Version + 1 WHERE Id = {1} AND Version = {2}",
        nuevoTexto, id, versionEsperada);

    return filas > 0;  // false = conflicto, alguien más actualizó primero
}
```

### Cuándo usar cada enfoque

| | Concurrencia Pesimista | Concurrencia Optimista |
|---|---|---|
| Asunción | Los conflictos son frecuentes | Los conflictos son raros |
| Mecanismo | Bloquea al leer (SELECT FOR UPDATE) | Versiona al escribir (RowVersion / Version) |
| Throughput | Menor (las lecturas bloquean) | Mayor (las lecturas no bloquean) |
| Deadlocks | Posibles si hay mal orden de bloqueos | No hay deadlocks (no se bloquea) |
| Experiencia del usuario | Espera o error si bloqueado | Error al guardar si hubo conflicto |
| Caso de uso típico | Reservas, stocks críticos | Edición de documentos, CMS, dashboards |

## El problema de las lecturas fantasma y los niveles de aislamiento

Incluso sin deadlocks explícitos, las transacciones concurrentes pueden leer datos inconsistentes:

```sql
-- Read Committed (nivel por defecto en SQL Server y PostgreSQL):
-- Transacción A lee el saldo de una cuenta: 1000
-- Transacción B actualiza el saldo a 500 y hace commit
-- Transacción A vuelve a leer el mismo saldo: 500  ← Non-repeatable read

-- Repeatable Read:
-- Protege contra non-repeatable reads para filas existentes
-- Pero no contra phantom reads (nuevas filas que aparecen)

-- Serializable:
-- Máxima protección — las transacciones se comportan como si fueran secuenciales
-- Coste: más bloqueos, menor throughput

-- Snapshot Isolation (SQL Server / PostgreSQL):
-- Lee una "foto" consistente del momento en que comenzó la transacción
-- No bloquea otras lecturas. El coste va al tempdb/version store.
```

```csharp
// Configurar nivel de aislamiento en EF Core
using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.Snapshot);

// Para reportes que necesitan consistencia sin bloquear escrituras
// Snapshot Isolation es la mejor opción en la mayoría de los casos
```

## Patrón: reintentar automáticamente ante deadlock

```csharp
// Los deadlocks son transitorios — reintentando casi siempre se resuelven
public async Task<T> EjecutarConReintentoAsync<T>(
    Func<Task<T>> operacion,
    int maxReintentos = 3)
{
    for (int intento = 1; intento <= maxReintentos; intento++)
    {
        try
        {
            return await operacion();
        }
        catch (SqlException ex) when (ex.Number == 1205)  // 1205 = deadlock victim
        {
            if (intento == maxReintentos) throw;

            var espera = TimeSpan.FromMilliseconds(50 * intento);  // backoff lineal
            await Task.Delay(espera);
        }
        catch (DbUpdateException ex)
            when (ex.InnerException is SqlException { Number: 1205 })
        {
            if (intento == maxReintentos) throw;
            await Task.Delay(TimeSpan.FromMilliseconds(50 * intento));
        }
    }
    throw new InvalidOperationException("No debería llegar aquí");
}

// Uso:
var resultado = await EjecutarConReintentoAsync(
    () => TransferirFondosAsync(origenId, destinoId, 500m));
```

## Resumen: las reglas para evitar problemas de concurrencia

```
1. Transacciones cortas
   → Cuanto más tiempo dura, más locks mantiene, más bloqueos crea

2. Orden consistente de acceso a recursos
   → Siempre bloquea el recurso con Id menor primero en todos los paths de código

3. Índices en columnas de WHERE de UPDATE/DELETE
   → Sin índice = range locks o table lock = bloquea más de lo necesario

4. Elegir el nivel de aislamiento adecuado
   → Read Committed para la mayoría | Snapshot para reportes | Serializable solo si necesitas

5. Usa optimista por defecto, pesimista donde el conflicto es frecuente
   → RowVersion en EF Core es suficiente para el 90% de los casos

6. Implementa reintento automático para deadlocks
   → Son transitorios, casi siempre se resuelven en el segundo intento
```
