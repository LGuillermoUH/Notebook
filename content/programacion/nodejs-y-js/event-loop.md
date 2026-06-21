---
title: "El Event Loop"
description: "Call stack, Web APIs, macrotask queue, microtask queue, libuv y process.nextTick — cómo JavaScript ejecuta código asíncrono siendo single-threaded."
topic: "Node.js y JavaScript"
tags: ["javascript", "event-loop", "call-stack", "microtasks", "macrotasks", "promises", "async", "libuv", "nodejs"]
date: 2026-06-20
order: 1
---

## El modelo de concurrencia de JavaScript

JavaScript tiene **un solo hilo de ejecución**. No puede hacer dos cosas al mismo tiempo. Sin embargo, puede iniciar operaciones lentas (I/O, red, timers) y seguir ejecutando otro código mientras espera el resultado — eso es el event loop.

```
El modelo de ejecución de JavaScript:

  ┌─────────────┐
  │  Call Stack │  ← ejecución sincrónica (solo un frame a la vez)
  └──────┬──────┘
         │ cuando está vacío, el event loop revisa las queues
  ┌──────▼──────────────────────────────────────────────┐
  │                    Event Loop                        │
  │   1. ¿Hay microtasks? → procesarlas TODAS primero   │
  │   2. ¿Hay macrotasks? → procesar UNA                │
  │   3. Volver al paso 1                                │
  └──────────────────────────────────────────────────────┘
         ↑
  ┌──────┴──────┐          ┌──────────────┐
  │ Microtask Q │          │ Macrotask Q  │
  │ (Promises,  │          │ (setTimeout, │
  │  queueMicro │          │  setInterval,│
  │  task,      │          │  I/O cb,     │
  │  MutationOb │          │  setImmedia  │
  │  server)    │          │  te)         │
  └─────────────┘          └──────────────┘
```

---

## El Call Stack

El call stack es donde JavaScript lleva el registro de qué función está ejecutando y qué hay que ejecutar a continuación cuando termine.

```js
function tercero() {
  console.log('C')          // 4. imprime C
}                           // 5. tercero sale del stack

function segundo() {
  tercero()                 // 3. tercero entra al stack
  console.log('B')          // 6. imprime B
}                           // 7. segundo sale del stack

function primero() {
  segundo()                 // 2. segundo entra al stack
  console.log('A')          // 8. imprime A
}                           // 9. primero sale del stack

primero()                   // 1. primero entra al stack
// Output: C, B, A
```

Cuando el stack está vacío, el event loop puede colocar la siguiente tarea.

---

## Macrotasks (Task Queue)

Las macrotasks son callbacks que entran a la cola principal. El event loop toma **una macrotask** por ciclo.

```js
// Fuentes de macrotasks:
setTimeout(callback, delay)    // mínimo delay real ≈ 1ms, no 0ms exactos
setInterval(callback, delay)
setImmediate(callback)         // solo en Node.js — después del I/O del ciclo actual
I/O callbacks                  // fs.readFile, net.connect, etc.
```

```js
console.log('1')              // sincrónico — stack

setTimeout(() => {
  console.log('2')            // macrotask
}, 0)

console.log('3')              // sincrónico — stack

// Output: 1, 3, 2
// Aunque el timeout es 0ms, va a la macrotask queue
// y solo se procesa cuando el stack está vacío
```

---

## Microtasks — la prioridad más alta

Las microtasks se procesan **completamente** antes de que el event loop pase a la siguiente macrotask. Siempre tienen prioridad.

```js
// Fuentes de microtasks:
Promise.resolve().then(cb)     // .then(), .catch(), .finally()
queueMicrotask(cb)             // API directa de microtask
MutationObserver               // solo en el navegador
process.nextTick(cb)           // solo en Node.js — se ejecuta ANTES que el resto de microtasks
```

```js
console.log('1')                          // sincrónico

setTimeout(() => console.log('macrotask'), 0)   // macrotask

Promise.resolve()
  .then(() => console.log('microtask 1'))       // microtask
  .then(() => console.log('microtask 2'))       // microtask (encadenada)

console.log('2')                          // sincrónico

// Output: 1, 2, microtask 1, microtask 2, macrotask

// Orden:
// 1. Todo lo sincrónico (1, 2)
// 2. Todas las microtasks (microtask 1, luego microtask 2 que se añadió durante step 2)
// 3. Una macrotask
// 4. De nuevo todas las microtasks (si las hay)
// 5. Siguiente macrotask
```

### Ejemplo completo de orden

```js
console.log('START')

setTimeout(() => console.log('setTimeout 1'), 0)

Promise.resolve()
  .then(() => {
    console.log('promise 1')
    setTimeout(() => console.log('setTimeout 2'), 0)
    return Promise.resolve()
  })
  .then(() => console.log('promise 2'))

queueMicrotask(() => console.log('queueMicrotask'))

setTimeout(() => console.log('setTimeout 3'), 0)

console.log('END')

// Output:
// START
// END
// promise 1          ← microtask queue, primer then
// queueMicrotask     ← microtask queue
// promise 2          ← microtask encadenada (añadida mientras se procesaban microtasks)
// setTimeout 1       ← macrotask 1
// setTimeout 3       ← macrotask 2 (setTimeout 2 se añadió después, va al final)
// setTimeout 2       ← macrotask 3
```

---

## process.nextTick — el salto de Node.js

`process.nextTick` no es exactamente una microtask del estándar — tiene su propia "nextTick queue" que se procesa incluso antes que las Promises:

