---
title: "Threading y Channels"
description: "ThreadPool, Parallel, PLINQ, System.Threading.Channels para pipelines productor-consumidor, e Interlocked para sincronización sin locks."
topic: ".NET Avanzado"
tags: ["threading", "threadpool", "parallel", "channels", "concurrencia", "interlocked"]
date: 2026-06-12
order: 2
---

## El ThreadPool de .NET

El ThreadPool es el corazón de la concurrencia en .NET. En lugar de crear un thread por tarea (caro: ~1 MB de stack por thread), el pool reutiliza threads existentes.

```csharp
// Task.Run encola trabajo en el ThreadPool
await Task.Run(() =>
{
    // Este código corre en un thread del pool
    RealizarCalculoPesado();
});

// El ThreadPool ajusta el número de threads automáticamente
ThreadPool.GetMaxThreads(out int maxWorker, out int maxIO);
ThreadPool.GetMinThreads(out int minWorker, out int minIO);

// Para workloads intensivos en CPU puedes ajustar el mínimo
// para evitar que el pool tarde en escalar
ThreadPool.SetMinThreads(workerThreads: Environment.ProcessorCount * 2, completionPortThreads: 100);
```

### Thread dedicado para trabajo largo

El ThreadPool asume que sus tareas son cortas. Si unes una tarea larga, reduces la capacidad del pool para otras peticiones:

```csharp
// ❌ Trabajo largo en el ThreadPool
await Task.Run(async () =>
{
    while (true) // ← nunca termina
    {
        await ProcesarColaMensajesAsync();
        await Task.Delay(100);
    }
});

// ✅ Thread dedicado con LongRunning
var cts = new CancellationTokenSource();
var thread = new Thread(() =>
{
    while (!cts.Token.IsCancellationRequested)
    {
        ProcesarMensaje();
        Thread.Sleep(100);
    }
}) { IsBackground = true, Name = "MessageProcessor" };
thread.Start();

// O con Task.Factory.StartNew y LongRunning
await Task.Factory.StartNew(
    async () => await BucleInfinito(cts.Token),
    cts.Token,
    TaskCreationOptions.LongRunning,
    TaskScheduler.Default
);
```

## Parallel: paralelismo de datos

`Parallel` divide una colección entre los cores disponibles automáticamente.

```csharp
// Parallel.ForEach — paralelismo de datos
var resultados = new ConcurrentBag<ResultadoAnalisis>();

Parallel.ForEach(
    archivos,
    new ParallelOptions { MaxDegreeOfParallelism = Environment.ProcessorCount },
    archivo =>
    {
        var resultado = AnalizarArchivo(archivo);
        resultados.Add(resultado);
    }
);

// Parallel.ForEachAsync (.NET 6+) — soporta async
await Parallel.ForEachAsync(
    urls,
    new ParallelOptions
    {
        MaxDegreeOfParallelism = 8,
        CancellationToken = ct
    },
    async (url, token) =>
    {
        var contenido = await _client.GetStringAsync(url, token);
        await GuardarAsync(contenido, token);
    }
);

// Parallel.For con estado local (evita contención en ConcurrentBag)
long totalCaracteres = 0;
Parallel.For(
    0, textos.Length,
    () => 0L,                                    // semilla local
    (i, state, localTotal) =>
    {
        return localTotal + textos[i].Length;    // acumula localmente
    },
    localTotal => Interlocked.Add(ref totalCaracteres, localTotal) // merge final
);
```

## PLINQ: LINQ paralelo

```csharp
// AsParallel() — paraleliza la query sobre los datos
var resultados = datos
    .AsParallel()
    .WithDegreeOfParallelism(4)
    .WithCancellation(ct)
    .Where(x => EsFiltroComplejo(x))
    .Select(x => TransformarCostoso(x))
    .ToList();

// AsOrdered — mantiene el orden original (más costoso)
var ordenados = datos
    .AsParallel()
    .AsOrdered()
    .Select(Procesar)
    .ToList();

// ForAll — consume en paralelo sin materializar (streaming)
datos
    .AsParallel()
    .Where(x => x.Activo)
    .ForAll(x => Cache.Actualizar(x));
```

