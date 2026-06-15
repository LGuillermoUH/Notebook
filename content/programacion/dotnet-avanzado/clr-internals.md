---
title: "CLR Internals"
description: "Cómo el CLR representa objetos en memoria, el GC generacional en profundidad, finalización, pinning y WeakReference."
topic: ".NET Avanzado"
tags: ["clr", "gc", "memoria", "finalizacion", "weak-reference", "internals"]
date: 2026-06-12
order: 1
---

## Layout de un objeto en memoria

Cuando el CLR aloja un objeto en el heap, no solo guarda los campos que declaraste. Cada objeto tiene una cabecera fija:

```
Objeto en memoria (heap):
┌─────────────────────────────┐  ← dirección base
│  Object Header (8 bytes)    │  sync block index + hashcode + GC bits
├─────────────────────────────┤
│  Method Table Ptr (8 bytes) │  puntero a la vtable del tipo
├─────────────────────────────┤
│  Campo 1                    │
│  Campo 2                    │
│  ...                        │
└─────────────────────────────┘
```

El **Object Header** contiene el sync block index (usado por `lock`, `Monitor`) y bits para el GC. El **Method Table Pointer** es el mecanismo de dispatch virtual: apunta a la estructura del tipo que contiene punteros a los métodos virtuales.

```csharp
// Puedes inspeccionar esto con ClrMD o WinDbg:
// !DumpObj <dirección>  en WinDbg con SOS

// El tamaño mínimo de cualquier objeto es 16 bytes en x64
// 8 (header) + 8 (method table ptr), aunque no tenga campos
object obj = new object();
Console.WriteLine(GC.GetTotalMemory(false));

// Medir tamaño real de un objeto
long antes  = GC.GetTotalMemory(true);
var arr     = new int[1000];
long despues = GC.GetTotalMemory(true);
Console.WriteLine($"Array int[1000]: {despues - antes} bytes");
// ~4024 bytes: 4000 de datos + 24 de overhead (header + method table + length)
```

## El Garbage Collector en profundidad

### Generaciones y segmentos

El heap manejado se divide en regiones (llamadas segmentos en .NET anterior, regions en .NET 6+):

```
Gen 0  ← objetos nuevos, se recolecta con frecuencia (~cientos de ms)
Gen 1  ← supervivientes de Gen 0, buffer
Gen 2  ← objetos de larga vida, se recolecta raramente (puede tardar segundos)
LOH    ← Large Object Heap: objetos > 85 KB (arrays grandes, strings largos)
POH    ← Pinned Object Heap (.NET 5+): objetos fijados sin fragmentar Gen 2
```

La clave del diseño generacional: **la mayoría de los objetos mueren jóvenes**. Gen 0 se recolecta en microsegundos porque es pequeña. Gen 2 cuesta más porque hay que barrer todo el heap.

### Cómo funciona una recolección

```
1. Triggering: el allocator no encuentra espacio en el segmento activo
2. Suspension: los threads manejados se detienen (STW - Stop The World)
   → En concurrent GC (.NET 5+), la pausa es mínima
3. Mark: el GC recorre el grafo de objetos desde las raíces (stack locals,
   statics, GC handles) marcando los vivos
4. Relocate: actualiza punteros a objetos que se moverán
5. Compact: mueve objetos vivos para eliminar fragmentación
   → LOH NO se compacta por defecto (objetos grandes, caro de mover)
6. Resume: los threads continúan
```

### Modos del GC

```csharp
// Workstation GC (por defecto en apps de escritorio)
// - Un thread GC, concurrent, pensado para latencia baja

// Server GC (por defecto en ASP.NET Core)
// - Un thread GC por CPU, más throughput, más memoria
// runtimeconfig.json:
{
  "configProperties": {
    "System.GC.Server": true,
    "System.GC.Concurrent": true,
    "System.GC.HeapHardLimit": 2147483648,   // 2 GB máximo
    "System.GC.HighMemoryPercent": 90         // presión alta a partir del 90%
  }
}
```

### Presión de memoria y colecciones explícitas

```csharp
// Nunca hagas esto en producción salvo casos muy específicos
GC.Collect(2, GCCollectionMode.Forced, blocking: true);

// Sí tiene sentido: después de cargar datos masivos que ya no necesitas
var datos = CargarDatosMasivosDesdeDisco();
ProcesarDatos(datos);
datos = null;  // rompe la referencia
GC.Collect();  // el GC los recolectará pronto
GC.WaitForPendingFinalizers();

// Notificar al GC que estás usando memoria no manejada (P/Invoke a C++)
GC.AddMemoryPressure(tamañoNoManejado);   // al crear
GC.RemoveMemoryPressure(tamañoNoManejado); // al liberar
```

### GC.AllocateArray y POH

En .NET 5+ puedes alojar arrays directamente en el **Pinned Object Heap**, que no fragmenta Gen 2:

```csharp
// Alojar un array que el GC nunca moverá (para P/Invoke, unsafe code)
byte[] bufferFijo = GC.AllocateArray<byte>(4096, pinned: true);
// Equivalente a pinned pero sin el overhead de GCHandle
```

## IDisposable y el patrón Dispose

Cuando un tipo envuelve recursos no manejados (handles de OS, conexiones de red, file descriptors), debe liberar esos recursos determinísticamente con `IDisposable`.

