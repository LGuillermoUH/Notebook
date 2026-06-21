---
title: "Optimización de Queries y Problemas Comunes"
description: "El problema N+1, SELECT *, queries lentas, planes de ejecución, paginación con OFFSET vs keyset, y cómo diagnosticar con EF Core."
topic: "Bases de Datos"
tags: ["sql", "n+1", "optimizacion", "query", "ef-core", "performance", "execution-plan", "paginacion"]
date: 2026-06-20
order: 4
---

## El Problema N+1

El N+1 es el problema de rendimiento más común en aplicaciones que usan un ORM. El nombre describe exactamente lo que ocurre: en lugar de hacer 1 query, haces 1 + N queries (una por cada resultado de la primera).

### Cómo aparece

```csharp
// ❌ N+1 clásico — Lazy Loading activado en EF Core
var pedidos = await db.Pedidos.ToListAsync();   // 1 query → trae 100 pedidos

foreach (var pedido in pedidos)
{
    // EF Core hace 1 query por cada pedido al acceder a la propiedad de navegación
    Console.WriteLine($"Pedido {pedido.Id}: {pedido.Lineas.Count} líneas");
    //                                              ↑ query #2, #3, #4 ... #101
}

// Resultado: 101 queries para mostrar 100 pedidos.
// Con 1000 pedidos: 1001 queries.
```

En SQL esto se ve así:

```sql
-- Query 1: los pedidos
SELECT * FROM Pedidos;

-- Queries 2..101: una por cada pedido (lazy loading)
SELECT * FROM LineasPedido WHERE PedidoId = 'aaaa-...';
SELECT * FROM LineasPedido WHERE PedidoId = 'bbbb-...';
SELECT * FROM LineasPedido WHERE PedidoId = 'cccc-...';
-- ... 97 queries más
```

### La solución: Eager Loading

```csharp
// ✅ Include — carga la relación en la misma query (o con 2 queries si son colecciones)
var pedidos = await db.Pedidos
    .Include(p => p.Lineas)
    .Include(p => p.Cliente)
    .ToListAsync();

// SQL generado (estrategia split query en EF Core 5+):
// Query 1: SELECT * FROM Pedidos JOIN Clientes ON ...
// Query 2: SELECT * FROM LineasPedido WHERE PedidoId IN ('aaaa', 'bbbb', ...)

// 2 queries en lugar de 101. Siempre.
```

### Detectar N+1 con el logging de EF Core

```csharp
// Program.cs — activar en desarrollo
builder.Services.AddDbContext<AppDbContext>(opts =>
{
    opts.UseSqlServer(connectionString);

    if (builder.Environment.IsDevelopment())
    {
        opts.LogTo(
            Console.WriteLine,
            minimumLevel: LogLevel.Information,
            options: DbContextLoggerOptions.SingleLine);

        opts.EnableSensitiveDataLogging();
        opts.EnableDetailedErrors();
    }
});
```

```csharp
// O con MiniProfiler (detecta N+1 automáticamente en la UI)
builder.Services
    .AddMiniProfiler(opts => opts.RouteBasePath = "/profiler")
    .AddEntityFramework();

// En la respuesta HTML verás cuántas queries se ejecutaron
// y cuáles son duplicadas (señal de N+1)
```

### N+1 con proyecciones: no siempre necesitas Include

```csharp
// Si solo necesitas algunos campos, la proyección evita el N+1 sin Include
var pedidosResumen = await db.Pedidos
    .Select(p => new PedidoResumenDto(
        p.Id,
        p.Cliente.Nombre,               // ← EF genera un JOIN, no lazy loading
        p.Lineas.Count,                 // ← COUNT en SQL, no trae las líneas
        p.Lineas.Sum(l => l.Subtotal))) // ← SUM en SQL
    .ToListAsync();

// SQL generado:
// SELECT p.Id, c.Nombre, COUNT(l.Id), SUM(l.Subtotal)
// FROM Pedidos p
// LEFT JOIN Clientes c ON c.Id = p.ClienteId
// LEFT JOIN LineasPedido l ON l.PedidoId = p.Id
// GROUP BY p.Id, c.Nombre
//
// 1 sola query. Sin traer datos innecesarios.
```

## SELECT * — el problema silencioso

Seleccionar todas las columnas cuando solo necesitas algunas tiene costes reales:

```
Tabla Productos: 50 columnas, incluyendo Descripcion (TEXT, hasta 64 KB)

SELECT * FROM Productos WHERE CategoriaId = 5
→ Trae 50 columnas × N filas, incluyendo descripciones largas
→ Más datos en red, más memoria en la aplicación, más caché usada en BD

SELECT Id, Nombre, Precio FROM Productos WHERE CategoriaId = 5
→ Solo 3 columnas, mucho menor tamaño
→ Puede usar Index Covering (solo índice, no toca tabla)
```

