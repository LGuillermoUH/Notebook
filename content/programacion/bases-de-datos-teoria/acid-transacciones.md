---
title: "ACID y Transacciones"
description: "Atomicity, Consistency, Isolation, Durability, niveles de aislamiento y las anomalías de concurrencia que producen datos corruptos."
topic: "Bases de Datos"
tags: ["sql", "acid", "transacciones", "aislamiento", "concurrencia", "locks"]
date: 2026-06-12
order: 1
---

## Las cuatro propiedades ACID

ACID es el conjunto de garantías que una base de datos relacional ofrece para que las transacciones sean fiables incluso cuando ocurren fallos de hardware, errores de software o acceso concurrente.

### A — Atomicity (Atomicidad)

Una transacción es una unidad indivisible: o se ejecutan **todos** sus pasos, o no se ejecuta ninguno. No existen estados intermedios visibles para otros.

```sql
BEGIN TRANSACTION;

UPDATE cuentas SET saldo = saldo - 500 WHERE id = 1;  -- débito
UPDATE cuentas SET saldo = saldo + 500 WHERE id = 2;  -- crédito

-- Si ocurre un error aquí, NINGUNO de los dos cambios persiste
COMMIT;
-- o
ROLLBACK;  -- revierte ambos cambios
```

Si el servidor cae después del débito pero antes del crédito, al reiniciar la BD deshace el débito automáticamente. El dinero no desaparece.

### C — Consistency (Consistencia)

Una transacción lleva la base de datos de un estado válido a otro estado válido. Las restricciones (CHECK, FOREIGN KEY, UNIQUE) deben cumplirse al final de cada transacción.

```sql
-- Constraint: saldo nunca puede ser negativo
ALTER TABLE cuentas ADD CONSTRAINT chk_saldo CHECK (saldo >= 0);

BEGIN TRANSACTION;
UPDATE cuentas SET saldo = saldo - 1000 WHERE id = 1; -- saldo actual: 500
-- La BD rechaza esto porque violaría el CHECK constraint
-- La transacción se revierte automáticamente
COMMIT;
```

Nota: la Consistencia es la única propiedad que depende parcialmente de la aplicación. La BD garantiza los constraints declarados; el programador es responsable de las reglas de negocio que no se expresan como constraints.

### I — Isolation (Aislamiento)

Las transacciones concurrentes se comportan como si se ejecutaran de forma serial. Una transacción en progreso no debería ver los cambios incompletos de otras.

Este es el aspecto más complejo y con más tradeoffs de ACID.

### D — Durability (Durabilidad)

Una vez que una transacción se confirma (`COMMIT`), sus cambios persisten incluso si el sistema falla inmediatamente después. La BD usa el **WAL (Write-Ahead Log)**: escribe primero en el log, luego en los archivos de datos.

```
COMMIT recibido:
  1. Escribe en WAL (disco, syncrónico)
  2. Devuelve confirmación al cliente
  3. Eventualmente flushea a los archivos de datos
  (si el servidor cae entre 2 y 3, el WAL permite recuperar los datos al reiniciar)
```

## Niveles de aislamiento

El estándar SQL define 4 niveles, cada uno con un tradeoff entre consistencia y rendimiento (menos aislamiento = menos locks = más concurrencia = más riesgo de anomalías).

```
READ UNCOMMITTED → READ COMMITTED → REPEATABLE READ → SERIALIZABLE
  (menos seguro)                                       (más seguro)
  (más rápido)                                         (más lento)
```

### READ UNCOMMITTED

Lee datos que otras transacciones **aún no han confirmado**. Permite la anomalía más grave: el Dirty Read.

```
T1: BEGIN
T1: UPDATE productos SET precio = 999 WHERE id = 1  -- no commit aún

T2: SELECT precio FROM productos WHERE id = 1
    → ve 999 (dirty read — T1 podría hacer ROLLBACK y ese precio nunca existió)

T1: ROLLBACK
-- T2 tomó una decisión basada en un precio fantasma
```

Prácticamente nadie usa este nivel. Solo tiene sentido para estadísticas aproximadas donde los datos exactos no importan.

### READ COMMITTED (default en SQL Server, PostgreSQL, Oracle)

Solo lee datos confirmados. Evita Dirty Reads, pero permite **Non-Repeatable Reads**: si relees la misma fila dentro de una transacción, puede haber cambiado porque otra transacción la confirmó.

```
T1: BEGIN
T1: SELECT saldo FROM cuentas WHERE id = 1  → saldo = 1000

T2: BEGIN
T2: UPDATE cuentas SET saldo = 500 WHERE id = 1
T2: COMMIT

T1: SELECT saldo FROM cuentas WHERE id = 1  → saldo = 500 (cambió!)
-- T1 lee valores diferentes de la misma fila en la misma transacción
T1: COMMIT
```

Válido para la mayoría de los casos de uso. Si tu lógica no depende de que un valor sea el mismo durante toda la transacción, este nivel es suficiente.

### REPEATABLE READ (default en MySQL/InnoDB)

Una vez que una transacción lee una fila, esa fila no cambia hasta el fin de la transacción. Evita Non-Repeatable Reads, pero puede aparecer el **Phantom Read**: nuevas filas que satisfacen el WHERE aparecen en una segunda lectura.

