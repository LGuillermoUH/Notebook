---
title: "Azure API Management"
description: "Publicar, proteger, documentar y monetizar APIs con APIM: políticas, rate limiting, transformaciones, developer portal, productos y suscripciones."
topic: "Redes"
tags: ["azure", "apim", "api-management", "policies", "rate-limiting", "developer-portal", "oauth", "transformacion"]
date: 2026-06-20
order: 5
---

## Qué es API Management y por qué existe

Cuando tienes una o varias APIs expuestas al mundo, surgen preguntas que la API misma no debería responder:

- ¿Quién puede usarla y cuánto?
- ¿Cómo autenticar a los consumidores?
- ¿Cómo documentarla para que los developers externos puedan integrarla?
- ¿Cómo versionar sin romper clientes existentes?
- ¿Cómo agregar rate limiting, caché, transformaciones sin modificar el backend?

Azure API Management (APIM) es el proxy que se pone delante de tus backends y responde todas estas preguntas con configuración, sin código.

```
Cliente externo / partner
        │
        ▼
┌──────────────────────────────────────┐
│         Azure API Management         │
│                                      │
│  ┌─────────┐  ┌──────────────────┐  │
│  │ Gateway │  │ Developer Portal │  │
│  │         │  │ (docs + API keys)│  │
│  │Policies:│  └──────────────────┘  │
│  │- Auth   │  ┌──────────────────┐  │
│  │- Rate   │  │  Admin Portal    │  │
│  │- Cache  │  │  (configuración) │  │
│  │- Transform│ └──────────────────┘  │
│  └────┬────┘                         │
└───────┼──────────────────────────────┘
        │
        ▼
┌───────────────────────────────┐
│     Backend(s)                │
│  App Service / AKS / Functions│
│  On-premises / SaaS           │
└───────────────────────────────┘
```

## Conceptos clave

```
API          → una colección de operaciones que APIM expone
               (importada de OpenAPI, WSDL, o definida manualmente)

Producto     → agrupa APIs y define el nivel de acceso
               "Gratuito": 1000 req/mes, sin soporte
               "Pro": ilimitado, con SLA

Suscripción  → clave de acceso asignada a un consumidor para usar un Producto
               Header: Ocp-Apim-Subscription-Key

Política     → código XML que transforma requests/responses o aplica lógica
               (rate limiting, caché, autenticación, transformación, mock)

Backend      → el servicio real al que APIM reenvía los requests

Named Value  → variable reutilizable (secreto, URL, configuración)
               referenciada en políticas como {{mi-secret}}
```

## Tiers y cuándo usar cada uno

```
Consumption    → sin estado, escala serverless, pago por llamada
                 → para APIs de bajo volumen o dev/test
                 → sin VNet, sin caché integrada
                 → ~$3.50 por millón de llamadas

Developer      → completo para dev/test, NO para producción (sin SLA)
                 → $49/mes — incluye todo para probar

Basic          → producción pequeña, 2 unidades, 1000 req/s
                 → $147/mes

Standard       → 4 unidades, VNet, hasta 2.500 req/s
                 → $729/mes

Premium        → multi-región, zona de disponibilidad, Private Link
                 → para enterprise con requisitos de HA global
                 → $2.786/mes/región
```

## Importar una API

```bash
# Importar desde OpenAPI (Swagger)
az apim api import \
  --resource-group rg-apis \
  --service-name mi-apim \
  --api-id pedidos-api \
  --path /pedidos \
  --specification-format OpenApi \
  --specification-url "https://mi-api.azurewebsites.net/swagger/v1/swagger.json" \
  --protocols https

# Importar WSDL (SOAP)
az apim api import \
  --api-id legacy-soap \
  --specification-format Wsdl \
  --specification-path ./servicio.wsdl \
  --soap-api-type SoapToRest  # convierte SOAP a REST automáticamente
```

## Políticas — el corazón de APIM

Las políticas son XML que se ejecuta en el pipeline de cada request. Se aplican en cuatro momentos:

```xml
<policies>
    <inbound>    <!-- antes de enviar al backend: autenticación, caché, transformación -->
    <backend>    <!-- al llamar al backend: retry, circuit breaker -->
    <outbound>   <!-- al devolver la respuesta: filtrar campos, agregar headers -->
    <on-error>   <!-- si hay un error: respuesta de error personalizada -->
</policies>
```

