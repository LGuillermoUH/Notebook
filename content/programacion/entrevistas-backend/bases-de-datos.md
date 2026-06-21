---
title: "Preguntas de Entrevista — Bases de Datos"
description: "Preguntas de entrevista sobre SQL, índices, transacciones, aislamiento, normalización, window functions, NoSQL, Cosmos DB, Redis y EF Core avanzado."
topic: "Entrevistas"
tags: ["entrevista", "sql", "bases-de-datos", "indices", "transacciones", "nosql", "cosmos-db", "redis", "ef-core", "normalizacion"]
date: 2026-06-20
order: 4
---

## SQL — Fundamentos y consultas

---

### ❓ Explica todos los tipos de JOIN y cuándo usar cada uno.

**Respuesta:**

```sql
-- INNER JOIN — solo filas que tienen coincidencia en AMBAS tablas
SELECT p.Id, p.Titulo, u.Nombre
FROM   Pedidos p
INNER JOIN Usuarios u ON u.Id = p.UsuarioId
-- Excluye pedidos sin usuario y usuarios sin pedidos

-- LEFT JOIN — todas las filas de la tabla izquierda, NULLs donde no hay coincidencia
SELECT u.Nombre, p.Id AS PedidoId
FROM   Usuarios u
LEFT JOIN Pedidos p ON p.UsuarioId = u.Id
-- Incluye usuarios que nunca han hecho un pedido (PedidoId = NULL)

-- RIGHT JOIN — todas las filas de la derecha (raro — se puede reescribir como LEFT JOIN)
SELECT u.Nombre, p.Id
FROM   Pedidos p
RIGHT JOIN Usuarios u ON u.Id = p.UsuarioId  -- equivalente al LEFT JOIN de arriba

-- FULL OUTER JOIN — todas las filas de ambas tablas, NULLs donde no hay coincidencia
SELECT u.Nombre, p.Id
FROM   Usuarios u
FULL OUTER JOIN Pedidos p ON p.UsuarioId = u.Id
-- Usuarios sin pedidos Y pedidos sin usuario (huérfanos)

-- CROSS JOIN — producto cartesiano (cada fila de A con cada fila de B)
SELECT t.Talla, c.Color
FROM   Tallas t
CROSS JOIN Colores c
-- Útil para generar combinaciones, nunca en producción sin WHERE

-- SELF JOIN — una tabla unida consigo misma
SELECT e.Nombre AS Empleado, m.Nombre AS Manager
FROM   Empleados e
LEFT JOIN Empleados m ON m.Id = e.ManagerId
-- Para estructuras jerárquicas en una sola tabla
```

---

### ❓ ¿Cuál es la diferencia entre WHERE y HAVING?

**Respuesta:**

`WHERE` filtra filas **antes** de agrupar. `HAVING` filtra grupos **después** de `GROUP BY`.

```sql
-- WHERE filtra filas individuales ANTES de GROUP BY
SELECT DepartamentoId, COUNT(*) AS Total
FROM   Empleados
WHERE  Activo = 1              -- primero descarta inactivos
GROUP BY DepartamentoId
HAVING COUNT(*) > 5            -- luego filtra grupos con 5 o menos

-- ❌ Esto falla — no puedes usar una función de agregación en WHERE
SELECT DepartamentoId, COUNT(*) AS Total
FROM   Empleados
WHERE  COUNT(*) > 5            -- ERROR: no se puede usar aggregate en WHERE
GROUP BY DepartamentoId

-- ✅ Usa HAVING para filtrar por aggregates
SELECT DepartamentoId, AVG(Salario) AS SalarioPromedio
FROM   Empleados
GROUP BY DepartamentoId
HAVING AVG(Salario) > 50000
```

---

### ❓ ¿Qué son las Window Functions y por qué son tan útiles?

**Respuesta:**

Las window functions calculan un valor para cada fila basándose en un conjunto de filas relacionadas (la "ventana"), sin colapsar las filas como hace `GROUP BY`.

