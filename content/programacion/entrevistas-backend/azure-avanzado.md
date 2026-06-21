---
title: "Preguntas de Entrevista — Azure Avanzado"
description: "Preguntas avanzadas sobre AKS, Durable Functions, Azure DevOps, Bicep/IaC, Application Insights, Azure Monitor, Cosmos DB avanzado, Service Bus avanzado, seguridad Zero Trust y optimización de costes."
topic: "Entrevistas"
tags: ["entrevista", "azure", "aks", "durable-functions", "bicep", "application-insights", "cosmos-db", "service-bus", "zero-trust", "costes"]
date: 2026-06-20
order: 6
---

## Azure Compute avanzado

---

### ❓ ¿Cuáles son los patrones de Durable Functions y cuándo usar cada uno?

**Respuesta:**

Durable Functions orquesta workflows de larga duración con estado persistente en Azure Storage.

```csharp
// Patrón 1: Function Chaining — ejecutar funciones en secuencia
[Function("OrdenCompra")]
public static async Task<string> OrdenCompraOrchestrator(
    [OrchestrationTrigger] TaskOrchestrationContext context)
{
    var pedidoId = context.GetInput<string>()!;

    await context.CallActivityAsync("ValidarInventario", pedidoId);
    await context.CallActivityAsync("ProcesarPago",     pedidoId);
    await context.CallActivityAsync("EnviarConfirmacion", pedidoId);

    return "Completado";
}

// Patrón 2: Fan-out / Fan-in — paralelizar trabajo y esperar todos los resultados
[Function("ProcesarImagenes")]
public static async Task<List<string>> FanOutOrchestrator(
    [OrchestrationTrigger] TaskOrchestrationContext context)
{
    var imagenes = await context.CallActivityAsync<List<string>>("ObtenerImagenes", null);

    // Lanzar todas en paralelo (fan-out)
    var tareas = imagenes.Select(img =>
        context.CallActivityAsync<string>("RedimensionarImagen", img));

    // Esperar todas (fan-in)
    var resultados = await Task.WhenAll(tareas);
    return resultados.ToList();
}

// Patrón 3: Human Interaction — esperar aprobación con timeout
[Function("AprobacionGasto")]
public static async Task<bool> AprobacionOrchestrator(
    [OrchestrationTrigger] TaskOrchestrationContext context)
{
    var solicitud = context.GetInput<SolicitudGasto>()!;

    // Notificar al manager
    await context.CallActivityAsync("NotificarManager", solicitud);

    // Esperar aprobación o timeout de 3 días
    using var cts = new CancellationTokenSource();
    var aprobacion = context.WaitForExternalEvent<bool>("Aprobacion");
    var timeout    = context.CreateTimer(context.CurrentUtcDateTime.AddDays(3), cts.Token);

    var primero = await Task.WhenAny(aprobacion, timeout);
    if (primero == aprobacion) {
        cts.Cancel();  // cancelar el timer
        return await aprobacion;
    }

    // Timeout — rechazar automáticamente
    await context.CallActivityAsync("NotificarRechazoAutomatico", solicitud);
    return false;
}

// Patrón 4: Monitor — polling con backoff hasta condición cumplida
[Function("MonitorJobExterno")]
public static async Task<string> MonitorOrchestrator(
    [OrchestrationTrigger] TaskOrchestrationContext context)
{
    var jobId = context.GetInput<string>()!;

    while (true) {
        var estado = await context.CallActivityAsync<string>("CheckEstadoJob", jobId);

        if (estado == "Completado") return "Job terminado";
        if (estado == "Error")      return "Job falló";

        // Esperar 30 segundos antes del siguiente check (no consume recursos mientras espera)
        var proxCheck = context.CurrentUtcDateTime.AddSeconds(30);
        await context.CreateTimer(proxCheck, CancellationToken.None);
    }
}

// Enviar evento externo desde una API (para patrón Human Interaction)
[HttpPost("aprobar/{instanceId}")]
public async Task<IActionResult> Aprobar(string instanceId, [FromBody] bool decision) {
    await _durableClient.RaiseEventAsync(instanceId, "Aprobacion", decision);
    return Ok();
}
```

