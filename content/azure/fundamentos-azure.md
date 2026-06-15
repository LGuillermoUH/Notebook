---
title: "Fundamentos de Azure"
description: "Regiones, zonas, suscripciones, grupos de recursos, modelo de precios y CLI. El mapa completo de la plataforma."
topic: "Azure"
tags: ["azure", "cloud", "fundamentos", "resource-group", "subscription", "cli", "portal"]
date: 2026-06-12
order: 1
---

## Qué es Azure

Microsoft Azure es la plataforma de nube de Microsoft con más de 200 servicios distribuidos globalmente. Cubre desde infraestructura básica (VMs, redes) hasta servicios de IA, bases de datos gestionadas y herramientas de DevOps.

## Mapa de la serie

| # | Artículo | Contenido |
|---|---|---|
| 1 | **CLI, SDK y primeros recursos** | az CLI, Azure SDK para Python, autenticación |
| 2 | **Recursos y grupos de recursos** | Subscripciones, grupos, tags, RBAC, Bicep |

## Geografía de Azure

```
Región (Region):
  Conjunto de datacenters en una ubicación geográfica.
  Ejemplos: East US, West Europe, Brazil South, Japan East.
  Elegir región según: latencia al usuario, soberanía de datos, disponibilidad de servicios.

Zona de disponibilidad (Availability Zone):
  3+ datacenters físicamente separados dentro de la misma región.
  Conectados con fibra de latencia < 2ms.
  SLA del 99.99% para VMs distribuidas en zonas.
  No todas las regiones tienen AZs.

Par de regiones (Region Pair):
  Cada región tiene un par geográficamente distante.
  Si hay un desastre regional, Azure actualiza el par primero.
  East US ↔ West US,   North Europe ↔ West Europe.

Geography:
  Agrupación de regiones que cumple requisitos de residencia de datos.
  (Europa, América, Asia-Pacífico)
```

## Jerarquía de organización

```
Tenant (Azure Active Directory / Entra ID)
  └── Management Groups (opcional, para empresas grandes)
        └── Subscriptions (unidad de facturación y límites)
              └── Resource Groups (contenedor lógico)
                    └── Resources (VMs, bases de datos, etc.)

Suscripción:
  Todo recurso pertenece exactamente a una suscripción.
  Los costes se facturan por suscripción.
  Tiene cuotas de servicio (e.g., máximo de vCPUs por región).
  Tipos: Pay-As-You-Go, Enterprise Agreement, Free Trial (200$ de crédito).

Resource Group:
  Contenedor lógico para agrupar recursos relacionados.
  Misma aplicación, mismo entorno (dev/staging/prod), mismo ciclo de vida.
  Borrar el grupo borra todos sus recursos — muy útil para limpiar entornos de prueba.
  Un recurso solo puede estar en un grupo a la vez.
  Los recursos de un grupo pueden estar en distintas regiones.
```

## Modelo de precios

```
Pay-as-you-go:
  Pagar por lo que se usa, sin compromiso.
  Mayor precio por hora pero máxima flexibilidad.

Reserved Instances (1 o 3 años):
  Reserva de capacidad con descuento del 40–72%.
  Para workloads estables y predecibles.

Spot / Preemptible:
  Capacidad sobrante de Azure a precios hasta 90% más bajos.
  El servicio puede interrumpirse con 30 segundos de aviso.
  Para cargas tolerantes a interrupciones: batch, entrenamiento de ML.

Savings Plans (1 o 3 años):
  Compromiso de gasto (no de instancia específica).
  Más flexible que Reserved Instances, descuento del 15–40%.

Dev/Test pricing:
  Descuentos significativos en suscripciones de desarrollo.
  Sin SLA — solo para entornos no productivos.

Azure Cost Management:
  Herramienta integrada para analizar y controlar costes.
  Budget alerts: notificar cuando el gasto supera un umbral.
  Advisor: recomendaciones de optimización de costes automáticas.
```

## Principales categorías de servicios

```
Cómputo:
  Azure Virtual Machines (IaaS)
  Azure App Service (PaaS — aplicaciones web)
  Azure Functions (Serverless)
  Azure Container Apps (contenedores serverless)
  Azure Kubernetes Service (AKS)

Almacenamiento y bases de datos:
  Azure Blob Storage (objetos)
  Azure Files (NFS/SMB gestionado)
  Azure SQL Database (SQL gestionado)
  Azure Cosmos DB (NoSQL multi-model, global)
  Azure Cache for Redis

Redes:
  Virtual Network (VNet)
  Azure Load Balancer / Application Gateway
  Azure CDN / Azure Front Door
  Azure DNS / Private DNS

IA y ML:
  Azure OpenAI Service (GPT-4, DALL-E, embeddings)
  Azure AI Services (visión, voz, lenguaje)
  Azure Machine Learning (MLOps completo)

DevOps e identidad:
  Azure DevOps (repos, pipelines, boards)
  Azure Key Vault (secretos, certificados, claves)
  Microsoft Entra ID (identidad, SSO, MFA)
  Azure Monitor / Log Analytics / Application Insights
```
