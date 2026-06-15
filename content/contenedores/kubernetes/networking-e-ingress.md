---
title: "Networking e Ingress en Kubernetes"
description: "Modelo de red de Kubernetes, Services ClusterIP/NodePort/LoadBalancer, Ingress con TLS, y NetworkPolicies."
topic: "Kubernetes"
tags: ["kubernetes", "networking", "ingress", "service", "networkpolicy", "tls", "k8s"]
date: 2026-06-12
order: 3
---

## Modelo de red de Kubernetes

```
Reglas fundamentales:
  1. Cada Pod tiene su propia IP única en el clúster
  2. Todos los Pods pueden comunicarse entre sí directamente (sin NAT)
  3. Los nodos pueden comunicarse con los Pods sin NAT
  4. La IP que ve el Pod es la misma que ven los demás

Consecuencias:
  - No hay "localhost" entre Pods distintos (necesitas Services)
  - Dos contenedores en el mismo Pod comparten IP → comunicación por localhost
  - El DNS de Kubernetes resuelve nombres de Service automáticamente
  - Las NetworkPolicies son el firewall de Kubernetes

DNS interno:
  <service>.<namespace>.svc.cluster.local
  Desde mismo namespace: solo <service>
  Pod individual: <pod-ip-con-guiones>.<namespace>.pod.cluster.local
  StatefulSet Pod: <pod-name>.<headless-service>.<namespace>.svc.cluster.local
```

## Services — tipos y casos de uso

### ClusterIP (por defecto)

```yaml
# Solo accesible dentro del clúster
apiVersion: v1
kind: Service
metadata:
  name: api-service
  namespace: backend
spec:
  type: ClusterIP
  selector:
    app: api
  ports:
    - name: http
      port: 80          # puerto del Service
      targetPort: 8000  # puerto del contenedor
  
  # ClusterIP fijo (opcional — por defecto es aleatorio)
  clusterIP: 10.96.100.10
```

### NodePort — acceso desde fuera del clúster (sin cloud LB)

```yaml
apiVersion: v1
kind: Service
metadata:
  name: api-nodeport
spec:
  type: NodePort
  selector:
    app: api
  ports:
    - port: 80
      targetPort: 8000
      nodePort: 30080    # puerto en cada nodo (rango 30000-32767)
                         # opcional: si se omite, se asigna aleatoriamente
# Acceso: http://<IP-de-cualquier-nodo>:30080
# Útil para testing. En producción usar LoadBalancer o Ingress.
```

### LoadBalancer — IP pública con load balancer del cloud

```yaml
apiVersion: v1
kind: Service
metadata:
  name: api-lb
  namespace: backend
  annotations:
    # Azure
    service.beta.kubernetes.io/azure-load-balancer-internal: "true"
    service.beta.kubernetes.io/azure-pip-name: "pip-api"
    # AWS
    # service.beta.kubernetes.io/aws-load-balancer-type: "nlb"
    # service.beta.kubernetes.io/aws-load-balancer-scheme: "internet-facing"
spec:
  type: LoadBalancer
  selector:
    app: api
  ports:
    - port: 443
      targetPort: 8000
  loadBalancerSourceRanges:   # restricción por IP
    - 10.0.0.0/8
    - 203.0.113.0/24
  externalTrafficPolicy: Local  # preservar la IP del cliente (en lugar de SNAT)
                                # Local: solo envía a Pods del mismo nodo → más eficiente
```

### ExternalName — alias DNS para servicios externos

```yaml
apiVersion: v1
kind: Service
metadata:
  name: external-db
  namespace: backend
spec:
  type: ExternalName
  externalName: mi-sql.database.windows.net
# Dentro del clúster: external-db.backend → mi-sql.database.windows.net
# Útil para servicios externos sin cambiar el código al migrar
```

## Ingress — enrutamiento HTTP/S

El Ingress es un objeto de Kubernetes que define reglas de routing HTTP/S. Necesita un **Ingress Controller** (nginx, Traefik, HAProxy, etc.) para funcionar.

```bash
# Instalar nginx-ingress-controller con Helm (en AKS, EKS, etc.)
helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx
helm install ingress-nginx ingress-nginx/ingress-nginx \
  --namespace ingress-nginx \
  --create-namespace \
  --set controller.replicaCount=2 \
  --set controller.nodeSelector."kubernetes\.io/os"=linux \
  --set controller.service.annotations."service\.beta\.kubernetes\.io/azure-load-balancer-health-probe-request-path"=/healthz

# Ver la IP pública asignada al controller
kubectl get svc -n ingress-nginx
```

