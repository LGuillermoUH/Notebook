---
title: "Conectividad Híbrida y Azure Firewall"
description: "VPN Gateway Site-to-Site e Point-to-Site, ExpressRoute, Azure Firewall con políticas, y DNS privado en VNets."
topic: "Redes en Azure"
tags: ["azure", "vpn-gateway", "expressroute", "azure-firewall", "private-dns", "bgp", "ipsec", "hybrid"]
date: 2026-06-12
order: 3
---

## Conectividad híbrida — panorama

```
Opciones para conectar on-premise ↔ Azure:

  On-Premise                 Azure
  ──────────                 ──────────────────────
  Firewall/Router ──IPsec──▶ VPN Gateway (GatewaySubnet)
                              SKU: Basic → VpnGw5 (hasta 10 Gbps)
                              Cifrado: IKEv2, AES-256

  Router físico  ──fiber──▶  ExpressRoute Circuit
                              Ancho de banda: 50 Mbps – 100 Gbps
                              No va por Internet — conexión privada

Comparación:
  VPN Gateway:
    ✓ Coste bajo (desde ~$27/mes)
    ✓ Fácil de provisionar (horas)
    ✗ Latencia variable (Internet)
    ✗ Ancho de banda limitado (~1-10 Gbps según SKU)

  ExpressRoute:
    ✓ Latencia predecible (<5ms)
    ✓ Hasta 100 Gbps
    ✓ SLA 99.95%
    ✗ Coste alto (circuito + peering + gateway)
    ✗ Tiempo de setup (semanas — requiere ISP partner)
```

## VPN Gateway

### Site-to-Site (S2S) — oficina/datacenter a Azure

```bash
# 1. Crear la subnet reservada para el gateway (mínimo /27, recomendado /26)
az network vnet subnet create \
  --name GatewaySubnet \          # debe llamarse exactamente GatewaySubnet
  --resource-group rg-demo \
  --vnet-name vnet-produccion \
  --address-prefix 10.0.255.0/27

# 2. IP pública para el gateway
az network public-ip create \
  --name pip-vpngw \
  --resource-group rg-demo \
  --sku Standard \
  --allocation-method Static \
  --zone 1 2 3

# 3. Crear el VPN Gateway (tarda ~30-45 minutos)
az network vnet-gateway create \
  --name vpngw-hub \
  --resource-group rg-demo \
  --vnet vnet-produccion \
  --gateway-type Vpn \
  --vpn-type RouteBased \         # RouteBased soporta BGP e IKEv2
  --sku VpnGw2 \                  # VpnGw1: 650 Mbps | VpnGw2: 1 Gbps | VpnGw5: 10 Gbps
  --public-ip-address pip-vpngw \
  --asn 65515 \                   # ASN de Azure para BGP
  --enable-active-active false    # Active-Active: dos IPs públicas, más disponibilidad

# 4. Crear el Local Network Gateway (representa el router on-premise)
az network local-gateway create \
  --name lgw-datacenter \
  --resource-group rg-demo \
  --location eastus \
  --gateway-ip-address 203.0.113.1 \    # IP pública del router on-premise
  --address-prefixes 192.168.0.0/16 \   # rangos de red on-premise
  --asn 65002 \                         # ASN on-premise para BGP
  --bgp-peering-address 192.168.255.254  # IP del router para sesión BGP

# 5. Crear la conexión IPsec
az network vpn-connection create \
  --name conn-datacenter \
  --resource-group rg-demo \
  --vnet-gateway1 vpngw-hub \
  --local-gateway2 lgw-datacenter \
  --shared-key "SecretPSK1234!!" \      # Pre-Shared Key — usar algo seguro y guardarlo en Key Vault
  --connection-type IPsec \
  --enable-bgp true \                   # BGP dinámico para intercambio de rutas
  --use-policy-based-traffic-selectors false

# Verificar el estado de la conexión
az network vpn-connection show \
  --name conn-datacenter \
  --resource-group rg-demo \
  --query "connectionStatus" -o tsv    # "Connected" cuando está establecida

# Ver rutas aprendidas por BGP
az network vnet-gateway list-bgp-peer-status \
  --name vpngw-hub \
  --resource-group rg-demo

az network vnet-gateway list-learned-routes \
  --name vpngw-hub \
  --resource-group rg-demo
```

