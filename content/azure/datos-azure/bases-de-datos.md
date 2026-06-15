---
title: "Bases de Datos en Azure"
description: "Azure SQL Database, Cosmos DB y Azure Cache for Redis: configuración, acceso desde Python y patrones de diseño."
topic: "Almacenamiento y Bases de Datos en Azure"
tags: ["azure", "azure-sql", "cosmos-db", "redis", "postgresql", "bases-de-datos", "python"]
date: 2026-06-12
order: 2
---

## Azure SQL Database

SQL Server gestionado: parches, backups, alta disponibilidad, escalado — todo automático.

```bash
# Crear servidor lógico y base de datos
az sql server create \
  --name sql-servidor-demo \
  --resource-group rg-demo \
  --location eastus \
  --admin-user sqladmin \
  --admin-password "P@ssw0rd1234!"    # mejor usar Key Vault

az sql db create \
  --resource-group rg-demo \
  --server sql-servidor-demo \
  --name db-ecommerce \
  --service-objective GP_Gen5_2 \     # 2 vCores, General Purpose
  --backup-storage-redundancy Zone \
  --zone-redundant true               # requiere Business Critical o Premium

# Service Objectives (tiers de cómputo):
#   Basic:              5 DTUs, 2 GB — dev/test pequeño
#   S0/S1/S2..S12:     10-3000 DTUs — standard workloads
#   P1..P15:            125-4000 DTUs — premium, in-memory OLTP
#   GP_Gen5_2/4/8/16:  vCores General Purpose (recomendado)
#   BC_Gen5_2/4..:     vCores Business Critical (SSD local, mayor SLA)
#   Hyperscale:         hasta 100 TB, escala horizontal de lecturas

# Serverless: autopausa y escala automática (ideal para dev/test)
az sql db create \
  --resource-group rg-demo \
  --server sql-servidor-demo \
  --name db-dev \
  --compute-model Serverless \
  --auto-pause-delay 60 \             # pausa tras 60 min de inactividad
  --min-capacity 0.5 \
  --capacity 2

# Regla de firewall: permitir IPs específicas
az sql server firewall-rule create \
  --resource-group rg-demo \
  --server sql-servidor-demo \
  --name AllowMyIP \
  --start-ip-address 203.0.113.10 \
  --end-ip-address 203.0.113.10

# Permitir servicios de Azure (App Service, Functions, etc.)
az sql server firewall-rule create \
  --resource-group rg-demo \
  --server sql-servidor-demo \
  --name AllowAzureServices \
  --start-ip-address 0.0.0.0 \
  --end-ip-address 0.0.0.0
```

### Conexión desde Python

```python
import pyodbc
import struct
from azure.identity import DefaultAzureCredential

SERVER   = "sql-servidor-demo.database.windows.net"
DATABASE = "db-ecommerce"

# Opción 1: autenticación con contraseña (NO recomendado en producción)
conn_str = (
    f"Driver={{ODBC Driver 18 for SQL Server}};"
    f"Server={SERVER};"
    f"Database={DATABASE};"
    f"UID=sqladmin;PWD=P@ssw0rd1234!;"
    f"Encrypt=yes;TrustServerCertificate=no;"
)

# Opción 2: Managed Identity / DefaultAzureCredential (recomendado)
def get_connection_managed_identity():
    credential = DefaultAzureCredential()
    token = credential.get_token("https://database.windows.net/.default")
    token_bytes = token.token.encode("UTF-16-LE")
    token_struct = struct.pack(f"<I{len(token_bytes)}s", len(token_bytes), token_bytes)

    conn = pyodbc.connect(
        f"Driver={{ODBC Driver 18 for SQL Server}};"
        f"Server={SERVER};Database={DATABASE};",
        attrs_before={1256: token_struct}   # SQL_COPT_SS_ACCESS_TOKEN
    )
    return conn

# Con SQLAlchemy + azure-identity
from sqlalchemy import create_engine, text
from sqlalchemy.engine import URL

connection_url = URL.create(
    "mssql+pyodbc",
    username="sqladmin",
    password="P@ssw0rd1234!",
    host=SERVER,
    database=DATABASE,
    query={"driver": "ODBC Driver 18 for SQL Server", "Encrypt": "yes"}
)
engine = create_engine(connection_url, pool_pre_ping=True, pool_size=5, max_overflow=10)

with engine.connect() as conn:
    result = conn.execute(text("SELECT @@VERSION"))
    print(result.fetchone()[0])
```

### Azure Database for PostgreSQL — Flexible Server

