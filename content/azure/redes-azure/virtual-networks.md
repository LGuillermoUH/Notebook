---
title: "Virtual Networks, Subnets y Peering"
description: "Crear y segmentar VNets, emparejar redes, controlar tráfico con NSGs y conectar servicios PaaS de forma privada."
topic: "Redes en Azure"
tags: ["azure", "vnet", "subnet", "peering", "nsg", "service-endpoint", "private-endpoint", "bastion"]
date: 2026-06-12
order: 1
---

## Virtual Network (VNet)

Una VNet es un espacio de red privado aislado dentro de una región de Azure. Los recursos dentro de una VNet pueden comunicarse entre sí por defecto; con el exterior solo si se configura explícitamente.

```
Características:
  - Aislamiento total entre VNets distintas (salvo peering explícito)
  - Sin coste por la VNet en sí — solo por los recursos dentro (IPs, gateways)
  - No puede cruzar regiones — una VNet pertenece a una sola región
  - Puede contener subnets en distintas zonas de disponibilidad
  - Espacio de direcciones configurable (CIDR), sin solapamiento con on-prem si hay VPN

Límites por suscripción (por defecto, ampliables):
  VNets por región:        1000
  Subnets por VNet:        3000
  IPs privadas por VNet:   65 536 (clase B) o más según el CIDR
```

```bash
# Crear VNet con espacio 10.0.0.0/16
az network vnet create \
  --name vnet-produccion \
  --resource-group rg-demo \
  --location eastus \
  --address-prefixes 10.0.0.0/16 \
  --tags env=prod owner=plataforma

# Ver VNets disponibles
az network vnet list --resource-group rg-demo --output table

# Ver detalles de una VNet
az network vnet show --name vnet-produccion --resource-group rg-demo
```

## Subnets — segmentación interna

Divide la VNet en segmentos para separar capas (frontend, backend, datos, gateways).

```
Ejemplo de diseño para una aplicación web en 3 capas:

  VNet: 10.0.0.0/16
  ├── subnet-frontend   10.0.1.0/24  (App Service, Container Apps)
  ├── subnet-backend    10.0.2.0/24  (VMs, AKS nodes)
  ├── subnet-datos      10.0.3.0/24  (SQL, Redis, Private Endpoints)
  ├── subnet-gateway    10.0.4.0/27  (VPN Gateway — mínimo /27)
  ├── AzureBastionSubnet 10.0.5.0/26 (Bastion — nombre exacto requerido, mínimo /26)
  └── AzureFirewallSubnet 10.0.6.0/26 (Firewall — nombre exacto requerido, mínimo /26)

IPs reservadas por Azure en cada subnet:
  .0  → dirección de red
  .1  → gateway de la subnet
  .2  → DNS de Azure
  .3  → DNS de Azure (reservado para futuro)
  .255→ broadcast
  → Una /28 (16 IPs) solo tiene 11 IPs utilizables
```

```bash
# Crear subnets
az network vnet subnet create \
  --name subnet-frontend \
  --resource-group rg-demo \
  --vnet-name vnet-produccion \
  --address-prefix 10.0.1.0/24

az network vnet subnet create \
  --name subnet-backend \
  --resource-group rg-demo \
  --vnet-name vnet-produccion \
  --address-prefix 10.0.2.0/24

az network vnet subnet create \
  --name subnet-datos \
  --resource-group rg-demo \
  --vnet-name vnet-produccion \
  --address-prefix 10.0.3.0/24 \
  --disable-private-endpoint-network-policies true  # obligatorio para Private Endpoints

# Subnet dedicada para Azure Bastion (nombre exacto requerido)
az network vnet subnet create \
  --name AzureBastionSubnet \
  --resource-group rg-demo \
  --vnet-name vnet-produccion \
  --address-prefix 10.0.5.0/26

# Subnet para VPN Gateway (nombre exacto requerido)
az network vnet subnet create \
  --name GatewaySubnet \
  --resource-group rg-demo \
  --vnet-name vnet-produccion \
  --address-prefix 10.0.4.0/27

# Listar subnets de una VNet
az network vnet subnet list \
  --vnet-name vnet-produccion \
  --resource-group rg-demo \
  --output table
```

## Network Security Groups (NSG)

Firewall de capa 3/4 que filtra tráfico entrante y saliente en una subnet o NIC.