### Active-Active — alta disponibilidad

```bash
# Gateway Active-Active: dos instancias activas, failover en <30s
az network vnet-gateway update \
  --name vpngw-hub \
  --resource-group rg-demo \
  --active-active true \
  --public-ip-address pip-vpngw pip-vpngw2    # requiere segunda IP pública

# Cada instancia crea su propia conexión IPsec al on-premise
# En el router on-premise: configurar dos túneles (uno a cada IP pública del gateway)
```

### Point-to-Site (P2S) — VPN para usuarios remotos

```bash
# P2S permite a empleados conectarse desde sus portátiles
# Protocolos: OpenVPN, IKEv2, SSTP (solo Windows)
# Autenticación: certificado, RADIUS, Microsoft Entra ID

# Habilitar P2S en el gateway existente con autenticación Entra ID
az network vnet-gateway update \
  --name vpngw-hub \
  --resource-group rg-demo \
  --client-protocol OpenVPN \
  --address-prefixes 172.16.0.0/24 \   # pool de IPs para los clientes VPN
  --aad-tenant https://login.microsoftonline.com/TU_TENANT_ID/ \
  --aad-audience 41b23e61-6c1e-4545-b367-cd054e0ed4b4 \   # App ID de Azure VPN
  --aad-issuer https://sts.windows.net/TU_TENANT_ID/

# Descargar el perfil VPN para distribuir a empleados
az network vnet-gateway vpn-client generate \
  --name vpngw-hub \
  --resource-group rg-demo \
  --processor-architecture Amd64
# Devuelve una URL de descarga con el perfil para el cliente Azure VPN (Windows/macOS/iOS)
```

### Configuración IPsec personalizada

```bash
# Por defecto Azure usa IKEv2 con parámetros estándar.
# Para compatibilidad con firewalls de otros fabricantes:
az network vpn-connection ipsec-policy add \
  --connection-name conn-datacenter \
  --resource-group rg-demo \
  --ike-encryption AES256 \
  --ike-integrity SHA256 \
  --dh-group DHGroup14 \
  --ipsec-encryption AES256 \
  --ipsec-integrity SHA256 \
  --pfs-group PFS2048 \
  --sa-lifetime 27000 \
  --sa-data-size 102400000
```

## ExpressRoute

```
Arquitectura de ExpressRoute:
  Tu datacenter
      │
      │ enlace dedicado (fibra) a un Exchange Provider
      ▼
  Peering Location (ej: Madrid, Frankfurt, London)
      │ backbone de Microsoft
      ▼
  Azure (ej: West Europe)
      │
      ▼
  ExpressRoute Gateway en tu VNet

Tipos de peering:
  Azure Private Peering:  acceso a tus VNets (VM, App Service, SQL...)
  Microsoft Peering:      acceso a servicios públicos (O365, Azure PaaS)
```

