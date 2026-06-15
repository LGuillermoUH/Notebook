---
title: "Configuración y Almacenamiento en Kubernetes"
description: "ConfigMaps, Secrets, PersistentVolumes, PersistentVolumeClaims, StorageClasses y patrones para gestionar datos."
topic: "Kubernetes"
tags: ["kubernetes", "configmap", "secrets", "persistent-volume", "storage", "k8s"]
date: 2026-06-12
order: 2
---

## ConfigMaps — configuración no sensible

```yaml
# configmap.yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: api-config
  namespace: backend
data:
  # Pares clave-valor simples (variables de entorno)
  APP_ENV: "production"
  LOG_LEVEL: "info"
  API_PORT: "8000"
  MAX_WORKERS: "4"
  ALLOWED_HOSTS: "api.empresa.com,*.empresa.internal"
  
  # Archivos completos (key = nombre del archivo)
  app.yaml: |
    server:
      port: 8000
      timeout: 30s
    database:
      pool_size: 10
      max_overflow: 20
    cache:
      ttl: 3600
  
  nginx.conf: |
    server {
        listen 80;
        location / {
            proxy_pass http://localhost:8000;
        }
    }
```

```bash
# Crear ConfigMap desde línea de comandos
kubectl create configmap api-config \
  --from-literal=APP_ENV=production \
  --from-literal=LOG_LEVEL=info \
  -n backend

# Desde archivo(s)
kubectl create configmap nginx-config \
  --from-file=nginx.conf=./nginx/nginx.conf \
  -n backend

# Desde directorio completo (cada archivo = una clave)
kubectl create configmap app-configs \
  --from-file=./configs/ \
  -n backend

# Ver ConfigMaps
kubectl get configmaps -n backend
kubectl describe configmap api-config -n backend
kubectl get configmap api-config -o yaml -n backend
```

```yaml
# Usar ConfigMap en un Pod — tres formas:

spec:
  containers:
    - name: api
      image: mi-api:1.0.0
      
      # Forma 1: todas las claves como variables de entorno
      envFrom:
        - configMapRef:
            name: api-config
        - configMapRef:
            name: feature-flags
            optional: true          # no fallar si no existe
      
      # Forma 2: claves específicas
      env:
        - name: APP_ENV
          valueFrom:
            configMapKeyRef:
              name: api-config
              key: APP_ENV
        - name: LOG_LEVEL
          valueFrom:
            configMapKeyRef:
              name: api-config
              key: LOG_LEVEL
      
      # Forma 3: montar como archivos (ideal para archivos de configuración)
      volumeMounts:
        - name: app-config
          mountPath: /app/config     # /app/config/app.yaml, /app/config/nginx.conf
          readOnly: true
        - name: nginx-config
          mountPath: /etc/nginx/conf.d
          readOnly: true
  
  volumes:
    - name: app-config
      configMap:
        name: api-config
        items:
          - key: app.yaml
            path: app.yaml           # solo montar este archivo
    - name: nginx-config
      configMap:
        name: api-config
        items:
          - key: nginx.conf
            path: default.conf
            mode: 0440               # permisos del archivo
```

## Secrets — configuración sensible

```yaml
# secret.yaml
apiVersion: v1
kind: Secret
metadata:
  name: api-secrets
  namespace: backend
type: Opaque                         # Opaque: secreto genérico
data:
  # Los valores DEBEN estar en base64
  # echo -n "valor" | base64
  DB_PASSWORD: cGFzc3dvcmQxMjM=     # "password123"
  SECRET_KEY:  bWktY2xhdmUtc2VjcmV0YQ==
  API_KEY:     c2stbGl2ZS14eHh4eHg=

stringData:                          # alternativa: texto plano (Kubernetes hace el base64)
  REDIS_URL: "redis://:password@redis:6379/0"
  JWT_SECRET: "mi-clave-jwt-super-secreta"
```

```bash
# Crear Secret desde línea de comandos
kubectl create secret generic api-secrets \
  --from-literal=DB_PASSWORD=password123 \
  --from-literal=SECRET_KEY=mi-clave \
  -n backend

# Desde archivo (útil para certificados TLS)
kubectl create secret tls api-tls \
  --cert=./certs/tls.crt \
  --key=./certs/tls.key \
  -n backend

# Desde archivo de credenciales Docker
kubectl create secret docker-registry acr-secret \
  --docker-server=miregistro.azurecr.io \
  --docker-username=appid \
  --docker-password=password \
  -n backend

# Ver (base64 — NO el valor real)
kubectl get secrets -n backend
kubectl describe secret api-secrets -n backend      # no muestra valores
kubectl get secret api-secrets -o yaml -n backend   # muestra base64

# Decodificar un valor específico
kubectl get secret api-secrets -o jsonpath='{.data.DB_PASSWORD}' -n backend | base64 --decode
```

