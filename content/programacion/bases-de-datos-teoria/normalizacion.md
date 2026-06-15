---
title: "Normalización"
description: "Las formas normales 1NF a BCNF, por qué previenen anomalías de datos, y cuándo desnormalizar deliberadamente."
topic: "Bases de Datos"
tags: ["sql", "normalizacion", "1nf", "2nf", "3nf", "bcnf", "diseño"]
date: 2026-06-12
order: 3
---

## Por qué normalizar

Una base de datos mal diseñada sufre **anomalías de datos**: situaciones donde insertar, actualizar o eliminar información produce inconsistencias.

```
Tabla SIN normalizar:
| PedidoId | Cliente    | EmailCliente        | Producto  | Precio | Cantidad |
|----------|------------|---------------------|-----------|--------|----------|
| 1        | Luis García | luis@ejemplo.com    | Teclado   | 49.99  | 2        |
| 1        | Luis García | luis@ejemplo.com    | Monitor   | 299.99 | 1        |
| 2        | Ana López   | ana@ejemplo.com     | Teclado   | 49.99  | 1        |
| 3        | Luis García | luisnuevo@gmail.com | Ratón     | 29.99  | 3        |  ← email diferente!
```

Problemas:
- **Anomalía de actualización**: si Luis cambia de email, hay que actualizar N filas. Si se olvida alguna, hay inconsistencia.
- **Anomalía de inserción**: no puedes añadir un cliente sin que haga un pedido.
- **Anomalía de eliminación**: si eliminas el único pedido de Ana, pierdes su email.
- **Redundancia**: el nombre y email de Luis se repiten en cada línea de sus pedidos.

La normalización elimina estas anomalías organizando los datos en tablas con responsabilidades bien definidas.

## Primera Forma Normal (1NF)

**Regla**: cada celda contiene un valor atómico (indivisible). No hay grupos repetidos ni listas en una celda.

```
❌ Viola 1NF — múltiples valores en una celda:
| PedidoId | Productos                        |
|----------|----------------------------------|
| 1        | Teclado, Monitor, Ratón          |  ← lista en una celda
| 2        | Monitor                          |

✅ Cumple 1NF — cada celda tiene un valor atómico:
| PedidoId | Producto |
|----------|----------|
| 1        | Teclado  |
| 1        | Monitor  |
| 1        | Ratón    |
| 2        | Monitor  |
```

También viola 1NF:
- Columnas repetidas: `Telefono1`, `Telefono2`, `Telefono3` — usa una tabla de teléfonos.
- Valores compuestos: `Luis García` en un campo — separa en `Nombre` y `Apellido`.

## Segunda Forma Normal (2NF)

**Requisito previo**: estar en 1NF.
**Regla**: ningún atributo no-clave depende parcialmente de la clave primaria compuesta.

Solo aplica cuando la PK es compuesta. Si la PK es una sola columna, automáticamente cumple 2NF.

```
❌ Viola 2NF — PK compuesta (PedidoId, ProductoId):
| PedidoId | ProductoId | NombreProducto | Precio | Cantidad |
|----------|------------|----------------|--------|----------|
| 1        | 101        | Teclado        | 49.99  | 2        |
| 1        | 102        | Monitor        | 299.99 | 1        |
| 2        | 101        | Teclado        | 49.99  | 1        |

Dependencias:
  (PedidoId, ProductoId) → Cantidad      ✅ depende de la PK completa
  ProductoId → NombreProducto, Precio    ❌ depende solo de PARTE de la PK (dependencia parcial)

✅ Cumple 2NF — separar la dependencia parcial:
Tabla LineasPedido: (PedidoId, ProductoId, Cantidad)
Tabla Productos:    (ProductoId, NombreProducto, Precio)
```

## Tercera Forma Normal (3NF)

**Requisito previo**: estar en 2NF.
**Regla**: ningún atributo no-clave depende de otro atributo no-clave (no hay dependencias transitivas).

```
❌ Viola 3NF — dependencia transitiva:
| PedidoId | ClienteId | NombreCliente | CiudadCliente | CodigoPostal |
|----------|-----------|---------------|---------------|--------------|
| 1        | 50        | Luis García   | Madrid        | 28001        |
| 2        | 51        | Ana López     | Barcelona     | 08001        |

Dependencias:
  PedidoId → ClienteId                     ✅ OK
  ClienteId → NombreCliente, CiudadCliente ❌ dependencia transitiva
                                              (NombreCliente no depende de PedidoId,
                                               sino de ClienteId que depende de PedidoId)

✅ Cumple 3NF:
Tabla Pedidos:  (PedidoId, ClienteId, Fecha, Total)
Tabla Clientes: (ClienteId, NombreCliente, CiudadCliente, CodigoPostal)
```

**Regla de oro para 3NF**: "cada atributo no-clave debe depender de la clave, toda la clave, y nada más que la clave."

## Boyce-Codd Normal Form (BCNF)