---

### ❓ ¿Cómo funcionan los Node Pools en AKS y cuándo usarlos?

**Respuesta:**

Un node pool es un grupo de VMs con la misma SKU y configuración dentro de un clúster AKS.

```bash
# Pool de sistema — para pods de sistema (coreDNS, kube-proxy, etc.)
az aks nodepool add \
  --resource-group mi-rg --cluster-name mi-aks \
  --name sistema \
  --node-count 3 \
  --node-vm-size Standard_D4s_v5 \
  --mode System

# Pool de aplicación — para tus workloads
az aks nodepool add \
  --resource-group mi-rg --cluster-name mi-aks \
  --name apppool \
  --node-count 2 \
  --min-count 1 --max-count 10 \
  --enable-cluster-autoscaler \
  --node-vm-size Standard_D8s_v5 \
  --mode User

# Pool GPU — para ML inference
az aks nodepool add \
  --name gpupool \
  --node-vm-size Standard_NC6s_v3 \
  --node-taints "nvidia.com/gpu=true:NoSchedule" \
  --node-labels "hardware=gpu"

# Pool Spot — para workloads tolerantes a interrupciones (80% descuento)
az aks nodepool add \
  --name spotpool \
  --priority Spot \
  --eviction-policy Delete \
  --spot-max-price -1 \
  --node-taints "kubernetes.azure.com/scalesetpriority=spot:NoSchedule"
```

```yaml
# Pod que solo va al pool GPU (usando node selector y tolerations)
spec:
  nodeSelector:
    hardware: gpu
  tolerations:
    - key: "nvidia.com/gpu"
      operator: "Equal"
      value: "true"
      effect: "NoSchedule"
  containers:
    - name: inference
      resources:
        limits:
          nvidia.com/gpu: 1
```

---

### ❓ ¿Qué es KEDA y cómo escala pods basándose en eventos?

**Respuesta:**

KEDA (Kubernetes Event-Driven Autoscaler) escala pods a cero y hasta N según métricas externas. HPA solo escala basándose en CPU/memoria del pod.

```yaml
# ScaledObject — configura el escalado para un Deployment
apiVersion: keda.sh/v1alpha1
kind: ScaledObject
metadata:
  name: procesador-pedidos-scaler
spec:
  scaleTargetRef:
    name: procesador-pedidos      # el Deployment a escalar
  minReplicaCount: 0              # puede escalar a 0 (sin costo cuando no hay trabajo)
  maxReplicaCount: 50
  cooldownPeriod: 60              # segundos antes de volver a escalar hacia abajo
  triggers:
    # Escalar según mensajes en Service Bus
    - type: azure-servicebus
      metadata:
        queueName: pedidos-queue
        namespace: mi-namespace
        messageCount: "5"         # 1 réplica por cada 5 mensajes en la cola
      authenticationRef:
        name: keda-trigger-auth

    # También puede escalar por: HTTP requests, Prometheus metrics, RabbitMQ, Kafka, etc.

---
# TriggerAuthentication — credenciales para KEDA (usando Managed Identity)
apiVersion: keda.sh/v1alpha1
kind: TriggerAuthentication
metadata:
  name: keda-trigger-auth
spec:
  podIdentity:
    provider: azure-workload  # Workload Identity — sin secrets
```

---

## DevOps y CI/CD en Azure

---

### ❓ ¿Cómo configurarías un pipeline de CI/CD sin credenciales hardcodeadas?

**Respuesta:**

Usar OpenID Connect (OIDC/Workload Identity Federation) — GitHub Actions o Azure DevOps obtienen tokens temporales de Entra ID sin guardar secrets.