```sql
-- ROW_NUMBER — número de fila dentro de la partición (sin empates)
SELECT
    Nombre,
    DepartamentoId,
    Salario,
    ROW_NUMBER() OVER (PARTITION BY DepartamentoId ORDER BY Salario DESC) AS Ranking
FROM Empleados

-- RANK — igual que ROW_NUMBER pero con empates (puede haber huecos: 1,2,2,4)
-- DENSE_RANK — empates sin huecos (1,2,2,3)

-- Caso clásico: obtener el empleado mejor pagado de cada departamento
WITH RankedEmpleados AS (
    SELECT *,
        ROW_NUMBER() OVER (PARTITION BY DepartamentoId ORDER BY Salario DESC) AS rn
    FROM Empleados
)
SELECT * FROM RankedEmpleados WHERE rn = 1

-- LAG / LEAD — acceder a filas anteriores/siguientes
SELECT
    Fecha,
    Ventas,
    LAG(Ventas, 1, 0)  OVER (ORDER BY Fecha) AS VentasAyer,
    LEAD(Ventas, 1, 0) OVER (ORDER BY Fecha) AS VentasManana,
    Ventas - LAG(Ventas, 1, 0) OVER (ORDER BY Fecha) AS Diferencia
FROM VentasDiarias

-- SUM acumulado (running total)
SELECT
    Fecha,
    Ventas,
    SUM(Ventas) OVER (ORDER BY Fecha ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS TotalAcumulado
FROM VentasDiarias

-- Promedio móvil de 7 días
SELECT
    Fecha,
    Ventas,
    AVG(Ventas) OVER (ORDER BY Fecha ROWS BETWEEN 6 PRECEDING AND CURRENT ROW) AS Promedio7Dias
FROM VentasDiarias

-- NTILE — dividir en N cuartiles/percentiles
SELECT Nombre, Salario,
    NTILE(4) OVER (ORDER BY Salario) AS Cuartil  -- 1=bajo, 4=alto
FROM Empleados
```

---

### ❓ ¿Cuándo usar CTE vs subconsulta vs tabla temporal?

**Respuesta:**

```sql
-- Subconsulta — para uso único y simple
SELECT * FROM Pedidos
WHERE UsuarioId IN (SELECT Id FROM Usuarios WHERE Pais = 'ES')

-- CTE (Common Table Expression) — para legibilidad y reutilización dentro del mismo query
WITH UsuariosEspaña AS (
    SELECT Id FROM Usuarios WHERE Pais = 'ES'
),
PedidosRecientes AS (
    SELECT * FROM Pedidos WHERE FechaCreacion >= DATEADD(DAY, -30, GETDATE())
)
SELECT p.* FROM PedidosRecientes p
WHERE p.UsuarioId IN (SELECT Id FROM UsuariosEspaña)

-- CTE Recursiva — para jerarquías (árbol de categorías, organigrama)
WITH JerarquiaEmpleados AS (
    -- Caso base: el CEO (sin manager)
    SELECT Id, Nombre, ManagerId, 0 AS Nivel
    FROM   Empleados
    WHERE  ManagerId IS NULL

    UNION ALL

    -- Caso recursivo: empleados cuyo manager ya está en el CTE
    SELECT e.Id, e.Nombre, e.ManagerId, j.Nivel + 1
    FROM   Empleados e
    INNER JOIN JerarquiaEmpleados j ON j.Id = e.ManagerId
)
SELECT * FROM JerarquiaEmpleados ORDER BY Nivel, Nombre

-- Tabla temporal — para cálculos intermedios reutilizados múltiples veces o datasets grandes
CREATE TABLE #ResumenVentas (
    VendedorId INT,
    TotalVentas DECIMAL(18,2),
    NumPedidos INT
)
INSERT INTO #ResumenVentas
SELECT VendedorId, SUM(Total), COUNT(*) FROM Pedidos GROUP BY VendedorId

-- Usar múltiples veces
SELECT * FROM #ResumenVentas WHERE TotalVentas > 10000
SELECT AVG(TotalVentas) FROM #ResumenVentas

DROP TABLE #ResumenVentas  -- SQL Server la borra sola al cerrar la conexión
```

**Cuándo cada uno:**

| | Subconsulta | CTE | Tabla temporal |
|---|---|---|---|
| Legibilidad | Baja (anidada) | Alta | Alta |
| Reutilizar en el mismo query | No | Sí (se define una vez) | Sí |
| Materializar el resultado | No | No (se recalcula) | Sí (se guarda) |
| Índices sobre el resultado | No | No | Sí |
| Tamaño del dataset | Pequeño | Pequeño-mediano | Grande |

---

### ❓ ¿Qué es `EXISTS` vs `IN` y cuál es más eficiente?

**Respuesta:**

```sql
-- IN — evalúa toda la subconsulta, compara con la lista completa
SELECT * FROM Pedidos
WHERE UsuarioId IN (SELECT Id FROM Usuarios WHERE VIP = 1)
-- SQL Server materializa los IDs de la subconsulta y busca cada uno
-- Problema: si la subconsulta devuelve NULLs, IN puede fallar silenciosamente
-- IN con NULL: si la subconsulta contiene un NULL, IN nunca devuelve TRUE → 0 filas

-- EXISTS — corto-circuita al encontrar la primera coincidencia
SELECT * FROM Pedidos p
WHERE EXISTS (SELECT 1 FROM Usuarios u WHERE u.Id = p.UsuarioId AND u.VIP = 1)
-- Ventaja: para al encontrar la primera fila que cumple la condición
-- ✅ Generalmente más eficiente cuando la subconsulta devuelve muchas filas
-- ✅ Correcto con NULLs
-- ✅ Preferir EXISTS para "¿existe algún registro relacionado?"

-- NOT IN con NULLs — la trampa más común
SELECT * FROM Pedidos
WHERE UsuarioId NOT IN (SELECT Id FROM UsuariosBloqueados)
-- Si UsuariosBloqueados contiene un NULL: NOT IN SIEMPRE devuelve FALSE → 0 filas

-- ✅ Correcto: usar NOT EXISTS
SELECT * FROM Pedidos p
WHERE NOT EXISTS (SELECT 1 FROM UsuariosBloqueados ub WHERE ub.Id = p.UsuarioId)
```