```csharp
public class ConexionArchivo : IDisposable
{
    private FileStream? _stream;
    private bool _disposed;

    public ConexionArchivo(string ruta)
        => _stream = new FileStream(ruta, FileMode.Open);

    public void Leer(Span<byte> buffer) => _stream?.Read(buffer);

    // El método Dispose público
    public void Dispose()
    {
        Dispose(disposing: true);
        GC.SuppressFinalize(this);  // evita que el finalizador corra innecesariamente
    }

    // Patrón Dispose completo (solo necesario si tienes recursos no manejados directos)
    protected virtual void Dispose(bool disposing)
    {
        if (_disposed) return;

        if (disposing)
        {
            // Liberar recursos MANEJADOS (otros IDisposable)
            _stream?.Dispose();
            _stream = null;
        }
        // Liberar recursos NO MANEJADOS (IntPtr, handles) aquí si los hubiera

        _disposed = true;
    }

    // Finalizador — último recurso si alguien olvidó llamar Dispose
    ~ConexionArchivo() => Dispose(disposing: false);
}

// Siempre usar con using
using var conexion = new ConexionArchivo("datos.bin");
conexion.Leer(buffer);
// Dispose se llama automáticamente al salir del scope
```

### ¿Cuándo poner finalizador?

**Casi nunca**. Solo cuando tu clase envuelve directamente un handle del OS (un `IntPtr` obtenido de P/Invoke). Para el 99% de los casos, implementa solo `IDisposable` sin finalizador y compone otros `IDisposable`.

Los finalizadores tienen costos:
1. El objeto pasa al queue de finalización en lugar de morir en Gen 0.
2. Sobrevive al menos una colección extra (promovido a Gen 1 o Gen 2).
3. Un thread dedicado ejecuta los finalizadores de forma asíncrona.

```csharp
// La forma correcta: usa SafeHandle en lugar de finalizador propio
public class MiHandle : SafeHandle
{
    public MiHandle() : base(IntPtr.Zero, ownsHandle: true) { }

    public override bool IsInvalid => handle == IntPtr.Zero;

    protected override bool ReleaseHandle()
    {
        return NativeLib.CloseHandle(handle);
    }
}
```

`SafeHandle` implementa el finalizador correctamente y es resistente a thread abort.

## WeakReference\<T\>: cachés que el GC puede limpiar

`WeakReference<T>` permite mantener una referencia a un objeto **sin evitar que el GC lo recolecte**. Perfecto para cachés en memoria:

```csharp
public class CacheDebil<TKey, TValue> where TValue : class
{
    private readonly Dictionary<TKey, WeakReference<TValue>> _cache = [];
    private readonly object _lock = new();

    public TValue ObtenerOAgregar(TKey key, Func<TKey, TValue> factory)
    {
        lock (_lock)
        {
            if (_cache.TryGetValue(key, out var weak) &&
                weak.TryGetTarget(out var cached))
            {
                return cached; // el objeto sigue vivo
            }

            var nuevo = factory(key);
            _cache[key] = new WeakReference<TValue>(nuevo);
            return nuevo;
        }
    }

    // Limpiar entradas muertas periódicamente
    public void Purgar()
    {
        lock (_lock)
        {
            var muertas = _cache
                .Where(kv => !kv.Value.TryGetTarget(out _))
                .Select(kv => kv.Key)
                .ToList();
            foreach (var key in muertas)
                _cache.Remove(key);
        }
    }
}
```

Cuando la memoria escasea, el GC puede recolectar los objetos referenciados débilmente aunque el cache los tenga. Al siguiente acceso, `TryGetTarget` devuelve `false` y se regenera el valor.

## GCHandle: anclar objetos para P/Invoke

Cuando pasas un objeto manejado a código nativo, el GC podría moverlo durante la operación. `GCHandle` ancla el objeto en su posición actual:

```csharp
byte[] buffer = new byte[1024];

// Anclar el buffer para que P/Invoke pueda usarlo de forma segura
GCHandle handle = GCHandle.Alloc(buffer, GCHandleType.Pinned);
try
{
    IntPtr ptr = handle.AddrOfPinnedObject();
    NativeLib.ProcesarBuffer(ptr, buffer.Length);
}
finally
{
    handle.Free(); // ← SIEMPRE liberar en finally
}

// Alternativa más limpia con fixed (solo en unsafe context)
unsafe
{
    fixed (byte* ptr = buffer)
    {
        NativeLib.ProcesarBuffer((IntPtr)ptr, buffer.Length);
    } // el pin se libera automáticamente
}
```

Mantener objetos anclados mucho tiempo fragmenta el heap. Con el **POH** de .NET 5+ esto ya no es un problema para buffers de larga vida.

## Diagnosticar el GC en producción

```csharp
// Suscribirse a eventos del GC
GC.RegisterForFullGCNotification(maxGenerationThreshold: 10, largeObjectHeapThreshold: 10);

// En .NET EventSource (se integra con dotnet-trace, Application Insights)
// dotnet-counters monitor --counters System.Runtime
// Métricas clave:
// - gc-heap-size: tamaño total del heap
// - gen-0-gc-count, gen-1-gc-count, gen-2-gc-count: frecuencia
// - time-in-gc: % de tiempo en GC (si > 10%, hay problema)
// - alloc-rate: tasa de alocación (MB/s)
```

```bash
# Capturar GC events con dotnet-trace
dotnet trace collect --process-id <PID> --profile gc-verbose

# Analizar con PerfView o speedscope
```

La métrica más importante es **time-in-gc** (porcentaje del tiempo total que el proceso pasa en recolecciones). Si supera el 10%, estás alocando demasiado.