```bash
# Crear el circuito ExpressRoute (coordinar con el ISP partner)
az network express-route create \
  --name er-datacenter \
  --resource-group rg-demo \
  --bandwidth 1000 \                  # 1 Gbps (50/100/200/500/1000/2000/5000/10000 Mbps)
  --peering-location "Madrid" \       # az network express-route list-service-providers para ver opciones
  --provider "Telefonica" \
  --sku-family MeteredData \          # MeteredData o UnlimitedData
  --sku-tier Standard                 # Standard (región) o Premium (global)

# El ISP partner provisiona el circuito y te da el Service Key
# Azure Status: "NotProvisioned" → proveedor actúa → "Provisioned"

SERVICE_KEY=$(az network express-route show \
  --name er-datacenter \
  --resource-group rg-demo \
  --query serviceKey -o tsv)

# Configurar Azure Private Peering (una vez que el ISP ha activado el circuito)
az network express-route peering create \
  --circuit-name er-datacenter \
  --resource-group rg-demo \
  --peering-type AzurePrivatePeering \
  --peer-asn 65002 \                  # tu ASN
  --primary-peer-address-prefix 172.16.0.0/30 \    # /30 para el enlace primario
  --secondary-peer-address-prefix 172.16.0.4/30 \  # /30 para el redundante
  --vlan-id 100

# Crear el gateway compatible con ExpressRoute
az network vnet-gateway create \
  --name ergw-hub \
  --resource-group rg-demo \
  --vnet vnet-produccion \
  --gateway-type ExpressRoute \
  --sku ErGw1AZ \          # ErGw1AZ (1 Gbps) | ErGw2AZ (2 Gbps) | ErGw3AZ (10 Gbps) | UltraPerformance (FastPath)
  --public-ip-address pip-ergw

# Conectar el gateway al circuito
az network vpn-connection create \
  --name conn-expressroute \
  --resource-group rg-demo \
  --vnet-gateway1 ergw-hub \
  --express-route-circuit2 er-datacenter \
  --connection-type ExpressRoute

# ExpressRoute Global Reach — conectar dos redes on-premise entre sí a través de Azure
az network express-route peering connection create \
  --name connection-globalreach \
  --circuit-name er-madrid \
  --resource-group rg-eu \
  --peering-name AzurePrivatePeering \
  --peer-circuit /subscriptions/.../er-london \
  --address-prefix 10.200.0.0/29     # espacio de direcciones para la interconexión
```

## Azure Firewall

Firewall gestionado (PaaS) para filtrado centralizado. Ideal para el hub en topología Hub-and-Spoke.

```
Tipos de reglas:
  DNAT rules:        redirigir tráfico entrante (port forwarding)
  Network rules:     filtrado L3/L4 (IP, puerto, protocolo)
  Application rules: filtrado por FQDN (ej: permitir *.ubuntu.com en TCP 80,443)

SKUs:
  Standard: DNAT + Network + Application rules, threat intelligence
  Premium:  + TLS inspection + IDPS (intrusion detection/prevention) + URL categories

Threat Intelligence:
  Bloquea automáticamente conexiones a IPs/dominios maliciosos conocidos (feed de Microsoft)
  Modos: Off | Alert | Deny
```

```bash
# 1. Subnet para el firewall (mínimo /26)
az network vnet subnet create \
  --name AzureFirewallSubnet \         # nombre fijo obligatorio
  --resource-group rg-hub \
  --vnet-name vnet-hub \
  --address-prefix 10.0.1.0/26

# 2. IP pública (el firewall solo acepta Standard SKU)
az network public-ip create \
  --name pip-firewall \
  --resource-group rg-hub \
  --sku Standard \
  --allocation-method Static \
  --zone 1 2 3                         # zone-redundant

# 3. Crear Firewall Policy (mejor que poner reglas directamente en el firewall)
az network firewall policy create \
  --name policy-produccion \
  --resource-group rg-hub \
  --sku Standard \
  --threat-intel-mode Deny \           # bloquear IPs/FQDNs maliciosos
  --dns-servers 168.63.129.16 \        # Azure DNS
  --enable-dns-proxy true             # el firewall actúa como DNS proxy (necesario para FQDN filtering)

# 4. Crear el firewall vinculado a la policy
az network firewall create \
  --name fw-hub \
  --resource-group rg-hub \
  --location eastus \
  --vnet-name vnet-hub \
  --public-ip pip-firewall \
  --firewall-policy policy-produccion \
  --tier Standard \
  --zone 1 2 3

# IP privada del firewall (para usarla en el UDR)
FW_PRIVATE_IP=$(az network firewall show \
  --name fw-hub \
  --resource-group rg-hub \
  --query "ipConfigurations[0].privateIPAddress" -o tsv)
```

### Reglas de red (L3/L4)