---

### ❓ ¿Qué es el problema de Parameter Sniffing?

**Respuesta:**

SQL Server crea y cachea el plan de ejecución de un stored procedure la primera vez que se ejecuta, usando los parámetros de esa primera ejecución. Si la segunda llamada tiene parámetros con distribución de datos muy diferente, el plan cacheado puede ser subóptimo.

```sql
-- SP que lista pedidos por estado
CREATE PROCEDURE GetPedidosByEstado @Estado VARCHAR(20) AS
    SELECT * FROM Pedidos WHERE Estado = @Estado

-- Primera llamada con 'Cancelado' (hay 10 filas) → plan usa índice (seek)
EXEC GetPedidosByEstado 'Cancelado'
-- Plan cacheado: Index Seek (óptimo para 10 filas)

-- Segunda llamada con 'Completado' (hay 5 millones de filas) → plan sigue siendo seek
EXEC GetPedidosByEstado 'Completado'
-- Pero para 5M filas, un table scan sería más rápido — el plan cacheado es malo aquí

-- Soluciones:
-- 1. OPTION(RECOMPILE) — recompila el plan en cada ejecución (coste de CPU)
SELECT * FROM Pedidos WHERE Estado = @Estado OPTION(RECOMPILE)

-- 2. OPTIMIZE FOR — compilar con un valor representativo
SELECT * FROM Pedidos WHERE Estado = @Estado OPTION(OPTIMIZE FOR (@Estado = 'Completado'))

-- 3. Variables locales — el optimizador usa estadísticas en vez del valor del parámetro
DECLARE @EstadoLocal VARCHAR(20) = @Estado
SELECT * FROM Pedidos WHERE Estado = @EstadoLocal

-- 4. sp_recompile — forzar recompilación del SP
EXEC sp_recompile 'GetPedidosByEstado'
```

---

## Índices — Preguntas avanzadas

---

### ❓ ¿En qué orden deben ir las columnas en un índice compuesto?

**Respuesta:**

El orden de las columnas en un índice compuesto importa enormemente. La regla general: **las columnas de igualdad primero, luego las de rango, luego las de cobertura**.

```sql
-- Query:
SELECT Nombre, Email
FROM   Usuarios
WHERE  Pais = 'ES'
  AND  Activo = 1
  AND  FechaRegistro >= '2024-01-01'

-- ❌ Índice con orden incorrecto
CREATE INDEX IX_Usuarios_Mal ON Usuarios (FechaRegistro, Pais, Activo)
-- FechaRegistro primero con rango (>=) → el índice no puede usar Pais ni Activo eficientemente

-- ✅ Índice con orden correcto: igualdad → rango → cobertura (INCLUDE)
CREATE INDEX IX_Usuarios_Bien ON Usuarios (Pais, Activo, FechaRegistro)
    INCLUDE (Nombre, Email)
-- 1. Pais = 'ES' → equality → elimina muchas filas
-- 2. Activo = 1  → equality → elimina más filas
-- 3. FechaRegistro >= '2024-01-01' → range → al final del índice B-Tree correcto
-- INCLUDE → Nombre y Email disponibles sin ir a la tabla (covering index)

-- Regla mnemónica: EER
-- E — Equality columns first
-- E — Equality, then Range columns
-- R — Remaining columns (covering) in INCLUDE
```

---

### ❓ ¿Qué es la fragmentación de índices y cómo la gestionas?

**Respuesta:**

Los índices se fragmentan con el tiempo cuando hay INSERT/UPDATE/DELETE. Las páginas del B-Tree tienen huecos y el orden lógico ya no coincide con el físico.

