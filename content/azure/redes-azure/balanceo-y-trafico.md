---
title: "Balanceo de Carga y Gestión de Tráfico"
description: "Azure Load Balancer L4, Application Gateway L7 con WAF, Azure Front Door global y Traffic Manager para enrutamiento DNS."
topic: "Redes en Azure"
tags: ["azure", "load-balancer", "application-gateway", "front-door", "traffic-manager", "waf", "ssl", "cdn"]
date: 2026-06-12
order: 2
---

## El stack de distribución de tráfico en Azure

```
Internet
    │
    ▼
Azure Front Door ──── CDN global, WAF global, failover multi-región
    │
    ▼
Traffic Manager ────── DNS-based routing (latencia, peso, geografía)
    │
    ▼
Application Gateway ── L7: SSL termination, WAF regional, routing por URL/header
    │
    ▼
Azure Load Balancer ── L4: TCP/UDP, health probes, alta disponibilidad regional
    │
    ▼
Backend: VM Scale Sets / AKS / App Service / Container Apps

No todos los proyectos necesitan todas las capas.
Una app web típica: Front Door + App Service (sin Load Balancer ni App Gateway propio).
```

## Azure Load Balancer — capa 4

Distribuye tráfico TCP/UDP entre instancias del backend. No inspecciona el contenido HTTP.

```
SKUs:
  Basic:    gratuito, sin SLA, sin zonas, sin HTTPS health probes — solo dev
  Standard: SLA 99.99%, zonas de disponibilidad, secure by default, métricas

Tipos:
  Public:   tiene IP pública → distribuye tráfico de Internet
  Internal: solo IP privada  → distribuye tráfico interno entre subnets/redes

Health probes:
  HTTP/HTTPS: GET a una URL → 200 = sano
  TCP:        intento de conexión → éxito = sano
  Intervalo: 5–15 s. Si falla N veces → instancia fuera de rotación.
```

```bash
# IP pública para el LB
az network public-ip create \
  --name pip-lb \
  --resource-group rg-demo \
  --sku Standard \
  --allocation-method Static \
  --zone 1 2 3

# Crear Load Balancer Standard
az network lb create \
  --name lb-backend \
  --resource-group rg-demo \
  --sku Standard \
  --frontend-ip-name fe-lb \
  --public-ip-address pip-lb \
  --backend-pool-name be-pool

# Health probe: HTTP en /health cada 5 segundos
az network lb probe create \
  --lb-name lb-backend \
  --resource-group rg-demo \
  --name probe-http \
  --protocol Http \
  --port 8000 \
  --path /health \
  --interval 5 \
  --threshold 2    # 2 fallos consecutivos → instancia no sana

# Regla de balanceo: puerto 80 entrante → puerto 8000 en el backend
az network lb rule create \
  --lb-name lb-backend \
  --resource-group rg-demo \
  --name rule-http \
  --protocol Tcp \
  --frontend-port 80 \
  --backend-port 8000 \
  --frontend-ip-name fe-lb \
  --backend-pool-name be-pool \
  --probe-name probe-http \
  --load-distribution SourceIPProtocol \  # sticky sessions por IP+protocolo
  --idle-timeout 15 \
  --enable-tcp-reset true

# Añadir VMs al backend pool
az network nic ip-config address-pool add \
  --nic-name vm-backend01-nic \
  --resource-group rg-demo \
  --ip-config-name ipconfig1 \
  --lb-name lb-backend \
  --address-pool be-pool

# Regla NAT: reenviar SSH a una VM específica
az network lb inbound-nat-rule create \
  --lb-name lb-backend \
  --resource-group rg-demo \
  --name nat-ssh-vm01 \
  --protocol Tcp \
  --frontend-port 2201 \
  --backend-port 22 \
  --frontend-ip-name fe-lb
# → SSH a pip-lb:2201 conecta directamente a vm-backend01:22

# Load Balancer interno (sin IP pública)
az network lb create \
  --name lb-internal \
  --resource-group rg-demo \
  --sku Standard \
  --frontend-ip-name fe-internal \
  --vnet-name vnet-produccion \
  --subnet subnet-backend \
  --private-ip-address 10.0.2.100 \   # IP fija interna
  --backend-pool-name be-pool-internal
```

## Application Gateway — capa 7

Proxy inverso con terminación SSL, enrutamiento basado en URL/cabeceras y WAF integrado.