```js
// En Node.js, el orden es:
// 1. Código sincrónico
// 2. process.nextTick callbacks
// 3. Microtasks (Promises)
// 4. Macrotasks (setTimeout, I/O, etc.)

Promise.resolve().then(() => console.log('Promise'))
process.nextTick(() => console.log('nextTick'))
console.log('sync')

// Output:
// sync
// nextTick    ← antes que Promise
// Promise
```

```js
// Uso práctico de nextTick: emitir eventos que el caller aún puede escuchar
class Emitter extends EventEmitter {
  constructor() {
    super()
    // ❌ El evento se emite en el constructor — el caller no puede escucharlo aún
    this.emit('ready')

    // ✅ Diferir para dar tiempo al caller de registrar el listener
    process.nextTick(() => this.emit('ready'))
  }
}

const e = new Emitter()
e.on('ready', () => console.log('listo'))  // el listener se registra aquí
// Sin nextTick, este listener llega tarde y nunca recibe el evento
```

---

## Node.js y libuv — el event loop por fases

En Node.js, el event loop de libuv tiene fases adicionales (cada fase tiene su propia cola):

```
Cada iteración del event loop en Node.js:

  ┌─────────────────────────────┐
  │           timers            │  ← ejecuta callbacks de setTimeout / setInterval vencidos
  │─────────────────────────────│
  │      pending callbacks      │  ← I/O callbacks diferidos al ciclo anterior
  │─────────────────────────────│
  │        idle, prepare        │  ← uso interno de Node
  │─────────────────────────────│
  │            poll             │  ← espera nuevos eventos de I/O y ejecuta sus callbacks
  │─────────────────────────────│
  │           check             │  ← setImmediate callbacks
  │─────────────────────────────│
  │      close callbacks        │  ← socket.on('close', ...), etc.
  └─────────────────────────────┘
       ↑                 ↓
       └── nextTick + Promises (entre cada fase)
```

### setImmediate vs setTimeout(fn, 0)

```js
// Ambos ejecutan "lo antes posible", pero en distintas fases

// Fuera de I/O: el orden no está garantizado (depende del sistema)
setTimeout(() => console.log('timeout'), 0)
setImmediate(() => console.log('immediate'))
// puede ser: timeout, immediate  OR  immediate, timeout

// Dentro de un callback de I/O: setImmediate SIEMPRE va primero
fs.readFile('archivo.txt', () => {
  setTimeout(() => console.log('timeout'), 0)
  setImmediate(() => console.log('immediate'))
  // SIEMPRE: immediate, timeout
  // porque estamos en la fase poll y setImmediate pertenece a check (la siguiente)
})
```

---

## El peligro de bloquear el event loop

Porque JavaScript es single-threaded, cualquier operación síncrona costosa bloquea TODO — incluyendo otras peticiones HTTP en Node.js.

```js
// ❌ Bloqueante — mientras ejecuta, Node.js no puede responder a otras peticiones
app.get('/calcular', (req, res) => {
  const resultado = calcularPi(1_000_000)  // tarda 2 segundos de CPU
  res.json({ resultado })
  // durante 2 segundos, ninguna otra petición puede procesarse
})

// ✅ Opción 1: usar Worker Threads para trabajo CPU-intensivo
const { Worker } = require('worker_threads')

app.get('/calcular', (req, res) => {
  const worker = new Worker('./calcular-pi.js', { workerData: { iteraciones: 1_000_000 } })
  worker.on('message', resultado => res.json({ resultado }))
  worker.on('error',   err       => res.status(500).json({ error: err.message }))
  // el event loop queda libre para otras peticiones
})

// ✅ Opción 2: dividir el trabajo con setImmediate para ceder el event loop
async function calcularPorPartes(n: number): Promise<number> {
  let resultado = 0
  for (let i = 0; i < n; i++) {
    resultado += calcularParte(i)
    if (i % 10_000 === 0) {
      await new Promise(resolve => setImmediate(resolve))  // ceder el event loop
    }
  }
  return resultado
}
```

```
Reglas para no bloquear el event loop:

1. No hacer cálculos pesados de CPU en el hilo principal
   → Worker Threads para crypto, compresión, parseo pesado, etc.

2. No usar métodos síncronos de I/O
   → fs.readFileSync ❌ → fs.readFile / fs.promises.readFile ✅

3. No llamar JSON.parse en strings muy grandes en el hilo principal
   → stream parsing (clarinet, oboe.js) para JSON gigante

4. No usar loops muy largos sin ceder
   → dividir con setImmediate entre chunks

5. Monitorear: si el event loop lag > 100ms, hay un problema
   → clinic.js flame, clinic.js doctor para diagnóstico
```

---

## Async/Await es azúcar sobre Promises

```js
// async/await NO crea threads ni paralelismo
// Es sintaxis para escribir código basado en Promises de forma lineal

async function obtenerDatos() {
  const usuario = await fetch('/api/usuario')    // suspende la función, libera el event loop
  const datos   = await fetch('/api/datos')      // espera a que termine la anterior
  return { usuario, datos }
}

// Es equivalente a:
function obtenerDatos() {
  return fetch('/api/usuario').then(usuario => {
    return fetch('/api/datos').then(datos => {
      return { usuario, datos }
    })
  })
}

// Para ejecutar en paralelo usar Promise.all:
async function obtenerDatosParalelo() {
  const [usuario, datos] = await Promise.all([
    fetch('/api/usuario'),   // ambas peticiones inician al mismo tiempo
    fetch('/api/datos')
  ])
  return { usuario, datos }
}
// Promise.all → espera a que TODAS terminen
// Promise.allSettled → espera a todas, aunque algunas fallen
// Promise.race → la primera en terminar (éxito o error) gana
// Promise.any → la primera en tener ÉXITO gana
```