PLINQ es útil cuando el trabajo por elemento es costoso en CPU (parseo, criptografía, compresión). Para I/O, `async/await` + `Task.WhenAll` es más apropiado.

## Interlocked: sincronización sin locks

Para operaciones atómicas simples sobre tipos primitivos, `Interlocked` es mucho más eficiente que `lock`:

```csharp
public class Contador
{
    private long _valor;

    // Incremento atómico — no necesita lock
    public long Incrementar() => Interlocked.Increment(ref _valor);
    public long Decrementar() => Interlocked.Decrement(ref _valor);
    public long Valor        => Interlocked.Read(ref _valor);

    // Add atómico
    public long Sumar(long cantidad) => Interlocked.Add(ref _valor, cantidad);

    // Compare-and-swap (CAS) — la primitiva base de lock-free
    public bool IntentarActualizar(long esperado, long nuevo)
        => Interlocked.CompareExchange(ref _valor, nuevo, esperado) == esperado;
}

// Patrón CAS para actualizar sin lock
public class CacheAtomico<T> where T : class
{
    private volatile T? _valor;

    public T ObtenerOCrear(Func<T> factory)
    {
        var actual = _valor;
        if (actual is not null) return actual;

        var nuevo = factory();
        // Si otro thread ya asignó, descarta el nuestro
        return Interlocked.CompareExchange(ref _valor, nuevo, null) ?? nuevo;
    }
}
```

### volatile y barreras de memoria

```csharp
// volatile garantiza que la lectura/escritura no sea reordenada por el compilador ni el CPU
private volatile bool _ejecutando = true;

// En el thread principal
_ejecutando = false; // visible inmediatamente en otros threads

// En el thread de trabajo
while (_ejecutando) { /* procesar */ }

// Thread.MemoryBarrier() — barrera explícita cuando volatile no basta
Volatile.Read(ref _campo);
Volatile.Write(ref _campo, valor);
```

## ReaderWriterLockSlim

Cuando tienes muchos lectores y pocos escritores, un lock exclusivo es un desperdicio. `ReaderWriterLockSlim` permite lecturas concurrentes:

```csharp
public class ConfiguracionConcurrente
{
    private readonly ReaderWriterLockSlim _rwl = new();
    private Dictionary<string, string> _config = [];

    public string? Leer(string key)
    {
        _rwl.EnterReadLock();
        try { return _config.GetValueOrDefault(key); }
        finally { _rwl.ExitReadLock(); }
    }

    public void Escribir(string key, string valor)
    {
        _rwl.EnterWriteLock();
        try { _config[key] = valor; }
        finally { _rwl.ExitWriteLock(); }
    }

    public string ObtenerOCrear(string key, Func<string> factory)
    {
        // Primero intenta con lock de lectura
        _rwl.EnterUpgradeableReadLock();
        try
        {
            if (_config.TryGetValue(key, out var cached)) return cached;

            // Escalar a write lock
            _rwl.EnterWriteLock();
            try
            {
                // Double-check pattern
                if (_config.TryGetValue(key, out cached)) return cached;
                var nuevo = factory();
                _config[key] = nuevo;
                return nuevo;
            }
            finally { _rwl.ExitWriteLock(); }
        }
        finally { _rwl.ExitUpgradeableReadLock(); }
    }
}
```

## System.Threading.Channels

`Channel<T>` es la primitiva de alto nivel para pipelines productor-consumidor. Es async-first, thread-safe y mucho más eficiente que `BlockingCollection<T>`.

```csharp
using System.Threading.Channels;

// Canal acotado (bounded) — backpressure natural
var canal = Channel.CreateBounded<string>(new BoundedChannelOptions(capacity: 100)
{
    FullMode = BoundedChannelFullMode.Wait,  // el escritor espera si está lleno
    SingleReader = false,
    SingleWriter = false
});

// Canal no acotado — para cuando el productor siempre puede ser más rápido
var canalInfinito = Channel.CreateUnbounded<Evento>();
```

### Pipeline productor → consumidor