```
Capacidades:
  SSL/TLS Termination:  descifra HTTPS en el gateway, reenvía HTTP al backend (offload)
  SSL End-to-End:       descifra y vuelve a cifrar hacia el backend (más seguro)
  URL-based routing:    /api/* → backend-api, /static/* → Storage
  Multi-site hosting:   api.empresa.com y web.empresa.com → distintos backends
  Session affinity:     cookie que fija al usuario al mismo servidor
  WAF (Web App Firewall): protección contra OWASP Top 10 (SQLi, XSS, etc.)
  Autoscaling:          escala automáticamente según el tráfico
  Zone redundancy:      distribuir instancias en zonas de disponibilidad

SKUs:
  Standard_v2:  sin WAF, autoscaling
  WAF_v2:       con WAF, autoscaling (recomendado para producción)
```

```bash
# IP pública
az network public-ip create \
  --name pip-appgw \
  --resource-group rg-demo \
  --sku Standard \
  --allocation-method Static \
  --zone 1 2 3

# Subnet dedicada para el App Gateway (mínimo /24 para escalado)
az network vnet subnet create \
  --name subnet-appgw \
  --resource-group rg-demo \
  --vnet-name vnet-produccion \
  --address-prefix 10.0.7.0/24

# Crear Application Gateway con WAF
az network application-gateway create \
  --name appgw-produccion \
  --resource-group rg-demo \
  --location eastus \
  --sku WAF_v2 \
  --capacity 2 \                        # instancias mínimas (autoscaling)
  --vnet-name vnet-produccion \
  --subnet subnet-appgw \
  --public-ip-address pip-appgw \
  --frontend-port 443 \
  --http-settings-port 8000 \
  --http-settings-protocol Http \
  --routing-rule-type Basic \
  --priority 100 \
  --cert-file ./cert.pfx \              # certificado SSL
  --cert-password "P@ssw0rd" \
  --servers 10.0.2.4 10.0.2.5          # IPs de los backends

# Configurar WAF en modo Prevention
az network application-gateway waf-config set \
  --gateway-name appgw-produccion \
  --resource-group rg-demo \
  --enabled true \
  --firewall-mode Prevention \          # Detection solo logea, Prevention también bloquea
  --rule-set-type OWASP \
  --rule-set-version 3.2

# Path-based routing: /api/* → backend-api, /* → backend-web
az network application-gateway url-path-map create \
  --gateway-name appgw-produccion \
  --resource-group rg-demo \
  --name url-routing \
  --paths "/api/*" \
  --address-pool backend-api-pool \
  --http-settings api-http-settings \
  --default-address-pool backend-web-pool \
  --default-http-settings web-http-settings

# Redirección HTTP → HTTPS
az network application-gateway redirect-config create \
  --gateway-name appgw-produccion \
  --resource-group rg-demo \
  --name redirect-http-to-https \
  --type Permanent \
  --target-listener https-listener \
  --include-path true \
  --include-query-string true

# Health probe personalizado
az network application-gateway probe create \
  --gateway-name appgw-produccion \
  --resource-group rg-demo \
  --name probe-api \
  --protocol Http \
  --host-name-from-http-settings true \
  --path /health \
  --interval 30 \
  --timeout 30 \
  --threshold 3 \
  --match-status-codes "200-399"
```

## Azure Front Door — distribución global

Punto de entrada global con CDN, WAF, failover automático entre regiones y compresión.

```
Arquitectura de Front Door:
  Usuario en Madrid
      │
      ▼ DNS resuelve al PoP más cercano (Madrid)
  Edge PoP Madrid  ──cache hit──→ respuesta inmediata
      │ cache miss
      ▼
  Origin (App Service en West Europe)
      │
      ▼ respuesta almacenada en caché en el PoP

Beneficios:
  ✓ Anycast: el usuario conecta al PoP más cercano (<10ms de latencia añadida)
  ✓ Caché en el edge: reduce carga en el origen
  ✓ SSL termination en el edge
  ✓ WAF global: reglas aplicadas en todos los PoPs a la vez
  ✓ Failover automático: si una región cae, redirige a otra en segundos
  ✓ Compresión gzip/brotli en el edge
  ✓ HTTP/2 y HTTP/3 (QUIC)
```

