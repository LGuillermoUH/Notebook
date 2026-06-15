---
title: "L — Liskov Substitution Principle"
description: "Si S es un subtipo de T, cualquier lugar que use T debe funcionar correctamente si se le pasa un S en su lugar."
topic: "SOLID"
tags: ["solid", "lsp", "herencia", "polimorfismo", "subtipos"]
date: 2026-06-12
order: 3
---

## La idea central

> *Si S es un subtipo de T, los objetos de tipo T pueden ser reemplazados por objetos de tipo S sin alterar las propiedades deseables del programa.*

Más simple: si heredas de una clase, tu subclase debe poder **usarse exactamente donde se usaría la clase padre**, sin sorpresas. Si la subclase lanza errores, ignora comportamientos o cambia el contrato, estás violando LSP.

LSP es la prueba de fuego de que la herencia es la relación correcta. Muchas veces parece que dos cosas son iguales (un cuadrado "es" un rectángulo) pero sus comportamientos son incompatibles.

## El ejemplo clásico: Rectángulo y Cuadrado

```javascript
class Rectangulo {
  constructor(ancho, alto) {
    this.ancho = ancho;
    this.alto  = alto;
  }

  setAncho(w) { this.ancho = w; }
  setAlto(h)  { this.alto  = h; }

  area() { return this.ancho * this.alto; }
}

class Cuadrado extends Rectangulo {
  // Un cuadrado tiene lados iguales, así que sobreescribimos los setters
  setAncho(w) {
    this.ancho = w;
    this.alto  = w; // ← efecto secundario invisible
  }
  setAlto(h) {
    this.ancho = h;
    this.alto  = h;
  }
}

// Código que trabaja con Rectangulo
function aumentarAncho(rect) {
  rect.setAncho(10);
  rect.setAlto(5);
  console.log(rect.area()); // Se espera 50
}

aumentarAncho(new Rectangulo(2, 3)); // ✅ 50
aumentarAncho(new Cuadrado(2));      // ❌ 25 — el cuadrado sobreescribió el alto
```

El código que recibe un `Rectangulo` tiene la expectativa razonable de que `setAncho` y `setAlto` son independientes. `Cuadrado` rompe esa expectativa. Aunque geométricamente un cuadrado es un rectángulo, en términos de comportamiento de software **no lo es**.

## Señal de violación de LSP

Si en el código que usa la clase base tienes que hacer esto:

```javascript
function procesarForma(forma) {
  if (forma instanceof Cuadrado) {
    // lógica especial para cuadrado...
  } else {
    // lógica para rectángulo...
  }
}
```

…estás violando LSP. Si la subclase fuera sustituible, no necesitarías preguntar qué tipo es.

## Ejemplo práctico: aves que no vuelan

```javascript
// ❌ Herencia incorrecta
class Ave {
  volar() {
    return 'El ave está volando';
  }
}

class Pinguino extends Ave {
  volar() {
    throw new Error('Los pingüinos no pueden volar'); // ← rompe el contrato
  }
}

function hacerVolarAve(ave) {
  console.log(ave.volar()); // Explota si pasas un Pinguino
}
```

La solución es diseñar la jerarquía respetando el comportamiento real:

```javascript
// ✅ Jerarquía correcta
class Ave {
  moverse() {
    return 'El ave se mueve';
  }
}

class AveVoladora extends Ave {
  volar() {
    return 'El ave está volando';
  }
}

class Pinguino extends Ave {
  nadar() {
    return 'El pingüino está nadando';
  }
}

class Aguila extends AveVoladora {
  volar() {
    return 'El águila planea en las alturas';
  }
}

// Código seguro: solo pide AveVoladora cuando de verdad necesita que vuele
function hacerVolar(ave) {
  if (ave instanceof AveVoladora) {
    return ave.volar();
  }
  return `${ave.constructor.name} no puede volar`;
}
```

## Ejemplo con interfaces: gestor de archivos

```javascript
// Contrato base
class AlmacenamientoArchivos {
  leer(ruta) { throw new Error('No implementado'); }
  escribir(ruta, datos) { throw new Error('No implementado'); }
  eliminar(ruta) { throw new Error('No implementado'); }
}

// ❌ ReadOnlyStorage viola LSP porque no puede cumplir todo el contrato
class AlmacenamientoSoloLectura extends AlmacenamientoArchivos {
  leer(ruta) { return fs.readFileSync(ruta); }
  escribir() { throw new Error('Este almacenamiento es de solo lectura'); }
  eliminar() { throw new Error('Este almacenamiento es de solo lectura'); }
}

// ✅ Solución: segregar el contrato (también aplica ISP)
class AlmacenamientoLectura {
  leer(ruta) { throw new Error('No implementado'); }
}

class AlmacenamientoEscritura extends AlmacenamientoLectura {
  escribir(ruta, datos) { throw new Error('No implementado'); }
  eliminar(ruta) { throw new Error('No implementado'); }
}

class SistemaArchivosLocal extends AlmacenamientoEscritura {
  leer(ruta)            { return fs.readFileSync(ruta, 'utf8'); }
  escribir(ruta, datos) { fs.writeFileSync(ruta, datos); }
  eliminar(ruta)        { fs.unlinkSync(ruta); }
}

class CDRom extends AlmacenamientoLectura {
  leer(ruta) { return cdDrive.read(ruta); }
  // No implementa escribir/eliminar — es correcto porque el contrato no los pide
}
```

## Reglas prácticas para no violar LSP

1. **Precondiciones**: la subclase no puede exigir más que la clase base (no puedes añadir validaciones más estrictas en los parámetros).
2. **Postcondiciones**: la subclase no puede devolver menos que la clase base (no puedes devolver un subconjunto de lo prometido).
3. **Excepciones**: la subclase no puede lanzar excepciones nuevas que la base no lanza.
4. **Comportamiento invariante**: propiedades que siempre eran ciertas en la clase base deben seguir siéndolo en la subclase.

## Beneficios concretos

- **Código genérico fiable**: funciones que trabajan con el tipo base funcionan con cualquier subtipo, sin casos especiales.
- **Extensibilidad real**: añadir nuevas subclases no requiere tocar el código que las usa.
- **Señal de diseño**: si LSP es difícil de cumplir, suele indicar que la herencia era la relación equivocada (considera composición).