```sql
-- Ver fragmentación en SQL Server
SELECT
    OBJECT_NAME(ips.object_id) AS Tabla,
    i.name AS Indice,
    ips.avg_fragmentation_in_percent,
    ips.page_count
FROM sys.dm_db_index_physical_stats(DB_ID(), NULL, NULL, NULL, 'LIMITED') ips
JOIN sys.indexes i ON i.object_id = ips.object_id AND i.index_id = ips.index_id
WHERE ips.avg_fragmentation_in_percent > 10
ORDER BY ips.avg_fragmentation_in_percent DESC

-- Regla general para SQL Server:
-- 5-30% fragmentación → REORGANIZE (online, lee página a página)
-- > 30% fragmentación → REBUILD (offline por defecto, más rápido)

-- REORGANIZE — operación online (no bloquea lecturas)
ALTER INDEX IX_Pedidos_FechaCreacion ON Pedidos REORGANIZE

-- REBUILD — más rápido pero requiere espacio adicional
ALTER INDEX IX_Pedidos_FechaCreacion ON Pedidos REBUILD WITH (ONLINE = ON)

-- REBUILD de todos los índices de una tabla
ALTER INDEX ALL ON Pedidos REBUILD WITH (ONLINE = ON)

-- Actualizar estadísticas después de un REBUILD (REBUILD lo hace, REORGANIZE no)
UPDATE STATISTICS Pedidos

-- PostgreSQL: VACUUM + REINDEX
VACUUM ANALYZE Pedidos;
REINDEX INDEX ix_pedidos_fechacreacion;
```

---

### ❓ ¿Qué es un índice filtrado y cuándo usarlo?

**Respuesta:**

Un índice filtrado incluye solo las filas que cumplen una condición. Es más pequeño y eficiente cuando queries comunes solo acceden a un subconjunto de los datos.

```sql
-- Solo el 2% de los pedidos están 'Pendiente' pero es donde está toda la carga de trabajo
CREATE INDEX IX_Pedidos_Pendientes
ON Pedidos (FechaCreacion, UsuarioId)
WHERE Estado = 'Pendiente'
-- Este índice tiene 2% del tamaño vs un índice completo
-- Las queries que buscan pedidos pendientes lo usan automáticamente si incluyen Estado = 'Pendiente'

-- Índice en columna que suele ser NULL (la mayoría son NULL, queries buscan NOT NULL)
CREATE INDEX IX_Usuarios_FechaBaja
ON Usuarios (FechaBaja)
WHERE FechaBaja IS NOT NULL
-- Sin el filtro, el índice incluiría el 95% de NULLs que nunca se buscan

-- Para que SQL Server use el índice filtrado, la query debe tener el predicado explícito
SELECT * FROM Pedidos WHERE Estado = 'Pendiente' AND FechaCreacion > '2026-01-01'
-- ✅ El optimizador ve Estado = 'Pendiente' y considera el índice filtrado
```

---

## Transacciones y Aislamiento

---

### ❓ Explica los niveles de aislamiento de transacciones.

**Respuesta:**

Los niveles de aislamiento controlan qué anomalías pueden ocurrir cuando múltiples transacciones se ejecutan concurrentemente.

```
Anomalías posibles:
  Dirty Read       → leer datos no confirmados de otra transacción (que puede hacer rollback)
  Non-Repeatable  → leer la misma fila dos veces y obtener valores distintos
  Phantom Read    → repetir un SELECT y obtener filas distintas (alguien insertó/eliminó)
  Lost Update     → dos transacciones leen y actualizan el mismo valor, una sobreescribe a la otra
```

| Nivel | Dirty Read | Non-Repeatable | Phantom | Rendimiento |
|---|---|---|---|---|
| READ UNCOMMITTED | ✅ posible | ✅ posible | ✅ posible | Máximo |
| READ COMMITTED (default SQL Server) | ❌ | ✅ posible | ✅ posible | Alto |
| REPEATABLE READ | ❌ | ❌ | ✅ posible | Medio |
| SERIALIZABLE | ❌ | ❌ | ❌ | Mínimo |
| SNAPSHOT (MVCC) | ❌ | ❌ | ❌ | Alto (sin locks) |

```sql
-- Cambiar nivel para una sesión
SET TRANSACTION ISOLATION LEVEL READ COMMITTED  -- default

-- SNAPSHOT Isolation (PostgreSQL usa MVCC por defecto)
-- Cada transacción ve una "foto" consistente del DB al inicio de la transacción
-- Sin shared locks → menos contención → mejor rendimiento que Serializable
ALTER DATABASE MiDB SET ALLOW_SNAPSHOT_ISOLATION ON
SET TRANSACTION ISOLATION LEVEL SNAPSHOT

-- En EF Core
await db.Database.ExecuteSqlRawAsync("SET TRANSACTION ISOLATION LEVEL SNAPSHOT")
// O mediante una transacción con nivel específico
var conn = db.Database.GetDbConnection()
await conn.OpenAsync()
await using var tx = await conn.BeginTransactionAsync(IsolationLevel.Snapshot)
```

---

### ❓ ¿Cuál es la diferencia entre concurrencia optimista y pesimista?

