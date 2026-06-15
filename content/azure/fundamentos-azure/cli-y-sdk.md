---
title: "CLI, SDK y Primeros Recursos"
description: "Instalar y usar az CLI, autenticar desde Python con azure-identity, y crear tu primer recurso desde código."
topic: "Fundamentos de Azure"
tags: ["azure-cli", "azure-sdk", "python", "autenticacion", "resource-group", "az"]
date: 2026-06-12
order: 1
---

## Azure CLI

La interfaz de línea de comandos para gestionar cualquier recurso de Azure.

```bash
# Instalar en Windows (winget)
winget install Microsoft.AzureCLI

# Instalar en macOS
brew install azure-cli

# Instalar en Linux (Debian/Ubuntu)
curl -sL https://aka.ms/InstallAzureCLIDeb | sudo bash

# Verificar instalación
az version

# Iniciar sesión (abre el navegador)
az login

# Iniciar sesión en un tenant específico
az login --tenant <tenant-id>

# Ver suscripciones disponibles
az account list --output table

# Seleccionar suscripción activa
az account set --subscription "Mi Suscripción"

# Ver suscripción activa
az account show
```

## Conceptos de la CLI

```bash
# Patrón general: az <grupo> <subgrupo> <comando> --parámetros

# Grupos de recursos
az group create --name "rg-demo" --location "eastus"
az group list --output table
az group delete --name "rg-demo" --yes --no-wait   # --no-wait: no esperar confirmación

# Output formats: json (default), table, tsv, yaml, jsonc
az group list --output table
az group list --query "[?location=='eastus'].name" --output tsv  # JMESPath query

# Variables de entorno para evitar repetir parámetros
export AZURE_DEFAULTS_GROUP="rg-demo"
export AZURE_DEFAULTS_LOCATION="eastus"
az storage account create --name "mystorage"  # usa el grupo y location por defecto

# Configuración persistente
az configure --defaults group=rg-demo location=eastus
```

## Gestión de recursos con az CLI

```bash
# Virtual Machine básica
az vm create \
  --resource-group rg-demo \
  --name vm-ubuntu \
  --image Ubuntu2204 \
  --size Standard_B2s \
  --admin-username azureuser \
  --generate-ssh-keys \
  --public-ip-sku Standard

# Conectar por SSH
az vm show -g rg-demo -n vm-ubuntu --show-details --query publicIps -o tsv
ssh azureuser@<ip>

# Iniciar / detener / eliminar VM
az vm start  -g rg-demo -n vm-ubuntu
az vm stop   -g rg-demo -n vm-ubuntu
az vm delete -g rg-demo -n vm-ubuntu --yes

# Storage account
az storage account create \
  --name "stdemounique123" \
  --resource-group rg-demo \
  --sku Standard_LRS \
  --kind StorageV2 \
  --access-tier Hot

# App Service (plan + web app)
az appservice plan create \
  --name plan-demo \
  --resource-group rg-demo \
  --sku B1 \
  --is-linux

az webapp create \
  --name myapp-unique-name \
  --resource-group rg-demo \
  --plan plan-demo \
  --runtime "PYTHON:3.11"
```

## Azure SDK para Python

```bash
pip install azure-identity azure-mgmt-resource azure-mgmt-compute \
            azure-mgmt-storage azure-storage-blob azure-keyvault-secrets
```

### Autenticación

```python
from azure.identity import (
    DefaultAzureCredential,
    AzureCliCredential,
    ClientSecretCredential,
    ManagedIdentityCredential
)

# DefaultAzureCredential — prueba en orden:
# 1. Variables de entorno (AZURE_CLIENT_ID, etc.)
# 2. Workload Identity (AKS)
# 3. Managed Identity
# 4. Azure CLI (az login)
# 5. Azure PowerShell
# → Ideal: mismo código funciona en local y en producción
credential = DefaultAzureCredential()

# Solo az CLI (desarrollo local)
credential = AzureCliCredential()

# Service Principal (CI/CD, no en producción de preferencia)
credential = ClientSecretCredential(
    tenant_id="...",
    client_id="...",          # Application (client) ID del app registration
    client_secret="..."       # Secreto — mejor cargar desde Key Vault o env var
)

# Managed Identity (en VMs, Functions, AKS — sin secretos)
credential = ManagedIdentityCredential()
# Si tienes varias identidades asignadas:
credential = ManagedIdentityCredential(client_id="<user-assigned-mi-client-id>")
```

### Gestionar recursos con el SDK

