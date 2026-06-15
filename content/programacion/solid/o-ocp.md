---
title: "O — Open/Closed Principle"
description: "El código debe estar abierto para extensión pero cerrado para modificación. Añade comportamiento sin tocar lo que ya funciona."
topic: "SOLID"
tags: ["solid", "ocp", "extensión", "polimorfismo"]
date: 2026-06-12
order: 2
---

## La idea central

> *Las entidades de software (clases, módulos, funciones) deben estar abiertas para extensión, pero cerradas para modificación.*

Cuando añadir un nuevo caso obliga a editar código existente, cada modificación es una oportunidad de romper algo que ya funcionaba. OCP busca que puedas **añadir comportamiento** escribiendo código nuevo en lugar de editando el viejo.

La clave es diseñar con **abstracciones**: en vez de un `if/else` o `switch` que enumera casos concretos, defines una interfaz y cada caso nuevo es una nueva implementación de esa interfaz.

## Ejemplo: código que viola OCP

```javascript
class CalculadoraDescuento {
  calcular(pedido) {
    if (pedido.tipo === 'cliente-vip') {
      return pedido.total * 0.20;
    } else if (pedido.tipo === 'empleado') {
      return pedido.total * 0.30;
    } else if (pedido.tipo === 'estudiante') {
      return pedido.total * 0.10;
    }
    // ← cada nuevo tipo de descuento requiere editar esta función
    return 0;
  }
}
```

Cada vez que marketing inventa un nuevo descuento hay que:
1. Entrar a `CalculadoraDescuento`.
2. Añadir un nuevo `else if`.
3. Rezar para no haber roto los otros casos.
4. Re-testear todo.

## Ejemplo: aplicando OCP

```javascript
// Abstracción: contrato que todo descuento debe cumplir
class EstrategiaDescuento {
  aplicar(total) {
    throw new Error('aplicar() debe ser implementado');
  }
}

// Implementaciones concretas — cada una en su propio archivo
class DescuentoVip extends EstrategiaDescuento {
  aplicar(total) { return total * 0.20; }
}

class DescuentoEmpleado extends EstrategiaDescuento {
  aplicar(total) { return total * 0.30; }
}

class DescuentoEstudiante extends EstrategiaDescuento {
  aplicar(total) { return total * 0.10; }
}

class SinDescuento extends EstrategiaDescuento {
  aplicar(_total) { return 0; }
}

// La calculadora ya no necesita conocer los tipos concretos
class CalculadoraDescuento {
  constructor(estrategia) {
    this.estrategia = estrategia;
  }

  calcular(pedido) {
    return this.estrategia.aplicar(pedido.total);
  }
}

// Uso
const descuento = new DescuentoVip();
const calc      = new CalculadoraDescuento(descuento);
console.log(calc.calcular({ total: 100 })); // 20

// Añadir "descuento de temporada": solo crear DescuentoTemporada, no tocar lo demás
class DescuentoTemporada extends EstrategiaDescuento {
  aplicar(total) { return total * 0.15; }
}
```

`CalculadoraDescuento` **no se toca nunca más**. Para nuevos tipos de descuento solo se añade una nueva clase.

## Variante con funciones (sin clases)

En JavaScript moderno OCP se puede aplicar igualmente con funciones y un mapa de estrategias:

```javascript
const estrategias = {
  'vip':       (total) => total * 0.20,
  'empleado':  (total) => total * 0.30,
  'estudiante':(total) => total * 0.10,
  'default':   (_)     => 0,
};

function calcularDescuento(pedido) {
  const fn = estrategias[pedido.tipo] ?? estrategias['default'];
  return fn(pedido.total);
}

// Añadir un tipo nuevo: solo agregar al mapa, no tocar calcularDescuento
estrategias['temporada'] = (total) => total * 0.15;
```

## Señales de que estás violando OCP

- Tu código tiene un `switch` o `if/else` encadenado que crece cada vez que se añade una feature.
- Modificar el comportamiento de una parte del sistema requiere editar una clase que debería ser "estable".
- Los tests existentes se rompen cuando añades funcionalidad nueva.

## El truco: anticipar los ejes de cambio

No apliques OCP a todo a la vez. Identifica **dónde** va a crecer el sistema (tipos de pago, formatos de exportación, reglas de validación…) y aplícalo ahí. Over-engineering con demasiadas abstracciones también es un problema.

## Beneficios concretos

- **Estabilidad**: el código que ya funciona y está testeado no se toca.
- **Extensibilidad**: añadir casos nuevos es escribir código nuevo, no editar el viejo.
- **Tests independientes**: cada estrategia se puede testear de forma completamente aislada.
