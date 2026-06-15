---
title: "Kubernetes"
description: "Orquestación de contenedores: arquitectura, Pods, Services, configuración, almacenamiento y producción."
topic: "Contenedores"
tags: ["kubernetes", "k8s", "orquestación", "pods", "helm", "devops"]
date: 2026-06-12
order: 2
---

## ¿Por qué Kubernetes?

```
Docker solo resuelve "empaquetar y correr una app".
Kubernetes resuelve "correr miles de contenedores a escala":

  ✓ Scheduling:       ¿en qué nodo correr cada Pod?
  ✓ Self-healing:     reinicia contenedores que fallan automáticamente
  ✓ Scaling:          escalar horizontalmente según carga (HPA)
  ✓ Rolling updates:  actualizar sin downtime
  ✓ Service discovery: los Pods se encuentran por nombre de servicio
  ✓ Load balancing:   distribuye tráfico entre réplicas
  ✓ Config/secrets:   desacoplar configuración del código
```

## Mapa de la serie

| # | Artículo | Contenido |
|---|---|---|
| 1 | **Arquitectura y Pods** | Control plane, nodos, Pods, Deployments, Services |
| 2 | **Configuración y almacenamiento** | ConfigMaps, Secrets, PersistentVolumes, StorageClasses |
| 3 | **Networking e Ingress** | ClusterIP, NodePort, LoadBalancer, Ingress, NetworkPolicy |
| 4 | **Producción y operaciones** | HPA, PodDisruptionBudgets, RBAC, Helm, troubleshooting |

## Objetos fundamentales

```
Pod:           uno o más contenedores que comparten red y storage
ReplicaSet:    garantiza N réplicas de un Pod siempre activas
Deployment:    gestiona ReplicaSets — rolling updates y rollbacks
StatefulSet:   como Deployment pero con identidad estable (BBDDs, Kafka)
DaemonSet:     un Pod por nodo (logging, monitoring agents)
Job / CronJob: tareas batch puntuales o programadas
Service:       IP estable + DNS para acceder a un grupo de Pods
Ingress:       enrutamiento HTTP/S externo basado en rutas/hosts
ConfigMap:     configuración no sensible como variable o archivo
Secret:        configuración sensible (base64 + cifrado en etcd)
PersistentVolumeClaim: solicitud de almacenamiento persistente
```
