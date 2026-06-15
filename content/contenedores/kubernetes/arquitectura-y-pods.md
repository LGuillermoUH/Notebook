---
title: "Arquitectura de Kubernetes y Pods"
description: "Control plane, nodos worker, Pods, ReplicaSets, Deployments, Services y kubectl — con manifiestos YAML completos."
topic: "Kubernetes"
tags: ["kubernetes", "k8s", "pods", "deployments", "services", "kubectl", "yaml"]
date: 2026-06-12
order: 1
---

## Arquitectura del clúster

```
┌─────────────────────────── Control Plane ──────────────────────────────┐
│                                                                         │
│  kube-apiserver    ← punto de entrada de toda operación (REST + kubectl)│
│  etcd              ← base de datos distribuida con el estado del clúster│
│  kube-scheduler    ← decide en qué nodo va cada Pod nuevo               │
│  kube-controller-manager ← loops que mantienen el estado deseado        │
│    - ReplicaSet controller: N réplicas siempre activas                  │
│    - Node controller: detecta nodos caídos                              │
│    - Job controller: completa trabajos batch                            │
│                                                                         │
└─────────────────────────────────────────────────────────────────────────┘
           │                    │                    │
           ▼                    ▼                    ▼
    ┌──── Node 1 ────┐  ┌──── Node 2 ────┐  ┌──── Node 3 ────┐
    │  kubelet        │  │  kubelet        │  │  kubelet        │
    │  kube-proxy     │  │  kube-proxy     │  │  kube-proxy     │
    │  container      │  │  container      │  │  container      │
    │  runtime        │  │  runtime        │  │  runtime        │
    │  (containerd)   │  │  (containerd)   │  │  (containerd)   │
    │                 │  │                 │  │                 │
    │  Pod A  Pod B   │  │  Pod C  Pod D   │  │  Pod E          │
    └─────────────────┘  └─────────────────┘  └─────────────────┘

kubelet:     agente en cada nodo — ejecuta los Pods asignados por el scheduler
kube-proxy:  mantiene reglas iptables/IPVS para routing de Services
containerd:  runtime de contenedores (lo que realmente arranca Docker/OCI images)
```

## kubectl — la CLI de Kubernetes

```bash
# Contextos — clústeres y credenciales
kubectl config get-contexts
kubectl config use-context mi-cluster-produccion
kubectl config current-context

# Información del clúster
kubectl cluster-info
kubectl get nodes -o wide          # nodos con IPs, OS, versión de kubelet
kubectl describe node worker-01    # detalle de un nodo (recursos, Pods corriendo)
kubectl top nodes                  # uso de CPU/RAM (requiere metrics-server)

# Recursos más comunes
kubectl get pods                   # namespace actual
kubectl get pods -n kube-system    # namespace específico
kubectl get pods -A                # todos los namespaces
kubectl get pods -o wide           # con IP y nodo
kubectl get pods -l app=api        # filtrar por label
kubectl get pods --watch           # stream de cambios

kubectl get all                    # pods + services + deployments + replicasets
kubectl get deploy,svc,cm -n backend

# Ciclo de kubectl apply
kubectl apply -f deployment.yaml           # crear o actualizar
kubectl apply -f ./k8s/                   # directorio completo
kubectl apply -k ./kustomize/overlays/dev  # con Kustomize
kubectl delete -f deployment.yaml          # eliminar
kubectl diff -f deployment.yaml            # ver qué cambiaría
```

## Pod — la unidad mínima

Un Pod contiene uno o más contenedores que comparten red (misma IP) y storage.

