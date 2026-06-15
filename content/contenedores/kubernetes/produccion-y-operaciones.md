---
title: "Kubernetes en Producción"
description: "HPA, PodDisruptionBudgets, RBAC, Helm, troubleshooting y checklist de producción para clústeres Kubernetes."
topic: "Kubernetes"
tags: ["kubernetes", "hpa", "rbac", "helm", "produccion", "operaciones", "troubleshooting", "k8s"]
date: 2026-06-12
order: 4
---

## HPA — Horizontal Pod Autoscaler

Escala el número de réplicas automáticamente según métricas.

```yaml
# hpa.yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: api-hpa
  namespace: backend
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: api-deployment
  
  minReplicas: 2
  maxReplicas: 20
  
  metrics:
    # CPU (la más común)
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 60    # escalar si el promedio supera el 60% del requests.cpu
    
    # Memoria
    - type: Resource
      resource:
        name: memory
        target:
          type: Utilization
          averageUtilization: 70
    
    # Métrica personalizada (requiere custom metrics adapter)
    - type: Pods
      pods:
        metric:
          name: http_requests_per_second
        target:
          type: AverageValue
          averageValue: "100"
  
  # Comportamiento de escala (evitar flapping)
  behavior:
    scaleUp:
      stabilizationWindowSeconds: 60    # esperar 1 min antes de escalar arriba
      policies:
        - type: Pods
          value: 4
          periodSeconds: 60             # máximo +4 Pods por minuto
        - type: Percent
          value: 100
          periodSeconds: 60             # o doblar, lo que sea menor
      selectPolicy: Min
    
    scaleDown:
      stabilizationWindowSeconds: 300   # esperar 5 min antes de escalar abajo
      policies:
        - type: Pods
          value: 1
          periodSeconds: 60             # máximo -1 Pod por minuto (más conservador)
```

```bash
# Ver HPA
kubectl get hpa -n backend
kubectl describe hpa api-hpa -n backend

# Forzar escala manual (desactiva el HPA temporalmente)
kubectl scale deployment/api-deployment --replicas=10 -n backend

# Ver métricas actuales del HPA
kubectl get hpa api-hpa -n backend -o yaml | grep -A10 "currentMetrics"
```

## VPA — Vertical Pod Autoscaler

Ajusta los `requests` y `limits` de los contenedores automáticamente.

```yaml
# Requiere instalar el VPA operator primero
apiVersion: autoscaling.k8s.io/v1
kind: VerticalPodAutoscaler
metadata:
  name: api-vpa
  namespace: backend
spec:
  targetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: api-deployment
  updatePolicy:
    updateMode: "Off"       # Off: solo recomendar (sin modificar Pods)
                            # Initial: solo al crear Pods
                            # Auto: evict y recrear Pods con nuevos recursos
  resourcePolicy:
    containerPolicies:
      - containerName: api
        minAllowed:
          cpu: "100m"
          memory: "128Mi"
        maxAllowed:
          cpu: "2"
          memory: "4Gi"
        controlledResources: ["cpu", "memory"]
```

```bash
# Ver recomendaciones del VPA
kubectl get vpa api-vpa -n backend
kubectl describe vpa api-vpa -n backend
```

## PodDisruptionBudget — tolerancia a fallos planificados

Garantiza disponibilidad mínima durante actualizaciones de nodos, drenado, etc.

```yaml
# pdb.yaml
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: api-pdb
  namespace: backend
spec:
  selector:
    matchLabels:
      app: api
  
  # Opción A: mínimo de Pods disponibles
  minAvailable: 2
  
  # Opción B: máximo de Pods no disponibles (no usar ambas)
  # maxUnavailable: 1
  # maxUnavailable: "20%"    # porcentaje del total de réplicas

# Con 3 réplicas y minAvailable: 2:
#   kubectl drain node → puede eliminar solo 1 Pod a la vez (espera a que vuelva)
```

## RBAC — control de acceso

