---
title: "Decoradores en Python"
description: "Cómo funcionan los decoradores y patrones comunes de uso"
topic: "Python"
tags: ["python", "decoradores", "metaprogramación"]
date: 2026-06-12
order: 2
---

# Decoradores en Python

Un decorador es una **función que toma otra función como argumento** y devuelve una función modificada.

## Sintaxis base

```python
def mi_decorador(fn):
    def wrapper(*args, **kwargs):
        print("Antes")
        resultado = fn(*args, **kwargs)
        print("Después")
        return resultado
    return wrapper

@mi_decorador
def saludar(nombre):
    print(f"Hola, {nombre}")

saludar("Luis")
# Antes
# Hola, Luis
# Después
```

## Preservar metadatos con `functools.wraps`

```python
from functools import wraps

def log(fn):
    @wraps(fn)  # preserva __name__, __doc__, etc.
    def wrapper(*args, **kwargs):
        print(f"Llamando a {fn.__name__}")
        return fn(*args, **kwargs)
    return wrapper
```

## Decoradores con parámetros

```python
def repetir(n):
    def decorador(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            for _ in range(n):
                fn(*args, **kwargs)
        return wrapper
    return decorador

@repetir(3)
def ping():
    print("ping")
```

## Decoradores de clase

```python
from dataclasses import dataclass

@dataclass          # genera __init__, __repr__, __eq__ automáticamente
class Punto:
    x: float
    y: float
```

## Casos de uso comunes

| Decorador | Uso |
|---|---|
| `@property` | Getters/setters sin paréntesis |
| `@staticmethod` | Método sin acceso a `self` o `cls` |
| `@classmethod` | Método que recibe `cls` en lugar de `self` |
| `@cache` / `@lru_cache` | Memoización |
| `@dataclass` | Generación automática de métodos especiales |
