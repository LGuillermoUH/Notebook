---
title: "Índices"
description: "Cómo funcionan los índices B-Tree y Hash, índices compuestos, cuándo indexar, cuándo no, y cómo leer un plan de ejecución."
topic: "Bases de Datos"
tags: ["sql", "indices", "b-tree", "performance", "query-plan", "optimizacion"]
date: 2026-06-12
order: 2
---

## Por qué existen los índices

Sin índice, encontrar una fila en una tabla de un millón de registros requiere leer **cada fila** (full table scan). Con un índice, la BD puede encontrar las filas relevantes en O(log n) lecturas.

```
Tabla Productos: 1.000.000 filas

Sin índice en Nombre:
  SELECT * FROM Productos WHERE Nombre = 'Teclado'
  → Lee 1.000.000 filas → tarda ~2 segundos

Con índice en Nombre:
  → Lee ~20 páginas del árbol B-Tree → tarda ~1 milisegundo
```

El precio: los índices consumen espacio en disco y ralentizan INSERT/UPDATE/DELETE (hay que mantenerlos actualizados).

## B-Tree: la estructura más común

Un **B-Tree** (Balanced Tree) es un árbol ordenado auto-balanceado. Las páginas internas contienen claves y punteros a páginas hijas; las páginas hoja contienen claves y punteros a los datos reales (o los datos directamente si es índice clustered).

```
               [50]
              /    \
          [25]      [75]
         /    \    /    \
       [10]  [40] [60]  [90]
       ↓      ↓    ↓     ↓
     datos  datos datos datos
```

Propiedades clave:
- **Altura O(log n)**: un B-Tree sobre 1 millón de filas tiene ~3-4 niveles.
- **Datos ordenados**: permite range queries (`WHERE precio BETWEEN 10 AND 100`) eficientemente.
- **Actualizaciones O(log n)**: rebalanceo al insertar/eliminar.

### Tipos de índice en SQL Server

```sql
-- Clustered Index: los datos de la tabla se almacenan en orden del índice
-- Solo puede haber UNO por tabla. La clave primaria es clustered por defecto.
CREATE CLUSTERED INDEX IX_Pedidos_Fecha ON Pedidos(FechaCreacion);

-- Non-Clustered Index: estructura separada que apunta a las filas del clustered
CREATE NONCLUSTERED INDEX IX_Pedidos_ClienteId ON Pedidos(ClienteId)
    INCLUDE (Estado, Total);  -- covering index: incluye columnas adicionales

-- Unique Index: garantiza unicidad (más rápido que unique constraint separado)
CREATE UNIQUE INDEX UQ_Usuarios_Email ON Usuarios(Email);

-- Filtered Index: indexa solo un subconjunto de filas
CREATE INDEX IX_Pedidos_Activos ON Pedidos(ClienteId, FechaCreacion)
    WHERE Estado NOT IN ('Cancelado', 'Entregado');
-- Mucho más pequeño si la mayoría de pedidos están cancelados/entregados

-- Índice compuesto
CREATE INDEX IX_Lineas_PedidoProducto ON LineasPedido(PedidoId, ProductoId);
```

## Índices compuestos: el orden importa

Un índice compuesto `(A, B, C)` puede usarse para:
- Queries que filtran por `A`
- Queries que filtran por `A, B`
- Queries que filtran por `A, B, C`

**No puede usarse** para:
- Queries que filtran solo por `B` (no el primer campo)
- Queries que filtran solo por `C`

```sql
-- Índice: (ClienteId, FechaCreacion, Estado)

-- ✅ Usa el índice completo
SELECT * FROM Pedidos
WHERE ClienteId = 5 AND FechaCreacion > '2026-01-01' AND Estado = 'Confirmado';

-- ✅ Usa los primeros campos del índice
SELECT * FROM Pedidos WHERE ClienteId = 5 AND FechaCreacion > '2026-01-01';

-- ✅ Usa solo el primer campo
SELECT * FROM Pedidos WHERE ClienteId = 5;

-- ❌ NO usa el índice (ClienteId no está en el WHERE)
SELECT * FROM Pedidos WHERE FechaCreacion > '2026-01-01';

-- ❌ Gap en el medio — puede usar ClienteId pero no FechaCreacion
SELECT * FROM Pedidos WHERE ClienteId = 5 AND Estado = 'Confirmado';
```

### Regla de diseño: ESR (Equality, Sort, Range)

Ordena las columnas del índice compuesto así:
1. Primero las columnas que aparecen en **igualdad** (`=`, `IN`)
2. Luego las columnas de **ordenación** (`ORDER BY`)
3. Por último las columnas de **rango** (`>`, `<`, `BETWEEN`, `LIKE 'a%'`)

```sql
-- Query:
SELECT * FROM Pedidos
WHERE ClienteId = 5          -- igualdad
  AND Estado = 'Confirmado'  -- igualdad
ORDER BY FechaCreacion        -- ordenación
WHERE Total > 100;            -- rango

-- Índice óptimo (ESR):
CREATE INDEX IX ON Pedidos(ClienteId, Estado, FechaCreacion, Total);
```

## Covering Index: evitar el Key Lookup

Cuando una query necesita columnas que no están en el índice, la BD hace un **Key Lookup**: busca la fila completa en el clustered index para cada resultado. En queries de alta frecuencia, este salto adicional puede ser costoso.