### Rate Limiting

```xml
<policies>
    <inbound>
        <!-- Rate limit por suscripción: 100 llamadas cada 60 segundos -->
        <rate-limit calls="100" renewal-period="60" />

        <!-- Rate limit por clave personalizada (por usuario, por IP, etc.) -->
        <rate-limit-by-key
            calls="20"
            renewal-period="10"
            counter-key="@(context.Request.IpAddress)"
            increment-condition="@(context.Response.StatusCode == 200)" />

        <!-- Quota — límite total por período largo -->
        <quota calls="10000" bandwidth="40000" renewal-period="3600" />
    </inbound>
</policies>
```

### Autenticación y autorización

```xml
<policies>
    <inbound>
        <!-- Validar JWT emitido por Entra ID -->
        <validate-jwt header-name="Authorization" failed-validation-httpcode="401">
            <openid-config url="https://login.microsoftonline.com/{tenantId}/.well-known/openid-configuration" />
            <required-claims>
                <claim name="aud">
                    <value>api://mi-api-client-id</value>
                </claim>
                <claim name="roles" match="any">
                    <value>api.read</value>
                    <value>api.write</value>
                </claim>
            </required-claims>
        </validate-jwt>

        <!-- O validar API Key de suscripción + JWT (doble auth) -->
        <choose>
            <when condition="@(!context.Request.Headers.ContainsKey("Authorization"))">
                <return-response>
                    <set-status code="401" reason="Unauthorized" />
                    <set-body>{"error": "Token requerido"}</set-body>
                </return-response>
            </when>
        </choose>
    </inbound>
</policies>
```

### Caché de respuestas

```xml
<policies>
    <inbound>
        <!-- Buscar en caché — devolver si está fresco -->
        <cache-lookup vary-by-developer="false" vary-by-developer-groups="false">
            <vary-by-header>Accept</vary-by-header>
            <vary-by-query-parameter>categoria</vary-by-query-parameter>
        </cache-lookup>
    </inbound>
    <outbound>
        <!-- Guardar en caché 300 segundos si fue un 200 OK -->
        <cache-store duration="300" />
    </outbound>
</policies>
```

### Transformación de requests y responses

```xml
<policies>
    <inbound>
        <!-- Cambiar la URL antes de enviar al backend -->
        <rewrite-uri template="/v2/orders/{pedidoId}" />

        <!-- Agregar headers al backend (inyectar contexto sin exponerlo al cliente) -->
        <set-header name="X-Internal-User-Id" exists-action="override">
            <value>@(context.User?.Id ?? "anon")</value>
        </set-header>
        <set-header name="X-Subscription-Key" exists-action="delete" />  <!-- ocultar la key interna -->

        <!-- Transformar el body del request (C# expression) -->
        <set-body>@{
            var body = context.Request.Body.As<JObject>();
            body["origin"] = "APIM";
            body["timestamp"] = DateTime.UtcNow.ToString("o");
            return body.ToString();
        }</set-body>
    </inbound>
    <outbound>
        <!-- Filtrar campos sensibles de la respuesta -->
        <set-body>@{
            var response = context.Response.Body.As<JObject>();
            response.Remove("internalId");
            response.Remove("serverName");
            return response.ToString();
        }</set-body>

        <!-- Agregar headers de seguridad a todas las respuestas -->
        <set-header name="X-Content-Type-Options" exists-action="override">
            <value>nosniff</value>
        </set-header>
    </outbound>
</policies>
```

### Mock — devolver respuesta falsa sin backend

```xml
<!-- Útil para frontend teams mientras el backend no está listo -->
<policies>
    <inbound>
        <mock-response status-code="200" content-type="application/json">
            <set-body>
            {
                "id": "123",
                "nombre": "Producto de prueba",
                "precio": 99.99
            }
            </set-body>
        </mock-response>
    </inbound>
</policies>
```

### Retry y circuit breaker en el backend