```yaml
# Role: permisos dentro de un namespace
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: developer
  namespace: backend
rules:
  - apiGroups: [""]                    # "" = core API group
    resources: ["pods", "services", "configmaps"]
    verbs: ["get", "list", "watch"]    # solo lectura
  - apiGroups: ["apps"]
    resources: ["deployments", "replicasets"]
    verbs: ["get", "list", "watch", "update", "patch"]
  - apiGroups: [""]
    resources: ["pods/log", "pods/exec"]
    verbs: ["get", "create"]           # logs y exec
  - apiGroups: [""]
    resources: ["pods"]
    resourceNames: ["specific-pod"]    # restringir a Pods específicos
    verbs: ["delete"]
---
# RoleBinding: asignar el Role a un usuario, grupo o ServiceAccount
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: developer-binding
  namespace: backend
subjects:
  - kind: User
    name: "dev@empresa.com"
    apiGroup: rbac.authorization.k8s.io
  - kind: Group
    name: "backend-team"
    apiGroup: rbac.authorization.k8s.io
  - kind: ServiceAccount
    name: ci-deployer
    namespace: ci-cd
roleRef:
  kind: Role
  name: developer
  apiGroup: rbac.authorization.k8s.io
```

```yaml
# ClusterRole: permisos a nivel de clúster (o para todos los namespaces)
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRole
metadata:
  name: cluster-reader
rules:
  - apiGroups: [""]
    resources: ["nodes", "namespaces", "persistentvolumes"]
    verbs: ["get", "list", "watch"]
  - apiGroups: ["metrics.k8s.io"]
    resources: ["nodes", "pods"]
    verbs: ["get", "list"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: ClusterRoleBinding
metadata:
  name: cluster-reader-binding
subjects:
  - kind: Group
    name: "sre-team"
    apiGroup: rbac.authorization.k8s.io
roleRef:
  kind: ClusterRole
  name: cluster-reader
  apiGroup: rbac.authorization.k8s.io
```

```yaml
# ServiceAccount para aplicaciones dentro del clúster
apiVersion: v1
kind: ServiceAccount
metadata:
  name: api-service-account
  namespace: backend
  annotations:
    # Azure: vincular a Managed Identity con Workload Identity
    azure.workload.identity/client-id: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
---
# Permitir que la aplicación lea Secrets de su propio namespace
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: secret-reader
  namespace: backend
rules:
  - apiGroups: [""]
    resources: ["secrets"]
    resourceNames: ["api-secrets"]   # solo este Secret específico
    verbs: ["get"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: api-secret-reader
  namespace: backend
subjects:
  - kind: ServiceAccount
    name: api-service-account
roleRef:
  kind: Role
  name: secret-reader
  apiGroup: rbac.authorization.k8s.io
```

```bash
# Verificar permisos
kubectl auth can-i create pods -n backend
kubectl auth can-i create pods -n backend --as dev@empresa.com
kubectl auth can-i '*' '*' --as system:serviceaccount:backend:api-service-account

# Ver todos los roles y bindings
kubectl get roles,rolebindings -n backend
kubectl get clusterroles,clusterrolebindings

# Ver qué puede hacer un ServiceAccount
kubectl auth can-i --list -n backend \
  --as system:serviceaccount:backend:api-service-account
```

## Helm — gestor de paquetes para Kubernetes

```bash
# Instalar Helm
curl https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3 | bash

# Repositorios de charts
helm repo add stable https://charts.helm.sh/stable
helm repo add bitnami https://charts.bitnami.com/bitnami
helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx
helm repo update

# Buscar charts
helm search repo postgres
helm search hub redis             # busca en Artifact Hub

# Instalar un chart
helm install mi-postgres bitnami/postgresql \
  --namespace backend \
  --create-namespace \
  --set auth.postgresPassword=secreto \
  --set primary.persistence.size=50Gi \
  --set primary.resources.requests.cpu=500m

# Con archivo de valores
helm install mi-postgres bitnami/postgresql \
  --namespace backend \
  -f values-postgres.yaml

# Ver qué se va a instalar sin instalarlo
helm install mi-postgres bitnami/postgresql --dry-run --debug \
  -f values-postgres.yaml

# Gestión del ciclo de vida
helm list -n backend
helm status mi-postgres -n backend
helm upgrade mi-postgres bitnami/postgresql -f values-postgres.yaml -n backend
helm rollback mi-postgres 1 -n backend     # volver a revisión 1
helm uninstall mi-postgres -n backend
helm history mi-postgres -n backend        # historial de revisiones
```

### Crear un chart propio

```bash
# Estructura de un chart
helm create mi-api
```