```yaml
# pod.yaml — Pod básico (raramente se crea directamente; usa Deployment)
apiVersion: v1
kind: Pod
metadata:
  name: api-pod
  namespace: backend
  labels:
    app: api
    version: "1.0"
  annotations:
    prometheus.io/scrape: "true"
    prometheus.io/port: "8000"
spec:
  # Init containers: se ejecutan antes que los contenedores principales (en orden)
  initContainers:
    - name: wait-for-db
      image: busybox:1.36
      command: ['sh', '-c', 'until nc -z db-service 5432; do sleep 2; done']

  containers:
    - name: api
      image: mi-api:1.0.0
      
      # Puertos (solo documentación — la red funciona igual sin esto)
      ports:
        - name: http
          containerPort: 8000
          protocol: TCP
      
      # Variables de entorno
      env:
        - name: APP_ENV
          value: production
        - name: DB_PASSWORD
          valueFrom:
            secretKeyRef:
              name: db-secret
              key: password
        - name: POD_NAME
          valueFrom:
            fieldRef:
              fieldPath: metadata.name    # downward API: nombre del propio Pod
        - name: POD_IP
          valueFrom:
            fieldRef:
              fieldPath: status.podIP
      
      # Resources — SIEMPRE definirlos en producción
      resources:
        requests:               # mínimo garantizado (para el scheduler)
          cpu: "100m"           # 100 millicores = 0.1 CPU
          memory: "128Mi"
        limits:                 # máximo permitido (OOMKill si se supera RAM)
          cpu: "500m"
          memory: "512Mi"
      
      # Probes — detectar si el contenedor está sano
      startupProbe:             # tiempo extra para apps lentas al arrancar
        httpGet:
          path: /health
          port: 8000
        failureThreshold: 30    # 30 intentos × 10s = 5 min max para arrancar
        periodSeconds: 10
      
      livenessProbe:            # reiniciar el contenedor si falla (está colgado)
        httpGet:
          path: /health
          port: 8000
        initialDelaySeconds: 0  # empezar tras el startupProbe
        periodSeconds: 15
        failureThreshold: 3
      
      readinessProbe:           # sacar de rotación en el Service si falla
        httpGet:
          path: /ready          # puede incluir verificación de conexión a DB
          port: 8000
        periodSeconds: 10
        failureThreshold: 3
      
      # Volumes montados en el contenedor
      volumeMounts:
        - name: config-vol
          mountPath: /app/config
          readOnly: true
        - name: tmp-vol
          mountPath: /tmp
        - name: logs-vol
          mountPath: /app/logs
  
  # Política de reinicio del Pod
  restartPolicy: Always         # Always | OnFailure | Never
  
  # Termination grace period (SIGTERM → espera → SIGKILL)
  terminationGracePeriodSeconds: 30
  
  # DNS
  dnsPolicy: ClusterFirst
  
  # Volumes disponibles para el Pod
  volumes:
    - name: config-vol
      configMap:
        name: api-config
    - name: tmp-vol
      emptyDir: {}             # directorio temporal vacío (desaparece con el Pod)
    - name: logs-vol
      emptyDir:
        medium: Memory          # tmpfs — más rápido pero cuenta como RAM
  
  # Afinidad y selección de nodo
  nodeSelector:
    kubernetes.io/os: linux
  
  # Tolerations — permitir que el Pod corra en nodos con taints
  tolerations:
    - key: "dedicated"
      operator: "Equal"
      value: "api"
      effect: "NoSchedule"
```

```bash
# Comandos de Pod
kubectl logs api-pod
kubectl logs api-pod -c api          # contenedor específico (si hay varios)
kubectl logs api-pod --previous      # logs del contenedor anterior (si crasheó)
kubectl exec -it api-pod -- bash
kubectl exec -it api-pod -c api -- python manage.py shell
kubectl port-forward pod/api-pod 8080:8000   # acceso local sin Service
kubectl describe pod api-pod         # eventos + estado detallado (útil para debug)
kubectl get pod api-pod -o yaml      # manifiesto completo con estado actual
```

## Deployment — gestionar réplicas y actualizaciones