```
Regla NSG: prioridad + dirección + protocolo + puerto + origen/destino + acción

  Prioridad: 100–4096, menor = mayor precedencia
  Dirección: Inbound (entrante) | Outbound (saliente)
  Protocolo: TCP | UDP | ICMP | * (cualquiera)
  Puerto:    número o rango (80, 443, 8080-8090, *)
  Origen/destino: IP/CIDR | Service Tag | Application Security Group
  Acción:    Allow | Deny

Reglas implícitas que SIEMPRE existen (no eliminables):
  Inbound:
    65000 Allow VirtualNetwork → VirtualNetwork  (tráfico interno VNet)
    65001 Allow AzureLoadBalancer → * (health probes del LB)
    65500 Deny * → * (denegar todo el resto)
  Outbound:
    65000 Allow VirtualNetwork → VirtualNetwork
    65001 Allow * → Internet (salida a Internet por defecto)
    65500 Deny * → *
```

```bash
# Crear NSG
az network nsg create \
  --name nsg-backend \
  --resource-group rg-demo

# Regla: solo el frontend puede hablar al backend (puerto 8000)
az network nsg rule create \
  --nsg-name nsg-backend \
  --resource-group rg-demo \
  --name AllowFromFrontend \
  --priority 100 \
  --access Allow \
  --direction Inbound \
  --protocol Tcp \
  --source-address-prefixes 10.0.1.0/24 \    # solo desde subnet-frontend
  --destination-port-ranges 8000

# Regla: bloquear acceso directo desde Internet
az network nsg rule create \
  --nsg-name nsg-backend \
  --resource-group rg-demo \
  --name DenyInternetInbound \
  --priority 200 \
  --access Deny \
  --direction Inbound \
  --protocol '*' \
  --source-address-prefixes Internet \
  --destination-port-ranges '*'

# Asociar NSG a una subnet
az network vnet subnet update \
  --name subnet-backend \
  --resource-group rg-demo \
  --vnet-name vnet-produccion \
  --network-security-group nsg-backend

# Ver las reglas efectivas en una NIC (incluye las heredadas de la subnet)
az network nic show-effective-nsg \
  --name vm-backend-nic \
  --resource-group rg-demo \
  --output table
```

### Application Security Groups (ASG)

Agrupar VMs por rol en lugar de usar IPs en las reglas NSG.

```bash
# Crear ASGs por rol
az network asg create --name asg-webservers --resource-group rg-demo
az network asg create --name asg-dbservers  --resource-group rg-demo

# Asignar la NIC de una VM al ASG
az network nic ip-config update \
  --nic-name vm-web01-nic \
  --resource-group rg-demo \
  --name ipconfig1 \
  --application-security-groups asg-webservers

az network nic ip-config update \
  --nic-name vm-db01-nic \
  --resource-group rg-demo \
  --name ipconfig1 \
  --application-security-groups asg-dbservers

# Regla NSG usando ASGs (sin IPs hardcodeadas)
az network nsg rule create \
  --nsg-name nsg-backend \
  --resource-group rg-demo \
  --name AllowWebToDb \
  --priority 110 \
  --access Allow \
  --direction Inbound \
  --protocol Tcp \
  --source-asgs asg-webservers \
  --destination-asgs asg-dbservers \
  --destination-port-ranges 5432  # PostgreSQL
```

## VNet Peering

Conectar dos VNets para que sus recursos se comuniquen como si estuvieran en la misma red. El tráfico viaja por la red troncal de Microsoft (no por Internet).

```
Tipos:
  Regional peering:   misma región, latencia mínima (< 1ms)
  Global peering:     regiones distintas, mismo continente o entre continentes

Propiedades:
  - Bajo coste (se paga por GB transferido en peering global)
  - No es transitivo: A-peered-B + B-peered-C ≠ A habla con C
    → Para transitividad: usar un hub con UDR (User Defined Routes) + Firewall
  - Las VNets pueden estar en distintas suscripciones o tenants
  - Sin solapamiento de espacios de direcciones entre las VNets
```

