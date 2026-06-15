---
title: "Azure Blob Storage"
description: "Tiers de acceso, SAS tokens, lifecycle policies, Python SDK y servir archivos estáticos con CDN."
topic: "Almacenamiento y Bases de Datos en Azure"
tags: ["azure", "blob-storage", "storage", "sas", "cdn", "python-sdk", "lifecycle", "tier"]
date: 2026-06-12
order: 1
---

## Conceptos fundamentales

```
Storage Account → Container → Blob
  (cuenta)         (directorio)  (archivo)

Tipos de blob:
  Block Blob:  archivos de uso general. Hasta 190.7 TB.
               Ideal: imágenes, vídeos, documentos, datasets, backups.
  Append Blob: optimizado para añadir datos al final. Ideal para logs.
  Page Blob:   acceso aleatorio de lectura/escritura. Usado por discos de VMs.

Tipos de storage account:
  General-purpose v2 (GPv2):  el estándar actual. Soporta todos los tiers y servicios.
  Azure Data Lake Storage Gen2: GPv2 + jerarquía de directorios real (para Big Data).
  Premium Block Blobs:          SSD para blobs de latencia muy baja.
```

## Tiers de acceso

```
Hot:    acceso frecuente. Mayor coste de almacenamiento, menor coste por lectura.
        $0.018/GB/mes almacenamiento, $0.004/10k operaciones de lectura.

Cool:   acceso infrecuente (< 1 vez/mes). Menor coste de almacenamiento.
        $0.01/GB/mes almacenamiento, $0.01/10k lecturas.
        Coste de retirada: $0.01/GB.
        Mínimo 30 días.

Cold:   acceso muy infrecuente (< 1 vez/90 días).
        $0.0035/GB/mes, $0.05/10k lecturas. Mínimo 90 días.

Archive: almacenamiento a largo plazo. Los blobs están "hidratados" antes de leer.
         $0.001/GB/mes, latencia de rehidratación de 1-15 horas.
         Coste de retirada muy alto. Para backups de 7+ años.

Regla práctica:
  Acceso frecuente → Hot
  Logs del mes pasado → Cool
  Backups de hace 3-6 meses → Cold
  Archivado legal/compliance → Archive
```

## Crear y gestionar con CLI

```bash
# Crear storage account
az storage account create \
  --name stmidatounique123 \
  --resource-group rg-demo \
  --sku Standard_LRS \
  --kind StorageV2 \
  --access-tier Hot \
  --allow-blob-public-access false \
  --min-tls-version TLS1_2 \
  --enable-hierarchical-namespace false  # true para Data Lake Gen2

# Redundancia (replication):
#   LRS:  3 copias en el mismo datacenter (más barato)
#   ZRS:  3 copias en zonas de disponibilidad distintas
#   GRS:  LRS + copia asíncrona en región par (failover gestionado)
#   GZRS: ZRS + copia en región par (máxima disponibilidad)

# Crear container
az storage container create \
  --name uploads \
  --account-name stmidatounique123 \
  --auth-mode login \
  --public-access off   # sin acceso anónimo

# Subir archivo
az storage blob upload \
  --container-name uploads \
  --file ./report.pdf \
  --name "reports/2026/report-june.pdf" \
  --account-name stmidatounique123 \
  --tier Cool \
  --auth-mode login

# Listar blobs
az storage blob list \
  --container-name uploads \
  --account-name stmidatounique123 \
  --prefix "reports/" \
  --output table \
  --auth-mode login

# Cambiar tier de un blob
az storage blob set-tier \
  --container-name uploads \
  --name "reports/2024/report-old.pdf" \
  --tier Archive \
  --account-name stmidatounique123

# Rehidratar un blob de Archive a Hot
az storage blob set-tier \
  --container-name uploads \
  --name "reports/2024/report-old.pdf" \
  --tier Hot \
  --rehydrate-priority Standard \   # Standard (15h) o High (1h)
  --account-name stmidatounique123
```

## Python SDK

```python
from azure.identity import DefaultAzureCredential
from azure.storage.blob import (
    BlobServiceClient, BlobClient, ContainerClient,
    ContentSettings, StandardBlobTier, generate_blob_sas, BlobSasPermissions
)
from datetime import datetime, timezone, timedelta
import os

ACCOUNT_NAME = "stmidatounique123"
ACCOUNT_URL  = f"https://{ACCOUNT_NAME}.blob.core.windows.net"

credential = DefaultAzureCredential()
service_client = BlobServiceClient(account_url=ACCOUNT_URL, credential=credential)

# Crear container
container = service_client.create_container("uploads")

# Subir un archivo
with open("report.pdf", "rb") as f:
    blob_client = service_client.get_blob_client("uploads", "reports/report.pdf")
    blob_client.upload_blob(
        f,
        overwrite=True,
        content_settings=ContentSettings(content_type="application/pdf"),
        standard_blob_tier=StandardBlobTier.COOL
    )

# Subir texto/bytes directamente
blob_client = service_client.get_blob_client("uploads", "data/config.json")
blob_client.upload_blob(
    b'{"version": 1}',
    overwrite=True,
    content_settings=ContentSettings(content_type="application/json")
)

# Descargar un blob
with open("descargado.pdf", "wb") as f:
    data = blob_client.download_blob()
    data.readinto(f)

# Descargar como bytes
content = blob_client.download_blob().readall()

# Listar blobs con prefijo
container_client = service_client.get_container_client("uploads")
for blob in container_client.list_blobs(name_starts_with="reports/2026/"):
    print(f"  {blob.name}  ({blob.size:,} bytes)  tier={blob.blob_tier}")

# Copiar blob entre containers
source_url = f"{ACCOUNT_URL}/source-container/archivo.pdf"
dest_client = service_client.get_blob_client("dest-container", "archivo.pdf")
dest_client.start_copy_from_url(source_url)

# Borrar blob
blob_client.delete_blob(delete_snapshots="include")
```