```yaml
# deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api-deployment
  namespace: backend
  labels:
    app: api
spec:
  replicas: 3
  
  # Selector: el Deployment gestiona los Pods que coincidan con estas labels
  selector:
    matchLabels:
      app: api
  
  # Estrategia de actualización
  strategy:
    type: RollingUpdate         # RollingUpdate (gradual) | Recreate (downtime)
    rollingUpdate:
      maxSurge: 1               # máximo de Pods extra durante el update
      maxUnavailable: 0         # mínimo 0 Pods no disponibles → zero-downtime
  
  # Template del Pod (lo que crea el ReplicaSet)
  template:
    metadata:
      labels:
        app: api                # debe coincidir con selector.matchLabels
      annotations:
        prometheus.io/scrape: "true"
        prometheus.io/port: "8000"
    spec:
      containers:
        - name: api
          image: mi-api:1.2.0
          ports:
            - containerPort: 8000
          envFrom:
            - configMapRef:
                name: api-config     # todas las claves del ConfigMap como env vars
            - secretRef:
                name: api-secrets
          resources:
            requests:
              cpu: "100m"
              memory: "128Mi"
            limits:
              cpu: "500m"
              memory: "512Mi"
          readinessProbe:
            httpGet:
              path: /health
              port: 8000
            periodSeconds: 10
          livenessProbe:
            httpGet:
              path: /health
              port: 8000
            periodSeconds: 15
            failureThreshold: 3
      
      # Garantizar que los Pods se distribuyen en distintos nodos
      topologySpreadConstraints:
        - maxSkew: 1
          topologyKey: kubernetes.io/hostname
          whenUnsatisfiable: DoNotSchedule
          labelSelector:
            matchLabels:
              app: api
      
      # Afinidad: anti-affinity para no poner 2 réplicas en el mismo nodo
      affinity:
        podAntiAffinity:
          preferredDuringSchedulingIgnoredDuringExecution:
            - weight: 100
              podAffinityTerm:
                labelSelector:
                  matchLabels:
                    app: api
                topologyKey: kubernetes.io/hostname
```

```bash
# Operaciones de Deployment
kubectl apply -f deployment.yaml

# Cambiar imagen (actualización rolling)
kubectl set image deployment/api-deployment api=mi-api:1.3.0 -n backend

# Ver estado del rollout
kubectl rollout status deployment/api-deployment -n backend

# Historial de rollouts
kubectl rollout history deployment/api-deployment -n backend
kubectl rollout history deployment/api-deployment --revision=2 -n backend

# Rollback
kubectl rollout undo deployment/api-deployment -n backend
kubectl rollout undo deployment/api-deployment --to-revision=2 -n backend

# Pausar y reanudar (para hacer varios cambios a la vez)
kubectl rollout pause deployment/api-deployment
kubectl set image deployment/api-deployment api=mi-api:1.3.0
kubectl set resources deployment/api-deployment -c api --limits=cpu=1
kubectl rollout resume deployment/api-deployment

# Escalar manualmente
kubectl scale deployment/api-deployment --replicas=5 -n backend

# Reiniciar todos los Pods (rolling restart sin cambiar imagen)
kubectl rollout restart deployment/api-deployment -n backend
```

## Service — exponer Pods con IP estable

```yaml
# service.yaml
apiVersion: v1
kind: Service
metadata:
  name: api-service
  namespace: backend
spec:
  # Selector: el Service envía tráfico a Pods que tengan estas labels
  selector:
    app: api
  
  # Tipo de Service
  type: ClusterIP              # solo accesible dentro del clúster (por defecto)
  # type: NodePort             # expone en un puerto del nodo (30000-32767)
  # type: LoadBalancer         # crea un LB externo en el cloud provider
  # type: ExternalName         # alias DNS para un servicio externo
  
  ports:
    - name: http
      port: 80                 # puerto del Service (lo que usan otros Pods)
      targetPort: 8000         # puerto del contenedor
      protocol: TCP
    - name: metrics
      port: 9090
      targetPort: 9090

  # Session affinity (sticky sessions por IP del cliente)
  sessionAffinity: ClientIP
  sessionAffinityConfig:
    clientIP:
      timeoutSeconds: 10800
```