```csharp
public class PipelineImportacion
{
    private readonly Channel<string> _lineas;
    private readonly Channel<Registro> _registros;
    private readonly Channel<Registro> _validados;

    public PipelineImportacion()
    {
        var opts = new BoundedChannelOptions(1000) { FullMode = BoundedChannelFullMode.Wait };
        _lineas    = Channel.CreateBounded<string>(opts);
        _registros = Channel.CreateBounded<Registro>(opts);
        _validados = Channel.CreateBounded<Registro>(opts);
    }

    // Etapa 1: Leer el archivo línea a línea
    private async Task LeerArchivoAsync(string ruta, CancellationToken ct)
    {
        try
        {
            await foreach (var linea in File.ReadLinesAsync(ruta, ct))
                await _lineas.Writer.WriteAsync(linea, ct);
        }
        finally
        {
            _lineas.Writer.Complete(); // señala que no hay más datos
        }
    }

    // Etapa 2: Parsear líneas a objetos
    private async Task ParsearAsync(CancellationToken ct)
    {
        try
        {
            await foreach (var linea in _lineas.Reader.ReadAllAsync(ct))
            {
                var registro = Parsear(linea);
                await _registros.Writer.WriteAsync(registro, ct);
            }
        }
        finally { _registros.Writer.Complete(); }
    }

    // Etapa 3: Validar (múltiples consumidores en paralelo)
    private async Task ValidarAsync(CancellationToken ct)
    {
        try
        {
            await foreach (var reg in _registros.Reader.ReadAllAsync(ct))
            {
                if (reg.EsValido())
                    await _validados.Writer.WriteAsync(reg, ct);
            }
        }
        finally { _validados.Writer.Complete(); }
    }

    // Etapa 4: Persistir en lotes
    private async Task PersistirAsync(AppDbContext db, CancellationToken ct)
    {
        var lote = new List<Registro>(500);
        await foreach (var reg in _validados.Reader.ReadAllAsync(ct))
        {
            lote.Add(reg);
            if (lote.Count >= 500)
            {
                db.Registros.AddRange(lote);
                await db.SaveChangesAsync(ct);
                lote.Clear();
            }
        }
        if (lote.Count > 0)
        {
            db.Registros.AddRange(lote);
            await db.SaveChangesAsync(ct);
        }
    }

    public async Task EjecutarAsync(string ruta, AppDbContext db, CancellationToken ct)
    {
        // Las etapas corren en paralelo — cada una a su propio ritmo
        await Task.WhenAll(
            LeerArchivoAsync(ruta, ct),
            ParsearAsync(ct),
            ValidarAsync(ct),
            PersistirAsync(db, ct)
        );
    }
}
```

Este patrón es el equivalente en .NET de las goroutines + channels de Go, pero con backpressure, cancellation y async integrados.

### Múltiples consumidores (fan-out)

```csharp
var canal = Channel.CreateUnbounded<Trabajo>();

// Lanzar N consumidores en paralelo sobre el mismo canal
var consumidores = Enumerable
    .Range(0, Environment.ProcessorCount)
    .Select(_ => ConsumorAsync(canal.Reader, ct));

await Task.WhenAll(consumidores);

async Task ConsumorAsync(ChannelReader<Trabajo> reader, CancellationToken ct)
{
    await foreach (var trabajo in reader.ReadAllAsync(ct))
        await ProcesarAsync(trabajo);
}
```

## Lazy\<T\> e inicialización thread-safe

```csharp
// Inicialización perezosa y thread-safe
private static readonly Lazy<ConfiguracionGlobal> _config =
    new(valueFactory: () => new ConfiguracionGlobal(), isThreadSafe: true);

public static ConfiguracionGlobal Config => _config.Value;

// LazyInitializer para campos (sin alocar el wrapper Lazy<T>)
private ExpensiveService? _servicio;

public ExpensiveService Servicio =>
    LazyInitializer.EnsureInitialized(ref _servicio, () => new ExpensiveService());
```

## ThreadLocal\<T\>: estado por thread

```csharp
// Cada thread tiene su propia instancia — sin sincronización
private static readonly ThreadLocal<StringBuilder> _sb =
    new(() => new StringBuilder());

public static string FormatearDatos(IEnumerable<string> datos)
{
    var sb = _sb.Value!;
    sb.Clear(); // reutiliza el mismo StringBuilder por thread

    foreach (var d in datos)
        sb.AppendLine(d);

    return sb.ToString();
}
```

Útil para buffers temporales, generadores de números aleatorios por thread, y contextos de serialización.
