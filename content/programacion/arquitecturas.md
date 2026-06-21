---
title: "Arquitecturas de Software"
description: "Clean Architecture, Vertical Slice, Hexagonal, Monolito Modular, Microservices, Event-Driven y el teorema CAP."
topic: "Plataformas"
tags: ["arquitectura", "clean-architecture", "vertical-slice", "hexagonal", "monolito-modular", "microservices", "event-driven", "cap"]
date: 2026-06-20
order: 40
---

## Elegir la arquitectura correcta

No existe una arquitectura universalmente superior. Cada estilo resuelve un problema específico y tiene trade-offs concretos. La pregunta no es "¿cuál es la mejor?" sino "¿cuál es la correcta para este contexto?".

Los factores que determinan la elección: tamaño del equipo, complejidad del dominio, requisitos de escala, madurez del DevOps y cuánto tiempo vas a mantener el sistema.

## Mapa de artículos

### Arquitecturas de aplicación — cómo estructuras el código

| # | Artículo | Cuándo usarla |
|---|---|---|
| 4 | **Clean Architecture** | Dominio con lógica compleja, equipo mediano, largo plazo |
| 5 | **Arquitectura Hexagonal** | Quieres testabilidad máxima y múltiples puntos de entrada |
| 6 | **Vertical Slice** | Muchas features CRUD, organización por caso de uso, MediatR |
| 7 | **Monolito Modular** | Equipo de hasta 15 personas, límites de dominio claros |

### Arquitecturas de sistemas distribuidos — cómo estructuras los servicios

| # | Artículo | Qué aprenderás |
|---|---|---|
| 1 | **Teorema CAP y consistencia** | CAP, PACELC, consistencia eventual, modelos de consistencia |
| 2 | **Microservices** | Descomposición, comunicación, service mesh, resiliencia |
| 3 | **Event-Driven Architecture** | Event sourcing, CQRS a escala, Saga pattern, outbox |

## Guía de decisión rápida

```
¿Cuántas personas en el equipo de backend?
│
├─ 1–5 personas
│   └─ Monolito Modular o Vertical Slice
│
├─ 5–15 personas
│   └─ ¿La lógica de negocio es compleja?
│       ├─ Sí → Clean Architecture o Hexagonal
│       └─ No → Vertical Slice
│
└─ 15+ personas, equipos autónomos
    └─ Microservices con Event-Driven para comunicación
```
