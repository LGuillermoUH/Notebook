---
title: "Internals de JavaScript"
description: "V8 y compilación JIT, closures y scope chain, prototype chain y herencia, generators e iteradores, WeakMap y WeakRef — cómo funciona JavaScript por dentro."
topic: "Node.js y JavaScript"
tags: ["javascript", "v8", "jit", "closures", "scope", "prototype", "herencia", "generators", "weakmap", "internals"]
date: 2026-06-20
order: 2
---

## V8 — del código fuente a la ejecución

V8 es el motor de JavaScript de Google, usado en Chrome y Node.js. Convierte JavaScript en código máquina.

```
Código JS → Parser → AST → Ignition (intérprete) → Bytecode
                                   ↕ (hot functions)
                           TurboFan (compilador JIT) → Código máquina optimizado
```

### Las fases de V8

**1. Parsing**
```js
// V8 lee el código y construye un AST (Abstract Syntax Tree)
const suma = (a, b) => a + b

// AST simplificado:
// Program
// └── VariableDeclaration (const)
//     └── VariableDeclarator
//         ├── Identifier: suma
//         └── ArrowFunctionExpression
//             ├── Params: [a, b]
//             └── BinaryExpression (+)
//                 ├── Identifier: a
//                 └── Identifier: b
```

**2. Ignition — intérprete de bytecode**

V8 convierte el AST a bytecode (instrucciones intermedias). Ignition ejecuta el bytecode directamente. Es rápido de compilar pero lento de ejecutar.

**3. TurboFan — compilación JIT**

Las funciones que se ejecutan frecuentemente ("hot") son optimizadas por TurboFan a código máquina nativo. Esto es mucho más rápido, pero requiere suposiciones sobre los tipos.

```js
// TurboFan asume que `suma` siempre recibe numbers
function suma(a, b) { return a + b }

suma(1, 2)    // number + number → TurboFan lo optimiza
suma(1, 2)    // sigue siendo optimizable
suma('a', 2)  // ¡string + number! → deoptimización → vuelve a Ignition
              // V8 "desoptimiza" y vuelve al bytecode más lento

// Para mantener la función optimizada:
// → pasar siempre el mismo tipo de argumentos
// → no cambiar la "forma" de los objetos después de crearlos
```

### Hidden Classes — el secreto de la velocidad de V8

V8 asigna una "hidden class" a cada objeto para rastrear su estructura. Si todos los objetos de una clase tienen la misma forma, V8 puede acceder a sus propiedades con offsets fijos (como en C++).

```js
// ✅ Creación en el mismo orden → misma hidden class → acceso optimizado
function crearPunto(x, y) {
  return { x, y }   // siempre: x primero, y segundo
}
const p1 = crearPunto(1, 2)  // hidden class A: {x, y}
const p2 = crearPunto(3, 4)  // hidden class A: misma → V8 reutiliza la optimización

// ❌ Añadir propiedades dinámicamente → transición de hidden class → más lento
const obj = {}
obj.x = 1    // hidden class A: {x}
obj.y = 2    // hidden class B: {x, y}  → transición
obj.z = 3    // hidden class C: {x, y, z} → otra transición

// ❌ Distinto orden de propiedades → distintas hidden classes
const a = { x: 1, y: 2 }  // hidden class A
const b = { y: 2, x: 1 }  // hidden class B (distinta)
// V8 no puede compartir la optimización entre a y b
```

---

## Closures y Scope Chain

Un **closure** es una función que recuerda el entorno léxico en el que fue creada — incluso cuando se ejecuta fuera de ese entorno.

```js
function crearContador(inicio = 0) {
  let count = inicio   // esta variable vive en el closure

  return {
    incrementar: () => ++count,       // accede a `count` del entorno externo
    decrementar: () => --count,
    valor:       () => count
  }
}

const contador = crearContador(10)
contador.incrementar()  // 11
contador.incrementar()  // 12
contador.decrementar()  // 11
contador.valor()        // 11

// `count` sigue viva aunque `crearContador` ya terminó
// porque las funciones devueltas mantienen una referencia a su entorno
```

### La scope chain

Cuando JavaScript busca una variable, sube por la cadena de scopes hasta encontrarla:

```js
const global = 'global'

function externo() {
  const ext = 'externo'

  function interno() {
    const int = 'interno'
    console.log(int)     // 1. encuentra en scope propio
    console.log(ext)     // 2. no está → busca en externo → encuentra
    console.log(global)  // 3. no está → busca en externo → no está → busca en global → encuentra
  }

  interno()
}
```

### Closures y el clásico bug del loop

