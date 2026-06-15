---
title: "Patrones de Diseño (GoF)"
description: "Los 23 patrones del Gang of Four: soluciones reutilizables a problemas recurrentes de diseño orientado a objetos"
topic: "Plataformas"
tags: ["patrones", "gof", "diseño", "oop", "arquitectura"]
date: 2026-06-12
order: 30
---

## Qué son los patrones de diseño

Un patrón de diseño es una solución probada y nombrada a un problema recurrente en el diseño de software. No es código que se copia: es una plantilla conceptual que se adapta al contexto.

El libro *Design Patterns: Elements of Reusable Object-Oriented Software* (1994) de Gamma, Helm, Johnson y Vlissides — el "Gang of Four" — documentó 23 patrones agrupados en tres categorías.

## Las tres categorías

| Categoría | Propósito | Patrones |
|---|---|---|
| **Creacionales** | Cómo se crean los objetos | Factory Method, Abstract Factory, Builder, Prototype, Singleton |
| **Estructurales** | Cómo se componen los objetos | Adapter, Bridge, Composite, Decorator, Facade, Flyweight, Proxy |
| **De comportamiento** | Cómo colaboran los objetos | Chain of Responsibility, Command, Iterator, Mediator, Memento, Observer, State, Strategy, Template Method, Visitor |

## Por qué aprenderlos

- Te dan vocabulario compartido: decir "usa un Decorator aquí" es más claro que describir la estructura completa.
- Reconoces la solución antes de reinventarla.
- Los frameworks que usas están llenos de ellos: ASP.NET Core Middleware = Chain of Responsibility, LINQ = Iterator, eventos = Observer, DI = Factory.

## Aviso: no sobreuses patrones

Aplicar un patrón donde no hace falta introduce complejidad sin beneficio. Primero haz que funcione, luego refactoriza al patrón si el problema real aparece.
