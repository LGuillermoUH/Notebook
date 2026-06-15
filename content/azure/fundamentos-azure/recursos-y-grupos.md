---
title: "Recursos, Grupos y RBAC"
description: "Organizar recursos con grupos, tags y locks. Controlar el acceso con RBAC y entender las Managed Identities."
topic: "Fundamentos de Azure"
tags: ["azure", "resource-group", "rbac", "tags", "locks", "managed-identity", "iam", "policy"]
date: 2026-06-12
order: 2
---

## Grupos de recursos: buenas prácticas

```
Agrupar por ciclo de vida, no por tipo de recurso:
  ✓  rg-ecommerce-prod   (todos los recursos del ecommerce en producción)
  ✓  rg-ecommerce-dev    (entorno de desarrollo — se puede borrar fácilmente)
  ✗  rg-virtual-machines (agrupar por tipo → mezcla proyectos, difícil de gestionar)

Convención de nombres:
  Prefijos de tipo:  rg- (grupo), vm- (VM), st (storage), kv- (key vault), aks- (kubernetes)
  Sufijos de entorno: -prod, -staging, -dev, -test
  
  Ejemplos:
    rg-analytics-prod
    vm-jumpbox-prod
    stanalyticsdata001          (storage: no permite guiones en el nombre)
    kv-analytics-prod
    aks-backend-prod

Nombres únicos globalmente (Azure los verifica):
  Storage accounts: 3-24 caracteres, solo minúsculas y números
  Key Vault: 3-24 caracteres, letras, números y guiones
  Web Apps: subdomain de azurewebsites.net — único globalmente
```

## Tags — etiquetado de recursos

Los tags son pares clave-valor que se aplican a recursos y grupos para organización y reporting de costes.

```bash
# Añadir tags a un grupo de recursos
az group update \
  --name rg-demo \
  --tags env=prod owner=equipo-backend costcenter=CC-1234 project=ecommerce

# Añadir tags a un recurso específico
az resource tag \
  --ids $(az webapp show -g rg-demo -n myapp --query id -o tsv) \
  --tags version=1.0 criticality=high

# Buscar todos los recursos con un tag específico
az resource list \
  --tag env=prod \
  --output table

# Exportar costes por tag (en Azure Cost Management)
# → En el portal: Cost Management → Cost Analysis → Group by: Tag → env
```

```python
from azure.mgmt.resource import ResourceManagementClient

# Actualizar tags con el SDK
resource_client = ResourceManagementClient(credential, SUBSCRIPTION_ID)
resource_client.resource_groups.update(
    "rg-demo",
    {"tags": {"env": "prod", "owner": "backend", "costcenter": "CC-1234"}}
)
```

## Locks — prevenir borrados accidentales

```bash
# Bloquear un grupo de recursos (ReadOnly o CanNotDelete)
az lock create \
  --name "no-borrar-prod" \
  --lock-type CanNotDelete \
  --resource-group rg-demo

# ReadOnly: nadie puede modificar ni borrar (más restrictivo)
az lock create \
  --name "solo-lectura" \
  --lock-type ReadOnly \
  --resource-group rg-demo

# Ver locks activos
az lock list --resource-group rg-demo --output table

# Eliminar lock (requiere permiso Owner o User Access Administrator)
az lock delete --name "no-borrar-prod" --resource-group rg-demo
```

## RBAC — Control de Acceso Basado en Roles

```
Anatomía de una asignación RBAC:
  [Quién]         [Puede hacer qué]     [Sobre qué]
  Security Principal → Role Definition → Scope

Security Principal:
  Usuario (user@empresa.com)
  Grupo (grupo de Entra ID)
  Service Principal (identidad de una aplicación)
  Managed Identity (identidad automática de un recurso Azure)

Role Definition (roles integrados más usados):
  Owner:             control total + gestionar accesos
  Contributor:       crear/modificar/borrar recursos, NO gestionar accesos
  Reader:            solo lectura
  User Access Admin: gestionar accesos (sin modificar recursos)
  
  Roles específicos de servicio:
  Storage Blob Data Reader/Contributor/Owner
  Key Vault Secrets User/Officer/Administrator
  AcrPull / AcrPush (Azure Container Registry)
  Cognitive Services OpenAI User/Contributor

Scope (ámbito, de mayor a menor):
  Management Group > Subscription > Resource Group > Resource

  Heredancia: un rol asignado en suscripción se hereda en todos sus grupos y recursos.
```

