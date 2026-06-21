---
title: "Hosting de APIs en Azure — Guía de Decisión"
description: "App Service vs Container Apps vs AKS vs Azure Functions: cuándo usar cada opción para hospedar una API en Azure, con comparativa de coste, complejidad y escala."
topic: "Cómputo"
tags: ["azure", "app-service", "container-apps", "aks", "functions", "hosting", "api", "kubernetes"]
date: 2026-06-20
order: 4
---

## El problema de elegir dónde hospedar

Azure tiene al menos cuatro formas distintas de hospedar una API. Cada una resuelve bien un rango concreto de requisitos. Elegir mal significa pagar de más, operar demasiado, o quedarse sin escalabilidad cuando la necesitas.

```
App Service      → PaaS gestionado, ideal para APIs web estándar
Container Apps   → contenedores serverless con KEDA, sin gestionar Kubernetes
AKS              → Kubernetes completo, máximo control, máxima complejidad
Azure Functions  → serverless puro, pago por ejecución, para APIs event-driven
```

## App Service — el punto de partida

Plataforma gestionada que abstrae toda la infraestructura. Tú subes el código o imagen, Azure gestiona el OS, el runtime, los parches y el balanceo básico.

**Cuándo elegirlo:**
- APIs REST o web apps sin requisitos especiales de orquestación
- Equipos pequeños sin experiencia en contenedores o Kubernetes
- Quieres deployment slots (staging → production swap sin downtime)
- El tráfico es predecible y no necesitas escala extrema
- Tiempo a producción rápido

**Cuándo NO elegirlo:**
- Necesitas múltiples microservicios con comunicación entre ellos (mejor Container Apps o AKS)
- Necesitas escalar a cero (App Service mínimo tiene 1 instancia salvo en Consumption)
- Tienes workloads con requisitos muy distintos de CPU/memoria por servicio

```bash
# Desplegar una API .NET a App Service
az webapp create \
  --resource-group rg-apis \
  --plan plan-prod \
  --name mi-api \
  --runtime "DOTNET:8"

# Desde imagen Docker
az webapp create \
  --resource-group rg-apis \
  --plan plan-prod \
  --name mi-api \
  --deployment-container-image-name miregistry.azurecr.io/mi-api:latest

# Deployment slot — desplegar en staging, probar, hacer swap a prod
az webapp deployment slot create --name mi-api --resource-group rg-apis --slot staging
az webapp deployment slot swap  --name mi-api --resource-group rg-apis --slot staging
```

### Planes de App Service

```
Free / Shared     → desarrollo y pruebas, sin SLA, sin escala automática
Basic (B1–B3)     → dev/test con escala manual. ~$13/mes (B1)
Standard (S1–S3)  → producción: autoscale, SSL, deployment slots. ~$70/mes (S1)
Premium (P1–P3)   → mayor rendimiento, VNet integration. ~$140/mes (P1v3)
Isolated          → entorno dedicado dentro de una VNet (App Service Environment)
```

### Auto-Scale en App Service

```json
{
  "profiles": [{
    "name": "escala-por-cpu",
    "capacity": { "minimum": "2", "maximum": "10", "default": "2" },
    "rules": [
      {
        "metricTrigger": { "metricName": "CpuPercentage", "threshold": 70, "operator": "GreaterThan" },
        "scaleAction": { "direction": "Increase", "value": "2", "cooldown": "PT5M" }
      },
      {
        "metricTrigger": { "metricName": "CpuPercentage", "threshold": 30, "operator": "LessThan" },
        "scaleAction": { "direction": "Decrease", "value": "1", "cooldown": "PT10M" }
      }
    ]
  }]
}
```

## Azure Container Apps — contenedores sin gestionar Kubernetes

Container Apps es Kubernetes bajo el capó, pero sin exponer la complejidad. Escala a cero, soporta KEDA para escalar por cualquier métrica (cola de Service Bus, longitud de HTTP, CPU), y tiene Dapr integrado.

**Cuándo elegirlo:**
- Múltiples microservicios en contenedores que necesitan comunicarse
- Necesitas escalar a cero cuando no hay tráfico (ahorra coste)
- Quieres escalar por métricas de colas (KEDA) sin configurar Kubernetes
- Tienes background workers o jobs junto con APIs
- No quieres gestionar un clúster Kubernetes

```bash
# Crear entorno y app
az containerapp env create \
  --name env-prod \
  --resource-group rg-apis \
  --location eastus

az containerapp create \
  --name mi-api \
  --resource-group rg-apis \
  --environment env-prod \
  --image miregistry.azurecr.io/mi-api:latest \
  --target-port 8080 \
  --ingress external \
  --min-replicas 0 \           # escala a cero
  --max-replicas 30 \
  --cpu 0.5 \
  --memory 1.0Gi
```

```yaml
# Escalar por longitud de cola de Service Bus (KEDA)
scale:
  minReplicas: 0
  maxReplicas: 20
  rules:
    - name: servicebus-scaler
      custom:
        type: azure-servicebus
        metadata:
          queueName: pedidos
          messageCount: "5"        # 1 réplica por cada 5 mensajes en cola
        auth:
          - secretRef: servicebus-conn
            triggerParameter: connection
```

```yaml
# Revisiones (equivalente a deployment slots)
# Tráfico dividido entre revisiones — canary deployment o A/B testing
traffic:
  - revisionName: mi-api--revision-1
    weight: 90
  - revisionName: mi-api--revision-2
    weight: 10      # 10% del tráfico a la nueva versión
```

### Con Dapr para comunicación entre microservicios

