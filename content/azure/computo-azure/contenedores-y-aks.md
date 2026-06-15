---
title: "Contenedores y AKS"
description: "Azure Container Registry, Container Apps y AKS: desde publicar una imagen hasta gestionar un clúster Kubernetes en producción."
topic: "Cómputo en Azure"
tags: ["azure", "aks", "kubernetes", "docker", "acr", "container-apps", "k8s", "helm"]
date: 2026-06-12
order: 3
---

## Azure Container Registry (ACR)

Registro privado de imágenes Docker gestionado por Azure.

```bash
# Crear un registry
az acr create \
  --name miregistryunico \
  --resource-group rg-demo \
  --sku Basic \
  --admin-enabled false   # usar RBAC en lugar de admin password

# Tiers:
#   Basic:    10 GB, adecuado para desarrollo
#   Standard: 100 GB, geo-replicación disponible
#   Premium:  500 GB, geo-replicación, private link, content trust

# Build y push de imagen sin Docker local (ACR Tasks)
az acr build \
  --registry miregistryunico \
  --image mi-app:v1.0 \
  .   # contexto de build (directorio con Dockerfile)

# Dar acceso de pull al AKS (usando Managed Identity)
az aks update \
  --name aks-backend \
  --resource-group rg-demo \
  --attach-acr miregistryunico

# Dar acceso de push a un Service Principal (CI/CD)
ACR_ID=$(az acr show --name miregistryunico --query id -o tsv)
az role assignment create \
  --assignee <sp-object-id> \
  --role AcrPush \
  --scope $ACR_ID

# Listar imágenes y tags
az acr repository list --name miregistryunico --output table
az acr repository show-tags --name miregistryunico --repository mi-app --output table

# Geo-replicación (Premium): replicar en múltiples regiones para baja latencia
az acr replication create \
  --registry miregistryunico \
  --location westeurope
```

## Azure Container Apps

Kubernetes gestionado sin gestionar Kubernetes. Ideal para microservicios que escalan a cero.

```bash
# Crear entorno (namespace lógico compartido)
az containerapp env create \
  --name env-backend \
  --resource-group rg-demo \
  --location eastus

# Desplegar una app
az containerapp create \
  --name api-backend \
  --resource-group rg-demo \
  --environment env-backend \
  --image miregistryunico.azurecr.io/mi-app:v1.0 \
  --registry-server miregistryunico.azurecr.io \
  --registry-identity system \
  --cpu 0.5 \
  --memory 1.0Gi \
  --min-replicas 0 \     # escala a cero cuando no hay tráfico
  --max-replicas 10 \
  --ingress external \   # tráfico público
  --target-port 8000 \
  --env-vars "ENVIRONMENT=production" "LOG_LEVEL=WARNING"

# Actualizar la imagen (deploy)
az containerapp update \
  --name api-backend \
  --resource-group rg-demo \
  --image miregistryunico.azurecr.io/mi-app:v1.1

# Ver URL pública
az containerapp show \
  --name api-backend \
  --resource-group rg-demo \
  --query properties.configuration.ingress.fqdn -o tsv

# Logs en tiempo real
az containerapp logs show \
  --name api-backend \
  --resource-group rg-demo \
  --follow

# Escala basada en HTTP requests (KEDA)
az containerapp update \
  --name api-backend \
  --resource-group rg-demo \
  --scale-rule-name http-scaling \
  --scale-rule-type http \
  --scale-rule-http-concurrency 50   # una réplica por cada 50 req/s concurrentes
```

## AKS — Azure Kubernetes Service

Kubernetes gestionado: Azure gestiona el control plane (API server, etcd, scheduler). Tú gestionas los nodos.

```bash
# Crear clúster AKS con múltiples node pools
az aks create \
  --resource-group rg-demo \
  --name aks-backend \
  --node-count 3 \
  --node-vm-size Standard_D4s_v5 \
  --enable-managed-identity \
  --attach-acr miregistryunico \
  --network-plugin azure \
  --network-policy azure \
  --enable-cluster-autoscaler \
  --min-count 2 \
  --max-count 10 \
  --zones 1 2 3 \              # distribuir en zonas de disponibilidad
  --enable-addons monitoring \ # Azure Monitor para contenedores
  --generate-ssh-keys

# Obtener credenciales para kubectl
az aks get-credentials \
  --resource-group rg-demo \
  --name aks-backend \
  --overwrite-existing

# Verificar conexión
kubectl get nodes
kubectl get pods --all-namespaces

# Añadir node pool para GPU (ML workloads)
az aks nodepool add \
  --resource-group rg-demo \
  --cluster-name aks-backend \
  --name gpupool \
  --node-count 1 \
  --node-vm-size Standard_NC4as_T4_v3 \
  --node-taints "sku=gpu:NoSchedule" \   # evitar que pods normales vayan aquí
  --labels "sku=gpu" \
  --enable-cluster-autoscaler \
  --min-count 0 \
  --max-count 3

# Actualizar versión de Kubernetes
az aks get-upgrades --resource-group rg-demo --name aks-backend --output table
az aks upgrade --resource-group rg-demo --name aks-backend --kubernetes-version 1.31.0
```