```yaml
# GitHub Actions — deploy a Azure sin client secrets
name: Deploy a Azure

on:
  push:
    branches: [main]

permissions:
  id-token: write   # necesario para OIDC
  contents: read

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Login a Azure (OIDC — sin secrets)
        uses: azure/login@v2
        with:
          client-id:       ${{ vars.AZURE_CLIENT_ID }}      # público — no es secreto
          tenant-id:       ${{ vars.AZURE_TENANT_ID }}      # público
          subscription-id: ${{ vars.AZURE_SUBSCRIPTION_ID }}  # público
          # No hay client_secret — GitHub obtiene un token OIDC y Azure lo valida

      - name: Build y push imagen a ACR
        run: |
          az acr build \
            --registry ${{ vars.ACR_NAME }} \
            --image miapi:${{ github.sha }} \
            .

      - name: Deploy a Container App
        uses: azure/container-apps-deploy-action@v1
        with:
          containerAppName:      mi-container-app
          resourceGroup:         mi-rg
          imageToDeploy:         ${{ vars.ACR_NAME }}.azurecr.io/miapi:${{ github.sha }}

      - name: Logout
        if: always()
        run: az logout
```

```bash
# Configurar la Federated Identity Credential en Entra ID (una vez)
az ad app federated-credential create \
  --id $APP_ID \
  --parameters '{
    "name": "github-main",
    "issuer": "https://token.actions.githubusercontent.com",
    "subject": "repo:miorg/mirepo:ref:refs/heads/main",
    "audiences": ["api://AzureADTokenExchange"]
  }'
```

---

### ❓ ¿Qué es Infrastructure as Code y cuál es la diferencia entre Bicep y Terraform?

**Respuesta:**

IaC define la infraestructura como archivos de código versionados en git. Permite reproducibilidad, review de cambios y despliegue automático.

```bicep
// Bicep — DSL nativo de Azure (compila a ARM templates)
param location string = resourceGroup().location
param appName string

resource appServicePlan 'Microsoft.Web/serverfarms@2023-01-01' = {
  name:     '${appName}-plan'
  location: location
  sku: {
    name: 'P1v3'
    tier: 'PremiumV3'
  }
}

resource webApp 'Microsoft.Web/sites@2023-01-01' = {
  name:       appName
  location:   location
  properties: {
    serverFarmId: appServicePlan.id
    siteConfig: {
      netFrameworkVersion: 'v8.0'
      appSettings: [
        { name: 'ASPNETCORE_ENVIRONMENT', value: 'Production' }
      ]
    }
  }
}

// Output — para usar en pipelines
output webAppUrl string = 'https://${webApp.properties.defaultHostName}'
```

```
Bicep vs Terraform:

Bicep:
  ✅ Nativo de Azure — soporte inmediato de nuevos recursos (mismo día que ARM)
  ✅ Sin state file que gestionar (Azure es el source of truth)
  ✅ Integración nativa con Azure Portal, CLI y DevOps
  ❌ Solo Azure — no multi-cloud
  ❌ Menos ecosistema de módulos que Terraform

Terraform:
  ✅ Multi-cloud: Azure + AWS + GCP + cualquier provider
  ✅ Ecosistema masivo de módulos en Terraform Registry
  ✅ State management: sabe exactamente qué recursos existen (plan/apply/destroy)
  ❌ State file necesita backend remoto (Azure Blob Storage) y locking
  ❌ Soporte de nuevos recursos de Azure puede llegar semanas después
  ❌ Curva de aprendizaje de HCL y del modelo de state

Cuándo elegir:
  Solo Azure → Bicep (más simple, cero fricción)
  Multi-cloud o equipo con expertise en Terraform → Terraform
```

---

### ❓ ¿Cómo implementarías blue/green deployment en Azure?

**Respuesta:**

```
Blue/Green en App Service (deployment slots):
  1. "blue" = production slot (recibiendo tráfico real)
  2. "green" = staging slot (nueva versión desplegada aquí)
  3. Correr smoke tests en staging
  4. Swap — el slot staging se convierte en producción (atómico, sin downtime)
  5. El slot antiguo queda como rollback inmediato

  az webapp deployment slot swap \
    --name mi-api --resource-group mi-rg \
    --slot staging --target-slot production
```

```yaml
# Blue/Green en AKS con revision weights (Container Apps)
az containerapp ingress traffic set \
  --name mi-app --resource-group mi-rg \
  --revision-weight mi-app--green=10 mi-app--blue=90
# Canary: 10% al nuevo (green), 90% al actual (blue)
# Ir aumentando: 25/75, 50/50, 90/10, 100/0
# Si hay problemas: volver a 0/100 inmediatamente

# Blue/Green en AKS con dos Deployments y un Service
# El Service apunta al label "version: blue" o "version: green"
# Cambiar el label del Service = cambio atómico de tráfico
kubectl patch service mi-api -p '{"spec":{"selector":{"version":"green"}}}'
```