```csharp
// ❌ Trae toda la entidad cuando solo necesitas mostrar nombre y precio
var productos = await db.Productos
    .Where(p => p.CategoriaId == categoriaId)
    .ToListAsync();

// ✅ Proyección — EF genera SELECT Id, Nombre, Precio
var productos = await db.Productos
    .Where(p => p.CategoriaId == categoriaId)
    .Select(p => new { p.Id, p.Nombre, p.Precio })
    .ToListAsync();

// ✅ O un DTO tipado
var productos = await db.Productos
    .Where(p => p.CategoriaId == categoriaId)
    .Select(p => new ProductoListaDto(p.Id, p.Nombre, p.Precio))
    .ToListAsync();
```

## El Plan de Ejecución: diagnóstico definitivo de una query lenta

El plan de ejecución es el mapa que usa la BD para ejecutar tu query. Muestra si usa índices, cuántas filas procesa en cada paso y dónde está el cuello de botella.

### SQL Server: SET STATISTICS y EXPLAIN

```sql
-- Activar estadísticas de tiempo e I/O
SET STATISTICS TIME ON;
SET STATISTICS IO ON;

SELECT p.Id, p.Total, c.Nombre
FROM Pedidos p
JOIN Clientes c ON c.Id = p.ClienteId
WHERE p.Estado = 'Pendiente'
  AND p.FechaCreacion >= '2026-01-01';

-- Output de estadísticas I/O:
-- Table 'Pedidos'.   Scan count 1, logical reads 4523  ← muchos reads = sin índice
-- Table 'Clientes'.  Scan count 1, logical reads 12    ← pocos reads = usa índice
```

```sql
-- Ver el plan estimado
SET SHOWPLAN_XML ON;
GO
SELECT ...;
GO
SET SHOWPLAN_XML OFF;

-- O con Management Studio / Azure Data Studio:
-- Ctrl+M → activa el plan de ejecución real al ejecutar
-- Busca: Table Scan (malo), Index Scan (regular), Index Seek (bueno)
```

### PostgreSQL: EXPLAIN ANALYZE

```sql
-- EXPLAIN muestra el plan estimado
-- EXPLAIN ANALYZE ejecuta la query y muestra tiempos reales

EXPLAIN ANALYZE
SELECT p.id, p.total, c.nombre
FROM pedidos p
JOIN clientes c ON c.id = p.cliente_id
WHERE p.estado = 'Pendiente'
  AND p.fecha_creacion >= '2026-01-01';

-- Output:
-- Hash Join  (cost=245.00..1823.45 rows=342 width=52)
--   Hash Cond: (p.cliente_id = c.id)
--   ->  Seq Scan on pedidos p   ← ⚠️ Seq Scan = no usa índice
--         Filter: (estado = 'Pendiente' AND fecha_creacion >= '2026-01-01')
--         Rows Removed by Filter: 48901
--   ->  Hash  (cost=89.00..89.00 rows=5000 width=36)
--         ->  Seq Scan on clientes c
--
-- Rows Removed = 48901 para obtener 342 filas → necesita índice en estado+fecha_creacion

-- Tras crear el índice:
CREATE INDEX idx_pedidos_estado_fecha ON pedidos(estado, fecha_creacion);

-- EXPLAIN ANALYZE muestra:
--   ->  Index Scan using idx_pedidos_estado_fecha on pedidos p
--         Index Cond: (estado = 'Pendiente' AND fecha_creacion >= '2026-01-01')
```

### Señales de alarma en un plan de ejecución

| Señal | Qué significa | Solución |
|---|---|---|
| **Table Scan / Seq Scan** | Lee toda la tabla | Agregar índice en columnas del WHERE |
| **Key Lookup** (SQL Server) | El índice no tiene todos los campos — va a buscar a la tabla base | Usar índice cubriente (INCLUDE) |
| **Hash Match** en columnas grandes | Join sin índice | Indexar la columna del JOIN |
| **Estimated rows** muy distintas de **Actual rows** | Estadísticas desactualizadas | `UPDATE STATISTICS` o `ANALYZE` |
| **Rows Removed by Filter** muy alto | Filtro después de leer muchas filas | Índice en las columnas del filtro |

## Paginación: OFFSET vs Keyset

### OFFSET/FETCH — simple pero lento en páginas grandes