```bash
# Crear peering Hub → Spoke
az network vnet peering create \
  --name hub-to-spoke1 \
  --resource-group rg-hub \
  --vnet-name vnet-hub \
  --remote-vnet /subscriptions/<sub-id>/resourceGroups/rg-spoke1/providers/Microsoft.Network/virtualNetworks/vnet-spoke1 \
  --allow-vnet-access true \
  --allow-forwarded-traffic true \    # permite que el hub reenvíe tráfico de otros spokes
  --allow-gateway-transit true        # el spoke puede usar el VPN Gateway del hub

# Crear peering Spoke → Hub (el peering es bidireccional pero hay que crearlo en ambos lados)
az network vnet peering create \
  --name spoke1-to-hub \
  --resource-group rg-spoke1 \
  --vnet-name vnet-spoke1 \
  --remote-vnet /subscriptions/<sub-id>/resourceGroups/rg-hub/providers/Microsoft.Network/virtualNetworks/vnet-hub \
  --allow-vnet-access true \
  --allow-forwarded-traffic true \
  --use-remote-gateways true          # usar el gateway del hub para salir a on-prem

# Ver estado del peering (debe ser "Connected" en ambos lados)
az network vnet peering list \
  --resource-group rg-hub \
  --vnet-name vnet-hub \
  --output table
```

## User Defined Routes (UDR) — forzar tráfico por el hub

```bash
# Crear tabla de rutas para forzar que el tráfico de spoke salga por el Firewall del hub
az network route-table create \
  --name udr-spoke1 \
  --resource-group rg-spoke1

# Ruta por defecto: enviar todo a la IP del Azure Firewall en el hub
az network route-table route create \
  --route-table-name udr-spoke1 \
  --resource-group rg-spoke1 \
  --name default-to-firewall \
  --address-prefix 0.0.0.0/0 \
  --next-hop-type VirtualAppliance \
  --next-hop-ip-address 10.0.6.4    # IP privada del Azure Firewall

# Ruta para el otro spoke a través del hub/firewall
az network route-table route create \
  --route-table-name udr-spoke1 \
  --resource-group rg-spoke1 \
  --name spoke2-via-firewall \
  --address-prefix 10.2.0.0/16 \    # espacio de vnet-spoke2
  --next-hop-type VirtualAppliance \
  --next-hop-ip-address 10.0.6.4

# Asociar la tabla de rutas a la subnet
az network vnet subnet update \
  --name subnet-backend \
  --resource-group rg-spoke1 \
  --vnet-name vnet-spoke1 \
  --route-table udr-spoke1
```

## Service Endpoints vs Private Endpoints

```
Service Endpoint:
  La subnet obtiene acceso directo a un servicio PaaS (Storage, SQL, KeyVault...)
  sin salir a Internet, pero usando la IP pública del servicio.
  → Más fácil, sin coste adicional.
  → La IP pública del servicio queda accesible desde esa subnet (no totalmente privado).
  → Se puede restringir el servicio para que solo acepte tráfico desde esa subnet.

Private Endpoint:
  Crea una NIC con IP privada dentro de tu VNet que representa el servicio PaaS.
  El servicio resuelve a esa IP privada — completamente privado, sin IP pública.
  → Máxima seguridad. Necesario para compliance estricto.
  → Pequeño coste adicional (~$7.30/mes por endpoint).
  → Requiere Private DNS Zone para resolución de nombres.
```

```bash
# Service Endpoint: habilitarlo en la subnet
az network vnet subnet update \
  --name subnet-datos \
  --resource-group rg-demo \
  --vnet-name vnet-produccion \
  --service-endpoints Microsoft.Storage Microsoft.Sql Microsoft.KeyVault

# Después restringir el storage account a esa subnet
az storage account network-rule add \
  --account-name stmidatounique123 \
  --resource-group rg-demo \
  --vnet-name vnet-produccion \
  --subnet subnet-datos

az storage account update \
  --name stmidatounique123 \
  --resource-group rg-demo \
  --default-action Deny   # denegar todo salvo las subnets con service endpoint

# Private Endpoint: crear para Azure SQL
az network private-endpoint create \
  --name pe-sql \
  --resource-group rg-demo \
  --vnet-name vnet-produccion \
  --subnet subnet-datos \
  --private-connection-resource-id $(az sql server show -g rg-demo -n sql-servidor-demo --query id -o tsv) \
  --group-id sqlServer \
  --connection-name pe-sql-conn

# DNS privado para que el nombre resuelva a la IP privada
az network private-dns zone create \
  --resource-group rg-demo \
  --name "privatelink.database.windows.net"

az network private-dns link vnet create \
  --resource-group rg-demo \
  --zone-name "privatelink.database.windows.net" \
  --name dns-link-sql \
  --virtual-network vnet-produccion \
  --registration-enabled false

az network private-endpoint dns-zone-group create \
  --resource-group rg-demo \
  --endpoint-name pe-sql \
  --name dns-zone-group-sql \
  --private-dns-zone "privatelink.database.windows.net" \
  --zone-name sql

# Nombres de zonas DNS por servicio:
# Azure SQL:         privatelink.database.windows.net
# Storage Blob:      privatelink.blob.core.windows.net
# Storage File:      privatelink.file.core.windows.net
# Key Vault:         privatelink.vaultcore.azure.net
# ACR:               privatelink.azurecr.io
# Cosmos DB:         privatelink.documents.azure.com
# Service Bus:       privatelink.servicebus.windows.net
# Event Hub:         privatelink.servicebus.windows.net
# Azure ML:          privatelink.api.azureml.ms
```