```bash
# PostgreSQL gestionado (Flexible Server — la versión recomendada)
az postgres flexible-server create \
  --resource-group rg-demo \
  --name pg-demo-server \
  --location eastus \
  --sku-name Standard_D4s_v3 \
  --tier GeneralPurpose \
  --storage-size 128 \
  --version 16 \
  --admin-user pgadmin \
  --admin-password "P@ssw0rd1234!" \
  --high-availability ZoneRedundant \   # standby en otra zona
  --backup-retention 7 \
  --geo-redundant-backup Enabled

# Habilitar extensiones
az postgres flexible-server parameter set \
  --resource-group rg-demo \
  --server-name pg-demo-server \
  --name azure.extensions \
  --value "pgvector,pg_stat_statements,uuid-ossp"
```

```python
# psycopg2 o asyncpg para PostgreSQL
import psycopg2
from psycopg2.extras import RealDictCursor

conn = psycopg2.connect(
    host="pg-demo-server.postgres.database.azure.com",
    database="midb",
    user="pgadmin@pg-demo-server",
    password="P@ssw0rd1234!",
    sslmode="require"
)

with conn.cursor(cursor_factory=RealDictCursor) as cur:
    cur.execute("SELECT id, name, email FROM users WHERE active = %s LIMIT %s", (True, 10))
    users = cur.fetchall()
    for user in users:
        print(dict(user))
```

## Cosmos DB — Base de datos global NoSQL

```bash
# Crear cuenta de Cosmos DB (multi-modelo)
az cosmosdb create \
  --name cosmos-demo-unique \
  --resource-group rg-demo \
  --locations regionName=eastus failoverPriority=0 isZoneRedundant=true \
  --locations regionName=westeurope failoverPriority=1 isZoneRedundant=false \
  --default-consistency-level Session \
  --enable-multiple-write-locations true \   # escritura multi-región activa
  --kind GlobalDocumentDB   # API: Core (SQL), MongoDB, Cassandra, Gremlin, Table

# APIs disponibles:
#   Core (SQL):  consultas SQL sobre documentos JSON — la más usada
#   MongoDB:     compatibilidad con MongoDB wire protocol
#   Cassandra:   compatibilidad con CQL (Cassandra Query Language)
#   Gremlin:     grafos con el lenguaje Gremlin
#   Table:       compatible con Azure Table Storage

# Crear database y container
az cosmosdb sql database create \
  --account-name cosmos-demo-unique \
  --resource-group rg-demo \
  --name ecommerce-db

az cosmosdb sql container create \
  --account-name cosmos-demo-unique \
  --resource-group rg-demo \
  --database-name ecommerce-db \
  --name orders \
  --partition-key-path "/customerId" \    # clave de partición — crítica para el rendimiento
  --throughput 400                          # RU/s (Request Units por segundo)
  # Provisioned throughput: pagas por RU/s fijo
  # Serverless: pagas por RU consumidas (mejor para cargas intermitentes)
```

### Modelo de datos de Cosmos DB

```
Clave de partición — el elemento más importante del diseño:
  - Todos los documentos con la misma partition key van al mismo nodo físico
  - Las consultas sin filtro en la partition key son cross-partition → caras
  - Elegir una key con alta cardinalidad y distribución uniforme

  ✓ customerId, userId, tenantId, deviceId
  ✗ status (pocos valores → particiones calientes)
  ✗ createdAt (inserción secuencial → hot partition)

Request Units (RU):
  Cosmos cobra en RU, no en tiempo de CPU.
  Leer 1 KB = 1 RU
  Escribir 1 KB ≈ 5 RU
  Consulta sin índice = más RU
  → Modelar para minimizar RU por operación frecuente
```

```python
from azure.cosmos import CosmosClient, PartitionKey, exceptions
from azure.identity import DefaultAzureCredential
import uuid

ACCOUNT_URI = "https://cosmos-demo-unique.documents.azure.com:443/"

# Autenticación con Managed Identity (recomendado)
credential = DefaultAzureCredential()
client = CosmosClient(url=ACCOUNT_URI, credential=credential)

database = client.get_database_client("ecommerce-db")
container = database.get_container_client("orders")

# Crear/reemplazar documento
order = {
    "id": str(uuid.uuid4()),
    "customerId": "customer-001",       # partition key
    "items": [
        {"productId": "prod-123", "quantity": 2, "price": 29.99},
        {"productId": "prod-456", "quantity": 1, "price": 149.00}
    ],
    "total": 208.98,
    "status": "pending",
    "createdAt": "2026-06-12T10:00:00Z"
}
container.upsert_item(order)

# Leer por ID y partition key (1 RU — más eficiente)
item = container.read_item(
    item=order["id"],
    partition_key="customer-001"
)
print(item["total"])

# Consulta SQL (siempre filtrar por partition key cuando sea posible)
query = "SELECT * FROM c WHERE c.customerId = @customerId AND c.status = @status"
items = container.query_items(
    query=query,
    parameters=[
        {"name": "@customerId", "value": "customer-001"},
        {"name": "@status",     "value": "pending"}
    ],
    partition_key="customer-001"   # evitar cross-partition scan
)
for item in items:
    print(item["id"], item["total"])

# Patch (actualización parcial — evita leer y reescribir todo el documento)
from azure.cosmos.models import PatchOperation
container.patch_item(
    item=order["id"],
    partition_key="customer-001",
    patch_operations=[
        {"op": "replace", "path": "/status", "value": "shipped"},
        {"op": "add",     "path": "/shippedAt", "value": "2026-06-13T08:00:00Z"}
    ]
)

# Eliminación condicional (ETag — optimistic concurrency)
try:
    container.delete_item(
        item=order["id"],
        partition_key="customer-001",
        etag=item["_etag"],
        match_condition="IfMatch"
    )
except exceptions.CosmosAccessConditionFailedError:
    print("El documento fue modificado por otro proceso")
```