---

## Observabilidad y Monitoreo

---

### ❓ ¿Cuál es la diferencia entre Application Insights y Azure Monitor?

**Respuesta:**

```
Azure Monitor — la plataforma base de observabilidad de Azure
  Recibe métricas y logs de TODOS los recursos de Azure (VMs, App Services, SQL, etc.)
  Componentes:
    - Metrics: series temporales de números (CPU %, RPS, latencia)
    - Logs: datos estructurados en Log Analytics Workspace (KQL para queries)
    - Alerts: reglas que disparan actions (email, webhook, auto-remediation)
    - Dashboards: visualización de métricas y logs

Application Insights — SDK para instrumentar TU aplicación
  Telemetría de la app: requests, dependencias, excepciones, logs, custom events
  Funciona enviando datos a un Log Analytics Workspace (ahora integrado con Azure Monitor)
  Tiene features específicos de app: Application Map, Live Metrics, Profiler, Snapshot Debugger
```

```csharp
// Application Insights en ASP.NET Core
builder.Services.AddApplicationInsightsTelemetry(options => {
    options.ConnectionString = builder.Configuration["ApplicationInsights:ConnectionString"];
});

// Telemetría personalizada
public class PedidosService {
    private readonly TelemetryClient _telemetry;

    public async Task<Pedido> CrearAsync(CrearPedidoDto dto) {
        using var operation = _telemetry.StartOperation<RequestTelemetry>("CrearPedido");
        try {
            var pedido = await _repo.CreateAsync(dto);

            // Custom event con propiedades
            _telemetry.TrackEvent("PedidoCreado", new Dictionary<string, string> {
                ["UsuarioId"] = dto.UsuarioId,
                ["Total"]     = pedido.Total.ToString("F2"),
                ["Canal"]     = dto.Canal
            });

            // Custom metric
            _telemetry.TrackMetric("PedidoTotal", (double)pedido.Total);

            return pedido;
        } catch (Exception ex) {
            operation.Telemetry.Success = false;
            _telemetry.TrackException(ex);
            throw;
        }
    }
}
```

```kql
// Queries KQL en Log Analytics

// Latencia p50/p95/p99 de los últimos 30 min
requests
| where timestamp >= ago(30m)
| summarize
    p50 = percentile(duration, 50),
    p95 = percentile(duration, 95),
    p99 = percentile(duration, 99)
  by bin(timestamp, 1m)
| render timechart

// Top 10 operaciones más lentas
requests
| where timestamp >= ago(1h) and success == true
| summarize avg_duration = avg(duration), count = count() by name
| top 10 by avg_duration desc

// Excepciones más frecuentes
exceptions
| where timestamp >= ago(24h)
| summarize count = count() by type, outerMessage
| order by count desc
| take 20

// Correlation — seguir un request completo por su operation_Id
requests | union dependencies | union traces
| where operation_Id == "abc123"
| order by timestamp asc
```

---

### ❓ ¿Cómo configurarías alertas inteligentes en Azure Monitor?

**Respuesta:**

```
Tipos de alertas:
  Metric Alert   → umbral en una métrica numérica (CPU > 80%, latencia > 500ms)
  Log Alert      → query KQL cuyo resultado supera un umbral
  Activity Alert → cambios en recursos de Azure (deployed, deleted, policy violated)
  Smart Detection → Application Insights detecta anomalías automáticamente
```

```bash
# Alert cuando tasa de errores HTTP 5xx > 5% en 5 minutos
az monitor metrics alert create \
  --name "Alta tasa de errores" \
  --resource-group mi-rg \
  --scopes "/subscriptions/.../resourceGroups/.../providers/Microsoft.Web/sites/mi-api" \
  --condition "avg Http5xx > 5" \
  --window-size 5m \
  --evaluation-frequency 1m \
  --action mi-action-group \
  --description "Más del 5% de requests devuelven 500"

# Alert de Log (KQL) — cuando hay más de 10 excepciones en 5 minutos
az monitor scheduled-query create \
  --name "Excepciones frecuentes" \
  --resource-group mi-rg \
  --scopes "/subscriptions/.../workspaces/mi-workspace" \
  --condition-query "exceptions | where timestamp > ago(5m) | count" \
  --condition-threshold 10 \
  --condition-operator GreaterThan \
  --evaluation-frequency 5m \
  --action-groups mi-action-group
```