```js
// ❌ Bug clásico con var — todas las funciones comparten la misma variable `i`
for (var i = 0; i < 3; i++) {
  setTimeout(() => console.log(i), 100)
}
// Output: 3, 3, 3  (no 0, 1, 2)
// var tiene scope de función, no de bloque → todos comparten el mismo `i`

// ✅ Solución 1: let — cada iteración tiene su propio `i` (scope de bloque)
for (let i = 0; i < 3; i++) {
  setTimeout(() => console.log(i), 100)
}
// Output: 0, 1, 2

// ✅ Solución 2: IIFE capturando el valor actual (estilo ES5)
for (var i = 0; i < 3; i++) {
  (function(j) {
    setTimeout(() => console.log(j), 100)
  })(i)
}
// Output: 0, 1, 2
```

### Closures en módulos (el Module Pattern)

```js
// Encapsulación con closures — estado privado sin clases
const cacheModule = (function() {
  const _cache = new Map()  // privado — no accesible desde fuera

  return {
    get:   (key)        => _cache.get(key),
    set:   (key, value) => _cache.set(key, value),
    clear: ()           => _cache.clear(),
    size:  ()           => _cache.size
  }
})()

cacheModule.set('usuario', { id: 1 })
cacheModule.get('usuario')   // { id: 1 }
// _cache no es accesible directamente desde fuera
```

---

## Prototype Chain — herencia en JavaScript

JavaScript no tiene herencia de clases "real" — tiene herencia prototípica. Cada objeto tiene un `[[Prototype]]` que apunta al objeto del que hereda.

```js
const animal = {
  hablar() {
    return `${this.nombre} hace un sonido`
  }
}

const perro = Object.create(animal)  // perro.[[Prototype]] = animal
perro.nombre = 'Rex'
perro.ladrar = function() { return 'Woof!' }

perro.ladrar()   // 'Woof!' — propiedad propia de perro
perro.hablar()   // 'Rex hace un sonido' — heredado de animal a través de [[Prototype]]

// Búsqueda de propiedades:
// 1. ¿Tiene `ladrar` en sus propias propiedades? Sí → return
// 2. ¿Tiene `hablar` en sus propias propiedades? No → subir al [[Prototype]]
// 3. ¿animal tiene `hablar`? Sí → ejecutar con `this` = perro
// 4. Si no encontrara nada, seguiría subiendo hasta Object.prototype
// 5. Si tampoco estuviera ahí, sería undefined
```

### La sintaxis `class` — azúcar sobre prototipos

```js
// La sintaxis class NO introduce herencia de clases real
// Es azúcar sintáctico sobre la herencia prototípica

class Animal {
  constructor(nombre) {
    this.nombre = nombre
  }
  hablar() {
    return `${this.nombre} hace un sonido`
  }
  // Método estático — en Animal, no en el prototipo de las instancias
  static crear(nombre) {
    return new Animal(nombre)
  }
}

class Perro extends Animal {
  constructor(nombre, raza) {
    super(nombre)         // llama al constructor de Animal
    this.raza = raza
  }
  ladrar() {
    return 'Woof!'
  }
  hablar() {
    return `${super.hablar()} y ladra`   // super llama al método del padre
  }
}

const rex = new Perro('Rex', 'Labrador')
rex.ladrar()   // 'Woof!'
rex.hablar()   // 'Rex hace un sonido y ladra'

// Internamente:
// rex.[[Prototype]]     = Perro.prototype
// Perro.prototype.[[Prototype]] = Animal.prototype
// Animal.prototype.[[Prototype]] = Object.prototype
// Object.prototype.[[Prototype]] = null  (fin de la cadena)

// Verificar:
rex instanceof Perro    // true
rex instanceof Animal   // true
rex instanceof Object   // true
```

### Propiedades propias vs heredadas

```js
const perro = new Perro('Rex', 'Lab')

// Propiedades propias (en el objeto mismo)
Object.keys(perro)              // ['nombre', 'raza']
perro.hasOwnProperty('ladrar') // false — ladrar está en el prototipo

// Comprobar si una propiedad existe (propia o heredada)
'ladrar' in perro   // true — busca en toda la cadena

// Solo propiedades propias enumerables
for (const key in perro) {
  if (perro.hasOwnProperty(key)) {  // filtrar las heredadas
    console.log(key)  // nombre, raza
  }
}
```

---

## Generators e Iteradores

Un **iterador** es un objeto con un método `next()` que devuelve `{ value, done }`. Un **generator** es una función que produce iteradores de forma conveniente.

```js
// Iterador manual
function crearRango(inicio, fin) {
  let actual = inicio
  return {
    next() {
      if (actual <= fin) {
        return { value: actual++, done: false }
      }
      return { value: undefined, done: true }
    },
    [Symbol.iterator]() { return this }  // hace el objeto iterable
  }
}

const rango = crearRango(1, 3)
rango.next()   // { value: 1, done: false }
rango.next()   // { value: 2, done: false }
rango.next()   // { value: 3, done: false }
rango.next()   // { value: undefined, done: true }

for (const n of crearRango(1, 3)) console.log(n)  // 1, 2, 3 (gracias a Symbol.iterator)
```

