---
title: "Node.js Avanzado"
description: "Streams y backpressure, Buffer, Cluster para múltiples procesos, Worker Threads para CPU-bound work, y módulos ESM vs CommonJS."
topic: "Node.js y JavaScript"
tags: ["nodejs", "streams", "buffer", "cluster", "worker-threads", "esm", "commonjs", "backpressure", "pipe"]
date: 2026-06-20
order: 3
---

## Streams — procesar datos en movimiento

Los streams procesan datos en chunks en lugar de cargar todo en memoria. Son la base de Node.js: `fs`, `http`, `net`, `zlib`, `crypto` todos son streams.

```
Sin streams:
  Leer archivo (2GB) → todo en memoria → procesar → escribir
  → necesitas 2GB+ de RAM

Con streams:
  Leer chunk → procesar chunk → escribir chunk → leer siguiente chunk
  → solo necesitas RAM para un chunk
```

### Los 4 tipos de streams

```js
const { Readable, Writable, Duplex, Transform } = require('stream')

// Readable  — fuente de datos (fs.createReadStream, http.IncomingMessage, process.stdin)
// Writable  — destino de datos (fs.createWriteStream, http.ServerResponse, process.stdout)
// Duplex    — lectura y escritura independientes (net.Socket, crypto.Cipher)
// Transform — transforma los datos mientras pasan (zlib.createGzip, crypto.createCipheriv)
```

### pipe — conectar streams

```js
const fs = require('fs')
const zlib = require('zlib')

// Comprimir un archivo con streams — sin cargar el archivo entero en memoria
fs.createReadStream('video.mp4')
  .pipe(zlib.createGzip())
  .pipe(fs.createWriteStream('video.mp4.gz'))
  .on('finish', () => console.log('Comprimido'))
  .on('error',  err => console.error(err))

// Con stream.pipeline — manejo de errores correcto (pipe tiene bugs con errores)
const { pipeline } = require('stream/promises')

async function comprimirArchivo(entrada, salida) {
  await pipeline(
    fs.createReadStream(entrada),
    zlib.createGzip(),
    fs.createWriteStream(salida)
  )
}
```

### Readable stream personalizado

```js
const { Readable } = require('stream')

// Readable con modo objectMode — para streams de objetos, no de bytes
class ProductosStream extends Readable {
  constructor(productos) {
    super({ objectMode: true })  // cada chunk es un objeto, no un Buffer
    this.productos = productos
    this.index = 0
  }

  _read() {
    if (this.index < this.productos.length) {
      this.push(this.productos[this.index++])  // enviar el siguiente objeto
    } else {
      this.push(null)  // señal de fin del stream
    }
  }
}

const stream = new ProductosStream([
  { id: 1, nombre: 'Laptop' },
  { id: 2, nombre: 'Mouse' }
])

stream.on('data', producto => console.log(producto))
stream.on('end',  () => console.log('Fin'))

// Async iterator — forma moderna de consumir streams
for await (const producto of stream) {
  await guardarEnDB(producto)
}
```

### Transform stream — transformar datos en tránsito

```js
const { Transform } = require('stream')

// Transform que convierte CSV a objetos
class CSVParser extends Transform {
  constructor() {
    super({ objectMode: true })
    this.cabeceras = null
    this.buffer = ''
  }

  _transform(chunk, encoding, callback) {
    this.buffer += chunk.toString()
    const lineas = this.buffer.split('\n')
    this.buffer = lineas.pop()  // guardar línea incompleta para el siguiente chunk

    for (const linea of lineas) {
      if (!this.cabeceras) {
        this.cabeceras = linea.split(',')
      } else {
        const valores = linea.split(',')
        const obj = Object.fromEntries(
          this.cabeceras.map((h, i) => [h.trim(), valores[i]?.trim()])
        )
        this.push(obj)
      }
    }
    callback()  // señalar que el chunk fue procesado
  }

  _flush(callback) {
    if (this.buffer) this._transform(Buffer.from('\n'), null, () => {})
    callback()
  }
}

// Uso: leer CSV, parsear, procesar fila a fila
await pipeline(
  fs.createReadStream('productos.csv'),
  new CSVParser(),
  new Writable({
    objectMode: true,
    write(producto, _, callback) {
      console.log(producto)
      callback()
    }
  })
)
```

### Backpressure — el problema de flujo

```
Si el Readable produce datos más rápido de lo que el Writable los consume,
los datos se acumulan en memoria (el buffer del stream).

Node.js maneja esto con backpressure:
- Writable.write() devuelve false cuando el buffer interno está lleno
- El Readable debe dejar de enviar datos hasta recibir el evento 'drain'
- pipe() y pipeline() manejan esto automáticamente

Nunca implementes un stream sin respetar backpressure.
```