---

## Azure — Seguridad avanzada

---

### ❓ ¿Qué es Zero Trust y cómo se aplica en Azure?

**Respuesta:**

Zero Trust es un modelo de seguridad que asume que la red no es de confianza y verifica explícitamente cada request, independientemente de si viene de dentro o fuera del perímetro.

```
Principios Zero Trust:
  1. Verify Explicitly — autenticar y autorizar siempre usando todos los datos disponibles
     (identidad, ubicación, dispositivo, servicio, carga de trabajo, anomalías de datos)
  2. Least Privilege — mínimo acceso necesario
     (JIT: Just-In-Time access, JEA: Just-Enough-Access, políticas adaptativas)
  3. Assume Breach — asumir que el atacante ya está dentro
     (minimizar radio de explosión, encriptar todo, monitoreo continuo)

Implementación en Azure:
  IDENTIDAD:
    - Entra ID con MFA y Conditional Access (bloquear si dispositivo no conforme o IP rara)
    - Managed Identities (sin credenciales que se puedan filtrar)
    - Privileged Identity Management (PIM) para acceso JIT a roles privilegiados

  RED:
    - Microsegmentación con NSG + Application Security Groups
    - Private Endpoints para todos los servicios (sin tráfico público)
    - Azure Firewall + DDoS Protection
    - No flat network — Zero Trust Network Access (ZTNA) con Entra Private Access

  DATOS:
    - Cifrado en reposo (Azure Storage Encryption, TDE en SQL)
    - Cifrado en tránsito (TLS 1.2+ obligatorio)
    - Microsoft Purview para clasificación y protección de datos sensibles

  APLICACIONES:
    - API Management como gateway único — autenticación centralizada
    - WAF en Front Door/Application Gateway
    - Defender for Cloud para vulnerability assessment continuo
```

---

### ❓ ¿Qué es Privileged Identity Management (PIM) y por qué importa?

**Respuesta:**

PIM en Entra ID gestiona, controla y monitorea el acceso a roles privilegiados (Owner, Contributor, User Access Administrator) de forma JIT (Just-In-Time).

```
Sin PIM:
  Los administradores tienen el rol de Owner PERMANENTEMENTE
  → Si la cuenta se compromete, el atacante tiene acceso full 24/7
  → Sin auditoría de para qué usaron el acceso

Con PIM:
  Los administradores son elegibles para el rol (no lo tienen permanentemente)
  Cuando necesitan el rol: solicitan activación → justificación → aprobación opcional → MFA
  El rol se activa por N horas (máx configurado, ej. 4 horas) → expira automáticamente
  Todo queda en el audit log
```

```bash
# Con Azure CLI (para automatización)
# Ver roles elegibles
az rest --method GET \
  --url "https://management.azure.com/subscriptions/{subId}/providers/Microsoft.Authorization/roleEligibilityScheduleInstances?api-version=2020-10-01-preview"

# En el portal:
# Entra ID → Privileged Identity Management → Azure Resources
# → Assign → Eligible (no Active)
# → Max activation duration: 4 hours
# → Require justification: Yes
# → Require approval: Yes (para Owner/UAA)
# → Require MFA: Yes
```

---

## Azure — Optimización de costes

---

### ❓ ¿Cómo optimizarías los costes de un entorno Azure?

**Respuesta:**