```
mi-api/
  Chart.yaml          # metadatos del chart
  values.yaml         # valores por defecto
  values-prod.yaml    # sobreescrituras para producción
  templates/
    deployment.yaml   # usa {{ .Values.xxx }}
    service.yaml
    ingress.yaml
    configmap.yaml
    _helpers.tpl      # funciones reutilizables (helpers)
    NOTES.txt         # instrucciones post-instalación
  charts/             # dependencias (sub-charts)
```

```yaml
# values.yaml — valores por defecto
replicaCount: 2

image:
  repository: mi-api
  tag: "1.0.0"
  pullPolicy: IfNotPresent

service:
  type: ClusterIP
  port: 80

ingress:
  enabled: true
  host: api.empresa.com
  tls: true

resources:
  requests:
    cpu: "100m"
    memory: "128Mi"
  limits:
    cpu: "500m"
    memory: "512Mi"

autoscaling:
  enabled: true
  minReplicas: 2
  maxReplicas: 10
  targetCPUUtilizationPercentage: 60

config:
  appEnv: production
  logLevel: info

secrets:
  existingSecret: api-secrets
```

```yaml
# templates/deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: {{ include "mi-api.fullname" . }}
  labels:
    {{- include "mi-api.labels" . | nindent 4 }}
spec:
  {{- if not .Values.autoscaling.enabled }}
  replicas: {{ .Values.replicaCount }}
  {{- end }}
  selector:
    matchLabels:
      {{- include "mi-api.selectorLabels" . | nindent 6 }}
  template:
    metadata:
      labels:
        {{- include "mi-api.selectorLabels" . | nindent 8 }}
    spec:
      containers:
        - name: {{ .Chart.Name }}
          image: "{{ .Values.image.repository }}:{{ .Values.image.tag | default .Chart.AppVersion }}"
          imagePullPolicy: {{ .Values.image.pullPolicy }}
          ports:
            - containerPort: 8000
          envFrom:
            - configMapRef:
                name: {{ include "mi-api.fullname" . }}-config
            {{- if .Values.secrets.existingSecret }}
            - secretRef:
                name: {{ .Values.secrets.existingSecret }}
            {{- end }}
          resources:
            {{- toYaml .Values.resources | nindent 12 }}
```

```bash
# Instalar el chart propio
helm install mi-api ./mi-api -n backend -f ./mi-api/values-prod.yaml

# Lint: verificar sintaxis
helm lint ./mi-api

# Template: ver el YAML generado
helm template mi-api ./mi-api -f values-prod.yaml

# Empaquetar y subir a un registry
helm package ./mi-api
helm push mi-api-1.0.0.tgz oci://miregistro.azurecr.io/helm
```

## Troubleshooting — guía de diagnóstico

```bash
# ── Pod no arranca ────────────────────────────────────────
kubectl get pods -n backend
# STATUS: Pending | CrashLoopBackOff | OOMKilled | ImagePullBackOff | Error | Init:Error

kubectl describe pod <pod-name> -n backend
# Ver: Events (al final) — explica por qué el Pod no arranca

kubectl logs <pod-name> -n backend
kubectl logs <pod-name> -n backend --previous   # si crasheó

# Pending:
#   - No hay nodos con recursos suficientes
#   - taints/tolerations no coinciden
#   - affinity rules no se satisfacen
#   → kubectl describe pod → Events: "0/3 nodes are available"

# CrashLoopBackOff:
#   - El proceso principal del contenedor muere → K8s lo reinicia con backoff exponencial
#   → kubectl logs --previous para ver el último crash

# OOMKilled:
#   - El contenedor superó el limits.memory → el kernel lo mata
#   → aumentar limits.memory o reducir el uso de RAM

# ImagePullBackOff:
#   - Imagen no existe o credenciales incorrectas
#   → verificar nombre, tag, y imagePullSecrets

# ── Service no recibe tráfico ─────────────────────────────
kubectl get endpoints <service-name> -n backend
# Si está vacío → los labels del selector no coinciden con los Pods

kubectl get pods -l app=api -n backend          # ver Pods con esa label
kubectl get svc api-service -n backend -o yaml  # ver el selector

# ── Pod no puede conectarse a otro ───────────────────────
kubectl run test --rm -it --image=busybox --restart=Never -n backend -- sh
# nslookup api-service.backend.svc.cluster.local
# wget -O- http://api-service/health

# ── Recursos del nodo ─────────────────────────────────────
kubectl top nodes
kubectl top pods -n backend --sort-by=memory
kubectl describe node <node-name> | grep -A20 "Allocated resources"

# ── Eventos del clúster ───────────────────────────────────
kubectl get events -n backend --sort-by='.lastTimestamp'
kubectl get events -n backend --field-selector reason=BackOff

# ── Contexto y permisos ───────────────────────────────────
kubectl auth can-i list pods -n backend
kubectl config view --minify

# ── Inspección avanzada ───────────────────────────────────
kubectl get pod <pod> -o jsonpath='{.status.conditions}' -n backend
kubectl get pod <pod> -o jsonpath='{.status.containerStatuses[0].state}' -n backend

# Debug container (sin modificar el Pod original)
kubectl debug -it <pod-name> -n backend \
  --image=busybox \
  --copy-to=debug-pod \
  --share-processes \
  -- sh
```