```yaml
# LoadBalancer Service (en cloud)
apiVersion: v1
kind: Service
metadata:
  name: api-lb
  namespace: backend
  annotations:
    service.beta.kubernetes.io/azure-load-balancer-internal: "true"  # LB interno en Azure
    # service.beta.kubernetes.io/aws-load-balancer-type: nlb          # NLB en AWS
spec:
  type: LoadBalancer
  selector:
    app: api
  ports:
    - port: 80
      targetPort: 8000
  loadBalancerSourceRanges:   # restringir acceso por IP
    - 10.0.0.0/8
    - 203.0.113.0/24
```

```yaml
# Headless Service (sin IP de cluster — para StatefulSets, Kafka, Redis Cluster)
apiVersion: v1
kind: Service
metadata:
  name: postgres-headless
spec:
  clusterIP: None             # headless: no IP, solo DNS
  selector:
    app: postgres
  ports:
    - port: 5432
# Cada Pod tiene su propio DNS:
#   pod-0.postgres-headless.namespace.svc.cluster.local
#   pod-1.postgres-headless.namespace.svc.cluster.local
```

```bash
# DNS interno de Kubernetes
# Desde cualquier Pod:
#   <service-name>.<namespace>.svc.cluster.local
# Desde el mismo namespace:
#   <service-name>
# Ejemplos:
#   api-service.backend.svc.cluster.local
#   api-service (desde el namespace backend)

# Comandos de Service
kubectl get svc -n backend
kubectl describe svc api-service -n backend
kubectl port-forward svc/api-service 8080:80 -n backend  # acceso local

# Ver los Endpoints (IPs de los Pods seleccionados)
kubectl get endpoints api-service -n backend
```

## StatefulSet — workloads con estado

```yaml
# statefulset.yaml — para bases de datos, Kafka, Redis Cluster
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: postgres
  namespace: backend
spec:
  serviceName: postgres-headless    # debe existir el Headless Service
  replicas: 3
  selector:
    matchLabels:
      app: postgres
  template:
    metadata:
      labels:
        app: postgres
    spec:
      containers:
        - name: postgres
          image: postgres:15
          ports:
            - containerPort: 5432
          env:
            - name: POSTGRES_PASSWORD
              valueFrom:
                secretKeyRef:
                  name: pg-secret
                  key: password
          volumeMounts:
            - name: data
              mountPath: /var/lib/postgresql/data
  
  # VolumeClaimTemplates: cada réplica obtiene su propio PVC
  volumeClaimTemplates:
    - metadata:
        name: data
      spec:
        accessModes: ["ReadWriteOnce"]
        storageClassName: premium-ssd
        resources:
          requests:
            storage: 50Gi
# Pods: postgres-0, postgres-1, postgres-2 (identidad estable)
# PVCs: data-postgres-0, data-postgres-1, data-postgres-2
```

## Namespaces — segregación lógica

```bash
# Listar namespaces
kubectl get namespaces

# Crear namespace
kubectl create namespace backend
kubectl create namespace monitoring

# Aplicar a un namespace específico
kubectl apply -f deployment.yaml -n backend

# Context con namespace por defecto
kubectl config set-context --current --namespace=backend
# Ahora kubectl get pods busca en 'backend' sin necesidad de -n

# Resource quotas por namespace
kubectl apply -f - <<EOF
apiVersion: v1
kind: ResourceQuota
metadata:
  name: backend-quota
  namespace: backend
spec:
  hard:
    requests.cpu: "4"
    requests.memory: 8Gi
    limits.cpu: "8"
    limits.memory: 16Gi
    pods: "50"
    services: "10"
EOF

# LimitRange: defaults de recursos si no se especifican en el Pod
kubectl apply -f - <<EOF
apiVersion: v1
kind: LimitRange
metadata:
  name: backend-limits
  namespace: backend
spec:
  limits:
    - type: Container
      default:
        cpu: "500m"
        memory: "256Mi"
      defaultRequest:
        cpu: "100m"
        memory: "128Mi"
      max:
        cpu: "2"
        memory: "2Gi"
EOF
```