Un **Covering Index** incluye todas las columnas que la query necesita, eliminando el Key Lookup:

```sql
-- Query frecuente
SELECT Nombre, Precio, Stock FROM Productos WHERE CategoriaId = 3 AND Activo = 1;

-- Índice sin columnas adicionales
CREATE INDEX IX_Productos_Cat ON Productos(CategoriaId, Activo);
-- La BD busca en el índice y luego hace Key Lookup para obtener Nombre, Precio, Stock

-- Covering index: INCLUDE las columnas del SELECT
CREATE INDEX IX_Productos_Cat_Covering ON Productos(CategoriaId, Activo)
    INCLUDE (Nombre, Precio, Stock);
-- Toda la información está en el índice — no hay Key Lookup
```

`INCLUDE` añade columnas a las páginas hoja del índice pero no a las internas, manteniendo el árbol compacto.

## Cuándo indexar

```
Candidatos para indexar:
✅ Columnas en WHERE frecuentes
✅ Columnas en JOIN (especialmente la clave foránea)
✅ Columnas en ORDER BY / GROUP BY en queries lentas
✅ Columnas con alta selectividad (muchos valores distintos: emails, GUIDs, nombres)

No indexar:
❌ Columnas con baja selectividad (Activo: true/false — el optimizer prefiere full scan)
❌ Tablas pequeñas (< 1000 filas — el full scan es más rápido que el índice)
❌ Columnas que se modifican muy frecuentemente (el índice se actualiza en cada UPDATE)
❌ Tablas con INSERT masivo frecuente (cada insert actualiza todos los índices)
```

## Problemas que matan los índices

### Funciones en el WHERE

```sql
-- ❌ La función impide usar el índice en FechaCreacion
SELECT * FROM Pedidos WHERE YEAR(FechaCreacion) = 2026;

-- ✅ Reescribir para que el índice se pueda usar
SELECT * FROM Pedidos
WHERE FechaCreacion >= '2026-01-01' AND FechaCreacion < '2027-01-01';
```

### Tipo de datos incompatible

```sql
-- La columna ClienteId es INT pero pasamos un string
-- SQL Server hace conversión implícita y no puede usar el índice
SELECT * FROM Pedidos WHERE ClienteId = '5';  -- ❌
SELECT * FROM Pedidos WHERE ClienteId = 5;    -- ✅
```

### LIKE con wildcard al inicio

```sql
SELECT * FROM Productos WHERE Nombre LIKE '%teclado%'; -- ❌ full scan
SELECT * FROM Productos WHERE Nombre LIKE 'teclado%';  -- ✅ puede usar índice
-- Para búsqueda full-text, usa Full-Text Index o elasticsearch
```

## Leer un plan de ejecución

El plan de ejecución muestra cómo el optimizador ejecuta tu query. Es la herramienta más importante para diagnosticar queries lentas.

```sql
-- SQL Server: ver el plan estimado
SET SHOWPLAN_XML ON;
GO
SELECT * FROM Pedidos WHERE ClienteId = 5;

-- o con SSMS: Ctrl+M para plan gráfico

-- PostgreSQL
EXPLAIN ANALYZE SELECT * FROM pedidos WHERE cliente_id = 5;
```

**Operadores clave a reconocer:**

```
Table Scan / Seq Scan    → lee TODA la tabla — busca si necesita un índice
Index Seek               → ✅ usa el índice para encontrar filas exactas
Index Scan               → usa el índice pero recorre todo — puede ser normal
Key Lookup               → va al clustered index después del índice — considera covering index
Nested Loops             → JOIN: para cada fila del outer, busca en inner — bueno si inner es pequeño
Hash Match               → JOIN: construye tabla hash — bueno para conjuntos grandes sin orden
Sort                     → ordena datos — busca si ORDER BY puede usar un índice
```

**Números importantes:**

```
Estimated Rows vs Actual Rows:
  Si difieren mucho → estadísticas desactualizadas
  Ejecutar: UPDATE STATISTICS Pedidos; o ANALYZE en PostgreSQL

Cost:
  El optimizador elige el plan con menor costo estimado
  Un plan caro en la estimación puede ser correcto si las estadísticas son buenas
```

## Index Maintenance

Con el tiempo los índices se fragmentan (las páginas del B-Tree tienen espacios vacíos o desorden). Esto hace que sean menos eficientes.

```sql
-- Ver fragmentación
SELECT
    i.name AS IndexName,
    s.avg_fragmentation_in_percent
FROM sys.dm_db_index_physical_stats(DB_ID(), NULL, NULL, NULL, 'SAMPLED') s
JOIN sys.indexes i ON s.object_id = i.object_id AND s.index_id = i.index_id
WHERE s.avg_fragmentation_in_percent > 10
ORDER BY s.avg_fragmentation_in_percent DESC;

-- < 30% fragmentación: REORGANIZE (online, no bloquea)
ALTER INDEX IX_Pedidos_ClienteId ON Pedidos REORGANIZE;

-- > 30% fragmentación: REBUILD (puede ser online con Enterprise Edition)
ALTER INDEX IX_Pedidos_ClienteId ON Pedidos REBUILD WITH (ONLINE = ON);

-- Reconstruir todos los índices de una tabla
ALTER INDEX ALL ON Pedidos REBUILD;
```

Programa el mantenimiento de índices en horarios de baja actividad — es una de las tareas de DBA más impactantes en el rendimiento a largo plazo.