```
T1: BEGIN
T1: SELECT COUNT(*) FROM pedidos WHERE estado = 'pendiente'  → 5

T2: BEGIN
T2: INSERT INTO pedidos (estado) VALUES ('pendiente')
T2: COMMIT

T1: SELECT COUNT(*) FROM pedidos WHERE estado = 'pendiente'  → 6 (phantom!)
-- T1 ve una fila que no existía en la primera lectura
T1: COMMIT
```

### SERIALIZABLE

La ejecución concurrente produce exactamente el mismo resultado que si las transacciones se hubieran ejecutado una detrás de otra. Elimina todas las anomalías. Implementado con locks de rango o MVCC con validación.

```sql
-- Ejemplo que SERIALIZABLE maneja correctamente:
-- Dos usuarios intentan reservar el último asiento

-- T1
BEGIN TRANSACTION ISOLATION LEVEL SERIALIZABLE;
SELECT COUNT(*) FROM asientos WHERE libre = 1 AND vuelo_id = 42;  -- ve 1
-- T2 también ve 1 en este punto
UPDATE asientos SET libre = 0, pasajero = 'Luis' WHERE vuelo_id = 42 AND libre = 1;
COMMIT;  -- T1 tiene éxito

-- T2 (concurrente con T1)
BEGIN TRANSACTION ISOLATION LEVEL SERIALIZABLE;
SELECT COUNT(*) FROM asientos WHERE libre = 1 AND vuelo_id = 42;  -- ve 1
UPDATE asientos SET libre = 0, pasajero = 'Ana' WHERE vuelo_id = 42 AND libre = 1;
COMMIT;  -- FALLA: detección de conflicto de serialización, T2 hace rollback
```

El precio es mayor contención: más deadlocks, más retries necesarios.

## Anomalías de concurrencia resumidas

| Anomalía | Descripción | Niveles que la evitan |
|---|---|---|
| **Dirty Read** | Lees datos no confirmados | READ COMMITTED, REPEATABLE READ, SERIALIZABLE |
| **Non-Repeatable Read** | La misma fila cambia entre dos lecturas | REPEATABLE READ, SERIALIZABLE |
| **Phantom Read** | Nuevas filas aparecen en un rango | SERIALIZABLE |
| **Write Skew** | Dos transacciones leen el mismo estado y escriben basándose en él, violando un invariante | SERIALIZABLE |

El Write Skew es la anomalía más sutil. Ejemplo clásico:

```
Regla: al menos un médico debe estar de guardia
Estado actual: médico A y médico B están de guardia

T1 (médico A pide baja): ve que B está de guardia, se da de baja
T2 (médico B pide baja): ve que A está de guardia, se da de baja

Resultado final: nadie de guardia → regla violada
Ninguno leyó datos sucios ni hubo non-repeatable reads, pero el invariante se rompió
```

Solo SERIALIZABLE evita el Write Skew. En bases de datos que usan MVCC (PostgreSQL), necesitas `FOR UPDATE` o `SERIALIZABLE` explícito.

## Transacciones en .NET

```csharp
// Con ADO.NET
using var connection = new SqlConnection(connStr);
await connection.OpenAsync();
using var transaction = connection.BeginTransaction(IsolationLevel.ReadCommitted);
try
{
    var cmd = new SqlCommand("UPDATE...", connection, transaction);
    await cmd.ExecuteNonQueryAsync();
    await transaction.CommitAsync();
}
catch
{
    await transaction.RollbackAsync();
    throw;
}

// Con EF Core — transacción explícita
using var tx = await db.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead);
try
{
    // Múltiples operaciones en la misma transacción
    db.Cuentas.Update(cuentaOrigen);
    db.Cuentas.Update(cuentaDestino);
    await db.SaveChangesAsync();
    await tx.CommitAsync();
}
catch
{
    await tx.RollbackAsync();
    throw;
}

// Ambient transaction con TransactionScope (distribuidas)
using var scope = new TransactionScope(
    TransactionScopeOption.Required,
    new TransactionOptions { IsolationLevel = IsolationLevel.ReadCommitted },
    TransactionScopeAsyncFlowOption.Enabled);

await OperacionEnBD1Async();
await OperacionEnBD2Async(); // puede enlistarse en la misma transacción distribuida
scope.Complete(); // commit
// Si se sale del using sin Complete(), hace rollback automático
```

## Deadlocks

Un deadlock ocurre cuando dos transacciones se bloquean mutuamente esperando locks que la otra tiene.

```
T1: LOCK tabla_a, espera tabla_b
T2: LOCK tabla_b, espera tabla_a
→ Deadlock: ninguna puede avanzar
```

La BD detecta deadlocks y mata una de las transacciones (la víctima) para romper el ciclo. Tu código debe manejar esto:

```csharp
// Política de retry para deadlocks
const int MaxIntentos = 3;
for (int intento = 1; intento <= MaxIntentos; intento++)
{
    try
    {
        await EjecutarTransaccionAsync();
        break; // éxito
    }
    catch (SqlException ex) when (ex.Number == 1205) // error de deadlock en SQL Server
    {
        if (intento == MaxIntentos) throw;
        await Task.Delay(TimeSpan.FromMilliseconds(100 * intento)); // backoff
    }
}
```

**Prevenir deadlocks**: accede siempre a las tablas en el mismo orden en todas las transacciones. Si T1 siempre bloquea tabla_a antes de tabla_b, y T2 también, el deadlock no puede ocurrir.