**Respuesta:**

```
Concurrencia pesimista:
  "Asumo que habrá conflicto → bloqueo el recurso antes de modificarlo"
  → Lock físico en la fila durante toda la transacción
  → Ningún otro puede leer/escribir esa fila mientras tienes el lock
  → Usar cuando los conflictos son frecuentes y el coste de reintentar es alto

Concurrencia optimista:
  "Asumo que rara vez habrá conflicto → no bloqueo → verifico al guardar"
  → Lee los datos, modifica, al guardar verifica que nadie cambió los datos
  → Si hubo cambio: lanzar excepción → el cliente reintenta
  → Mejor rendimiento cuando los conflictos son raros
```

```csharp
// PESIMISTA — SELECT ... WITH (UPDLOCK, ROWLOCK)
// Bloquea la fila al leer, nadie más puede modificarla hasta CommitAsync
await using var tx = await db.Database.BeginTransactionAsync();
var cuenta = await db.Cuentas
    .FromSqlRaw("SELECT * FROM Cuentas WITH (UPDLOCK, ROWLOCK) WHERE Id = {0}", id)
    .FirstAsync();
cuenta.Saldo -= monto;
await db.SaveChangesAsync();
await tx.CommitAsync();

// OPTIMISTA con RowVersion (EF Core)
public class Cuenta {
    public int Id { get; set; }
    public decimal Saldo { get; set; }
    [Timestamp]  // RowVersion — EF lo incluye en el WHERE del UPDATE
    public byte[] RowVersion { get; set; } = default!;
}

// EF Core genera: UPDATE Cuentas SET Saldo = @saldo WHERE Id = @id AND RowVersion = @rv
// Si la RowVersion cambió → 0 rows affected → DbUpdateConcurrencyException

try {
    cuenta.Saldo -= monto;
    await db.SaveChangesAsync();
} catch (DbUpdateConcurrencyException ex) {
    // Otro proceso modificó la cuenta entre nuestra lectura y escritura
    await ex.Entries.Single().ReloadAsync();  // recargar el estado actual
    // Decidir: reintentar, mostrar error al usuario, o fusionar cambios
    throw new ConflictException("La cuenta fue modificada. Inténtalo de nuevo.");
}
```

---

## Normalización y diseño de esquemas

---

### ❓ Explica 1NF, 2NF y 3NF con ejemplos.

**Respuesta:**

```
1NF — Primera Forma Normal:
  Cada celda contiene un valor atómico (no listas, no grupos repetidos)
  Cada fila es única (tiene una clave primaria)

❌ Viola 1NF:
  Pedido(Id, ClienteNombre, Productos)
  → Productos = "Laptop, Mouse, Teclado"  ← lista en una celda

✅ 1NF:
  Pedido(PedidoId, ClienteNombre)
  PedidoItem(PedidoId, ProductoNombre)

---

2NF — Segunda Forma Normal (requiere 1NF):
  Todos los atributos no clave dependen de TODA la clave primaria
  (elimina dependencias parciales — relevante con claves compuestas)

❌ Viola 2NF (clave compuesta: EstudianteId + CursoId):
  Inscripcion(EstudianteId, CursoId, NombreEstudiante, NombreCurso, Nota)
  → NombreEstudiante depende solo de EstudianteId (parcial)
  → NombreCurso depende solo de CursoId (parcial)

✅ 2NF:
  Estudiante(EstudianteId, NombreEstudiante)
  Curso(CursoId, NombreCurso)
  Inscripcion(EstudianteId, CursoId, Nota)  ← solo Nota depende de AMBAS

---

3NF — Tercera Forma Normal (requiere 2NF):
  No hay dependencias transitivas (A → B → C: B y C deben salir a tabla propia si B no es clave)

❌ Viola 3NF:
  Empleado(EmpleadoId, Nombre, DepartamentoId, DepartamentoNombre, Ubicacion)
  → DepartamentoNombre depende de DepartamentoId (no de EmpleadoId)
  → Ubicacion depende de DepartamentoId también
  → DepartamentoId → DepartamentoNombre → dependencia transitiva

✅ 3NF:
  Empleado(EmpleadoId, Nombre, DepartamentoId)
  Departamento(DepartamentoId, DepartamentoNombre, Ubicacion)

BCNF (Boyce-Codd): versión más estricta de 3NF — para cada dependencia funcional X→Y,
X debe ser una superclave. Relevante cuando hay múltiples claves candidatas.
```

---

### ❓ ¿Cuándo desnormalizar intencionalmente?

**Respuesta:**

La normalización minimiza redundancia pero puede aumentar la complejidad de las queries (más JOINs). Se desnormaliza para mejorar rendimiento de lectura.

