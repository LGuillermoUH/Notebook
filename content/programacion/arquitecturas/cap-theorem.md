---
title: "Teorema CAP y Modelos de Consistencia"
description: "CAP, PACELC, consistencia eventual, consistencia causal y los modelos de consistencia que dictan cómo se comportan los sistemas distribuidos."
topic: "Sistemas Distribuidos"
tags: ["cap", "consistencia", "disponibilidad", "particion", "eventual-consistency", "distribuidos"]
date: 2026-06-12
order: 1
---

## El Teorema CAP

Formulado por Eric Brewer en 2000 y demostrado formalmente en 2002, el Teorema CAP dice:

> *Un sistema distribuido no puede garantizar simultáneamente más de dos de las tres propiedades: Consistencia, Disponibilidad y Tolerancia a Particiones.*

Las tres propiedades:

- **C — Consistency (Consistencia)**: todos los nodos ven los mismos datos al mismo tiempo. Una lectura después de una escritura siempre devuelve el valor más reciente.
- **A — Availability (Disponibilidad)**: el sistema siempre responde a las peticiones (con los datos que tiene, aunque no sean los más recientes).
- **P — Partition Tolerance (Tolerancia a Particiones)**: el sistema sigue funcionando aunque se pierda comunicación entre nodos.

## Por qué P no es opcional

En sistemas distribuidos reales, las particiones de red **ocurren**. Los cables se cortan, los switches fallan, los datacenter pierden conectividad. Un sistema que no tolera particiones dejaría de funcionar en ese momento.

Por tanto, la elección real en sistemas distribuidos es entre **CP** y **AP**:

```
Cuando ocurre una partición de red:

CP (Consistency + Partition Tolerance):
→ El sistema deja de responder hasta que la partición se resuelve
→ Nunca devuelve datos desactualizados
→ Ejemplos: HBase, MongoDB en modo majority, sistemas bancarios

AP (Availability + Partition Tolerance):
→ El sistema sigue respondiendo con los datos que tiene
→ Puede devolver datos desactualizados temporalmente
→ Ejemplos: Cassandra, DynamoDB, CouchDB, DNS
```

### Ejemplo concreto

```
Sistema de inventario con dos nodos (A en Madrid, B en Lisboa):
Nodo A: {"ProductoId": 1, "Stock": 5}
Nodo B: {"ProductoId": 1, "Stock": 5}

Se vende 1 unidad en Madrid (escritura en Nodo A):
Nodo A: {"Stock": 4}  ← actualizado
Nodo B: {"Stock": 5}  ← desactualizado

Ahora hay una partición de red:

Sistema CP (ej. MongoDB con readConcern: majority):
→ Una petición al Nodo B devuelve ERROR: "No quorum disponible"
→ El sistema rechaza lecturas hasta que la partición se resuelve
→ Ventaja: nunca devuelves stock incorrecto

Sistema AP (ej. Cassandra con quorum: one):
→ Una petición al Nodo B devuelve Stock = 5 (stale data)
→ El sistema responde con lo que tiene
→ Riesgo: podrías vender stock que no existe
```

## El problema del Teorema CAP: es demasiado binario

El CAP presenta la Consistencia y la Disponibilidad como binarias (tienes o no tienes). La realidad es un espectro. **PACELC** (Daniel Abadi, 2012) mejora el modelo:

> *Si hay Partición (P), elige entre Disponibilidad (A) y Consistencia (C). Else (E, sin partición), elige entre Latencia (L) y Consistencia (C).*

```
PACELC clasifica sistemas en cuatro cuadrantes:
PA/EL: optimiza disponibilidad y latencia — Dynamo, Cassandra, Riak
PC/EC: optimiza consistencia siempre — BigTable, HBase, Spanner (casi)
PA/EC: disponible bajo partición, consistente en steady state — MongoDB
PC/EL: consistente bajo partición, baja latencia en steady state — poco común
```

## Modelos de consistencia

Entre "consistencia total" y "sin consistencia" hay un espectro de modelos, de más fuerte a más débil:

### Linearizabilidad (Strong Consistency)

La operación más fuerte. Una escritura es visible para todas las lecturas futuras, como si hubiera un único servidor. Es la intuición que tenemos de las bases de datos ACID tradicionales.

```
Escritura: x = 1 (completada en t=10ms)
Lectura posterior: siempre devuelve x = 1

Garantía: si la escritura completó antes que la lectura empezó, la lectura ve el nuevo valor
```

Costo: requiere coordinación entre nodos (Paxos, Raft). Alta latencia en redes distribuidas.