```bash
# Crear perfil de Front Door (Standard o Premium)
az afd profile create \
  --profile-name afd-produccion \
  --resource-group rg-demo \
  --sku Premium_AzureFrontDoor    # Premium: incluye WAF + Private Link a orígenes

# Crear endpoint (genera un subdominio *.azurefd.net)
az afd endpoint create \
  --profile-name afd-produccion \
  --resource-group rg-demo \
  --endpoint-name mi-app-endpoint \
  --enabled-state Enabled

# Crear origin group (pool de orígenes con health probing)
az afd origin-group create \
  --profile-name afd-produccion \
  --resource-group rg-demo \
  --origin-group-name og-backend \
  --probe-request-type GET \
  --probe-protocol Https \
  --probe-path /health \
  --probe-interval-in-seconds 30 \
  --sample-size 4 \
  --successful-samples-required 3

# Añadir orígenes (multi-región para failover)
az afd origin create \
  --profile-name afd-produccion \
  --resource-group rg-demo \
  --origin-group-name og-backend \
  --origin-name origin-eastus \
  --host-name mi-api-backend.azurewebsites.net \
  --origin-host-header mi-api-backend.azurewebsites.net \
  --priority 1 \          # 1=primario, 2=failover
  --weight 1000 \
  --enabled-state Enabled \
  --http-port 80 \
  --https-port 443

az afd origin create \
  --profile-name afd-produccion \
  --resource-group rg-demo \
  --origin-group-name og-backend \
  --origin-name origin-westeurope \
  --host-name mi-api-westeu.azurewebsites.net \
  --origin-host-header mi-api-westeu.azurewebsites.net \
  --priority 2 \          # failover: solo si el primario está caído
  --weight 1000 \
  --enabled-state Enabled

# Crear route: vincular endpoint + origin group
az afd route create \
  --profile-name afd-produccion \
  --resource-group rg-demo \
  --endpoint-name mi-app-endpoint \
  --route-name route-api \
  --origin-group og-backend \
  --supported-protocols Http Https \
  --https-redirect Enabled \
  --forwarding-protocol HttpsOnly \
  --patterns-to-match "/*"

# WAF policy en Front Door Premium
az network front-door waf-policy create \
  --name wafpolicy-global \
  --resource-group rg-demo \
  --sku Premium_AzureFrontDoor \
  --mode Prevention

# Regla personalizada: bloquear IPs de países no permitidos
az network front-door waf-policy rule create \
  --policy-name wafpolicy-global \
  --resource-group rg-demo \
  --name BlockCountries \
  --rule-type MatchRule \
  --action Block \
  --priority 100

az network front-door waf-policy rule match-condition add \
  --policy-name wafpolicy-global \
  --resource-group rg-demo \
  --rule-name BlockCountries \
  --match-variable RemoteAddr \
  --operator GeoMatch \
  --values "RU" "KP" "IR"

# Caché: configurar TTL para archivos estáticos
az afd route update \
  --profile-name afd-produccion \
  --resource-group rg-demo \
  --endpoint-name mi-app-endpoint \
  --route-name route-static \
  --cache-behavior OverrideIfOriginMissing \
  --cache-duration "7.00:00:00"   # 7 días de caché para /static/*
```

## Traffic Manager — enrutamiento DNS global

A diferencia de Front Door (proxy), Traffic Manager opera solo a nivel DNS. No toca el tráfico HTTP.

```
Métodos de enrutamiento:
  Priority:     primario + failovers. Siempre al primario si está sano.
  Weighted:     distribuir tráfico por porcentaje (A/B testing, migración gradual).
  Performance:  al endpoint con menor latencia para el usuario.
  Geographic:   reglas por país/continente (compliance, soberanía de datos).
  Multivalue:   devuelve múltiples endpoints (para balanceo en el cliente).
  Subnet:       rutas distintas según el rango de IP del cliente.

Cómo funciona:
  usuario.ejemplo.com → CNAME → mi-perfil.trafficmanager.net
  Traffic Manager resuelve al endpoint sano según el método elegido
  El cliente conecta directamente al endpoint (Traffic Manager no toca el tráfico)
```