```js
// Implementación manual de backpressure (para entender el mecanismo)
const readable = fs.createReadStream('datos.bin')
const writable = fs.createWriteStream('salida.bin')

readable.on('data', (chunk) => {
  const puedeEscribir = writable.write(chunk)
  if (!puedeEscribir) {
    readable.pause()                           // detener la lectura
    writable.once('drain', () => readable.resume())  // reanudar cuando el buffer se vacíe
  }
})

// En la práctica: usar pipeline que hace esto automáticamente
await pipeline(readable, writable)
```

---

## Buffer — datos binarios en Node.js

`Buffer` es una clase global en Node.js para trabajar con datos binarios (lo que TypedArrays son en el navegador).

```js
// Crear buffers
const buf1 = Buffer.alloc(8)               // 8 bytes inicializados a 0
const buf2 = Buffer.from('hola mundo')     // desde string (UTF-8 por defecto)
const buf3 = Buffer.from([0x48, 0x6f, 0x6c, 0x61])  // desde array de bytes
const buf4 = Buffer.from('aGVsbG8=', 'base64')       // desde base64

// Leer y escribir
buf1.writeUInt32BE(255, 0)    // escribir uint32 big-endian en offset 0
buf1.readUInt32BE(0)          // leer uint32 big-endian desde offset 0 → 255

// Convertir
buf2.toString('utf8')         // 'hola mundo'
buf2.toString('hex')          // representación hex
buf2.toString('base64')       // representación base64

// Operar
const concatenado = Buffer.concat([buf2, buf3])
buf2.slice(0, 4)              // los primeros 4 bytes (vista, no copia)
buf2.subarray(0, 4)           // ídem — forma moderna

// Comparar
buf2.equals(Buffer.from('hola mundo'))   // true
Buffer.compare(buf2, buf3)               // -1, 0 o 1 (como Array.sort)
```

---

## Cluster — múltiples procesos Node.js

Node.js corre en un solo thread. Para aprovechar múltiples CPUs, se usa el módulo `cluster` que crea procesos hijos que comparten el mismo puerto TCP.

```js
const cluster = require('cluster')
const os      = require('os')
const http    = require('http')

if (cluster.isPrimary) {
  const numCPUs = os.availableParallelism()   // número de CPUs lógicas
  console.log(`Primary ${process.pid}: creando ${numCPUs} workers`)

  // Crear un worker por CPU
  for (let i = 0; i < numCPUs; i++) {
    cluster.fork()
  }

  // Reiniciar workers que mueran (zero-downtime)
  cluster.on('exit', (worker, code, signal) => {
    console.log(`Worker ${worker.process.pid} murió (${signal || code}). Reiniciando...`)
    cluster.fork()
  })

  // Comunicación con workers
  Object.values(cluster.workers).forEach(worker => {
    worker.send({ type: 'CONFIG', data: { maxConnections: 1000 } })
  })

} else {
  // Cada worker corre este código
  process.on('message', msg => {
    if (msg.type === 'CONFIG') configurar(msg.data)
  })

  http.createServer((req, res) => {
    res.writeHead(200)
    res.end(`Respondido por worker ${process.pid}\n`)
  }).listen(3000)

  console.log(`Worker ${process.pid}: escuchando en puerto 3000`)
}
```

### Cluster vs PM2

```
Cluster: control manual, útil para aprender el modelo
PM2: gestor de procesos con cluster integrado, más práctico en producción

# PM2 — iniciar con todos los CPUs
pm2 start app.js -i max

# Con zero-downtime reload:
pm2 reload app.js
```

---

## Worker Threads — paralelismo real para CPU

`cluster` crea procesos separados. `Worker Threads` crean threads dentro del mismo proceso, compartiendo memoria a través de `SharedArrayBuffer`.

Usa Worker Threads para trabajo CPU-intensivo: crypto, compresión, parseo, ML inference.

```js
// worker.js — código que corre en el thread separado
const { workerData, parentPort } = require('worker_threads')

function calcularHash(datos) {
  const crypto = require('crypto')
  return crypto.createHash('sha256').update(datos).digest('hex')
}

const resultado = calcularHash(workerData.datos)
parentPort.postMessage({ resultado })  // enviar resultado al hilo principal
```

```js
// main.js — gestionar workers
const { Worker } = require('worker_threads')

function ejecutarEnWorker(datos) {
  return new Promise((resolve, reject) => {
    const worker = new Worker('./worker.js', {
      workerData: { datos }
    })
    worker.on('message', resolve)
    worker.on('error',   reject)
    worker.on('exit', code => {
      if (code !== 0) reject(new Error(`Worker salió con código ${code}`))
    })
  })
}

// Usar en un servidor HTTP — no bloquea el event loop
app.post('/hash', async (req, res) => {
  const { resultado } = await ejecutarEnWorker(req.body.datos)
  res.json({ hash: resultado })
})
```