```yaml
# Usar Secrets en un Pod
spec:
  # Para pull de imágenes privadas
  imagePullSecrets:
    - name: acr-secret
  
  containers:
    - name: api
      image: miregistro.azurecr.io/mi-api:1.0.0
      
      # Como variables de entorno
      envFrom:
        - secretRef:
            name: api-secrets
      
      # Claves específicas
      env:
        - name: DB_PASSWORD
          valueFrom:
            secretKeyRef:
              name: api-secrets
              key: DB_PASSWORD
      
      # Como archivos montados (mejor para certificados y archivos de config sensibles)
      volumeMounts:
        - name: secrets-vol
          mountPath: /app/secrets
          readOnly: true
  
  volumes:
    - name: secrets-vol
      secret:
        secretName: api-secrets
        defaultMode: 0400          # permisos restrictivos (solo lectura para el owner)
```

### External Secrets Operator — secrets desde gestores externos

```yaml
# Integrar Kubernetes con Azure Key Vault, AWS Secrets Manager, HashiCorp Vault, etc.
# El operador sincroniza secretos externos como Kubernetes Secrets

apiVersion: external-secrets.io/v1beta1
kind: SecretStore
metadata:
  name: azure-keyvault
  namespace: backend
spec:
  provider:
    azurekv:
      vaultUrl: "https://kv-produccion.vault.azure.net"
      authType: ManagedIdentity    # usa la Managed Identity del nodo/Pod
---
apiVersion: external-secrets.io/v1beta1
kind: ExternalSecret
metadata:
  name: api-secrets
  namespace: backend
spec:
  refreshInterval: 1h              # re-sincronizar cada hora
  secretStoreRef:
    name: azure-keyvault
    kind: SecretStore
  target:
    name: api-secrets              # nombre del Secret de Kubernetes creado
    creationPolicy: Owner
  data:
    - secretKey: DB_PASSWORD       # clave en el Secret de Kubernetes
      remoteRef:
        key: DATABASE-PASSWORD     # nombre en Key Vault
    - secretKey: SECRET_KEY
      remoteRef:
        key: APP-SECRET-KEY
```

## Almacenamiento persistente

```
Sin volúmenes persistentes:
  Los datos se pierden cuando el Pod muere o se reprograma en otro nodo.

Con PersistentVolumes:
  PersistentVolume (PV):         recurso de almacenamiento del clúster (disco real)
  PersistentVolumeClaim (PVC):   solicitud de almacenamiento de un Pod
  StorageClass:                  define cómo se provisiona el almacenamiento dinámicamente

Flujo:
  StorageClass → (crea dinámicamente) → PV → PVC → Pod
  o
  Admin crea PV manualmente → PVC solicita → Pod usa

Access modes:
  ReadWriteOnce (RWO):   un nodo puede leer/escribir (discos de bloque — más común)
  ReadOnlyMany (ROX):    múltiples nodos pueden leer
  ReadWriteMany (RWX):   múltiples nodos pueden leer/escribir (NFS, Azure Files)
  ReadWriteOncePod:      solo un Pod (ni siquiera otro Pod en el mismo nodo)
```

### StorageClass

```yaml
# storageclass.yaml — define el tipo de disco
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: premium-ssd
  annotations:
    storageclass.kubernetes.io/is-default-class: "false"
provisioner: disk.csi.azure.com          # CSI driver de Azure Disk
parameters:
  skuName: Premium_LRS                   # Premium SSD
  kind: Managed
  cachingmode: ReadOnly
allowVolumeExpansion: true               # permitir ampliar el disco sin downtime
reclaimPolicy: Retain                    # Retain (conservar) | Delete (eliminar con el PVC)
volumeBindingMode: WaitForFirstConsumer  # no crear el disco hasta que el Pod esté schedulado
```