## Azure Cache for Redis

```bash
# Crear instancia Redis
az redis create \
  --name redis-demo-unique \
  --resource-group rg-demo \
  --location eastus \
  --sku Standard \
  --vm-size c1 \            # c0=250MB, c1=1GB, c2=6GB ... c6=53GB
  --redis-version 7

# SKUs:
#   Basic:    sin SLA, sin réplica — solo desarrollo
#   Standard: réplica, SLA 99.9%
#   Premium:  clustering, persistencia, VNet, geo-replicación

# Obtener connection string
az redis show \
  --name redis-demo-unique \
  --resource-group rg-demo \
  --query "{host:hostName, port:sslPort}" -o json

az redis list-keys \
  --name redis-demo-unique \
  --resource-group rg-demo \
  --query primaryKey -o tsv
```

```python
import redis
import json
import functools
from datetime import timedelta

# Conexión con TLS (obligatorio en Azure Redis)
r = redis.Redis(
    host="redis-demo-unique.redis.cache.windows.net",
    port=6380,
    password="<primary-key>",
    ssl=True,
    decode_responses=True,
    socket_timeout=5,
    socket_connect_timeout=5,
    retry_on_timeout=True
)

# --- Caché básica ---
r.set("user:001:profile", json.dumps({"name": "Ana", "email": "ana@ejemplo.com"}), ex=3600)
user = json.loads(r.get("user:001:profile") or "{}")

# --- Decorator de caché ---
def cache_result(key_template: str, ttl: int = 300):
    def decorator(func):
        @functools.wraps(func)
        def wrapper(*args, **kwargs):
            key = key_template.format(*args, **kwargs)
            cached = r.get(key)
            if cached:
                return json.loads(cached)
            result = func(*args, **kwargs)
            r.setex(key, ttl, json.dumps(result))
            return result
        return wrapper
    return decorator

@cache_result("product:{0}:details", ttl=600)
def get_product(product_id: str) -> dict:
    # consulta costosa a la base de datos
    return {"id": product_id, "name": "...", "price": 29.99}

# --- Sesiones web ---
import secrets

def create_session(user_id: str, ttl: int = 86400) -> str:
    session_id = secrets.token_urlsafe(32)
    r.hset(f"session:{session_id}", mapping={"user_id": user_id, "created_at": "2026-06-12"})
    r.expire(f"session:{session_id}", ttl)
    return session_id

def get_session(session_id: str) -> dict | None:
    data = r.hgetall(f"session:{session_id}")
    return data if data else None

def invalidate_session(session_id: str):
    r.delete(f"session:{session_id}")

# --- Rate Limiting ---
def is_rate_limited(client_ip: str, max_requests: int = 100, window: int = 60) -> bool:
    key = f"rate:{client_ip}:{window}"
    pipeline = r.pipeline()
    pipeline.incr(key)
    pipeline.expire(key, window)
    count, _ = pipeline.execute()
    return count > max_requests

# --- Leaderboard con Sorted Sets ---
r.zadd("leaderboard:game-001", {"player:001": 15000, "player:002": 12500, "player:003": 18000})

# Top 10 jugadores (mayor a menor)
top10 = r.zrevrange("leaderboard:game-001", 0, 9, withscores=True)
for rank, (player, score) in enumerate(top10, 1):
    print(f"#{rank} {player}: {int(score)} pts")

# Ranking de un jugador
rank = r.zrevrank("leaderboard:game-001", "player:002")
print(f"Ranking de player:002: #{rank + 1}")

# Actualizar puntuación
r.zincrby("leaderboard:game-001", 500, "player:002")

# --- Pub/Sub para notificaciones en tiempo real ---
# Publisher
r.publish("notifications:user:001", json.dumps({"type": "order_shipped", "order_id": "ord-123"}))

# Subscriber (en otro proceso/hilo)
pubsub = r.pubsub()
pubsub.subscribe("notifications:user:001")
for message in pubsub.listen():
    if message["type"] == "message":
        data = json.loads(message["data"])
        print(f"Notificación recibida: {data}")
```
