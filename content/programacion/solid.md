---
title: "SOLID"
description: "Los cinco principios de diseño orientado a objetos que producen software mantenible, flexible y robusto"
topic: "Diseño"
tags: ["solid", "oop", "diseño", "principios", "arquitectura"]
date: 2026-06-12
order: 10
---

## ¿Qué es SOLID?

SOLID es un acrónimo que agrupa cinco principios de diseño orientado a objetos formulados por Robert C. Martin (Uncle Bob). Seguirlos produce código que es más fácil de leer, modificar, extender y probar.

```
S  →  Single Responsibility Principle  —  Una clase, una razón para cambiar
O  →  Open / Closed Principle          —  Abierto para extensión, cerrado para modificación
L  →  Liskov Substitution Principle    —  Los subtipos deben ser sustituibles por sus tipos base
I  →  Interface Segregation Principle  —  Muchas interfaces específicas > una interfaz general
D  →  Dependency Inversion Principle   —  Depende de abstracciones, no de implementaciones
```

## ¿Por qué importan?

Sin estos principios, el código tiende a convertirse en un **Big Ball of Mud**: todo acoplado, difícil de modificar sin romper algo, imposible de probar unitariamente.

Con SOLID, cada pieza del sistema tiene una responsabilidad clara y sus dependencias apuntan hacia abstracciones estables, no hacia detalles concretos.

## Resumen de cada principio

| Principio | Problema que resuelve |
|---|---|
| **SRP** | Clases que hacen demasiadas cosas y cambian por múltiples razones |
| **OCP** | Código que hay que modificar cada vez que se añade un caso nuevo |
| **LSP** | Subclases que rompen el comportamiento esperado de la clase padre |
| **ISP** | Interfaces "gordas" que obligan a implementar métodos innecesarios |
| **DIP** | Módulos de alto nivel atados a detalles de implementación de bajo nivel |

## Los principios no son reglas absolutas

SOLID es una guía, no un dogma. Aplicarlos siempre al 100 % puede llevar a sobre-ingeniería. El objetivo real es **gestionar la complejidad**: úsalos donde el código va a cambiar, crecer o necesitar pruebas.

Explora cada principio en detalle en los artículos de esta serie.