```bash
# Crear rule collection group (organiza las reglas por prioridad y propósito)
az network firewall policy rule-collection-group create \
  --name rcg-produccion \
  --policy-name policy-produccion \
  --resource-group rg-hub \
  --priority 100

# Colección de reglas de red: permitir spoke-a-spoke (tráfico este-oeste)
az network firewall policy rule-collection-group collection add-filter-collection \
  --rule-collection-group-name rcg-produccion \
  --policy-name policy-produccion \
  --resource-group rg-hub \
  --name "allow-spoke-to-spoke" \
  --collection-priority 100 \
  --action Allow \
  --rule-type NetworkRule \
  --rule-name "allow-spoke1-to-spoke2" \
  --ip-protocols TCP UDP \
  --source-addresses 10.1.0.0/16 \     # VNet Spoke 1
  --destination-addresses 10.2.0.0/16 \  # VNet Spoke 2
  --destination-ports "*"

# Regla para permitir DNS desde spokes al firewall
az network firewall policy rule-collection-group collection rule add \
  --rule-collection-group-name rcg-produccion \
  --collection-name "allow-spoke-to-spoke" \
  --policy-name policy-produccion \
  --resource-group rg-hub \
  --rule-type NetworkRule \
  --name "allow-dns" \
  --ip-protocols UDP \
  --source-addresses 10.1.0.0/16 10.2.0.0/16 \
  --destination-addresses "$FW_PRIVATE_IP" \
  --destination-ports 53
```

### Reglas de aplicación (FQDN)

```bash
# Colección de reglas de aplicación: permitir solo destinos específicos de Internet
az network firewall policy rule-collection-group collection add-filter-collection \
  --rule-collection-group-name rcg-produccion \
  --policy-name policy-produccion \
  --resource-group rg-hub \
  --name "allow-internet-egress" \
  --collection-priority 200 \
  --action Allow \
  --rule-type ApplicationRule \
  --rule-name "allow-ubuntu-packages" \
  --protocols Http=80 Https=443 \
  --source-addresses 10.1.0.0/16 10.2.0.0/16 \
  --target-fqdns \
    "*.ubuntu.com" \
    "*.pypi.org" \
    "*.pythonhosted.org" \
    "*.docker.io" \
    "*.azurecr.io"

# Colección de reglas de aplicación: permitir Azure services
az network firewall policy rule-collection-group collection rule add \
  --rule-collection-group-name rcg-produccion \
  --collection-name "allow-internet-egress" \
  --policy-name policy-produccion \
  --resource-group rg-hub \
  --rule-type ApplicationRule \
  --name "allow-azure-services" \
  --protocols Https=443 \
  --source-addresses "10.0.0.0/8" \
  --fqdn-tags \
    "AzureActiveDirectory" \
    "AzureMonitor" \
    "WindowsUpdate"      # etiquetas FQDN predefinidas para servicios Azure/Microsoft
```

### Reglas DNAT (port forwarding entrante)

```bash
# DNAT: exponer un servicio interno a Internet con otra IP
az network firewall policy rule-collection-group collection add-nat-collection \
  --rule-collection-group-name rcg-produccion \
  --policy-name policy-produccion \
  --resource-group rg-hub \
  --name "dnat-rules" \
  --collection-priority 50 \           # prioridad más alta (número menor) que las otras
  --action DNAT \
  --rule-name "dnat-ssh-bastion" \
  --ip-protocols TCP \
  --source-addresses "*" \
  --destination-addresses "$FW_PUBLIC_IP" \
  --destination-ports 22 \
  --translated-address 10.1.0.4 \      # IP privada del servidor
  --translated-port 22
```

### UDR para forzar tráfico a través del firewall