```yaml
# Container App con Dapr activado
dapr:
  enabled: true
  appId: "pedidos-service"
  appPort: 8080

# Llamar a otro servicio por nombre (Dapr resuelve la URL)
# En lugar de http://inventario-service:8080/api/stock
# → http://localhost:3500/v1.0/invoke/inventario-service/method/api/stock
```

## AKS — Kubernetes completo

Cuando necesitas el control total que ofrece Kubernetes: pod affinity, node selectors, custom operators, service mesh con Istio, namespaces por equipo, RBAC granular de Kubernetes.

**Cuándo elegirlo:**
- Organización grande con múltiples equipos que comparten el mismo clúster
- Necesitas Kubernetes features avanzadas (custom schedulers, operators, CRDs)
- Ya tienes experiencia y tooling de Kubernetes (Helm, Kustomize, ArgoCD)
- Workloads con requisitos muy heterogéneos (GPU, nodos con OS específico)
- Migración de on-premises Kubernetes a la nube

**Cuándo NO elegirlo:**
- Equipo de menos de 5 personas sin experiencia en Kubernetes
- La complejidad operacional (upgrades, node pools, networking) no está justificada
- Container Apps resuelve el 90% de tus necesidades

```bash
# Crear clúster AKS con node pool por perfil de workload
az aks create \
  --resource-group rg-apis \
  --name aks-prod \
  --node-count 3 \
  --node-vm-size Standard_D4s_v3 \
  --enable-cluster-autoscaler \
  --min-count 2 \
  --max-count 10 \
  --network-plugin azure \
  --enable-managed-identity \
  --attach-acr miregistry

# Node pool adicional para workloads GPU
az aks nodepool add \
  --cluster-name aks-prod \
  --resource-group rg-apis \
  --name gpupool \
  --node-count 2 \
  --node-vm-size Standard_NC6s_v3

# Aplicar manifiestos
az aks get-credentials --resource-group rg-apis --name aks-prod
kubectl apply -f manifests/
```

## Azure Functions — serverless puro

Para APIs event-driven, jobs programados o endpoints de bajo tráfico donde pagar por instancia desperdicia dinero.

**Cuándo elegirlo:**
- Endpoints que se llaman con poca frecuencia (< 1 req/seg en promedio)
- Procesadores de eventos (Service Bus, Event Hub, Blob triggers)
- Jobs programados (cron)
- Pago por ejecución — 1 millón de ejecuciones gratis por mes en Consumption

**Cuándo NO elegirlo:**
- APIs de latencia baja sin tolerancia a cold start
- Workloads de alta frecuencia sostenida (sale más caro que App Service)
- Necesitas estado entre ejecuciones (usa Durable Functions o Entities)

```csharp
// HTTP Trigger — API endpoint serverless
[Function("ObtenerPedido")]
public async Task<IActionResult> Run(
    [HttpTrigger(AuthorizationLevel.Anonymous, "get", Route = "pedidos/{id}")] HttpRequest req,
    Guid id,
    FunctionContext context)
{
    var pedido = await _repo.ObtenerAsync(id);
    return pedido is null ? new NotFoundResult() : new OkObjectResult(pedido);
}

// Timer Trigger — job diario
[Function("LimpiarLogsAntiguos")]
public async Task LimpiarLogs(
    [TimerTrigger("0 0 2 * * *")] TimerInfo timer)  // cada día a las 2am
{
    await _repo.EliminarLogsAntiguosAsync(DateTime.UtcNow.AddDays(-90));
}

// Service Bus Trigger — procesar mensajes de una cola
[Function("ProcesarPedido")]
public async Task ProcesarPedido(
    [ServiceBusTrigger("pedidos", Connection = "ServiceBus")] ServiceBusReceivedMessage message)
{
    var pedido = message.Body.ToObjectFromJson<PedidoDto>();
    await _procesador.ProcesarAsync(pedido);
}
```

### Planes de Azure Functions

```
Consumption          → pago por ejecución, escala a cero, cold start ~200ms-3s
Premium              → instancias pre-calentadas (sin cold start), VNet, más potencia
Dedicated (App Svc)  → correr en un App Service Plan existente — sin cold start
Container Apps       → Functions como contenedor dentro de Container Apps
```

## Comparativa final

| | App Service | Container Apps | AKS | Functions |
|---|---|---|---|---|
| Unidad de despliegue | Código o imagen | Imagen | Pods/Manifests | Código |
| Escala a cero | No (salvo Consumption) | Sí | No | Sí (Consumption) |
| Cold start | No | Sí (con escala a 0) | No | Sí (Consumption) |
| Gestión de infra | Mínima | Mínima | Alta | Ninguna |
| Múltiples servicios | Uno por app | Sí, nativamente | Sí, nativamente | Uno por función |
| Escala por cola/evento | No | Sí (KEDA) | Sí (KEDA) | Sí (trigger) |
| Coste base | ~$70/mes (S1) | Por uso + réplicas | Por nodo VM | $0 (< 1M req) |
| Curva de aprendizaje | Baja | Media | Alta | Baja |

## Guía de decisión

```
¿Es un servicio único (una API, una web app)?
└─ Sí → App Service

¿Son múltiples microservicios en contenedores?
│
├─ Con equipo pequeño → Container Apps
└─ Con equipo grande y Kubernetes expertise → AKS

¿Es procesamiento de eventos, jobs, o tráfico muy esporádico?
└─ Azure Functions (Consumption)

¿Necesitas latencia consistente sin cold start y bajo tráfico?
└─ Azure Functions (Premium) o App Service (Basic)
```