## SAS Tokens — acceso temporal sin credenciales

```python
from azure.storage.blob import generate_blob_sas, BlobSasPermissions
from azure.mgmt.storage import StorageManagementClient

# Obtener la clave de la cuenta (para generar SAS)
storage_mgmt = StorageManagementClient(credential, SUBSCRIPTION_ID)
keys = storage_mgmt.storage_accounts.list_keys(RESOURCE_GROUP, ACCOUNT_NAME)
account_key = keys.keys[0].value

# SAS de blob: URL firmada válida por 1 hora solo para lectura
sas_token = generate_blob_sas(
    account_name=ACCOUNT_NAME,
    container_name="uploads",
    blob_name="reports/report.pdf",
    account_key=account_key,
    permission=BlobSasPermissions(read=True),
    expiry=datetime.now(timezone.utc) + timedelta(hours=1)
)
sas_url = f"{ACCOUNT_URL}/uploads/reports/report.pdf?{sas_token}"
print(f"URL temporal (1h): {sas_url}")

# SAS de container: permite subir cualquier blob al container por 24h
from azure.storage.blob import generate_container_sas, ContainerSasPermissions

container_sas = generate_container_sas(
    account_name=ACCOUNT_NAME,
    container_name="uploads",
    account_key=account_key,
    permission=ContainerSasPermissions(read=True, write=True, list=True),
    expiry=datetime.now(timezone.utc) + timedelta(hours=24)
)

# User Delegation SAS (más seguro — usa Entra ID, no la clave de cuenta)
from azure.storage.blob import generate_blob_sas, UserDelegationKey

# Obtener clave de delegación (válida hasta 7 días)
delegation_key = service_client.get_user_delegation_key(
    key_start_time=datetime.now(timezone.utc),
    key_expiry_time=datetime.now(timezone.utc) + timedelta(hours=1)
)
```

## Lifecycle Management — automatizar el cambio de tier

```bash
# Política: mover a Cool después de 30 días, a Archive después de 90, borrar tras 365
az storage account management-policy create \
  --account-name stmidatounique123 \
  --resource-group rg-demo \
  --policy '{
    "rules": [
      {
        "name": "lifecycle-policy",
        "enabled": true,
        "type": "Lifecycle",
        "definition": {
          "filters": {
            "blobTypes": ["blockBlob"],
            "prefixMatch": ["uploads/"]
          },
          "actions": {
            "baseBlob": {
              "tierToCool":    { "daysAfterModificationGreaterThan": 30 },
              "tierToArchive": { "daysAfterModificationGreaterThan": 90 },
              "delete":        { "daysAfterModificationGreaterThan": 365 }
            },
            "snapshot": {
              "delete": { "daysAfterCreationGreaterThan": 30 }
            }
          }
        }
      }
    ]
  }'
```

## Sitio web estático + Azure CDN

```bash
# Habilitar hosting de sitio web estático en la storage account
az storage blob service-properties update \
  --account-name stmidatounique123 \
  --static-website \
  --index-document index.html \
  --404-document 404.html

# El container $web se crea automáticamente
# Subir el build de tu SPA
az storage blob upload-batch \
  --source ./dist \
  --destination '$web' \
  --account-name stmidatounique123 \
  --overwrite true

# Ver la URL del sitio
az storage account show \
  --name stmidatounique123 \
  --query primaryEndpoints.web -o tsv

# Crear Azure CDN profile + endpoint para caché global y dominio personalizado
az cdn profile create \
  --name cdn-misitio \
  --resource-group rg-demo \
  --sku Standard_Microsoft

az cdn endpoint create \
  --name misitio-cdn \
  --profile-name cdn-misitio \
  --resource-group rg-demo \
  --origin stmidatounique123.z13.web.core.windows.net \
  --origin-host-header stmidatounique123.z13.web.core.windows.net \
  --enable-compression true

# Limpiar la caché del CDN tras un despliegue
az cdn endpoint purge \
  --content-paths "/*" \
  --name misitio-cdn \
  --profile-name cdn-misitio \
  --resource-group rg-demo
```