```yaml
# ingress.yaml — reglas de routing
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: api-ingress
  namespace: backend
  annotations:
    # nginx-specific
    nginx.ingress.kubernetes.io/rewrite-target: /
    nginx.ingress.kubernetes.io/ssl-redirect: "true"
    nginx.ingress.kubernetes.io/proxy-body-size: "50m"
    nginx.ingress.kubernetes.io/proxy-read-timeout: "60"
    nginx.ingress.kubernetes.io/rate-limit: "100"
    nginx.ingress.kubernetes.io/rate-limit-burst-multiplier: "5"
    # cert-manager (certificados automáticos)
    cert-manager.io/cluster-issuer: letsencrypt-prod
spec:
  ingressClassName: nginx
  
  # TLS
  tls:
    - hosts:
        - api.empresa.com
        - admin.empresa.com
      secretName: empresa-tls      # Secret con el certificado (cert-manager lo crea)
  
  rules:
    # Routing por hostname
    - host: api.empresa.com
      http:
        paths:
          - path: /v1              # solo esta ruta va al backend v1
            pathType: Prefix
            backend:
              service:
                name: api-v1-service
                port:
                  number: 80
          - path: /v2
            pathType: Prefix
            backend:
              service:
                name: api-v2-service
                port:
                  number: 80
          - path: /               # catch-all
            pathType: Prefix
            backend:
              service:
                name: api-service
                port:
                  number: 80
    
    - host: admin.empresa.com
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: admin-service
                port:
                  number: 80
```

### cert-manager — certificados TLS automáticos

```bash
# Instalar cert-manager
helm repo add jetstack https://charts.jetstack.io
helm install cert-manager jetstack/cert-manager \
  --namespace cert-manager \
  --create-namespace \
  --set crds.enabled=true
```

```yaml
# ClusterIssuer — Let's Encrypt
apiVersion: cert-manager.io/v1
kind: ClusterIssuer
metadata:
  name: letsencrypt-prod
spec:
  acme:
    server: https://acme-v02.api.letsencrypt.org/directory
    email: devops@empresa.com
    privateKeySecretRef:
      name: letsencrypt-prod-key
    solvers:
      - http01:                    # ACME HTTP-01 challenge (el más común)
          ingress:
            ingressClassName: nginx
      # O DNS-01 (necesario para wildcards)
      # - dns01:
      #     azureDNS:
      #       subscriptionID: xxx
      #       resourceGroupName: rg-dns
      #       hostedZoneName: empresa.com
      #       environment: AzurePublicCloud
```

```yaml
# Certificate manual (si no usas el Ingress annotation)
apiVersion: cert-manager.io/v1
kind: Certificate
metadata:
  name: empresa-cert
  namespace: backend
spec:
  secretName: empresa-tls
  duration: 2160h      # 90 días
  renewBefore: 360h    # renovar 15 días antes
  dnsNames:
    - api.empresa.com
    - "*.empresa.com"  # wildcard (requiere DNS-01 solver)
  issuerRef:
    name: letsencrypt-prod
    kind: ClusterIssuer
```

## NetworkPolicy — firewall a nivel de Pod

Por defecto, todos los Pods pueden comunicarse con todos. Las NetworkPolicies implementan un modelo "deny by default".

```yaml
# Paso 1: denegar todo el tráfico entrante en el namespace backend
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: default-deny-ingress
  namespace: backend
spec:
  podSelector: {}          # aplica a todos los Pods del namespace
  policyTypes:
    - Ingress              # denegar todo ingress
# (egress sin definir = permitir todo egress por ahora)
```