```bash
# Listar asignaciones de roles en un grupo
az role assignment list \
  --resource-group rg-demo \
  --output table

# Asignar Contributor a un usuario en un grupo de recursos
az role assignment create \
  --assignee user@empresa.com \
  --role Contributor \
  --resource-group rg-demo

# Asignar Storage Blob Data Reader a una identidad gestionada
az role assignment create \
  --assignee-object-id <managed-identity-object-id> \
  --assignee-principal-type ServicePrincipal \
  --role "Storage Blob Data Reader" \
  --scope /subscriptions/<sub-id>/resourceGroups/rg-demo/providers/Microsoft.Storage/storageAccounts/stdemounique123

# Revocar asignación
az role assignment delete \
  --assignee user@empresa.com \
  --role Contributor \
  --resource-group rg-demo
```

## Managed Identities — sin credenciales en el código

La forma más segura de que un recurso Azure acceda a otro.

```
System-assigned Managed Identity:
  Ligada al ciclo de vida del recurso (VM, Function, App Service...).
  Si borras la VM, la identidad desaparece.
  Solo puede ser usada por ese recurso.

User-assigned Managed Identity:
  Recurso independiente — puede asignarse a múltiples recursos.
  Persiste aunque se borren los recursos que la usan.
  Útil: misma identidad para un conjunto de funciones o microservicios.
```

```bash
# Habilitar System-assigned MI en una App Service
az webapp identity assign \
  --name myapp \
  --resource-group rg-demo

# Retorna el Principal ID de la identidad creada
PRINCIPAL_ID=$(az webapp identity show \
  --name myapp \
  --resource-group rg-demo \
  --query principalId -o tsv)

# Dar acceso a Key Vault a esa identidad
az keyvault set-policy \
  --name kv-demo \
  --object-id $PRINCIPAL_ID \
  --secret-permissions get list

# Crear una User-assigned MI
az identity create \
  --name mi-backend \
  --resource-group rg-demo

# Asignar la MI a una VM
az vm identity assign \
  --name vm-backend \
  --resource-group rg-demo \
  --identities $(az identity show -g rg-demo -n mi-backend --query id -o tsv)
```

```python
# Usar Managed Identity en código Python
# No hay credenciales hardcodeadas — Azure inyecta el token automáticamente
from azure.identity import ManagedIdentityCredential
from azure.keyvault.secrets import SecretClient

# En una VM, Function o App Service con MI asignada
credential = ManagedIdentityCredential()
client = SecretClient(vault_url="https://kv-demo.vault.azure.net/", credential=credential)

# Obtener un secreto
secret = client.get_secret("DATABASE_CONNECTION_STRING")
db_conn = secret.value   # el valor secreto, nunca en el código fuente
```

## Azure Policy — gobernanza a escala

```bash
# Listar políticas disponibles
az policy definition list --query "[?policyType=='BuiltIn'].displayName" -o tsv | head -20

# Asignar una política integrada: "Allowed locations"
# Solo permite crear recursos en regiones aprobadas
az policy assignment create \
  --name "only-eu-regions" \
  --display-name "Solo regiones de Europa" \
  --policy "e56962a6-4747-49cd-b67b-bf8b01975c4f" \
  --params '{"listOfAllowedLocations": {"value": ["westeurope", "northeurope"]}}' \
  --scope /subscriptions/<subscription-id>

# Políticas comunes para compliance:
# - Requerir tags específicos en todos los recursos
# - No permitir puertos públicos inseguros
# - Forzar cifrado en storage accounts
# - Requerir HTTPS en App Services
# - Prohibir tipos de VM no aprobados
```

## Naming conventions y organización recomendada

```
Estructura recomendada para una empresa mediana:

Management Group: empresa-root
  ├── MG: plataforma (servicios compartidos: redes, identidad, logging)
  └── MG: workloads
        ├── MG: producción
        │    └── Subscription: sub-ecommerce-prod
        │         ├── rg-ecommerce-web-prod
        │         ├── rg-ecommerce-api-prod
        │         └── rg-ecommerce-data-prod
        └── MG: no-producción
             └── Subscription: sub-ecommerce-dev
                  └── rg-ecommerce-dev

Tags mínimos recomendados:
  env:         prod | staging | dev | test
  owner:       equipo o email responsable
  costcenter:  centro de coste para billing
  project:     nombre del proyecto
  criticality: high | medium | low
```
