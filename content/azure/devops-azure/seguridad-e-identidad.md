---
title: "Seguridad e Identidad en Azure"
description: "Key Vault, Microsoft Entra ID, Managed Identities, RBAC, Private Endpoints y redes seguras."
topic: "DevOps y Seguridad en Azure"
tags: ["azure", "key-vault", "entra-id", "managed-identity", "rbac", "private-endpoint", "vnet", "seguridad"]
date: 2026-06-12
order: 2
---

## Azure Key Vault

Almacén centralizado para secretos, claves de cifrado y certificados TLS. Ningún secreto debe estar en el código o variables de entorno sin cifrar.

```bash
# Crear Key Vault (con soft-delete y purge protection para producción)
az keyvault create \
  --name kv-produccion-unique \
  --resource-group rg-demo \
  --location eastus \
  --enable-rbac-authorization true \     # usar RBAC en lugar de access policies
  --enable-soft-delete true \
  --soft-delete-retention-days 90 \
  --enable-purge-protection true \       # no se puede borrar permanentemente en 90 días
  --public-network-access Disabled       # solo acceso por Private Endpoint

# Dar acceso al Key Vault vía RBAC (en lugar de las access policies antiguas)
# Roles disponibles:
#   Key Vault Secrets User      → solo leer secretos (para aplicaciones)
#   Key Vault Secrets Officer   → gestionar secretos (crear/borrar)
#   Key Vault Reader            → ver metadata, no el valor
#   Key Vault Administrator     → control total

az role assignment create \
  --assignee $(az webapp identity show -g rg-demo -n mi-api --query principalId -o tsv) \
  --role "Key Vault Secrets User" \
  --scope $(az keyvault show -n kv-produccion-unique --query id -o tsv)

# Crear secretos
az keyvault secret set \
  --vault-name kv-produccion-unique \
  --name "DATABASE-URL" \
  --value "postgresql://user:pass@servidor/db"

az keyvault secret set \
  --vault-name kv-produccion-unique \
  --name "API-KEY-STRIPE" \
  --value "sk_live_..."

# Leer un secreto (desde CI/CD o debugging)
az keyvault secret show \
  --vault-name kv-produccion-unique \
  --name "DATABASE-URL" \
  --query value -o tsv

# Listar secretos (solo los nombres — los valores siempre están cifrados en tránsito)
az keyvault secret list \
  --vault-name kv-produccion-unique \
  --output table

# Rotación: crear nueva versión de un secreto
az keyvault secret set \
  --vault-name kv-produccion-unique \
  --name "API-KEY-STRIPE" \
  --value "sk_live_nueva_clave..."
# La versión anterior permanece disponible (sin borrar) → rollback seguro

# Ver historial de versiones
az keyvault secret list-versions \
  --vault-name kv-produccion-unique \
  --name "API-KEY-STRIPE" \
  --output table
```

### Key Vault desde Python

```python
from azure.identity import DefaultAzureCredential
from azure.keyvault.secrets import SecretClient
from azure.keyvault.keys import KeyClient
from azure.keyvault.certificates import CertificateClient

VAULT_URL = "https://kv-produccion-unique.vault.azure.net/"
credential = DefaultAzureCredential()

# --- Secretos ---
secrets = SecretClient(vault_url=VAULT_URL, credential=credential)

# Obtener secreto
db_url = secrets.get_secret("DATABASE-URL").value

# Crear/actualizar secreto
secrets.set_secret(
    "MY-SECRET",
    "valor-secreto",
    expires_on=datetime(2027, 6, 12, tzinfo=timezone.utc),   # expiración opcional
    content_type="text/plain",
    tags={"owner": "backend-team"}
)

# Obtener versión específica
secret_v1 = secrets.get_secret("MY-SECRET", version="abc123...")

# Borrar con soft delete (90 días para recuperar)
poller = secrets.begin_delete_secret("MY-SECRET")
poller.wait()

# --- Claves de cifrado ---
keys = KeyClient(vault_url=VAULT_URL, credential=credential)
from azure.keyvault.keys.crypto import CryptographyClient, EncryptionAlgorithm

# Crear clave RSA
rsa_key = keys.create_rsa_key("mi-clave-rsa", size=2048)

# Cifrar con la clave en Key Vault (la clave nunca sale del vault)
crypto_client = CryptographyClient(rsa_key, credential=credential)
ciphertext = crypto_client.encrypt(EncryptionAlgorithm.rsa_oaep, b"datos sensibles")
plaintext  = crypto_client.decrypt(EncryptionAlgorithm.rsa_oaep, ciphertext.ciphertext)

# --- Certificados TLS ---
certs = CertificateClient(vault_url=VAULT_URL, credential=credential)

from azure.keyvault.certificates import CertificatePolicy

# Emitir certificado con Let's Encrypt o DigiCert (integración nativa)
poller = certs.begin_create_certificate(
    "mi-certificado-tls",
    CertificatePolicy.get_default(),   # self-signed por defecto
)
cert = poller.result()
```