```sql
-- Caso: calcular el total de un pedido siempre requiere sumar los items
-- En una aplicación con millones de pedidos y reportes frecuentes:

-- ❌ Siempre calcular al vuelo — lento para reportes
SELECT p.Id, SUM(pi.Precio * pi.Cantidad) AS Total
FROM Pedidos p JOIN PedidoItems pi ON pi.PedidoId = p.Id
GROUP BY p.Id

-- ✅ Guardar el Total desnormalizado en Pedidos (redundante pero rápido)
ALTER TABLE Pedidos ADD Total DECIMAL(18,2) NOT NULL DEFAULT 0

-- Mantener consistencia con un trigger o en la lógica de negocio
UPDATE Pedidos SET Total = (
    SELECT SUM(Precio * Cantidad) FROM PedidoItems WHERE PedidoId = Pedidos.Id
) WHERE Id = @pedidoId

-- Otros casos válidos de desnormalización:
-- Cachear contadores: Usuario.NumPedidos (en vez de COUNT(*) siempre)
-- Cachear el último valor: Usuario.UltimaConexion (en vez de MAX en logs)
-- Columnas de solo lectura para reportes (OLAP vs OLTP en la misma DB)
-- Tablas de resumen pre-calculadas para dashboards
```

---

## NoSQL y bases de datos distribuidas

---

### ❓ ¿Cuándo usarías SQL vs NoSQL?

**Respuesta:**

```
Usar SQL (relacional) cuando:
  ✅ Los datos tienen relaciones complejas y bien definidas
  ✅ Necesitas transacciones ACID estrictas (finanzas, inventario)
  ✅ El esquema es estable y predecible
  ✅ Las queries ad-hoc son frecuentes (reporting, análisis)
  ✅ El equipo conoce SQL — la mayoría de los casos

Usar NoSQL cuando:
  ✅ Escritura masiva de alta velocidad (IoT, logs, eventos: Cassandra, Event Hub)
  ✅ Datos sin esquema fijo o muy variados (documentos JSON: Cosmos DB, MongoDB)
  ✅ Necesitas escala horizontal de escritura que el SQL no puede dar
  ✅ Acceso siempre por una clave primaria conocida (key-value: Redis, DynamoDB)
  ✅ Grafos con relaciones complejas (Neo4j)

Errores comunes:
  ❌ Elegir NoSQL porque "escala mejor" sin haber probado que SQL no es suficiente
  ❌ Meter relaciones complejas en documentos (terminas emulando SQL en JSON)
  ❌ Usar NoSQL cuando necesitas joins frecuentes entre entidades distintas
```

---

### ❓ ¿Cómo elegirías la partition key en Cosmos DB?

**Respuesta:**

La partition key es la decisión más importante en Cosmos DB. Una mala elección es muy difícil de cambiar.

```
Qué buscar en una buena partition key:

1. Alta cardinalidad — muchos valores distintos posibles
   ❌ Estado civil (3 valores) → hot partition
   ✅ UsuarioId (millones de valores) → distribución uniforme

2. Distribución uniforme de solicitudes
   ❌ Fecha (si el 80% de las queries son de hoy → hot partition)
   ✅ Algo que distribuya el tráfico uniformemente

3. Las queries más frecuentes filtran por esa clave
   Cosmos DB es eficiente cuando la query incluye la partition key
   Una query cross-partition lee TODAS las particiones (fan-out) → lenta y cara

4. Los documentos relacionados comparten la misma partition key
   → Para operaciones transaccionales o queries que necesitan múltiples documentos
   → Ejemplo: Pedido y sus PedidoItems con PartitionKey = PedidoId
```

```csharp
// Modelo con partition key bien elegida para e-commerce
{
    "id": "pedido-123",
    "type": "pedido",
    "usuarioId": "user-456",        // ← partition key
    "total": 299.99,
    "items": [
        { "productoId": "prod-1", "cantidad": 2, "precio": 99.99 }
    ]
}

// Buscar pedidos de un usuario (dentro de una partición — eficiente)
var query = container.GetItemLinqQueryable<Pedido>(
    requestOptions: new QueryRequestOptions { PartitionKey = new PartitionKey("user-456") }
).Where(p => p.UsuarioId == "user-456");

// Patrón de partition key sintética para hot spots (añadir sufijo aleatorio)
// Si todos los users activos sobrecargaran una partición:
string partitionKey = $"{usuarioId}_{random.Next(0, 10)}";
// Distribuye la carga en 10 "sub-particiones" lógicas
```

---

### ❓ ¿Para qué sirven los distintos tipos de datos de Redis?

**Respuesta:**

Redis no es solo un cache de strings — sus estructuras de datos resuelven problemas específicos de forma nativa.