```
1. RIGHT-SIZING — usar la SKU correcta
   Problem: sobreaprovisionamiento "por si acaso"
   Solution: Azure Advisor → Recommendations → Cost
   → Sugiere VMs infrautilizadas, DBs sobredimensionadas
   → Cambiar D8s a D4s si el CPU promedio es 10%

2. RESERVAS (Reserved Instances)
   Comprometerse a 1 o 3 años → hasta 72% de descuento vs pay-as-you-go
   → Para VMs y App Services estables (que siempre están encendidas)
   → Azure Hybrid Benefit: si ya tienes licencias Windows Server/SQL Server → hasta 85% descuento

3. SPOT VMs y SPOT Node Pools en AKS
   → 60-90% descuento para workloads tolerantes a interrupciones
   → CI/CD runners, batch processing, ML training
   → Azure puede desalojar con 30 segundos de aviso

4. ESCALA A CERO
   → Azure Functions (Consumption Plan): pagas por ejecución, $0 cuando no hay tráfico
   → Container Apps con minReplicas: 0
   → AKS + KEDA: pods escalados a 0 cuando la cola está vacía

5. STORAGE LIFECYCLE POLICIES
   → Mover automáticamente blobs a Cool (tras 30 días) y Archive (tras 90 días)
   → Archive: 99% más barato que Hot pero acceso tarda horas
   az storage account management-policy create --account-name mi-storage \
     --resource-group mi-rg --policy @lifecycle-policy.json

6. AUTO-SHUTDOWN DE ENTORNOS DE DESARROLLO
   → Las VMs y App Services de dev/staging se apagan automáticamente fuera de horario laboral
   → Ahorro típico: 60-70% del coste de entornos no-prod

7. AZURE COST MANAGEMENT
   → Presupuestos con alertas (email cuando llegas al 80% del presupuesto mensual)
   → Cost Analysis por tag (taggear todo: env=prod, team=backend, proyecto=miapp)
   → Exportar a Storage para análisis con Power BI
```

---

### ❓ ¿Qué es Azure Policy y cuándo usarlo?

**Respuesta:**

Azure Policy permite definir y hacer cumplir reglas sobre los recursos de Azure a nivel de Management Group, Subscription o Resource Group.

```
Efectos de una Policy:
  Audit     → registrar incumplimientos pero no bloquear (para empezar)
  Deny      → bloquear creación/modificación de recursos que no cumplen
  Modify    → modificar automáticamente el recurso al crearlo (añadir tags, etc.)
  DeployIfNotExists → desplegar automáticamente recursos relacionados requeridos

Casos de uso comunes:
  - Forzar tags obligatorios (env, owner, cost-center) en todos los recursos
  - Prohibir crear recursos en regiones no permitidas (por compliance o latencia)
  - Forzar que todas las Storage Accounts usen HTTPS only
  - Forzar que las SQL databases tengan TDE activado
  - Forzar que los recursos usen SKUs aprobadas (ej: no P5v3, máximo P2v3)
```

```bash
# Policy que fuerza tag 'env' en todos los recursos
az policy definition create \
  --name "RequireEnvTag" \
  --display-name "Require 'env' tag on all resources" \
  --rules '{
    "if": {
      "field": "tags[env]",
      "exists": "false"
    },
    "then": { "effect": "deny" }
  }' \
  --mode All

# Asignar la policy a la suscripción
az policy assignment create \
  --name "RequireEnvTag" \
  --scope "/subscriptions/{subId}" \
  --policy "RequireEnvTag"

# Azure Policy Initiative (agrupa múltiples policies)
# Ej: "CIS Azure Benchmark" — 100+ policies de seguridad agrupadas en una sola iniciativa
az policy set-definition create \
  --name "MiBaseline" \
  --definitions '[
    {"policyDefinitionId": "/providers/Microsoft.Authorization/policyDefinitions/{id1}"},
    {"policyDefinitionId": "/providers/Microsoft.Authorization/policyDefinitions/{id2}"}
  ]'
```

---

### ❓ ¿Cómo diagnosticarías que un Container App o App Service no responde?

**Respuesta:**