```bash
# Crear perfil con método Performance (al endpoint más rápido)
az network traffic-manager profile create \
  --name tm-produccion \
  --resource-group rg-demo \
  --routing-method Performance \
  --unique-dns-name mi-app-tm-unique \
  --ttl 30 \                      # TTL corto para failover rápido
  --monitor-protocol HTTPS \
  --monitor-port 443 \
  --monitor-path /health \
  --monitor-interval 10 \
  --monitor-timeout 5 \
  --monitor-tolerated-failures 2

# Añadir endpoints (una App Service por región)
az network traffic-manager endpoint create \
  --profile-name tm-produccion \
  --resource-group rg-demo \
  --name endpoint-eastus \
  --type azureEndpoints \
  --target-resource-id $(az webapp show -g rg-demo -n mi-api-eastus --query id -o tsv) \
  --endpoint-status Enabled

az network traffic-manager endpoint create \
  --profile-name tm-produccion \
  --resource-group rg-demo \
  --name endpoint-westeu \
  --type azureEndpoints \
  --target-resource-id $(az webapp show -g rg-eu -n mi-api-westeu --query id -o tsv) \
  --endpoint-status Enabled

# Ver el estado de los endpoints
az network traffic-manager endpoint show-status \
  --profile-name tm-produccion \
  --resource-group rg-demo \
  --name endpoint-eastus

# Migración gradual con Weighted (mover tráfico del 10% al 100% en el nuevo endpoint)
az network traffic-manager profile update \
  --name tm-produccion \
  --resource-group rg-demo \
  --routing-method Weighted

az network traffic-manager endpoint update \
  --profile-name tm-produccion \
  --resource-group rg-demo \
  --name endpoint-eastus \
  --weight 90

az network traffic-manager endpoint update \
  --profile-name tm-produccion \
  --resource-group rg-demo \
  --name endpoint-nuevo \
  --weight 10
```

## Cuándo usar qué servicio

```
Scenario                                      Servicio recomendado
────────────────────────────────────────────────────────────────────────
Balancear VMs o AKS en una región (TCP/UDP)   Azure Load Balancer Standard
App web/API con SSL, WAF y routing por URL     Application Gateway WAF_v2
Presencia global, CDN y failover multi-región  Azure Front Door Premium
Routing DNS sin proxy (multi-región, A/B)      Traffic Manager
Solo quieres un CDN para estáticos             Azure CDN / Front Door

Combinaciones comunes:
  Front Door → Application Gateway → VMs        (global → regional → interno)
  Front Door → App Service (multi-región)        (global + PaaS — muy común)
  Traffic Manager → Application Gateway          (DNS routing + L7 regional)
  Load Balancer interno → VMs en VMSS             (balanceo interno)
```

## Azure CDN para contenido estático

```bash
# Crear perfil CDN (Standard Microsoft = Front Door bajo el capó en el nuevo portal)
az cdn profile create \
  --name cdn-estaticos \
  --resource-group rg-demo \
  --sku Standard_Microsoft

# Crear endpoint CDN apuntando al storage de sitio estático
az cdn endpoint create \
  --name cdn-mi-app \
  --profile-name cdn-estaticos \
  --resource-group rg-demo \
  --origin stmidatounique123.z13.web.core.windows.net \
  --origin-host-header stmidatounique123.z13.web.core.windows.net \
  --enable-compression true \
  --content-types-to-compress \
    "text/html" "text/css" "application/javascript" "application/json"

# Dominio personalizado + HTTPS gratis
az cdn custom-domain create \
  --endpoint-name cdn-mi-app \
  --profile-name cdn-estaticos \
  --resource-group rg-demo \
  --name custom-domain-www \
  --hostname www.miempresa.com

az cdn custom-domain enable-https \
  --endpoint-name cdn-mi-app \
  --profile-name cdn-estaticos \
  --resource-group rg-demo \
  --name custom-domain-www \
  --min-tls-version 1.2

# Purgar caché tras despliegue
az cdn endpoint purge \
  --content-paths "/*" \
  --endpoint-name cdn-mi-app \
  --profile-name cdn-estaticos \
  --resource-group rg-demo

# Reglas de caché: 1 año para assets con hash en el nombre
az cdn endpoint rule add \
  --endpoint-name cdn-mi-app \
  --profile-name cdn-estaticos \
  --resource-group rg-demo \
  --order 1 \
  --rule-name "cache-hashed-assets" \
  --match-variable UrlPath \
  --operator Contains \
  --match-values ".js" ".css" \
  --action-name CacheExpiration \
  --cache-behavior SetIfMissing \
  --cache-duration "365.00:00:00"
```