```
String     → el tipo básico: caché, contadores, locks distribuidos
Hash       → objeto con múltiples campos: perfil de usuario, configuración
List       → cola FIFO/LIFO: cola de trabajos, últimos N items, chat history
Set        → colección sin duplicados: tags, amigos en común, IPs únicas del día
Sorted Set → set con score numérico: leaderboards, rate limiting sliding window, scheduled tasks
Bitmap     → bits individuales: "¿el usuario X visitó hoy?", actividad diaria (365 bits por usuario)
HyperLogLog→ cuenta elementos únicos aproximados con muy poca memoria (para analytics masivos)
Stream     → log append-only con consumer groups (como Kafka light, para event sourcing simple)
```

```csharp
var db = redis.GetDatabase();

// String — caché y lock distribuido
await db.StringSetAsync("usuario:123", json, TimeSpan.FromMinutes(30));
bool lockAcquired = await db.StringSetAsync("lock:recurso", "1", TimeSpan.FromSeconds(10),
    when: When.NotExists);  // SET NX — distributed lock

// Hash — objeto con campos individuales (actualizar solo un campo sin sobrescribir todo)
await db.HashSetAsync("usuario:123", new HashEntry[] {
    new("nombre", "Ana"),
    new("email", "ana@ejemplo.com"),
    new("plan", "premium")
});
await db.HashSetAsync("usuario:123", "ultimaConexion", DateTime.UtcNow.ToString("o"));

// Sorted Set — leaderboard (ZADD, ZRANGE, ZRANK)
await db.SortedSetAddAsync("leaderboard:global", "usuario:123", 9500);
var top10 = await db.SortedSetRangeByRankWithScoresAsync("leaderboard:global", 0, 9,
    order: Order.Descending);

// Sorted Set — rate limiting con sliding window
string key  = $"ratelimit:{userId}";
double now  = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
double ventanaMs = 60_000;  // 1 minuto

var tx = db.CreateTransaction();
_ = tx.SortedSetRemoveRangeByScoreAsync(key, 0, now - ventanaMs);
_ = tx.SortedSetAddAsync(key, Guid.NewGuid().ToString(), now);
var countTask = tx.SortedSetLengthAsync(key);
_ = tx.KeyExpireAsync(key, TimeSpan.FromMinutes(2));
await tx.ExecuteAsync();
long count = await countTask;
if (count > 100) throw new RateLimitException();

// Bitmap — presencia diaria (1 bit por usuario = 10M usuarios = 1.25 MB)
string keyHoy = $"activos:{DateTime.UtcNow:yyyyMMdd}";
await db.SetBitAsync(keyHoy, usuarioId, true);
bool activoHoy = await db.GetBitAsync(keyHoy, usuarioId);
long totalActivosHoy = await db.StringBitCountAsync(keyHoy);
```

---

## EF Core avanzado

---

### ❓ ¿Qué son las Compiled Queries y cuándo usarlas?

**Respuesta:**

EF Core traduce cada LINQ query a SQL en tiempo de ejecución. `EF.CompileQuery` compila la query una sola vez y reutiliza el plan de traducción.

```csharp
// Sin compilar — traducción a SQL en cada llamada
public async Task<Usuario?> GetByEmailAsync(string email) {
    return await _db.Usuarios
        .AsNoTracking()
        .FirstOrDefaultAsync(u => u.Email == email);
}

// Con compiled query — la traducción ocurre una vez al arrancar la app
private static readonly Func<AppDbContext, string, Task<Usuario?>> GetByEmailCompiled =
    EF.CompileAsyncQuery(
        (AppDbContext db, string email) =>
            db.Usuarios.AsNoTracking().FirstOrDefault(u => u.Email == email)
    );

public Task<Usuario?> GetByEmailAsync(string email) =>
    GetByEmailCompiled(_db, email);

// Cuándo vale la pena: hot paths donde la misma query se ejecuta miles de veces por segundo
// Ganancia típica: 20-30% menos tiempo de CPU en queries frecuentes
```

---

### ❓ ¿Qué son los Value Converters en EF Core?

**Respuesta:**

Los Value Converters permiten guardar un tipo en la DB de forma distinta a cómo se representa en el modelo de dominio.

```csharp
// Guardar un enum como string en vez de int
// Guardar un VO (Value Object) como una columna simple
// Guardar JSON en una columna

public class Pedido {
    public int Id { get; set; }
    public EstadoPedido Estado { get; set; }       // enum — guardar como string
    public Dinero Total { get; set; }               // value object — guardar como decimal
    public List<string> Tags { get; set; } = [];   // lista — guardar como JSON
}

// En OnModelCreating:
modelBuilder.Entity<Pedido>(e => {
    // Enum como string
    e.Property(p => p.Estado)
        .HasConversion<string>()   // "Pendiente", "Enviado", etc.
        .HasMaxLength(20);

    // Value Object como columna
    e.Property(p => p.Total)
        .HasConversion(
            v => v.Cantidad,          // guardar: Dinero → decimal
            v => new Dinero(v, "EUR") // leer: decimal → Dinero
        );

    // Lista como JSON (EF Core 7+)
    e.Property(p => p.Tags)
        .HasConversion(
            v => JsonSerializer.Serialize(v, (JsonSerializerOptions?)null),
            v => JsonSerializer.Deserialize<List<string>>(v, (JsonSerializerOptions?)null)!
        );
});
```

