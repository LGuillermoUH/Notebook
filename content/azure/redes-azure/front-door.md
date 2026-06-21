---
title: "Azure Front Door"
description: "CDN global, balanceo anycast, WAF, routing inteligente y aceleración de APIs con Azure Front Door Standard y Premium."
topic: "Redes"
tags: ["azure", "front-door", "cdn", "waf", "anycast", "routing", "ssl", "performance"]
date: 2026-06-20
order: 4
---

## Qué es Azure Front Door

Azure Front Door es el punto de entrada global de Microsoft para aplicaciones web y APIs. Combina en un solo servicio:

- **CDN global**: caché de contenido en más de 192 puntos de presencia
- **Balanceo de carga global**: enruta al origen más cercano y sano
- **WAF (Web Application Firewall)**: protección contra OWASP Top 10, bots y DDoS
- **Aceleración de red**: rutas privadas de Microsoft entre PoPs y tu origen
- **SSL/TLS termination**: gestión de certificados automatizada

```
Usuario en Tokyo          Usuario en Madrid
      │                         │
      ▼                         ▼
  PoP Tokyo              PoP Madrid
  (anycast)              (anycast)
      │                         │
      └─────────┬───────────────┘
                │ red privada Microsoft
                ▼
         [Front Door Profile]
         Routing Rules + WAF
                │
       ┌────────┴────────┐
       │                 │
  Origin Group A    Origin Group B
  (App Service EU)  (App Service US)
```

La diferencia clave con un CDN tradicional: Front Door usa **anycast** — los usuarios se conectan al PoP más cercano y la conexión TCP persiste desde el PoP hasta tu origen por la red backbone de Microsoft. Esto reduce latencia incluso para contenido dinámico (no solo estático).

## SKUs: Standard vs Premium

```
Standard:
  → CDN, routing personalizado, WAF con reglas propias
  → $35/mes + uso
  → Para la mayoría de las aplicaciones

Premium:
  → Todo lo de Standard +
  → Private Link (conectar al origen sin IP pública)
  → Bot protection gestionada (Microsoft Threat Intelligence)
  → Security reports en tiempo real
  → $330/mes + uso
  → Para aplicaciones con requisitos de seguridad enterprise
```

## Configuración: Origins y Origin Groups

Un **Origin** es un backend (App Service, AKS, Storage, IP pública). Un **Origin Group** agrupa varios origins para balanceo y failover.

```bash
# Crear perfil Front Door Standard
az afd profile create \
  --resource-group rg-apis \
  --profile-name mi-frontdoor \
  --sku Standard_AzureFrontDoor

# Crear origin group con health probe
az afd origin-group create \
  --resource-group rg-apis \
  --profile-name mi-frontdoor \
  --origin-group-name og-apis \
  --probe-request-type GET \
  --probe-protocol Https \
  --probe-interval-in-seconds 30 \
  --probe-path "/health" \
  --sample-size 4 \
  --successful-samples-required 3 \
  --additional-latency-in-milliseconds 50  # permitir latencia extra de 50ms para elegir origen

# Agregar origins al grupo
az afd origin create \
  --resource-group rg-apis \
  --profile-name mi-frontdoor \
  --origin-group-name og-apis \
  --origin-name origin-westeurope \
  --host-name mi-api-westeu.azurewebsites.net \
  --origin-host-header mi-api-westeu.azurewebsites.net \
  --http-port 80 \
  --https-port 443 \
  --priority 1 \     # prioridad 1 = primario
  --weight 100

az afd origin create \
  --origin-name origin-eastus \
  --host-name mi-api-eastus.azurewebsites.net \
  --priority 2 \     # prioridad 2 = failover (solo si el primario falla)
  --weight 100
```

## Routing Rules — control del tráfico

Las reglas de enrutamiento deciden qué hace Front Door con cada request: a qué origin group enviarlo, si usar caché, qué transformaciones aplicar.

```bash
# Ruta principal — todo el tráfico de la API
az afd route create \
  --resource-group rg-apis \
  --profile-name mi-frontdoor \
  --endpoint-name mi-endpoint \
  --route-name route-api \
  --origin-group og-apis \
  --patterns-to-match "/api/*" \
  --forwarding-protocol HttpsOnly \
  --https-redirect Enabled \
  --link-to-default-domain Enabled

# Ruta de estáticos — contenido cacheado
az afd route create \
  --route-name route-static \
  --origin-group og-static \
  --patterns-to-match "/static/*" "/images/*" \
  --forwarding-protocol HttpsOnly \
  --cache-configuration '{"queryStringCachingBehavior":"IgnoreQueryString","compressionSettings":{"isCompressionEnabled":true}}'
```

### Reglas de enrutamiento avanzadas (Rule Sets)