### Worker Pool — reutilizar workers

Crear un worker por petición es caro. Un pool los reutiliza:

```js
const { Worker } = require('worker_threads')

class WorkerPool {
  #workers   = []
  #cola      = []
  #libres    = []

  constructor(ruta, tamaño = os.availableParallelism()) {
    for (let i = 0; i < tamaño; i++) {
      const worker = new Worker(ruta)
      worker.on('message', result => {
        const { resolve } = worker._tarea
        worker._tarea = null
        this.#libres.push(worker)
        resolve(result)
        this.#procesarCola()
      })
      this.#workers.push(worker)
      this.#libres.push(worker)
    }
  }

  ejecutar(datos) {
    return new Promise((resolve, reject) => {
      this.#cola.push({ datos, resolve, reject })
      this.#procesarCola()
    })
  }

  #procesarCola() {
    if (this.#cola.length && this.#libres.length) {
      const worker = this.#libres.pop()
      const tarea  = this.#cola.shift()
      worker._tarea = tarea
      worker.postMessage(tarea.datos)
    }
  }
}

const pool = new WorkerPool('./worker.js', 4)

app.post('/procesar', async (req, res) => {
  const resultado = await pool.ejecutar(req.body)
  res.json(resultado)
})
```

### Compartir memoria con SharedArrayBuffer

```js
// Comunicación de alta velocidad entre threads sin copiar datos
const buffer = new SharedArrayBuffer(4)       // 4 bytes compartidos
const vista   = new Int32Array(buffer)

// En el thread principal:
vista[0] = 0
const worker = new Worker('./contador.js', {
  workerData: { buffer }
})

// En el worker (contador.js):
const { workerData } = require('worker_threads')
const vista = new Int32Array(workerData.buffer)

// Operación atómica — thread-safe
Atomics.add(vista, 0, 1)     // vista[0]++ de forma atómica
Atomics.load(vista, 0)        // leer de forma atómica

// Atomics.wait / Atomics.notify — sincronización entre threads
```

---

## CommonJS vs ES Modules

```js
// CommonJS (CJS) — el sistema original de Node.js
const fs      = require('fs')           // import sincrónico
const { join } = require('path')
module.exports = { miFuncion }          // export
exports.otraFuncion = otraFuncion       // shorthand

// ES Modules (ESM) — el estándar del navegador, soportado en Node.js 12+
import fs from 'fs'                     // import asincrónico (top-level)
import { join } from 'path'
export function miFuncion() { ... }     // named export
export default class MiClase { ... }    // default export
```

### Diferencias clave

| | CommonJS | ES Modules |
|---|---|---|
| **Carga** | Sincrónica | Asincrónica |
| **Resolución** | En tiempo de ejecución | En tiempo de análisis (estático) |
| **`this` en módulo** | `module.exports` | `undefined` |
| **`__dirname`** | Disponible | No — usar `import.meta.url` |
| **Tree shaking** | No | Sí — bundlers pueden eliminar código muerto |
| **Interop** | Puede `require()` un CJS desde ESM no | Puede importar CJS desde ESM |

```js
// En ESM, __dirname no existe — reemplazarlo con:
import { fileURLToPath } from 'url'
import { dirname, join }  from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname  = dirname(__filename)

// Top-level await — solo en ESM
const config = await fetch('/config.json').then(r => r.json())

// Imports dinámicos — disponibles en ambos sistemas
const modulo = await import('./modulo-pesado.js')  // carga bajo demanda
```

### Activar ESM en Node.js

```json
// package.json — activar ESM para todo el proyecto
{ "type": "module" }

// O usar extensión .mjs para archivos ESM individuales (sin cambiar package.json)
// Y .cjs para forzar CommonJS en un proyecto ESM
```

---

## Tabla de decisión: cuándo usar qué

| Necesidad | Herramienta |
|---|---|
| Aprovechar múltiples CPUs en un servidor HTTP | `cluster` o PM2 |
| Calcular hashes, comprimir, parsear grandes archivos JSON | `Worker Threads` |
| Procesar archivos grandes sin cargarlos en memoria | `Streams` |
| Compartir estado entre threads de forma eficiente | `SharedArrayBuffer + Atomics` |
| Protocolos binarios / parseo de red | `Buffer` |
| Proyecto nuevo en Node.js 18+ | ESM (`"type": "module"`) |
| Integración con ecosistema CJS legacy | CommonJS o interop |