**Regla**: para toda dependencia funcional A → B, A debe ser una superclave.

BCNF es más estricta que 3NF. Hay casos raros donde 3NF permite anomalías que BCNF elimina.

```
Tabla AsignacionProfesor:
(Estudiante, Materia) → Profesor
Profesor → Materia  (cada profesor da solo una materia)

Esta tabla está en 3NF pero no en BCNF:
  Profesor → Materia: Profesor no es superclave de la tabla
  Anomalía: si cambias qué materia da un profesor, debes actualizar todas sus filas

✅ BCNF:
TablaProfesorMateria: (Profesor, Materia)
TablaEstudianteProfesor: (Estudiante, Profesor)
```

En la práctica, llegar a 3NF es suficiente para la mayoría de los diseños. BCNF se aplica en dominios académicos o cuando hay problemas específicos que 3NF no resuelve.

## El resultado: diseño normalizado

```
Clientes    (ClienteId PK, Nombre, Email, Ciudad, CodigoPostal)
Productos   (ProductoId PK, Nombre, Descripcion, Precio)
Categorias  (CategoriaId PK, Nombre)
Pedidos     (PedidoId PK, ClienteId FK, Fecha, Estado)
LineasPedido (LineaId PK, PedidoId FK, ProductoId FK, Cantidad, PrecioUnitario)
```

Cada tabla tiene una sola responsabilidad. Las anomalías desaparecen:
- Actualizar el email de un cliente: 1 fila en `Clientes`.
- Cambiar el precio de un producto: 1 fila en `Productos` (el precio histórico queda en `LineasPedido`).
- Eliminar un pedido: no borra al cliente ni al producto.

## Cuándo desnormalizar

La normalización optimiza para **consistencia**. A veces necesitas optimizar para **rendimiento de lectura**. La desnormalización es la adición intencional de redundancia para evitar JOINs costosos.

```sql
-- Normalizado: requiere JOIN para obtener el nombre de la categoría
SELECT p.Nombre, c.Nombre AS Categoria
FROM Productos p
JOIN Categorias c ON p.CategoriaId = c.Id
WHERE p.Activo = 1;

-- Desnormalizado: el nombre de categoría se replica en Productos
ALTER TABLE Productos ADD NombreCategoria NVARCHAR(100);
-- Ahora la query no necesita JOIN
SELECT Nombre, NombreCategoria FROM Productos WHERE Activo = 1;
-- Pero: si cambias el nombre de la categoría, debes actualizar TODAS las filas de Productos
```

### Técnicas de desnormalización comunes

```sql
-- 1. Columnas calculadas / agregados precalculados
ALTER TABLE Pedidos ADD TotalLineas INT DEFAULT 0;
-- Mantener actualizado con triggers o en la aplicación

-- 2. Snapshot de datos históricos (correcto, no anomalía)
-- En LineasPedido guardamos PrecioUnitario en el momento de la compra
-- aunque el precio del producto cambie en el futuro
INSERT INTO LineasPedido (PedidoId, ProductoId, Cantidad, PrecioUnitario)
SELECT @pedidoId, @productoId, @cantidad, Precio FROM Productos WHERE Id = @productoId;

-- 3. Tablas de resumen para reporting
CREATE TABLE ResumenVentasDiario (
    Fecha DATE,
    CategoriaId INT,
    TotalVentas DECIMAL(18,2),
    NumPedidos INT
);
-- Actualizar periódicamente con un job o Event Sourcing

-- 4. JSON columns para atributos variables (documentos embebidos)
ALTER TABLE Productos ADD AtributosExtra NVARCHAR(MAX);  -- JSON
-- {"color": "negro", "peso": "500g", "garantia": "2 años"}
-- Consultar con JSON_VALUE en SQL Server o -> en PostgreSQL
```

### La regla de oro sobre desnormalización

**Normaliza primero. Desnormaliza solo cuando el profiler indique que un JOIN es el cuello de botella comprobado.** La desnormalización introduce deuda técnica: tienes que mantener la consistencia de los datos redundantes manualmente. Ese costo es real y permanente.

## Diseño en la práctica: el proceso

1. **Identificar entidades**: ¿qué cosas distintas modelas? (Cliente, Producto, Pedido, Empleado...)
2. **Identificar atributos**: ¿qué propiedades tiene cada entidad?
3. **Identificar relaciones**: ¿cómo se relacionan? (1:1, 1:N, N:M)
4. **Aplicar 1NF**: eliminar grupos repetidos, valores no atómicos.
5. **Aplicar 2NF**: separar dependencias parciales.
6. **Aplicar 3NF**: separar dependencias transitivas.
7. **Definir PKs y FKs**: cada tabla tiene una PK; las relaciones tienen FKs.
8. **Añadir constraints**: NOT NULL, UNIQUE, CHECK, DEFAULT.
9. **Revisar con datos reales**: ¿el diseño soporta los casos de uso reales sin queries imposibles?