---

### ❓ ¿Cómo haces migraciones de datos en EF Core sin perder datos?

**Respuesta:**

Las migraciones de esquema (añadir columna) son distintas de las migraciones de datos (rellenar datos existentes).

```csharp
// Migración que añade una columna NOT NULL con datos existentes

// ❌ PELIGRO: añadir directamente NOT NULL en una tabla con datos → falla
// migrationBuilder.AddColumn<string>("NombreCompleto", "Usuarios", nullable: false)
// → Falla porque las filas existentes tienen NULL en la nueva columna

// ✅ Estrategia: 3 pasos
// Paso 1 — Añadir la columna como nullable
migrationBuilder.AddColumn<string>(
    name:      "NombreCompleto",
    table:     "Usuarios",
    nullable:  true);  // ← nullable primero

// Paso 2 — Rellenar los datos existentes
migrationBuilder.Sql(@"
    UPDATE Usuarios
    SET NombreCompleto = CONCAT(Nombre, ' ', Apellido)
    WHERE NombreCompleto IS NULL
");

// Paso 3 — Hacer la columna NOT NULL
migrationBuilder.AlterColumn<string>(
    name:      "NombreCompleto",
    table:     "Usuarios",
    nullable:  false);

// ✅ Para cambios de columna en producción con tablas grandes:
// 1. Desplegar la app que tolera tanto el esquema viejo como el nuevo
// 2. Aplicar la migración (la app sigue funcionando)
// 3. Rellenar datos en background (no en la migración)
// 4. Desplegar la app que solo usa el nuevo esquema
// Este patrón se llama "expand and contract" o "parallel change"
```

---

## Preguntas rápidas — Bases de Datos

| Pregunta | Respuesta clave |
|---|---|
| ¿Qué es un deadlock? | Dos transacciones esperan la una a la otra indefinidamente. SQL Server detecta y mata la víctima con error 1205. Prevenir con orden consistente de recursos y transacciones cortas. |
| ¿Diferencia entre DELETE, TRUNCATE y DROP? | DELETE: elimina filas con log completo (lento, recuperable, activa triggers). TRUNCATE: vacía la tabla sin log fila a fila (rápido, no activa triggers, no se puede rollback en algunos DBMS). DROP: elimina la tabla completa con su estructura. |
| ¿Qué es MVCC? | Multi-Version Concurrency Control — PostgreSQL y Cosmos DB guardan múltiples versiones de los datos. Lecturas ven una "foto" consistente sin bloquear a escritores. Evita deadlocks de lectura. |
| ¿Cuándo usar una columna calculada persistida? | Cuando calculas la misma expresión frecuentemente en WHERE o SELECT. `ALTER TABLE ADD Total AS (Precio * Cantidad) PERSISTED` — se guarda y actualiza automáticamente, se puede indexar. |
| ¿Qué es el Fill Factor en SQL Server? | Porcentaje de relleno de las páginas del índice. Fill Factor 80% → 20% de espacio libre para futuras inserciones → menos fragmentación. Para tablas de solo lectura usar 100. |
| ¿Para qué sirve `NOLOCK`? | Lee sin adquirir shared locks → más rápido pero puede leer datos sucios, duplicados o filas fantasma. Casi nunca justificado; usar READ COMMITTED SNAPSHOT en su lugar. |
| ¿Qué es sharding? | Dividir datos entre múltiples instancias de DB según una shard key. Escala escritura horizontalmente. Problema: joins cross-shard son imposibles o muy caros. |
| ¿Diferencia entre OLTP y OLAP? | OLTP: muchas transacciones pequeñas (queries por clave primaria, alta concurrencia). OLAP: pocas consultas analíticas sobre grandes volúmenes de datos (aggregations, reports). Distinto diseño de índices y esquema. |
| ¿Qué es un stored procedure y sus ventajas? | Código SQL precompilado en el servidor. Ventajas: plan cacheado, reduce tráfico de red, encapsula lógica. Desventajas: difícil de versionar, acoplado al DBMS, complejo de testear. |
| ¿Qué es una vista materializada? | Como una vista normal pero el resultado se guarda físicamente y se refresca según una política. Muy útil para reportes costosos en PostgreSQL. SQL Server las llama "indexed views". |