```bash
# Route table para los spokes: todo el tráfico → firewall (hub)
az network route-table create \
  --name rt-spoke \
  --resource-group rg-hub \
  --disable-bgp-route-propagation true  # evitar que BGP sobreescriba las rutas

# Ruta 0.0.0.0/0 → IP privada del firewall
az network route-table route create \
  --route-table-name rt-spoke \
  --resource-group rg-hub \
  --name default-to-firewall \
  --address-prefix 0.0.0.0/0 \
  --next-hop-type VirtualAppliance \
  --next-hop-ip-address "$FW_PRIVATE_IP"

# Ruta para el GatewaySubnet del hub (si usas VPN/ER)
az network route-table route create \
  --route-table-name rt-spoke \
  --resource-group rg-hub \
  --name spoke2-via-firewall \
  --address-prefix 10.2.0.0/16 \
  --next-hop-type VirtualAppliance \
  --next-hop-ip-address "$FW_PRIVATE_IP"

# Asociar el route table a la subnet del spoke
az network vnet subnet update \
  --name subnet-app \
  --resource-group rg-spoke1 \
  --vnet-name vnet-spoke1 \
  --route-table rt-spoke

# Ver logs del firewall
az monitor log-analytics query \
  --workspace mi-workspace-id \
  --analytics-query "
    AzureDiagnostics
    | where Category == 'AzureFirewallNetworkRule'
    | where TimeGenerated > ago(1h)
    | where action_s == 'Deny'
    | project TimeGenerated, msg_s, Protocol, sourcePort_d, destPort_d
    | limit 50
  "
```

## Azure Private DNS Zones

DNS privado para que los recursos dentro de una VNet se resuelvan por nombre sin pasar por Internet.

```
Escenarios:
  1. Resolución de nombres entre VMs en distintas VNets peered
  2. Registros auto-generados para Private Endpoints (privatelink.*)
  3. DNS split-horizon: mismo dominio resuelve diferente dentro/fuera de la VNet
  4. Dominios personalizados internos: *.corp.empresa.com
```

```bash
# Zona DNS privada para un dominio interno
az network private-dns zone create \
  --resource-group rg-demo \
  --name "corp.empresa.com"

# Vincular la zona a una VNet (registration-enabled = auto-registro de VMs)
az network private-dns link vnet create \
  --resource-group rg-demo \
  --zone-name "corp.empresa.com" \
  --name dns-link-produccion \
  --virtual-network vnet-produccion \
  --registration-enabled true    # las VMs en esta VNet se registran automáticamente

# Vincular la misma zona a otra VNet (sin auto-registro — solo resolución)
az network private-dns link vnet create \
  --resource-group rg-demo \
  --zone-name "corp.empresa.com" \
  --name dns-link-staging \
  --virtual-network vnet-staging \
  --registration-enabled false

# Crear registros DNS manualmente
az network private-dns record-set a add-record \
  --resource-group rg-demo \
  --zone-name "corp.empresa.com" \
  --record-set-name "api-interna" \
  --ipv4-address 10.0.2.10

az network private-dns record-set cname set-record \
  --resource-group rg-demo \
  --zone-name "corp.empresa.com" \
  --record-set-name "db" \
  --cname "sql-produccion.database.windows.net"

# Verificar resolución (desde una VM en la VNet)
# nslookup api-interna.corp.empresa.com → 10.0.2.10

# Listar todos los registros
az network private-dns record-set list \
  --resource-group rg-demo \
  --zone-name "corp.empresa.com" \
  --output table
```

### Zonas privatelink — Private Endpoints

Cada tipo de servicio Azure tiene su propio dominio `privatelink.*`. Cuando creas un Private Endpoint, Azure también crea un registro A en esta zona privada para que el nombre normal del servicio resuelva a la IP privada.