```yaml
# StorageClass para Azure Files (RWX — acceso desde múltiples Pods)
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: azure-files-premium
provisioner: file.csi.azure.com
parameters:
  skuName: Premium_LRS
  protocol: nfs               # NFS o SMB
allowVolumeExpansion: true
reclaimPolicy: Retain
```

### PersistentVolumeClaim

```yaml
# pvc.yaml — solicitar almacenamiento
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: db-pvc
  namespace: backend
spec:
  accessModes:
    - ReadWriteOnce
  storageClassName: premium-ssd         # qué StorageClass usar
  resources:
    requests:
      storage: 100Gi
```

```bash
# Ver PVCs y PVs
kubectl get pvc -n backend
kubectl get pv                           # PVs son cluster-scoped (sin namespace)
kubectl describe pvc db-pvc -n backend

# Ampliar un PVC (si la StorageClass tiene allowVolumeExpansion: true)
kubectl patch pvc db-pvc -n backend \
  -p '{"spec":{"resources":{"requests":{"storage":"200Gi"}}}}'

# Ver el estado de expansión
kubectl get pvc db-pvc -n backend -o yaml | grep -A5 conditions
```

```yaml
# Usar PVC en un Pod / Deployment
spec:
  containers:
    - name: postgres
      image: postgres:15
      volumeMounts:
        - name: db-storage
          mountPath: /var/lib/postgresql/data
  
  volumes:
    - name: db-storage
      persistentVolumeClaim:
        claimName: db-pvc           # nombre del PVC creado
```

### EmptyDir — almacenamiento temporal compartido entre contenedores

```yaml
# Útil para compartir datos entre contenedores del mismo Pod (sidecar pattern)
spec:
  containers:
    - name: app
      image: mi-app
      volumeMounts:
        - name: shared-data
          mountPath: /app/data
    
    - name: sidecar-processor
      image: mi-processor
      volumeMounts:
        - name: shared-data
          mountPath: /data
  
  volumes:
    - name: shared-data
      emptyDir: {}               # directorio vacío — desaparece con el Pod
    - name: cache
      emptyDir:
        medium: Memory           # tmpfs en RAM (más rápido, cuenta como RAM del límite)
        sizeLimit: 512Mi
```

## Patrones de configuración avanzados

### Projected Volume — combinar múltiples fuentes en un directorio

```yaml
volumes:
  - name: combined-config
    projected:
      sources:
        - configMap:
            name: app-config
        - secret:
            name: app-secrets
        - serviceAccountToken:
            path: token
            expirationSeconds: 3600
        - downwardAPI:
            items:
              - path: pod-name
                fieldRef:
                  fieldPath: metadata.name
              - path: pod-ip
                fieldRef:
                  fieldPath: status.podIP
              - path: cpu-limit
                resourceFieldRef:
                  containerName: app
                  resource: limits.cpu
# Resultado en /config/:
#   /config/DB_HOST  (de ConfigMap)
#   /config/DB_PASS  (de Secret)
#   /config/token    (service account token)
#   /config/pod-name (nombre del Pod)
```

### Kustomize — gestionar variaciones por entorno

```
k8s/
  base/
    kustomization.yaml
    deployment.yaml
    service.yaml
  overlays/
    dev/
      kustomization.yaml
      patch-replicas.yaml
    production/
      kustomization.yaml
      patch-replicas.yaml
      patch-resources.yaml
```

```yaml
# k8s/base/kustomization.yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - deployment.yaml
  - service.yaml
commonLabels:
  app: mi-api
  managed-by: kustomize
```

```yaml
# k8s/overlays/production/kustomization.yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - ../../base
namespace: backend
namePrefix: prod-
replicas:
  - name: api-deployment
    count: 5
images:
  - name: mi-api
    newTag: "1.3.0"
patches:
  - path: patch-resources.yaml
configMapGenerator:
  - name: api-config
    literals:
      - APP_ENV=production
      - LOG_LEVEL=warn
```

```yaml
# k8s/overlays/production/patch-resources.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api-deployment
spec:
  template:
    spec:
      containers:
        - name: api
          resources:
            requests:
              cpu: "500m"
              memory: "512Mi"
            limits:
              cpu: "2"
              memory: "2Gi"
```

```bash
# Aplicar con Kustomize
kubectl apply -k k8s/overlays/production/

# Ver qué se va a aplicar sin aplicar
kubectl kustomize k8s/overlays/dev/
kubectl diff -k k8s/overlays/production/
```