```
PROCESO SISTEMÁTICO:

1. Revisar el estado de la App:
   az containerapp show -n mi-app -g mi-rg --query "properties.runningStatus"
   az webapp show -n mi-api -g mi-rg --query "state"

2. Revisar los logs recientes (últimos 100 lines):
   az containerapp logs show -n mi-app -g mi-rg --tail 100 --follow

   En App Service: Log Stream en el portal o:
   az webapp log tail -n mi-api -g mi-rg

3. Revisar las métricas en Azure Monitor:
   - Requests/sec, HTTP 5xx rate, Average Response Time
   - Memory Working Set % (si está al 100% → OOM)
   - CPU % (si está al 100% → CPU-bound o deadlock)

4. Revisar Application Insights:
   - Failures tab → cuáles requests fallan y con qué excepción
   - Performance tab → qué operación es el cuello de botella
   - Application Map → qué dependencia está fallando (DB, Service Bus, API externa)

5. Revisar la DB:
   - Azure SQL: Query Performance Insights → queries más lentas
   - Elastic Pool: ¿está al límite de DTUs/vCores?
   - ¿Hay bloqueos? → sys.dm_exec_requests

6. Revisar dependencias externas:
   - Azure Service Health → ¿hay una interrupción de servicio en esa región?
   - Health de la Storage Account, Service Bus, Redis que usa la app

7. Escalar hacia arriba si es un problema de capacidad:
   az containerapp update -n mi-app -g mi-rg --min-replicas 3 --max-replicas 20
   az appservice plan update -n mi-plan -g mi-rg --sku P3v3
```

---

## Preguntas rápidas — Azure Avanzado

| Pregunta | Respuesta clave |
|---|---|
| ¿Qué es Azure Service Health? | Panel que muestra incidentes activos, mantenimientos planificados y el historial de salud de los servicios de Azure en tu suscripción. Configura alertas para saber si hay una interrupción en tu región antes de que te llamen los usuarios. |
| ¿Diferencia entre Azure DNS y DNS privado? | Azure DNS hospeda zonas DNS públicas (que resuelven desde internet). Azure Private DNS hospeda zonas privadas solo accesibles desde dentro de VNETs. Necesario para Private Endpoints (que deben resolver a IPs privadas dentro de la VNET). |
| ¿Qué es Azure Arc? | Extiende el plano de control de Azure a infraestructura fuera de Azure: VMs on-premises, clusters K8s en otras nubes, SQL servers locales. Permite aplicar políticas, monitoreo y seguridad de Azure a recursos híbridos. |
| ¿Para qué sirve Azure Container Registry? | Registro privado de imágenes Docker y Helm charts. Integrado con AKS (pull directo sin credenciales con Managed Identity), geo-replication para múltiples regiones, y ACR Tasks para CI en la nube. |
| ¿Qué es Defender for Cloud? | Plataforma de seguridad unificada: evalúa la postura de seguridad de todos tus recursos (Secure Score), detecta amenazas activas (SIEM-lite), y da recomendaciones priorizadas de remediation. |
| ¿Cuándo usar Azure Cache for Redis vs Session en cookies? | Redis para estado de sesión en apps con múltiples instancias (las cookies solo guardan datos en el cliente, el servidor no necesita state). También Redis cuando la sesión tiene más de ~4KB (límite de cookies) o contiene datos sensibles que no deben ir al cliente. |
| ¿Qué es la deduplicación en Service Bus? | Con duplicate detection habilitado, Service Bus descarta mensajes con el mismo MessageId recibidos dentro de la ventana de deduplicación (configurable, hasta 7 días). Útil para idempotencia en sistemas donde el productor puede reintentar. |
| ¿Diferencia entre Consumption Plan y Premium Plan en Azure Functions? | Consumption: escala a cero (sin coste base), cold start de ~1-3s, máx 10 min por ejecución, sin VNET integration. Premium: siempre-warm (sin cold start), VNET integration, ejecuciones ilimitadas, más caro (mínimo 1 instancia siempre). |
| ¿Qué es Azure Cosmos DB Change Feed? | Stream ordenado de todos los cambios (inserts y updates) en un container de Cosmos DB. Permite disparar funciones, sincronizar a otros sistemas o construir proyecciones de read models en tiempo real. No incluye deletes (se simulan con soft-delete). |
| ¿Qué son los ARM Deployment Modes? | Complete: Azure elimina recursos que no están en el template (peligroso). Incremental: solo añade/modifica los recursos del template, nunca elimina lo existente (el default y el más seguro para pipelines de CI/CD). |