### Integrar Key Vault con App Service (sin código)

```bash
# Key Vault References: Azure App Service lee secretos directamente del vault
# Sintaxis en App Settings:
#   @Microsoft.KeyVault(SecretUri=https://kv-demo.vault.azure.net/secrets/DATABASE-URL/)
# o por nombre:
#   @Microsoft.KeyVault(VaultName=kv-demo;SecretName=DATABASE-URL)

az webapp config appsettings set \
  --name mi-api-backend \
  --resource-group rg-demo \
  --settings \
    "DATABASE_URL=@Microsoft.KeyVault(VaultName=kv-produccion-unique;SecretName=DATABASE-URL)" \
    "STRIPE_KEY=@Microsoft.KeyVault(VaultName=kv-produccion-unique;SecretName=API-KEY-STRIPE)"
# La App Service resuelve el secreto automáticamente usando su Managed Identity
```

## Microsoft Entra ID (antes Azure Active Directory)

```
Entra ID es el proveedor de identidad de Microsoft.
Todo en Azure usa Entra ID para autenticarse.

Conceptos:
  Tenant:          instancia de Entra ID (empresa u organización)
  User:            identidad de una persona (user@empresa.com)
  Group:           colección de usuarios para gestionar permisos en bloque
  Application:     representa una app que necesita acceder a recursos (OAuth2 client)
  Service Principal: instancia de una aplicación en un tenant concreto
  Managed Identity:  service principal sin credenciales (gestionado por Azure)
```

### Service Principal para CI/CD

```bash
# Crear App Registration (el "registro" de la aplicación)
az ad app create \
  --display-name "github-actions-deploy" \
  --sign-in-audience AzureADMyOrg

APP_ID=$(az ad app show --display-name "github-actions-deploy" --query appId -o tsv)

# Crear Service Principal (la identidad en el tenant)
az ad sp create --id $APP_ID

# Crear secreto de cliente (contraseña del SP)
SECRET=$(az ad app credential reset \
  --id $APP_ID \
  --display-name "ci-cd-secret" \
  --years 1 \
  --query password -o tsv)

echo "CLIENT_ID: $APP_ID"
echo "CLIENT_SECRET: $SECRET"
echo "TENANT_ID: $(az account show --query tenantId -o tsv)"

# Dar permisos al SP sobre el resource group
az role assignment create \
  --assignee $APP_ID \
  --role Contributor \
  --resource-group rg-demo

# ¡IMPORTANTE! Guardar el secreto en Key Vault o en los secrets del CI/CD
# Nunca en código fuente
```

### Autenticación de usuarios con Entra ID (OAuth2)

```python
# Añadir login con Microsoft a una aplicación web (FastAPI + MSAL)
from msal import ConfidentialClientApplication
import os

TENANT_ID   = os.environ["AZURE_TENANT_ID"]
CLIENT_ID   = os.environ["AZURE_CLIENT_ID"]
CLIENT_SECRET = os.environ["AZURE_CLIENT_SECRET"]
REDIRECT_URI  = "http://localhost:8000/auth/callback"
AUTHORITY     = f"https://login.microsoftonline.com/{TENANT_ID}"
SCOPES        = ["User.Read", "openid", "profile"]

msal_app = ConfidentialClientApplication(
    CLIENT_ID,
    authority=AUTHORITY,
    client_credential=CLIENT_SECRET
)

# Generar URL de login
def get_login_url() -> str:
    flow = msal_app.initiate_auth_code_flow(
        scopes=SCOPES,
        redirect_uri=REDIRECT_URI
    )
    # Guardar flow en sesión para verificar el state
    return flow["auth_uri"]

# Manejar el callback
def handle_callback(auth_response: dict, flow: dict) -> dict:
    result = msal_app.acquire_token_by_auth_code_flow(flow, auth_response)
    if "error" in result:
        raise ValueError(f"Auth error: {result['error_description']}")
    
    return {
        "access_token": result["access_token"],
        "id_token":     result.get("id_token_claims", {}),
        "user_name":    result["id_token_claims"].get("name"),
        "user_email":   result["id_token_claims"].get("preferred_username")
    }
```

## Private Endpoints — red privada sin IP pública

Por defecto, la mayoría de servicios Azure son accesibles desde Internet. Private Endpoints los mueven dentro de tu VNet.

