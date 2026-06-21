---
title: "Mensajería y Sistemas Distribuidos en Azure"
description: "Storage Queue, Service Bus, Event Hub y Event Grid: cuándo usar cada servicio de mensajería en Azure y cómo implementarlos."
topic: "Azure"
tags: ["azure", "service-bus", "event-hub", "event-grid", "mensajeria", "distribuidos", "queue"]
date: 2026-06-20
order: 7
---

## El problema de la mensajería en la nube

Cuando dos servicios necesitan comunicarse sin depender el uno del otro en tiempo real, necesitas un intermediario. Azure tiene cuatro servicios de mensajería con propósitos distintos y elegir el incorrecto tiene consecuencias en coste, rendimiento y complejidad.

## Los cuatro servicios

```
Storage Queue       → mensajes simples, polling, muy barato
Service Bus         → mensajería empresarial: FIFO, sesiones, DLQ, transacciones
Event Grid          → eventos de infraestructura, webhooks reactivos, fanout ligero
Event Hub           → streaming de alta velocidad, millones de eventos/segundo, Kafka API
```

## Mapa de artículos

| # | Artículo | Qué aprenderás |
|---|---|---|
| 1 | **Cuándo usar qué servicio** | Guía de decisión con matriz comparativa y casos reales |
| 2 | **Service Bus** | Queues, Topics, Sessions, Dead Letter Queue, .NET SDK |
| 3 | **Event Hub y Event Grid** | Streaming a escala, eventos de infraestructura, Kafka API |

## La regla de tres preguntas

```
¿Cuántos eventos por segundo?
│
├─ < 10.000/s → Service Bus o Event Grid
└─ > 10.000/s → Event Hub

¿Los consumidores son múltiples e independientes?
│
├─ Sí, cada uno necesita todos los mensajes → Topic/Subscription o Event Grid
└─ No, el mensaje lo procesa uno solo → Queue

¿Necesitas garantías empresariales? (FIFO, DLQ, sesiones, transacciones)
│
├─ Sí → Service Bus
└─ No → Storage Queue o Event Grid
```