**Sistemas**: etcd, ZooKeeper, CockroachDB, Google Spanner.

### Consistencia Secuencial

Todas las operaciones aparecen ejecutadas en algún orden secuencial que es consistente con el orden en cada proceso individual. No garantiza que el orden global refleje el tiempo real.

```
Proceso 1: escribe A=1, luego B=2
Proceso 2: lee B=2, luego A=0  ← posible (A=1 no ha propagado aún)

El orden global puede ser: B=2, A=1, pero visto desde P2 parece: B=2, A=0
No es linearizable, pero es secuencialmente consistente
```

### Consistencia Causal

Las operaciones causalmente relacionadas (A causa B) se ven en orden. Las operaciones no relacionadas pueden verse en cualquier orden.

```
Usuario publica post → el post existe para quien lo ve
Usuario comenta post → el comentario aparece después del post (causalmente relacionado)
Pero: dos posts sin relación causal pueden verse en diferente orden por diferentes nodos
```

**Sistemas**: MongoDB, algunas configuraciones de DynamoDB. Es el mejor balance entre consistencia y rendimiento para muchos casos reales.

### Consistencia Eventual

Si no hay nuevas escrituras, eventualmente todos los nodos convergen al mismo valor. No hay garantía de cuándo.

```
Nodo A: x = 1 (escritura reciente)
Nodo B: x = 0 (aún no recibió la actualización)

Garantía: en algún momento (sin nuevas escrituras), ambos nodos dirán x = 1
Sin garantía de cuánto tiempo tarda (puede ser milisegundos o segundos)
```

**Sistemas**: DNS, Cassandra con nivel de consistencia ONE, DynamoDB con eventual reads.

### Read-Your-Writes

Un caso especial importante: después de escribir, **tú mismo** siempre lees tu escritura. Otros usuarios podrían no verla aún.

```
Usuario X escribe su nombre: "Luis García"
Usuario X lee su perfil: ve "Luis García"  ✅
Usuario Y lee el perfil de X: puede ver "Luis" (versión anterior) ❌ temporalmente

Implementación común: sticky sessions (siempre leer del mismo nodo donde escribiste)
o leer con token de versión que el cliente lleva
```

## CRDT: Convergencia sin coordinación

Los **CRDT (Conflict-free Replicated Data Types)** son estructuras de datos diseñadas para que múltiples nodos puedan modificarlas en paralelo y converger automáticamente al mismo estado sin coordinación.

```
Contador CRDT (GCounter):
Nodo A: [A=3, B=0]  (incrementó 3 veces)
Nodo B: [A=0, B=2]  (incrementó 2 veces)

Merge: toma el máximo de cada slot → [A=3, B=2]
Valor total: 3 + 2 = 5

Este merge es:
- Conmutativo: merge(A,B) = merge(B,A)
- Asociativo:  merge(merge(A,B),C) = merge(A,merge(B,C))
- Idempotente: merge(A,A) = A
```

Tipos de CRDT:
- **G-Counter**: solo incrementa
- **PN-Counter**: increment y decrement
- **G-Set**: solo añade elementos (no elimina)
- **2P-Set**: añade y elimina (con tombstones)
- **LWW-Register**: Last Write Wins con timestamp
- **OR-Set**: add y remove correctos con UUIDs únicos

Usados en: sistemas de colaboración en tiempo real (Google Docs), carritos de compra distribuidos, contadores de analytics.

## Decisiones prácticas

```
¿Qué modelo necesita mi sistema?

Dinero, inventario, reservas de recursos escasos:
→ Linearizabilidad o transacciones distribuidas (2PC)
→ Precio: latencia alta, baja disponibilidad bajo partición

Redes sociales, feeds, notificaciones:
→ Consistencia eventual
→ Está bien que un like tarde en aparecer para todos

Sesiones de usuario, lectura de tu propio perfil:
→ Read-Your-Writes
→ Buen balance entre experiencia y disponibilidad

Catálogos de producto, precios:
→ Consistencia causal o eventual con TTL corto
→ Está bien que el precio tarde 5 segundos en propagarse

Configuración de servicios:
→ Linearizabilidad (etcd, ZooKeeper)
→ La configuración incorrecta puede ser catastrófica
```

El error más común: asumir que consistencia eventual es siempre aceptable porque "es solo un momento". En sistemas financieros o de inventario, ese "momento" puede costar dinero real. Elige el modelo de consistencia según las consecuencias del negocio, no según el rendimiento por defecto.