```xml
<policies>
    <backend>
        <!-- Reintentar hasta 3 veces con backoff -->
        <retry condition="@(context.Response.StatusCode >= 500)" count="3" interval="2" delta="1">
            <forward-request />
        </retry>

        <!-- O usar un backend de fallback si el primario falla -->
        <choose>
            <when condition="@(context.Response.StatusCode >= 500)">
                <set-backend-service base-url="https://mi-api-backup.azurewebsites.net" />
                <forward-request />
            </when>
        </choose>
    </backend>
</policies>
```

## Productos y suscripciones

```bash
# Crear producto "Gratuito"
az apim product create \
  --resource-group rg-apis \
  --service-name mi-apim \
  --product-id free-tier \
  --product-name "Gratuito" \
  --description "100 llamadas/hora, sin soporte" \
  --subscription-required true \
  --approval-required false \
  --subscriptions-limit 1 \
  --state published

# Asignar política de rate limiting al producto
# (en el portal o via ARM template — las políticas de producto no tienen CLI directo)

# Crear producto "Pro"
az apim product create \
  --product-id pro-tier \
  --product-name "Pro" \
  --description "Sin límite de llamadas, SLA 99.9%" \
  --approval-required true   # requiere aprobación manual

# Asignar APIs al producto
az apim product api add \
  --resource-group rg-apis \
  --service-name mi-apim \
  --product-id free-tier \
  --api-id pedidos-api
```

## Named Values — secretos y configuración

```bash
# Guardar un secreto (referenciado en políticas como {{backend-key}})
az apim nv create \
  --resource-group rg-apis \
  --service-name mi-apim \
  --named-value-id backend-key \
  --display-name "Backend API Key" \
  --value "mi-secreto-real" \
  --secret true   # se almacena cifrado

# En Key Vault (recomendado para producción)
az apim nv create \
  --named-value-id db-connection \
  --key-vault-secret-identifier "https://mi-keyvault.vault.azure.net/secrets/db-conn"
```

```xml
<!-- Usar en política -->
<set-header name="X-Backend-Key" exists-action="override">
    <value>{{backend-key}}</value>
</set-header>
```

## Developer Portal

El Developer Portal es un sitio web generado automáticamente donde los desarrolladores externos pueden:
- Explorar y probar APIs con una UI interactiva
- Obtener su clave de suscripción
- Ver documentación de OpenAPI
- Ver métricas de uso de su suscripción

```bash
# Publicar el developer portal (habilitarlo para acceso externo)
az apim portal publish \
  --resource-group rg-apis \
  --service-name mi-apim

# URL del portal: https://mi-apim.developer.azure-api.net
```

## Versionado de APIs

```bash
# Crear versión v2 de la API de pedidos
az apim api versionset create \
  --resource-group rg-apis \
  --service-name mi-apim \
  --display-name "Pedidos API Versions" \
  --versioning-scheme Header \
  --version-header-name "Api-Version"

# Importar v2 con el mismo version set
az apim api import \
  --api-id pedidos-api-v2 \
  --api-version "v2" \
  --api-version-set-id "/subscriptions/.../versionSets/pedidos-versions" \
  --specification-url "https://mi-api.azurewebsites.net/swagger/v2/swagger.json"

# Clientes usan: GET /pedidos con header Api-Version: v2
```

## Integración con Front Door

La arquitectura completa para APIs expuestas globalmente:

```bash
# 1. APIM solo recibe tráfico de Front Door (no directo de internet)
# Política en APIM para rechazar si no viene de Front Door
```

```xml
<policies>
    <inbound>
        <!-- Rechazar si no hay el header que Front Door agrega -->
        <choose>
            <when condition="@(context.Request.Headers.GetValueOrDefault("X-Azure-FDID","") != "{{frontdoor-id}}")">
                <return-response>
                    <set-status code="403" reason="Forbidden" />
                    <set-body>{"error":"Acceso directo no permitido"}</set-body>
                </return-response>
            </when>
        </choose>
    </inbound>
</policies>
```

```
Internet → Front Door (WAF + CDN + anycast) → APIM (auth + rate limit + transform) → Backend
```

- **Front Door** protege en el borde: DDoS, WAF, routing geográfico
- **APIM** gestiona la API: autenticación, rate limiting por cliente, versiones, documentación
- **Backend** solo procesa lógica de negocio