```python
from azure.identity import DefaultAzureCredential
from azure.mgmt.resource import ResourceManagementClient
from azure.mgmt.storage import StorageManagementClient
from azure.mgmt.storage.models import StorageAccountCreateParameters, Sku, Kind

SUBSCRIPTION_ID = "00000000-0000-0000-0000-000000000000"
RESOURCE_GROUP  = "rg-demo"
LOCATION        = "eastus"

credential = DefaultAzureCredential()

# --- Grupo de recursos ---
resource_client = ResourceManagementClient(credential, SUBSCRIPTION_ID)

rg = resource_client.resource_groups.create_or_update(
    RESOURCE_GROUP,
    {"location": LOCATION, "tags": {"env": "demo", "owner": "equipo-backend"}}
)
print(f"Grupo creado: {rg.name} en {rg.location}")

# Listar todos los grupos
for group in resource_client.resource_groups.list():
    print(f"  {group.name} ({group.location})")

# --- Storage Account ---
storage_client = StorageManagementClient(credential, SUBSCRIPTION_ID)

poller = storage_client.storage_accounts.begin_create(
    RESOURCE_GROUP,
    "stdemounique123",
    StorageAccountCreateParameters(
        sku=Sku(name="Standard_LRS"),
        kind=Kind.STORAGE_V2,
        location=LOCATION,
        tags={"env": "demo"},
        allow_blob_public_access=False,   # no acceso público anónimo
        minimum_tls_version="TLS1_2"
    )
)
account = poller.result()   # esperar hasta que se cree
print(f"Storage creado: {account.name}")
```

## Infraestructura como código con Bicep

Bicep es el lenguaje de IaC nativo de Azure (alternativa a ARM JSON, más legible).

```bicep
// main.bicep
param location string = resourceGroup().location
param appName string
param sku string = 'B1'

resource appServicePlan 'Microsoft.Web/serverfarms@2023-01-01' = {
  name: 'plan-${appName}'
  location: location
  sku: {
    name: sku
  }
  kind: 'linux'
  properties: {
    reserved: true   // obligatorio para Linux
  }
}

resource webApp 'Microsoft.Web/sites@2023-01-01' = {
  name: appName
  location: location
  properties: {
    serverFarmId: appServicePlan.id
    siteConfig: {
      linuxFxVersion: 'PYTHON|3.11'
      appSettings: [
        {
          name: 'WEBSITE_RUN_FROM_PACKAGE'
          value: '1'
        }
      ]
    }
    httpsOnly: true
  }
}

output webAppUrl string = 'https://${webApp.properties.defaultHostName}'
```

```bash
# Desplegar Bicep
az deployment group create \
  --resource-group rg-demo \
  --template-file main.bicep \
  --parameters appName=mi-app-unica

# Previsualizar cambios antes de aplicar
az deployment group what-if \
  --resource-group rg-demo \
  --template-file main.bicep \
  --parameters appName=mi-app-unica

# Validar sintaxis sin desplegar
az bicep build --file main.bicep
```

## Variables de entorno y configuración local

```bash
# Para autenticación de Service Principal en local:
export AZURE_TENANT_ID="..."
export AZURE_CLIENT_ID="..."
export AZURE_CLIENT_SECRET="..."
export AZURE_SUBSCRIPTION_ID="..."

# Con .env (usar python-dotenv en desarrollo)
# NUNCA commitear .env al repositorio
```

```python
# config.py
import os
from dotenv import load_dotenv

load_dotenv()

AZURE_SUBSCRIPTION_ID = os.environ["AZURE_SUBSCRIPTION_ID"]
RESOURCE_GROUP        = os.environ.get("AZURE_RESOURCE_GROUP", "rg-default")
```

## Comandos útiles del día a día

```bash
# Ver todos los recursos de un grupo
az resource list -g rg-demo --output table

# Obtener el ID de un recurso
az webapp show -g rg-demo -n myapp --query id -o tsv

# Mover un recurso a otro grupo
az resource move \
  --destination-group rg-nuevo \
  --ids $(az webapp show -g rg-demo -n myapp --query id -o tsv)

# Exportar la plantilla ARM de un grupo existente (ingeniería inversa)
az group export --name rg-demo --output json > template.json

# Ver logs de una aplicación en tiempo real
az webapp log tail -g rg-demo -n myapp

# Cost analysis: cuánto lleva gastado este mes
az consumption usage list \
  --billing-period-name 202506 \
  --output table

# Extensiones útiles de az CLI
az extension add --name application-insights
az extension add --name aks-preview
az extension add --name containerapp
```