```sql
-- Página 1 (primeras 20 filas)
SELECT * FROM Pedidos ORDER BY FechaCreacion DESC
OFFSET 0 ROWS FETCH NEXT 20 ROWS ONLY;

-- Página 1000 (filas 19.981–20.000)
SELECT * FROM Pedidos ORDER BY FechaCreacion DESC
OFFSET 19980 ROWS FETCH NEXT 20 ROWS ONLY;

-- Para obtener la página 1000, la BD debe:
-- 1. Leer y ordenar las primeras 20.000 filas
-- 2. Descartar las primeras 19.980
-- 3. Devolver las últimas 20
--
-- OFFSET grande = query lenta, independientemente del índice
```

```csharp
// EF Core con OFFSET/FETCH
var pagina = await db.Pedidos
    .OrderByDescending(p => p.FechaCreacion)
    .Skip((numeroPagina - 1) * tamano)
    .Take(tamano)
    .ToListAsync();
```

### Keyset Pagination (Cursor-based) — escala a millones de filas

En lugar de saltar N filas, continúa desde el último elemento visto:

```sql
-- Página 1: sin cursor (primeras 20 filas)
SELECT * FROM Pedidos
ORDER BY FechaCreacion DESC, Id DESC
FETCH NEXT 20 ROWS ONLY;

-- El cliente guarda el FechaCreacion e Id del último resultado: (2026-06-15, 'xyz')

-- "Siguiente página" — las 20 filas después del cursor
SELECT * FROM Pedidos
WHERE (FechaCreacion < '2026-06-15')
   OR (FechaCreacion = '2026-06-15' AND Id < 'xyz')   -- desempate por Id
ORDER BY FechaCreacion DESC, Id DESC
FETCH NEXT 20 ROWS ONLY;

-- La BD hace un Index Seek directo al cursor — no importa en qué "página" estás.
-- La query es igual de rápida en la página 1 que en la página 1.000.000.
```

```csharp
// Keyset pagination en EF Core
public record PaginaCursor(DateTime? UltimaFecha, Guid? UltimoId);

public async Task<ListaConCursor<PedidoDto>> ObtenerPaginaAsync(
    PaginaCursor? cursor, int tamano = 20)
{
    var query = db.Pedidos.AsQueryable();

    if (cursor is not null)
    {
        // Continuar desde donde quedamos
        query = query.Where(p =>
            p.FechaCreacion < cursor.UltimaFecha ||
            (p.FechaCreacion == cursor.UltimaFecha && p.Id.CompareTo(cursor.UltimoId!.Value) < 0));
    }

    var items = await query
        .OrderByDescending(p => p.FechaCreacion)
        .ThenByDescending(p => p.Id)
        .Take(tamano + 1)  // pedir uno más para saber si hay página siguiente
        .Select(p => new PedidoDto(p.Id, p.FechaCreacion, p.Total))
        .ToListAsync();

    var hayMas = items.Count > tamano;
    if (hayMas) items.RemoveAt(items.Count - 1);

    var nuevoCursor = items.Count > 0
        ? new PaginaCursor(items.Last().FechaCreacion, items.Last().Id)
        : null;

    return new ListaConCursor<PedidoDto>(items, nuevoCursor, hayMas);
}
```

| | OFFSET/FETCH | Keyset |
|---|---|---|
| Implementación | Simple | Algo más compleja |
| Rendimiento página 1 | Igual | Igual |
| Rendimiento página 1000 | Lento (lee todo) | Igual que página 1 |
| "Ir a página X" directamente | Sí | No (solo siguiente/anterior) |
| Estabilidad | Los registros nuevos desfasan páginas | Estable — el cursor es preciso |
| Cuándo usarlo | Tablas pequeñas / admin interno | Feeds, listas grandes, APIs públicas |

## Operaciones bulk: insertar/actualizar miles de filas

```csharp
// ❌ Insertar 10.000 filas una por una — 10.000 round trips a la BD
foreach (var item in items)
{
    db.Productos.Add(item);
    await db.SaveChangesAsync();  // ← 10.000 queries individuales
}

// ✅ Guardar todo en una sola operación
db.Productos.AddRange(items);
await db.SaveChangesAsync();  // EF agrupa en batches de 1000 por defecto

// ✅ EF Core 7+: ExecuteUpdateAsync / ExecuteDeleteAsync (sin cargar entidades)
// Actualizar precio de todos los productos sin stock
var afectados = await db.Productos
    .Where(p => p.Stock == 0)
    .ExecuteUpdateAsync(s => s
        .SetProperty(p => p.Activo, false)
        .SetProperty(p => p.FechaDesactivacion, DateTime.UtcNow));

// SQL: UPDATE Productos SET Activo = 0, FechaDesactivacion = @now WHERE Stock = 0
// Sin cargar las entidades en memoria — mucho más eficiente

// Eliminar sin cargar
await db.Logs
    .Where(l => l.FechaCreacion < DateTime.UtcNow.AddDays(-90))
    .ExecuteDeleteAsync();
// SQL: DELETE FROM Logs WHERE FechaCreacion < @fecha
```