```bash
# Rule Set — transformar requests y responses
az afd rule-set create \
  --resource-group rg-apis \
  --profile-name mi-frontdoor \
  --rule-set-name SecurityHeaders

# Agregar header de seguridad a todas las responses
az afd rule create \
  --rule-set-name SecurityHeaders \
  --rule-name AddSecurityHeaders \
  --order 1 \
  --actions '[
    {
      "name": "ModifyResponseHeader",
      "parameters": {
        "headerAction": "Overwrite",
        "headerName": "Strict-Transport-Security",
        "value": "max-age=31536000; includeSubDomains"
      }
    },
    {
      "name": "ModifyResponseHeader",
      "parameters": {
        "headerAction": "Overwrite",
        "headerName": "X-Content-Type-Options",
        "value": "nosniff"
      }
    }
  ]'

# Redirección por país (geo-blocking en Premium)
az afd rule create \
  --rule-name GeoRedirect \
  --order 2 \
  --conditions '[{
    "name": "RemoteAddress",
    "parameters": {
      "operator": "GeoMatch",
      "matchValues": ["RU", "CN", "KP"]
    }
  }]' \
  --actions '[{
    "name": "UrlRedirect",
    "parameters": {
      "redirectType": "Found",
      "destinationProtocol": "Https",
      "customHostname": "blocked.mi-empresa.com"
    }
  }]'
```

## WAF — Web Application Firewall

El WAF de Front Door inspecciona cada request antes de que llegue a tu origen.

```bash
# Crear política WAF en modo Prevention
az network front-door waf-policy create \
  --resource-group rg-apis \
  --name waf-mi-api \
  --sku Standard_AzureFrontDoor \
  --mode Prevention   # Detection = solo loguea. Prevention = bloquea.

# Activar reglas OWASP 3.2
az network front-door waf-policy managed-rules add \
  --resource-group rg-apis \
  --policy-name waf-mi-api \
  --type Microsoft_DefaultRuleSet \
  --version "2.1"

# Rate limiting personalizado — máx 100 req/min por IP
az network front-door waf-policy rule create \
  --resource-group rg-apis \
  --policy-name waf-mi-api \
  --name RateLimitPerIp \
  --rule-type RateLimitRule \
  --rate-limit-threshold 100 \
  --rate-limit-duration-in-minutes 1 \
  --priority 1 \
  --action Block \
  --match-conditions '[{
    "matchVariable": "RemoteAddr",
    "operator": "IPMatch",
    "negateCondition": true,
    "matchValues": ["10.0.0.0/8"]  # excluir IPs internas del rate limit
  }]'

# Exclusión — ignorar el WAF para un campo específico
# (útil cuando un parámetro legítimo activa una regla)
az network front-door waf-policy managed-rule-definition exclusion add \
  --policy-name waf-mi-api \
  --type Microsoft_DefaultRuleSet \
  --version "2.1" \
  --match-variable RequestHeaderNames \
  --operator Equals \
  --value "X-Api-Key"  # no inspeccionar el header X-Api-Key
```

## Caché en Front Door

```bash
# Configurar caché con comportamiento de query string
# IgnoreQueryString: todas las variantes de ?a=1&b=2 reciben la misma caché
# UseQueryString: caché separada por query string
# IgnoreSpecifiedQueryStrings: ignorar parámetros de tracking

az afd route update \
  --route-name route-api \
  --cache-configuration '{
    "queryStringCachingBehavior": "IgnoreSpecifiedQueryStrings",
    "queryParameters": "utm_source,utm_medium,fbclid",
    "compressionSettings": {
      "isCompressionEnabled": true,
      "contentTypesToCompress": ["text/html", "application/json"]
    }
  }'
```

### Purgar caché cuando el contenido cambia

```bash
# Purgar rutas específicas
az afd endpoint purge \
  --resource-group rg-apis \
  --profile-name mi-frontdoor \
  --endpoint-name mi-endpoint \
  --domains mi-api.azurefd.net \
  --content-paths "/api/categorias*" "/static/main.js"

# Purgar todo (úsalo solo si es necesario — caro)
az afd endpoint purge \
  --content-paths "/*"
```

## Dominio personalizado y certificados

```bash
# Agregar dominio personalizado
az afd custom-domain create \
  --resource-group rg-apis \
  --profile-name mi-frontdoor \
  --custom-domain-name api-miempresa-com \
  --host-name api.mi-empresa.com \
  --minimum-tls-version TLS12 \
  --certificate-type ManagedCertificate   # Front Door emite y renueva el certificado gratis

# Validar propiedad del dominio (agregar CNAME en tu DNS)
# api.mi-empresa.com CNAME mi-endpoint.z01.azurefd.net
```

## Front Door vs Application Gateway vs Load Balancer

| | Load Balancer | Application Gateway | Front Door |
|---|---|---|---|
| Capa | L4 (TCP/UDP) | L7 (HTTP) | L7 (HTTP) global |
| Alcance | Regional | Regional | **Global** |
| SSL termination | No | Sí | Sí |
| WAF | No | Sí | Sí |
| CDN | No | No | **Sí** |
| Anycast | No | No | **Sí** |
| Routing por URL | No | Sí | Sí |
| Routing geográfico | No | No | **Sí** |
| Cuándo usarlo | Tráfico interno/VMs | APIs en una región | APIs globales, multi-región |

**Regla práctica**: para una API con usuarios en una sola región → Application Gateway. Para una API con usuarios en múltiples países o que necesita CDN → Front Door.

## Arquitectura típica: Front Door + APIM + App Service

```
Internet
    │
    ▼
Azure Front Door (WAF + CDN + routing global)
    │
    ▼
Azure API Management (rate limiting, auth, transforms, developer portal)
    │
    ▼
App Service / Container Apps / AKS (la API real)
    │
    ▼
Azure SQL / Cosmos DB / Redis
```

Front Door protege en el borde (antes de que el tráfico entre a la región). APIM gestiona la API (rate limiting, autenticación, versiones). El backend solo maneja lógica de negocio.