```bash
# Tabla de zonas privatelink más comunes:
# Servicio                  Zona DNS privada
# ─────────────────────────────────────────────────────────────────────
# Azure SQL                 privatelink.database.windows.net
# Azure Storage (blob)      privatelink.blob.core.windows.net
# Azure Storage (file)      privatelink.file.core.windows.net
# Key Vault                 privatelink.vaultcore.azure.net
# ACR                       privatelink.azurecr.io
# Cosmos DB                 privatelink.documents.azure.com
# Service Bus               privatelink.servicebus.windows.net
# Event Hub                 privatelink.eventhub.windows.net
# App Service               privatelink.azurewebsites.net
# Azure Monitor/AI          privatelink.monitor.azure.com

# Crear la zona para SQL y vincularla a la VNet
az network private-dns zone create \
  --resource-group rg-demo \
  --name "privatelink.database.windows.net"

az network private-dns link vnet create \
  --resource-group rg-demo \
  --zone-name "privatelink.database.windows.net" \
  --name dns-link-sql \
  --virtual-network vnet-produccion \
  --registration-enabled false

# Crear Private Endpoint para SQL + auto-configurar DNS
az network private-endpoint create \
  --name pe-sql \
  --resource-group rg-demo \
  --vnet-name vnet-produccion \
  --subnet subnet-privada \
  --private-connection-resource-id \
    $(az sql server show -g rg-demo -n mi-sql-server --query id -o tsv) \
  --group-id sqlServer \
  --connection-name pe-sql-conn

# Configurar el DNS zone group (vincula PE ↔ zona DNS privada automáticamente)
az network private-endpoint dns-zone-group create \
  --resource-group rg-demo \
  --endpoint-name pe-sql \
  --name zone-group-sql \
  --private-dns-zone "privatelink.database.windows.net" \
  --zone-name sql

# Después de esto: mi-sql-server.database.windows.net
# → desde la VNet: resuelve a 10.0.1.x (IP privada del endpoint)
# → desde Internet: sigue resolviendo a la IP pública (pero el acceso público está deshabilitado)

# Deshabilitar acceso público al servidor SQL
az sql server update \
  --name mi-sql-server \
  --resource-group rg-demo \
  --enable-public-network false
```

### DNS split-horizon

```bash
# Escenario: api.empresa.com
#   Desde Internet → IP pública (Azure Front Door)
#   Desde VNet     → IP privada (Application Gateway o Pod interno)

# La zona pública api.empresa.com se gestiona en DNS público (Azure DNS o Cloudflare)
# La zona privada se crea aquí:
az network private-dns zone create \
  --resource-group rg-demo \
  --name "empresa.com"

az network private-dns link vnet create \
  --resource-group rg-demo \
  --zone-name "empresa.com" \
  --name dns-link-split \
  --virtual-network vnet-produccion \
  --registration-enabled false

# api.empresa.com → IP privada del Application Gateway
az network private-dns record-set a add-record \
  --resource-group rg-demo \
  --zone-name "empresa.com" \
  --record-set-name "api" \
  --ipv4-address 10.0.7.100   # frontend IP del App Gateway

# Recursos dentro de vnet-produccion:
#   nslookup api.empresa.com → 10.0.7.100 (va directo al App Gateway interno)
# Usuarios en Internet:
#   nslookup api.empresa.com → 13.x.x.x (IP de Front Door)
```

## Checklist de conectividad híbrida segura

```
VPN Gateway:
  ✓ Usar IKEv2 — nunca IKEv1 en nuevas implementaciones
  ✓ PSK en Key Vault — no en texto plano en scripts
  ✓ Habilitar BGP para enrutamiento dinámico
  ✓ Modo Active-Active para producción (failover <30s)
  ✓ VpnGw2+ para más de ~300 Mbps

ExpressRoute:
  ✓ Dos circuitos en distintas peering locations (redundancia)
  ✓ Gateway Zone-Redundant (ErGw*AZ)
  ✓ FastPath para tráfico de alta velocidad (bypass del gateway en datos)

Azure Firewall:
  ✓ Firewall Policy en lugar de reglas directas (reutilizable entre firewalls)
  ✓ Threat Intel en modo Deny
  ✓ DNS Proxy habilitado (requerido para FQDN rules)
  ✓ Logs al Log Analytics Workspace para auditoría
  ✓ UDR en todas las subnets spoke con 0.0.0.0/0 → Firewall
  ✓ Principio de mínimo privilegio: lista blanca de FQDNs, no lista negra

DNS Privado:
  ✓ DNS zone groups en todos los Private Endpoints (auto-configura DNS)
  ✓ Una zona por tipo de servicio, vinculada a todas las VNets que la necesiten
  ✓ Azure Firewall como DNS proxy → reenvío al Azure DNS (168.63.129.16)
  ✓ Evitar IPs hardcoded: usar nombres DNS internos siempre
```