## Azure Bastion — SSH/RDP sin IP pública

```bash
# Crear IP pública para Bastion
az network public-ip create \
  --name pip-bastion \
  --resource-group rg-demo \
  --sku Standard \
  --allocation-method Static \
  --zone 1 2 3

# Crear Bastion (la subnet AzureBastionSubnet debe existir con mínimo /26)
az network bastion create \
  --name bastion-produccion \
  --resource-group rg-demo \
  --vnet-name vnet-produccion \
  --public-ip-address pip-bastion \
  --sku Standard \         # Standard: tunneling nativo (soporte de puertos custom)
  --enable-tunneling true  # permite usar az network bastion ssh/rdp desde la CLI

# Conectar a una VM sin IP pública (a través del portal o CLI)
az network bastion ssh \
  --name bastion-produccion \
  --resource-group rg-demo \
  --target-resource-id $(az vm show -g rg-demo -n vm-backend --query id -o tsv) \
  --auth-type ssh-key \
  --username azureuser \
  --ssh-key ~/.ssh/id_rsa

# RDP a una VM Windows
az network bastion rdp \
  --name bastion-produccion \
  --resource-group rg-demo \
  --target-resource-id $(az vm show -g rg-demo -n vm-windows --query id -o tsv)

# Tunneling a cualquier puerto (sku Standard)
az network bastion tunnel \
  --name bastion-produccion \
  --resource-group rg-demo \
  --target-resource-id $(az vm show -g rg-demo -n vm-backend --query id -o tsv) \
  --resource-port 5432 \      # PostgreSQL en la VM
  --port 15432                # puerto local para conectar con pgAdmin
# → Ahora puedes conectar pgAdmin a localhost:15432
```

## Network Watcher — diagnóstico de red

```bash
# Habilitar Network Watcher en la región
az network watcher configure \
  --resource-group NetworkWatcherRG \
  --locations eastus \
  --enabled true

# Verificar conectividad entre dos recursos
az network watcher check-connectivity \
  --resource-group rg-demo \
  --source-resource $(az vm show -g rg-demo -n vm-backend --query id -o tsv) \
  --dest-address 10.0.3.10 \
  --dest-port 5432

# Diagnosticar por qué una VM no puede conectarse a un destino
az network watcher show-next-hop \
  --resource-group rg-demo \
  --vm vm-backend \
  --source-ip 10.0.2.4 \
  --dest-ip 10.0.3.10

# Verificar si las reglas NSG bloquean tráfico específico
az network watcher test-ip-flow \
  --resource-group rg-demo \
  --vm vm-backend \
  --direction Inbound \
  --protocol TCP \
  --local 10.0.2.4:8000 \
  --remote 10.0.1.5:12345
# Respuesta: Access | Deny — y qué regla NSG tomó la decisión

# Captura de paquetes en una VM (guarda en Blob Storage)
az network watcher packet-capture create \
  --resource-group rg-demo \
  --vm vm-backend \
  --name capture-debug \
  --storage-account stmidatounique123 \
  --time-limit 300 \        # 5 minutos
  --filters '[{"protocol":"TCP","localPort":"8000"}]'

# Flow Logs — registrar tráfico que pasa por un NSG
az network watcher flow-log create \
  --location eastus \
  --name flowlog-backend \
  --nsg nsg-backend \
  --storage-account stmidatounique123 \
  --resource-group rg-demo \
  --enabled true \
  --format JSON \
  --log-version 2 \
  --retention 30            # días de retención
```
