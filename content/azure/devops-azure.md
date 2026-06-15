---
title: "DevOps y Seguridad en Azure"
description: "Azure DevOps, GitHub Actions, Key Vault, Entra ID y RBAC: automatizar despliegues y proteger recursos."
topic: "Azure"
tags: ["azure", "devops", "pipelines", "key-vault", "entra-id", "rbac", "github-actions", "seguridad"]
date: 2026-06-12
order: 5
---

## DevOps y seguridad en Azure

```
Azure DevOps:
  Plataforma integrada: Repos (Git), Pipelines (CI/CD), Boards (Agile),
  Artifacts (paquetes), Test Plans.
  Alternativa SaaS a GitLab/Jenkins con integración nativa con Azure.

GitHub Actions + Azure:
  Desplegar directamente desde GitHub a cualquier servicio Azure.
  Autenticación con OpenID Connect (sin secretos de larga vida).
  Más popular que Azure DevOps para proyectos open source.

Microsoft Entra ID (antes Azure AD):
  Identidad y acceso: SSO, MFA, conditional access.
  Managed Identities: identidad para recursos Azure sin gestionar credenciales.
  Service Principals: identidad para aplicaciones y automatización.

Azure Key Vault:
  Almacén seguro de secretos, claves de cifrado y certificados.
  Integración nativa con todos los servicios Azure.
  Sin Key Vault no hay arquitectura segura en Azure.

RBAC (Role-Based Access Control):
  Quién puede hacer qué sobre qué recurso.
  Principio de mínimo privilegio: dar solo los permisos necesarios.
```

## Mapa de la serie

| # | Artículo | Contenido |
|---|---|---|
| 1 | **Azure DevOps y GitHub Actions** | Pipelines YAML, despliegue a App Service y AKS |
| 2 | **Seguridad e identidad** | Key Vault, Entra ID, Managed Identity, RBAC |

## El ciclo DevOps en Azure

```
Código (GitHub / Azure Repos)
    ↓ push a main
CI Pipeline:
    → Lint + tests
    → Build Docker image
    → Push a Azure Container Registry
    ↓ imagen publicada
CD Pipeline:
    → Deploy a Container Apps / AKS / App Service
    → Smoke tests
    → Rollback automático si falla
    ↓ en producción
Monitoreo:
    → Application Insights (traces, excepciones, métricas)
    → Azure Monitor + Alerts
    → Log Analytics Workspace (logs centralizados)
```
