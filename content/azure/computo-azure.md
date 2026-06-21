---
title: "Cómputo en Azure"
description: "Virtual Machines, App Service, Azure Functions, Container Apps y AKS: cuándo usar cada servicio y cómo elegir el hosting correcto para una API."
topic: "Azure"
tags: ["azure", "vm", "app-service", "functions", "aks", "containers", "kubernetes", "serverless"]
date: 2026-06-12
order: 2
---

## El espectro de cómputo en Azure

```
Mayor control                                    Mayor abstracción
──────────────────────────────────────────────────────────────────
Virtual    App       Container   Azure      Azure
Machines   Service   Apps        Functions  Batch
(IaaS)     (PaaS)    (PaaS)      (Serverless) (HPC)

Control del SO:  Sí    No        No         No         No
Escala manual:   Sí    Sí        Auto       Auto       Auto
Coste mínimo:    Siempre paga   Paga si corre  Solo por ejecución
```

## Mapa de la serie

| # | Artículo | Contenido |
|---|---|---|
| 1 | **Virtual Machines** | SKUs, discos, networking, SSH, scale sets, Spot |
| 2 | **App Service y Functions** | Web apps, deployment slots, triggers, bindings |
| 3 | **Contenedores y AKS** | ACR, Container Apps, Kubernetes gestionado |

## Cuándo usar cada servicio

```
Virtual Machines:
  → Necesitas control total del SO y software instalado
  → Levantar una aplicación legacy que no se puede contenizar
  → Workloads con licencias de software específicas (SQL Server, Oracle)
  → Precio/rendimiento personalizado con grandes instancias

App Service:
  → Aplicaciones web, APIs REST, backends móviles
  → Despliegue rápido desde Git, GitHub, Azure DevOps
  → Necesitas deployment slots (blue/green, staging)
  → .NET, Node.js, Python, Java, PHP, Ruby — gestionado por Azure

Azure Functions:
  → Lógica que se ejecuta en respuesta a eventos (HTTP, queue, timer, blob)
  → Sin estado, ejecuciones cortas (< 10 minutos en Consumption plan)
  → Pago por ejecución — casi gratis para cargas intermitentes
  → Integración con otros servicios Azure vía bindings

Container Apps:
  → Microservicios en contenedores sin gestionar Kubernetes
  → Escala a cero automáticamente (no hay coste sin tráfico)
  → Soporte nativo de Dapr para microservicios

AKS (Azure Kubernetes Service):
  → Tienes ya experiencia con Kubernetes
  → Workloads complejos con múltiples microservicios
  → Necesitas control fino de networking, RBAC, almacenamiento
  → Escala muy grande o requisitos de disponibilidad muy altos
```
