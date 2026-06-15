---
title: "D — Dependency Inversion Principle"
description: "Los módulos de alto nivel no deben depender de módulos de bajo nivel. Ambos deben depender de abstracciones."
topic: "SOLID"
tags: ["solid", "dip", "inyección de dependencias", "abstracciones", "acoplamiento"]
date: 2026-06-12
order: 5
---

## La idea central

> *Los módulos de alto nivel no deben depender de los módulos de bajo nivel. Ambos deben depender de abstracciones. Las abstracciones no deben depender de los detalles. Los detalles deben depender de las abstracciones.*

Hay dos reglas aquí:

1. El código de negocio (alto nivel) no debe importar directamente servicios concretos (bajo nivel) como una base de datos, un servicio de email o una API externa.
2. Tanto el código de negocio como los detalles técnicos dependen de una **abstracción** (interfaz o clase base) que actúa de contrato entre ellos.

La "inversión" viene de que en diseño tradicional el módulo de alto nivel llama directamente al de bajo nivel. DIP **invierte** esa dependencia: el módulo de bajo nivel se moldea para cumplir un contrato que define el módulo de alto nivel.

## Ejemplo: sin DIP — acoplamiento directo

```javascript
// Módulo de bajo nivel: implementación concreta
class MySQLDatabase {
  guardar(datos) {
    console.log(`Guardando en MySQL: ${JSON.stringify(datos)}`);
  }

  buscar(id) {
    console.log(`Buscando en MySQL: ${id}`);
    return { id, nombre: 'Luis' };
  }
}

// Módulo de alto nivel: lógica de negocio acoplada a MySQL
class ServicioUsuarios {
  constructor() {
    this.db = new MySQLDatabase(); // ← acoplamiento directo al detalle
  }

  registrar(nombre, email) {
    // Lógica de negocio mezclada con detalles de implementación
    this.db.guardar({ nombre, email, fecha: new Date() });
  }

  obtener(id) {
    return this.db.buscar(id);
  }
}
```

Problemas:
- Para testear `ServicioUsuarios` necesitas una base de datos MySQL real.
- Cambiar a PostgreSQL requiere modificar `ServicioUsuarios`.
- `new MySQLDatabase()` dentro del constructor hace imposible sustituirla.

## Ejemplo: aplicando DIP

```javascript
// Abstracción: contrato que la DB debe cumplir (lo define el nivel alto)
class RepositorioUsuarios {
  guardar(usuario)   { throw new Error('No implementado'); }
  buscarPorId(id)    { throw new Error('No implementado'); }
}

// Implementación concreta: cumple el contrato
class MySQLRepositorioUsuarios extends RepositorioUsuarios {
  guardar(usuario) {
    console.log(`MySQL → guardando: ${JSON.stringify(usuario)}`);
  }

  buscarPorId(id) {
    console.log(`MySQL → buscando: ${id}`);
    return { id, nombre: 'Luis' };
  }
}

// Otra implementación: misma abstracción, diferente tecnología
class MongoRepositorioUsuarios extends RepositorioUsuarios {
  guardar(usuario) {
    console.log(`MongoDB → insertando: ${JSON.stringify(usuario)}`);
  }

  buscarPorId(id) {
    console.log(`MongoDB → findOne: ${id}`);
    return { id, nombre: 'Luis' };
  }
}

// Implementación en memoria: perfecta para tests
class RepositorioUsuariosEnMemoria extends RepositorioUsuarios {
  constructor() {
    super();
    this.datos = new Map();
  }

  guardar(usuario) {
    this.datos.set(usuario.id ?? Date.now(), usuario);
  }

  buscarPorId(id) {
    return this.datos.get(id) ?? null;
  }
}

// Módulo de alto nivel: depende de la abstracción, no de MySQL
class ServicioUsuarios {
  constructor(repositorio) {          // ← recibe la abstracción por inyección
    this.repositorio = repositorio;
  }

  registrar(nombre, email) {
    const usuario = { nombre, email, fecha: new Date() };
    this.repositorio.guardar(usuario);
    return usuario;
  }

  obtener(id) {
    return this.repositorio.buscarPorId(id);
  }
}

// Producción: MySQL
const servicioProduccion = new ServicioUsuarios(
  new MySQLRepositorioUsuarios()
);

// Test: en memoria, sin DB real
const servicioTest = new ServicioUsuarios(
  new RepositorioUsuariosEnMemoria()
);
servicioTest.registrar('Luis', 'luis@ejemplo.com');
console.log(servicioTest.obtener(1));
```

