---
title: "IA y ML en Azure"
description: "Azure OpenAI Service, AI Services y Azure Machine Learning: construir y desplegar soluciones de IA en la nube de Microsoft."
topic: "Azure"
tags: ["azure", "openai", "azure-ml", "ai-services", "cognitive-services", "llm", "mlops"]
date: 2026-06-12
order: 4
---

## El ecosistema de IA en Azure

```
Azure OpenAI Service:
  Acceso a los modelos de OpenAI (GPT-4o, DALL-E 3, Whisper, text-embedding)
  con seguridad empresarial, cumplimiento normativo y redes privadas.

Azure AI Services (antes Cognitive Services):
  APIs preentrenadas para visión, voz, lenguaje, toma de decisiones.
  Sin necesidad de entrenar modelos propios.

Azure Machine Learning:
  Plataforma MLOps completa: experimentos, entrenamiento distribuido,
  registro de modelos, despliegue como endpoints, monitoreo de drift.

Azure AI Studio (portal unificado):
  Interfaz para gestionar proyectos de IA, modelos, deployments y evaluaciones.
  Soporta modelos de OpenAI, Meta (Llama), Mistral y otros del catálogo.
```

## Mapa de la serie

| # | Artículo | Contenido |
|---|---|---|
| 1 | **Azure OpenAI Service** | Deployments, chat, embeddings, DALL-E, seguridad, RAG |
| 2 | **Azure Machine Learning** | Workspaces, compute, pipelines, endpoints, MLflow |

## Cuándo usar cada servicio de IA

```
Azure OpenAI Service:
  → Necesitas GPT-4o, embeddings o DALL-E con datos confidenciales
  → Compliance: HIPAA, SOC2, ISO 27001 — los datos no salen de tu tenant
  → Redes privadas (VNet integration, Private Endpoint)
  → Fine-tuning de GPT-3.5-Turbo con datos propios

Azure AI Services:
  → Extracción de texto de documentos escaneados (Document Intelligence)
  → Transcripción de audio (Speech to Text)
  → Traducción automática (Translator)
  → Análisis de sentimiento y extracción de entidades (Language)
  → Detección de objetos en imágenes sin entrenar (Computer Vision)

Azure Machine Learning:
  → Entrenar modelos propios con datos propios
  → MLOps: versionado, CI/CD de modelos, A/B testing de endpoints
  → Entrenamiento distribuido en GPU clusters
  → AutoML: encontrar el mejor modelo automáticamente

AI Search (para RAG):
  → Indexar documentos propios para búsqueda semántica
  → Integrar con Azure OpenAI para RAG empresarial
  → Combinar búsqueda vectorial + keyword (hybrid search)
```