```bash
# Crear VNet y subnet para los private endpoints
az network vnet create \
  --name vnet-produccion \
  --resource-group rg-demo \
  --address-prefix 10.0.0.0/16

az network vnet subnet create \
  --name subnet-privada \
  --resource-group rg-demo \
  --vnet-name vnet-produccion \
  --address-prefix 10.0.1.0/24 \
  --disable-private-endpoint-network-policies true

# Private Endpoint para Key Vault
az network private-endpoint create \
  --name pe-keyvault \
  --resource-group rg-demo \
  --vnet-name vnet-produccion \
  --subnet subnet-privada \
  --private-connection-resource-id $(az keyvault show -n kv-produccion-unique --query id -o tsv) \
  --group-id vault \
  --connection-name pe-keyvault-conn

# Private DNS Zone para que los nombres resuelvan a IPs privadas
az network private-dns zone create \
  --resource-group rg-demo \
  --name "privatelink.vaultcore.azure.net"

az network private-dns link vnet create \
  --resource-group rg-demo \
  --zone-name "privatelink.vaultcore.azure.net" \
  --name dns-link-kv \
  --virtual-network vnet-produccion \
  --registration-enabled false

# Añadir registro DNS para el endpoint privado
az network private-endpoint dns-zone-group create \
  --resource-group rg-demo \
  --endpoint-name pe-keyvault \
  --name zone-group-kv \
  --private-dns-zone "privatelink.vaultcore.azure.net" \
  --zone-name vault

# Lo mismo para Storage, SQL, CosmosDB, ACR, etc.
# Cada servicio tiene su propio privatelink.<region>.xxx dominio
```

## Network Security Groups (NSG)

```bash
# Crear NSG con reglas
az network nsg create \
  --name nsg-backend \
  --resource-group rg-demo

# Regla: solo permitir HTTPS entrante
az network nsg rule create \
  --nsg-name nsg-backend \
  --resource-group rg-demo \
  --name AllowHTTPS \
  --priority 100 \
  --access Allow \
  --direction Inbound \
  --protocol Tcp \
  --source-address-prefixes Internet \
  --destination-port-ranges 443

# Denegar todo el resto del tráfico entrante (ya es el comportamiento por defecto)
# Las reglas tienen prioridad 100-4096; menor número = mayor prioridad

# Asociar el NSG a una subnet
az network vnet subnet update \
  --vnet-name vnet-produccion \
  --name subnet-privada \
  --resource-group rg-demo \
  --network-security-group nsg-backend

# Ver reglas efectivas aplicadas a una NIC
az network nic show-effective-nsg \
  --name vm-backend-nic \
  --resource-group rg-demo \
  --output table
```

## Defender for Cloud — postura de seguridad

```bash
# Habilitar Defender for Cloud (tier Standard) para una suscripción
az security pricing create \
  --name VirtualMachines \
  --tier Standard

az security pricing create \
  --name SqlServers \
  --tier Standard

# Ver recomendaciones de seguridad
az security assessment list \
  --query "[?status.code=='Unhealthy'].[displayName,status.code]" \
  --output table

# Ver alertas de seguridad activas
az security alert list --output table
```

## Checklist de seguridad en Azure

```
Identidad y acceso:
  ✓ Usar Managed Identities en lugar de Service Principals donde sea posible
  ✓ Aplicar principio de mínimo privilegio en todos los role assignments
  ✓ Habilitar MFA para todos los usuarios administradores
  ✓ Conditional Access: bloquear acceso desde países no autorizados
  ✓ Privileged Identity Management (PIM): acceso admin temporal y auditado

Secretos y cifrado:
  ✓ Todos los secretos en Key Vault — nunca en el código ni en variables sin cifrar
  ✓ Habilitar soft-delete y purge protection en Key Vault de producción
  ✓ Rotación automática de secretos (Key Vault + Event Grid)
  ✓ Cifrado en reposo habilitado (por defecto en Azure) con claves gestionadas por el cliente
  ✓ TLS 1.2 mínimo en todos los endpoints

Red:
  ✓ Private Endpoints para servicios PaaS (Storage, SQL, Key Vault)
  ✓ NSGs en todas las subnets con reglas de mínimo privilegio
  ✓ Azure Firewall o NVA para filtrado de tráfico saliente
  ✓ DDoS Protection Standard para aplicaciones públicas críticas
  ✓ Web Application Firewall (WAF) delante de Application Gateway

Monitoreo y auditoría:
  ✓ Activar Azure Activity Log → Log Analytics Workspace
  ✓ Activar Microsoft Defender for Cloud (plan Standard)
  ✓ Alertas en Azure Monitor para anomalías de coste, errores, latencia
  ✓ Exportar logs de seguridad a Microsoft Sentinel (SIEM)
```