```yaml
# Paso 2: permitir solo tráfico específico
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-api-traffic
  namespace: backend
spec:
  podSelector:
    matchLabels:
      app: api              # aplica solo a los Pods con label app=api
  policyTypes:
    - Ingress
    - Egress
  
  ingress:
    # Permitir tráfico desde el ingress controller
    - from:
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: ingress-nginx
          podSelector:
            matchLabels:
              app.kubernetes.io/name: ingress-nginx
      ports:
        - protocol: TCP
          port: 8000
    
    # Permitir tráfico desde Pods con label role=monitoring (Prometheus)
    - from:
        - podSelector:
            matchLabels:
              role: monitoring
      ports:
        - protocol: TCP
          port: 9090
  
  egress:
    # Permitir salida a la base de datos
    - to:
        - podSelector:
            matchLabels:
              app: postgres
      ports:
        - protocol: TCP
          port: 5432
    
    # Permitir salida a Redis
    - to:
        - podSelector:
            matchLabels:
              app: redis
      ports:
        - protocol: TCP
          port: 6379
    
    # Permitir DNS (sin esto el Pod no puede resolver nombres)
    - ports:
        - protocol: UDP
          port: 53
        - protocol: TCP
          port: 53
    
    # Permitir HTTPS a Internet (para llamadas a APIs externas)
    - to:
        - ipBlock:
            cidr: 0.0.0.0/0
            except:
              - 10.0.0.0/8      # excluir red interna del clúster
              - 172.16.0.0/12
              - 192.168.0.0/16
      ports:
        - protocol: TCP
          port: 443
```

```yaml
# Política para la base de datos: solo aceptar de la API
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: postgres-policy
  namespace: backend
spec:
  podSelector:
    matchLabels:
      app: postgres
  policyTypes:
    - Ingress
  ingress:
    - from:
        - podSelector:
            matchLabels:
              app: api
        - podSelector:
            matchLabels:
              app: worker
      ports:
        - protocol: TCP
          port: 5432
    # Solo la API y los workers pueden conectarse a Postgres
```

## Gateway API — el sucesor de Ingress

```yaml
# Gateway API es el nuevo estándar (más potente que Ingress)
# Requiere instalar un controlador compatible (Nginx Gateway, Istio, Envoy Gateway)

apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata:
  name: main-gateway
  namespace: ingress-nginx
spec:
  gatewayClassName: nginx
  listeners:
    - name: https
      protocol: HTTPS
      port: 443
      tls:
        mode: Terminate
        certificateRefs:
          - name: empresa-tls
      allowedRoutes:
        namespaces:
          from: Selector
          selector:
            matchLabels:
              expose: "true"
---
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: api-route
  namespace: backend
  labels:
    expose: "true"
spec:
  parentRefs:
    - name: main-gateway
      namespace: ingress-nginx
  hostnames:
    - "api.empresa.com"
  rules:
    - matches:
        - path:
            type: PathPrefix
            value: /api/v1
      filters:
        - type: URLRewrite
          urlRewrite:
            path:
              type: ReplacePrefixMatch
              replacePrefixMatch: /
      backendRefs:
        - name: api-v1-service
          port: 80
          weight: 90
        - name: api-v2-service
          port: 80
          weight: 10        # canary: 10% al v2
```

## DNS Policies en Pods

```yaml
spec:
  dnsPolicy: ClusterFirst       # resolución → CoreDNS → DNS externo (por defecto)
  # dnsPolicy: None            # usar solo dnsConfig
  # dnsPolicy: ClusterFirstWithHostNet  # si hostNetwork: true

  dnsConfig:
    nameservers:
      - 1.1.1.1
    searches:
      - backend.svc.cluster.local
      - svc.cluster.local
    options:
      - name: ndots
        value: "2"              # ndots:2 reduce búsquedas DNS innecesarias
      - name: timeout
        value: "5"
```

## Debugging de red

```bash
# Ver IPs de todos los Pods
kubectl get pods -o wide -n backend

# Endpoints de un Service (Pods activos que reciben tráfico)
kubectl get endpoints api-service -n backend

# Debug con Pod temporal (netshoot tiene todas las herramientas de red)
kubectl run netdebug --rm -it \
  --image=nicolaka/netshoot \
  --restart=Never \
  -n backend \
  -- bash

# Dentro de netdebug:
# curl http://api-service.backend/health
# nslookup api-service.backend
# dig api-service.backend.svc.cluster.local
# nmap -p 8000 <pod-ip>
# tcpdump -i eth0 -n port 8000

# Ver políticas de red aplicadas
kubectl get networkpolicies -n backend
kubectl describe networkpolicy allow-api-traffic -n backend

# Comprobar si un Service tiene Endpoints (si está vacío → labels no coinciden)
kubectl get ep -n backend

# Captura de tráfico en un Pod (requiere privilegios)
kubectl debug node/<node-name> -it --image=busybox

# Ver reglas iptables del Service (en el nodo)
# kubectl exec -it -n kube-system <kube-proxy-pod> -- iptables -L -n -t nat | grep <service-name>
```