## El problema del COUNT en tablas grandes

```sql
-- En una tabla con 50 millones de filas:
SELECT COUNT(*) FROM Pedidos;
-- PostgreSQL: Seq Scan → puede tardar segundos

-- Alternativa 1: estimación rápida (PostgreSQL)
SELECT reltuples::BIGINT FROM pg_class WHERE relname = 'pedidos';
-- Instantáneo, pero aproximado (se actualiza con ANALYZE)

-- Alternativa 2: COUNT con filtro + índice
SELECT COUNT(*) FROM Pedidos WHERE Estado = 'Pendiente';
-- Si hay índice en Estado → Index Only Scan → muy rápido

-- Alternativa 3: para paginación, evitar COUNT del total
-- En lugar de "página X de Y", mostrar "siguiente / anterior"
-- → no necesitas el COUNT total nunca
```

```csharp
// ❌ Contar para mostrar "página 3 de 847" → query lenta en tablas grandes
var total = await db.Pedidos.CountAsync();
var paginas = (int)Math.Ceiling(total / (double)tamano);

// ✅ Solo contar cuando realmente se necesita, y cachear el resultado
// El total exacto rara vez importa más de un minuto
var totalCacheado = await cache.GetOrCreateAsync("pedidos:count",
    entry =>
    {
        entry.AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(5);
        return db.Pedidos.CountAsync();
    });
```

## Diagnóstico rápido: checklist de una query lenta

```
1. ¿Cuántas queries genera esta operación?
   → Activar logging de EF Core. ¿Hay N+1?

2. ¿Qué dice el plan de ejecución?
   → EXPLAIN ANALYZE (PG) / SET STATISTICS IO ON (SQL Server)
   → ¿Hay Table Scan? → necesita índice
   → ¿Estimated rows muy distintas de Actual rows? → estadísticas desactualizadas

3. ¿Cuántos datos estoy trayendo?
   → ¿Hay SELECT *? → proyectar solo lo necesario
   → ¿Cargo entidades solo para leer? → .AsNoTracking() o .Select()

4. ¿Estoy filtrando en SQL o en memoria?
   → Las operaciones que EF no puede traducir a SQL se hacen en memoria
   → Revisar si hay ToList() antes de Where()

5. ¿Cómo estoy paginando?
   → OFFSET alto en tabla grande → migrar a Keyset

6. ¿La operación afecta muchas filas?
   → ¿Estoy usando AddRange / ExecuteUpdateAsync? ¿O un loop con SaveChanges?
```

### El error de filtrar en memoria sin querer

```csharp
// ❌ ToList() antes del Where() → trae TODOS los registros a memoria y filtra allí
var activos = db.Usuarios
    .ToList()                          // ← toda la tabla en memoria
    .Where(u => u.EstaActivo)          // ← filtro en C#, no en SQL
    .ToList();

// ❌ AsEnumerable() hace lo mismo
var activos = db.Usuarios
    .AsEnumerable()
    .Where(u => u.EstaActivo)          // ← filtro en C#
    .ToList();

// ✅ El Where antes del ToList → se traduce a SQL WHERE
var activos = await db.Usuarios
    .Where(u => u.EstaActivo)          // ← SQL: WHERE EstaActivo = 1
    .ToListAsync();

// ❌ Método C# que EF no puede traducir → carga todo y filtra en memoria
var resultados = await db.Productos
    .Where(p => MiMetodoPersonalizado(p.Nombre))  // EF no sabe traducir esto
    .ToListAsync();

// ✅ Expresión que EF sí puede traducir
var resultados = await db.Productos
    .Where(p => p.Nombre.StartsWith("Pro"))  // SQL: WHERE Nombre LIKE 'Pro%'
    .ToListAsync();
```

### AsNoTracking para lectura pura

```csharp
// EF Core por defecto trackea todas las entidades en el ChangeTracker
// → memoria extra, comparaciones extra al SaveChanges

// ✅ Para queries de solo lectura (GET endpoints, reportes) — 10-30% más rápido
var lista = await db.Pedidos
    .AsNoTracking()
    .Include(p => p.Cliente)
    .Where(p => p.FechaCreacion >= desde)
    .ToListAsync();

// Configurar AsNoTracking por defecto en el contexto (si casi todo es lectura)
protected override void OnConfiguring(DbContextOptionsBuilder opts)
    => opts.UseQueryTrackingBehavior(QueryTrackingBehavior.NoTracking);
```