## La inyección de dependencias en la práctica

DIP se implementa a través de **Dependency Injection (DI)**: en vez de que una clase cree sus propias dependencias (`new MySQL()`), las recibe desde fuera. Hay tres formas:

```javascript
// 1. Constructor injection (la más común y recomendada)
class ServicioOrden {
  constructor(repositorio, mailer, logger) {
    this.repositorio = repositorio;
    this.mailer      = mailer;
    this.logger      = logger;
  }
}

// 2. Setter injection (para dependencias opcionales)
class ServicioOrden {
  setLogger(logger) {
    this.logger = logger;
  }
}

// 3. Parameter injection (a nivel de método)
class ServicioOrden {
  procesar(orden, repositorio) {
    repositorio.guardar(orden);
  }
}
```

Constructor injection es preferible porque las dependencias son explícitas y la clase es inmutable una vez creada.

## Ejemplo real: sistema de pagos

```javascript
// Abstracción del procesador de pagos
class ProcesadorPago {
  procesar(monto, tarjeta) { throw new Error('No implementado'); }
}

// Implementaciones concretas
class StripeProcessador extends ProcesadorPago {
  procesar(monto, tarjeta) {
    console.log(`Stripe: cobrando ${monto}€ a ${tarjeta}`);
    return { exito: true, transaccionId: 'stripe_' + Date.now() };
  }
}

class PayPalProcessador extends ProcesadorPago {
  procesar(monto, tarjeta) {
    console.log(`PayPal: procesando ${monto}€`);
    return { exito: true, transaccionId: 'pp_' + Date.now() };
  }
}

class ProcesadorPagoFalso extends ProcesadorPago {
  constructor(debeExito = true) {
    super();
    this.debeExito = debeExito;
  }

  procesar(monto, tarjeta) {
    return { exito: this.debeExito, transaccionId: 'fake_' + Date.now() };
  }
}

// Lógica de negocio: solo conoce la abstracción
class ServicioPedidos {
  constructor(procesadorPago, repositorioPedidos) {
    this.procesadorPago    = procesadorPago;
    this.repositorioPedidos = repositorioPedidos;
  }

  realizarPedido(carrito, tarjeta) {
    const monto    = carrito.total();
    const resultado = this.procesadorPago.procesar(monto, tarjeta);

    if (!resultado.exito) {
      throw new Error('El pago fue rechazado');
    }

    const pedido = {
      items:       carrito.items,
      monto,
      transaccion: resultado.transaccionId,
      fecha:       new Date(),
    };

    this.repositorioPedidos.guardar(pedido);
    return pedido;
  }
}

// Test fácil sin Stripe real
const servicio = new ServicioPedidos(
  new ProcesadorPagoFalso(true),  // siempre aprueba
  new RepositorioPedidosEnMemoria()
);
```

## Señales de que estás violando DIP

- Hay `new ConcreteClass()` dentro de un método de negocio.
- Para testear la lógica de negocio necesitas levantar una BD, un servidor de email o llamar a APIs externas.
- Cambiar la tecnología (de MySQL a PostgreSQL, de Stripe a PayPal) requiere tocar el código de negocio.
- Tienes un archivo de configuración que importa detalles concretos directamente en el corazón del sistema.

## DIP y los otros principios

DIP es el principio que "une" a los demás:
- SRP separa responsabilidades → DIP mantiene las capas separadas.
- OCP permite extensión → DIP hace posible sustituir implementaciones sin tocar el código que las usa.
- LSP asegura que los subtipos son intercambiables → DIP es donde los intercambias.
- ISP crea interfaces pequeñas → DIP inyecta esas interfaces pequeñas donde se necesitan.

## Beneficios concretos

- **Testabilidad**: puedes inyectar dobles de test (mocks, fakes, stubs) sin modificar el código de producción.
- **Flexibilidad**: cambiar de proveedor (DB, email, pagos) es cuestión de crear una nueva implementación e inyectarla.
- **Independencia**: la lógica de negocio no tiene ningún `import` de frameworks o librerías externas.
- **Claridad de dependencias**: las dependencias de una clase son explícitas en su constructor, no escondidas dentro de métodos.