## Checklist de producción

```
Pods:
  ✓ resources.requests y resources.limits definidos en todos los contenedores
  ✓ livenessProbe y readinessProbe configuradas
  ✓ startupProbe para apps que tarden en iniciar
  ✓ USER no root en el Dockerfile (runAsNonRoot: true)
  ✓ readOnlyRootFilesystem: true (con tmpfs para /tmp)
  ✓ allowPrivilegeEscalation: false

Deployments:
  ✓ Al menos 2 réplicas en producción
  ✓ strategy.rollingUpdate con maxUnavailable: 0
  ✓ PodDisruptionBudget definido
  ✓ topologySpreadConstraints o podAntiAffinity
  ✓ HPA configurado (no escalar a mano)
  ✓ Imagen con tag específico — nunca :latest en producción

Configuración:
  ✓ Secretos en Secret (no en ConfigMap ni variables hardcodeadas)
  ✓ Secretos en gestor externo (Key Vault, Vault) con External Secrets Operator
  ✓ imagePullSecrets configurado si el registro es privado

Red:
  ✓ NetworkPolicies definidas (deny-all + allow específicos)
  ✓ Ingress con TLS (cert-manager para certificados automáticos)
  ✓ Services internos como ClusterIP (no exponer NodePort/LB innecesariamente)

RBAC:
  ✓ ServiceAccount específico por aplicación (no usar default)
  ✓ Principio de mínimo privilegio en Roles
  ✓ automountServiceAccountToken: false si la app no necesita la API de K8s

Observabilidad:
  ✓ Métricas exportadas (Prometheus scrape annotations o ServiceMonitor)
  ✓ Logs estructurados a stdout/stderr (Kubernetes los recoge)
  ✓ Distributed tracing (OpenTelemetry)
  ✓ Alertas configuradas para errores, latencia y recursos

Fiabilidad:
  ✓ ResourceQuota por namespace
  ✓ LimitRange con defaults de recursos
  ✓ Cluster autoscaler o Karpenter configurado
  ✓ Backup regular de etcd
  ✓ Multi-zona: nodos en distintas zonas de disponibilidad
```

## Security Context — hardening de Pods

```yaml
spec:
  # Security context a nivel de Pod
  securityContext:
    runAsNonRoot: true          # falla si el usuario es root
    runAsUser: 1001
    runAsGroup: 1001
    fsGroup: 1001               # grupo para los volumes montados
    seccompProfile:
      type: RuntimeDefault      # perfil seccomp por defecto (bloquea syscalls peligrosas)
  
  containers:
    - name: api
      securityContext:
        allowPrivilegeEscalation: false   # no puede obtener más privilegios que su padre
        readOnlyRootFilesystem: true      # el filesystem es solo lectura
        capabilities:
          drop:
            - ALL               # eliminar todas las capabilities de Linux
          add:
            - NET_BIND_SERVICE  # solo añadir las estrictamente necesarias
      
      volumeMounts:
        - name: tmp
          mountPath: /tmp       # tmpfs para que la app pueda escribir en /tmp
        - name: cache
          mountPath: /app/.cache
  
  volumes:
    - name: tmp
      emptyDir:
        medium: Memory
    - name: cache
      emptyDir: {}
```