### Función generator — `function*`

```js
// La función* produce un iterador automáticamente
// yield "pausa" la función y devuelve un valor
function* rango(inicio, fin) {
  for (let i = inicio; i <= fin; i++) {
    yield i
  }
}

const gen = rango(1, 3)
gen.next()   // { value: 1, done: false }
gen.next()   // { value: 2, done: false }
gen.next()   // { value: 3, done: false }
gen.next()   // { value: undefined, done: true }

// Generators son iterables — se pueden usar con for...of, spread, destructuring
[...rango(1, 5)]          // [1, 2, 3, 4, 5]
const [a, b] = rango(1, 5)  // a=1, b=2

// Generator infinito — solo genera valores cuando se piden (lazy)
function* naturales() {
  let n = 1
  while (true) {
    yield n++
  }
}

function tomar(gen, n) {
  const resultado = []
  for (const valor of gen) {
    resultado.push(valor)
    if (resultado.length >= n) break
  }
  return resultado
}

tomar(naturales(), 5)  // [1, 2, 3, 4, 5] — sin infinite loop
```

### Async generators — streams de datos

```js
async function* leerPaginas(url) {
  let pagina = 1
  while (true) {
    const data = await fetch(`${url}?page=${pagina}`).then(r => r.json())
    if (!data.items.length) break
    yield data.items
    pagina++
  }
}

// Consumir con for await...of
for await (const items of leerPaginas('/api/productos')) {
  console.log(`Procesando ${items.length} productos`)
  await procesarItems(items)
}
```

---

## WeakMap y WeakRef — referencias débiles

### WeakMap

`WeakMap` almacena pares clave-valor donde la clave debe ser un objeto y la referencia es débil: si la clave no tiene más referencias fuertes, el GC puede recolectarla junto con el valor del WeakMap.

```js
// Caso de uso: metadatos privados asociados a objetos sin impedir su recolección
const metadatos = new WeakMap()

class ComponenteUI {
  constructor(elemento) {
    this.elemento = elemento
    metadatos.set(this, {
      createdAt: Date.now(),
      clickCount: 0
    })
  }

  registrarClick() {
    const meta = metadatos.get(this)
    meta.clickCount++
  }

  destruir() {
    this.elemento.remove()
    // No necesitamos hacer nada con metadatos.delete(this)
    // Cuando this sea recolectado por el GC, la entrada de WeakMap desaparece sola
  }
}

// Otro uso: caché sin memory leaks
const cache = new WeakMap()

function procesarDom(nodo) {
  if (cache.has(nodo)) return cache.get(nodo)
  const resultado = calcularAlgo(nodo)
  cache.set(nodo, resultado)
  return resultado
  // Si nodo se elimina del DOM y no hay más referencias, la entrada de cache desaparece
  // Un Map normal retendría la referencia al nodo indefinidamente → memory leak
}
```

### WeakRef

`WeakRef` es una referencia débil a un objeto — no impide que el GC lo recolecte. Hay que verificar si el objeto sigue vivo antes de usarlo.

```js
class CachePesada {
  #ref = null

  set(valor) {
    this.#ref = new WeakRef(valor)
  }

  get() {
    const valor = this.#ref?.deref()
    if (!valor) {
      console.log('El valor fue recolectado por el GC')
      return null
    }
    return valor
  }
}

// FinalizationRegistry — callback cuando el objeto es recolectado
const registry = new FinalizationRegistry((key) => {
  console.log(`Objeto con key "${key}" fue recolectado`)
  invalidarCache(key)
})

function crearRecurso(key) {
  const recurso = { datos: new Array(1_000_000) }
  registry.register(recurso, key)  // avisar cuando recurso sea recolectado
  return recurso
}
```

---

## Hoisting — lo que JavaScript eleva

JavaScript "eleva" (hoist) declaraciones al inicio del scope antes de ejecutar.

```js
// var — se eleva la declaración pero no la asignación
console.log(x)   // undefined (no error — x existe pero vale undefined)
var x = 5
console.log(x)   // 5

// let y const — se elevan pero entran en "Temporal Dead Zone" (TDZ)
console.log(y)   // ReferenceError: Cannot access 'y' before initialization
let y = 5

// function declaration — se eleva completa
saludar()        // 'Hola' — funciona antes de la declaración
function saludar() { console.log('Hola') }

// function expression — solo se eleva la var, no la función
despedir()       // TypeError: despedir is not a function
var despedir = function() { console.log('Adiós') }
```