### Desplegar una aplicación en AKS

```yaml
# deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api-backend
  namespace: backend
spec:
  replicas: 3
  selector:
    matchLabels:
      app: api-backend
  template:
    metadata:
      labels:
        app: api-backend
    spec:
      containers:
        - name: api
          image: miregistryunico.azurecr.io/mi-app:v1.0
          ports:
            - containerPort: 8000
          resources:
            requests:
              cpu: "250m"
              memory: "256Mi"
            limits:
              cpu: "500m"
              memory: "512Mi"
          env:
            - name: DATABASE_URL
              valueFrom:
                secretKeyRef:
                  name: app-secrets
                  key: database-url
          readinessProbe:
            httpGet:
              path: /health
              port: 8000
            initialDelaySeconds: 10
            periodSeconds: 5
          livenessProbe:
            httpGet:
              path: /health
              port: 8000
            initialDelaySeconds: 30
            periodSeconds: 15
      topologySpreadConstraints:
        - maxSkew: 1
          topologyKey: kubernetes.io/hostname
          whenUnsatisfiable: DoNotSchedule
          labelSelector:
            matchLabels:
              app: api-backend
---
apiVersion: v1
kind: Service
metadata:
  name: api-backend-svc
  namespace: backend
spec:
  selector:
    app: api-backend
  ports:
    - port: 80
      targetPort: 8000
  type: ClusterIP
---
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: api-ingress
  namespace: backend
  annotations:
    kubernetes.io/ingress.class: azure/application-gateway
spec:
  rules:
    - host: api.miempresa.com
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: api-backend-svc
                port:
                  number: 80
```

```bash
# Aplicar manifests
kubectl create namespace backend
kubectl apply -f deployment.yaml

# Crear secreto (mejor con Azure Key Vault + CSI driver)
kubectl create secret generic app-secrets \
  --from-literal=database-url="postgresql://..." \
  --namespace backend

# HPA — Horizontal Pod Autoscaler
kubectl autoscale deployment api-backend \
  --min=3 --max=20 --cpu-percent=70 \
  --namespace backend

# Ver estado
kubectl get pods -n backend -w
kubectl describe pod <pod-name> -n backend
kubectl logs <pod-name> -n backend --follow
```

### Azure Key Vault + AKS (CSI Driver)

```bash
# Instalar el addon para montar secretos de Key Vault como archivos
az aks enable-addons \
  --addons azure-keyvault-secrets-provider \
  --name aks-backend \
  --resource-group rg-demo

# Dar acceso a la Managed Identity del addon al Key Vault
IDENTITY_CLIENT_ID=$(az aks show -g rg-demo -n aks-backend \
  --query addonProfiles.azureKeyvaultSecretsProvider.identity.clientId -o tsv)

az keyvault set-policy \
  --name kv-demo \
  --secret-permissions get \
  --spn $IDENTITY_CLIENT_ID
```

```yaml
# secretproviderclass.yaml — montar secretos como volumen
apiVersion: secrets-store.csi.x-k8s.io/v1
kind: SecretProviderClass
metadata:
  name: azure-kv-secrets
  namespace: backend
spec:
  provider: azure
  secretObjects:
    - secretName: app-secrets
      type: Opaque
      data:
        - objectName: database-url
          key: database-url
  parameters:
    usePodIdentity: "false"
    clientID: "<managed-identity-client-id>"
    keyvaultName: kv-demo
    objects: |
      array:
        - |
          objectName: database-url
          objectType: secret
    tenantId: "<tenant-id>"
```

### Helm — gestión de paquetes Kubernetes

```bash
# Instalar Helm
curl https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3 | bash

# Añadir repos
helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx
helm repo add cert-manager https://charts.jetstack.io
helm repo update

# Instalar NGINX Ingress Controller
helm install nginx-ingress ingress-nginx/ingress-nginx \
  --namespace ingress-basic \
  --create-namespace \
  --set controller.service.annotations."service\.beta\.kubernetes\.io/azure-load-balancer-health-probe-request-path"=/healthz

# Crear chart para tu aplicación
helm create mi-app
helm install mi-app ./mi-app \
  --namespace backend \
  --set image.tag=v1.1 \
  --set replicas=3

# Actualizar valores sin reinstalar
helm upgrade mi-app ./mi-app --set image.tag=v1.2 --namespace backend

# Rollback
helm rollback mi-app 1 --namespace backend   # volver a la revisión 1
```

## Comparación Container Apps vs AKS

| Aspecto | Container Apps | AKS |
|---|---|---|
| Gestión | Totalmente gestionado | Nodos gestionados, control plane gestionado |
| Curva de aprendizaje | Baja | Alta (Kubernetes) |
| Escala a cero | Sí (nativa) | Sí (con KEDA) |
| Networking avanzado | Limitado | Total (Ingress, Network Policy, Service Mesh) |
| GPU workloads | No | Sí |
| Precio base | Sin coste si escala a 0 | Nodos siempre corriendo |
| Dapr integrado | Sí | Solo con addon |
| Cuándo usarlo | Microservicios simples | Plataforma compleja, equipos grandes |
