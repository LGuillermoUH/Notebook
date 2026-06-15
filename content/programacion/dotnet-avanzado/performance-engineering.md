---
title: "Performance Engineering"
description: "BenchmarkDotNet, cero allocations con Span y ArrayPool, SIMD, PGO y cómo medir antes de optimizar."
topic: ".NET Avanzado"
tags: ["performance", "benchmark", "span", "arraypool", "simd", "allocations", "pgo"]
date: 2026-06-12
order: 3
---

## Medir antes de optimizar

La optimización prematura es la raíz de todo mal. El flujo correcto es:

```
1. Medir (benchmark, profiler, métricas de producción)
2. Identificar el cuello de botella real
3. Optimizar solo ese cuello
4. Medir de nuevo para confirmar la mejora
5. Repetir
```

Nunca optimices basándote en intuición. El GC, el JIT y el CPU tienen comportamientos que sorprenden incluso a ingenieros veteranos.

## BenchmarkDotNet

BenchmarkDotNet es la herramienta estándar para medir rendimiento en .NET con rigor estadístico. Elimina el ruido del JIT warmup, colecciones del GC y variaciones del sistema.

```bash
dotnet add package BenchmarkDotNet
```

```csharp
using BenchmarkDotNet.Attributes;
using BenchmarkDotNet.Running;

// Ejecutar: dotnet run -c Release -- --filter '*'
BenchmarkRunner.Run<BenchmarkStringBuilder>();

[MemoryDiagnoser]       // muestra allocations por operación
[SimpleJob(launchCount: 1, warmupCount: 3, iterationCount: 10)]
public class BenchmarkStringBuilder
{
    private readonly string[] _partes = ["hola", " ", "mundo", " ", "desde", " ", ".NET"];

    [Benchmark(Baseline = true)]
    public string Concatenacion()
    {
        string resultado = "";
        foreach (var p in _partes)
            resultado += p;  // crea un string nuevo en cada iteración
        return resultado;
    }

    [Benchmark]
    public string ConStringBuilder()
    {
        var sb = new StringBuilder();
        foreach (var p in _partes)
            sb.Append(p);
        return sb.ToString();
    }

    [Benchmark]
    public string ConStringCreate()
    {
        // Cero allocations intermedias: calcula el tamaño y escribe directamente
        int total = _partes.Sum(p => p.Length);
        return string.Create(total, _partes, (span, partes) =>
        {
            int pos = 0;
            foreach (var p in partes)
            {
                p.AsSpan().CopyTo(span[pos..]);
                pos += p.Length;
            }
        });
    }
}
```

Resultado típico:

```
| Method            | Mean     | Alloc    |
|-------------------|----------|----------|
| Concatenacion     | 425 ns   | 336 B    |  ← baseline
| ConStringBuilder  | 180 ns   | 168 B    |  ← 2.4x más rápido
| ConStringCreate   |  95 ns   |  56 B    |  ← 4.5x más rápido, 6x menos memoria
```

## ArrayPool\<T\>: reutilizar buffers

Alojar arrays grandes frecuentemente presiona el GC. `ArrayPool<T>` mantiene un pool de arrays reutilizables:

```csharp
using System.Buffers;

// ❌ Aloja y descarta en cada llamada
async Task<int> LeerAsync(Stream stream)
{
    byte[] buffer = new byte[4096]; // cada llamada aloja en el heap
    return await stream.ReadAsync(buffer);
}

// ✅ Reutiliza del pool
async Task<int> LeerAsync(Stream stream)
{
    byte[] buffer = ArrayPool<byte>.Shared.Rent(4096); // alquila del pool
    try
    {
        return await stream.ReadAsync(buffer.AsMemory(0, 4096));
    }
    finally
    {
        ArrayPool<byte>.Shared.Return(buffer, clearArray: false);
    }
}

// Con MemoryPool<T> — más flexible, integrado con IMemoryOwner<T>
using IMemoryOwner<byte> owner = MemoryPool<byte>.Shared.Rent(4096);
Memory<byte> memory = owner.Memory;
int leidos = await stream.ReadAsync(memory);
// owner.Dispose() devuelve la memoria al pool
```

El pool de `ArrayPool<byte>.Shared` está optimizado por el CLR: tiene cubos por tamaño (16, 32, 64, 128…) y ceros contención con TLS (Thread-Local Storage).

## Span\<T\> y Memory\<T\>: cero copias

`Span<T>` es un "view" sobre memoria existente. No aloja nada.

```csharp
// Parsear sin alocar strings intermedios
ReadOnlySpan<char> csv = "Luis,García,30,Madrid".AsSpan();

int pos = 0;
while (csv.Length > 0)
{
    int coma = csv.IndexOf(',');
    ReadOnlySpan<char> campo = coma >= 0 ? csv[..coma] : csv;
    ProcesarCampo(campo); // recibe ReadOnlySpan, sin alocar string
    csv = coma >= 0 ? csv[(coma + 1)..] : ReadOnlySpan<char>.Empty;
    pos++;
}

// int.Parse acepta ReadOnlySpan<char> desde .NET Core 2.1
ReadOnlySpan<char> edadSpan = "30".AsSpan();
int edad = int.Parse(edadSpan); // cero allocations

// StackAlloc + Span para buffers temporales en el stack
Span<int> temporal = stackalloc int[64];
for (int i = 0; i < temporal.Length; i++)
    temporal[i] = i * i;
int suma = 0;
foreach (var v in temporal) suma += v;
// ninguna alocación en el heap
```

### SearchValues\<T\> — búsqueda vectorizada (NET 8)

```csharp
// Buscar múltiples caracteres con instrucciones SIMD
private static readonly SearchValues<char> _separadores =
    SearchValues.Create([',', ';', '\t', '\n', '\r']);

int pos = texto.AsSpan().IndexOfAny(_separadores);
```

## Evitar closures en hot paths

Las lambdas que capturan variables del scope crean objetos en el heap (el closure object):

```csharp
// ❌ Captura implícita — aloja closure cada vez
int limite = 100;
var filtrados = lista.Where(x => x > limite).ToList(); // closure con 'limite'

// ✅ Static lambda (C# 9) — el compilador verifica que no capture nada
var filtrados2 = lista.Where(static x => x > 0).ToList();

// Para capturar, pasa el estado como parámetro
int limite2 = 100;
var filtrados3 = lista
    .Where(x => x > limite2)  // necesitas capturar
    .ToList();

// En hot paths: usar List.FindAll + predicado cacheado
private static readonly Predicate<int> _esPositivo = static x => x > 0;
var positivos = lista.FindAll(_esPositivo); // sin closure allocation
```

## ObjectPool\<T\>

Para objetos costosos de crear y destruir (conexiones, builders, analizadores):

```csharp
using Microsoft.Extensions.ObjectPool;

// Registro en DI
builder.Services.AddSingleton<ObjectPoolProvider, DefaultObjectPoolProvider>();
builder.Services.AddSingleton(sp =>
{
    var provider = sp.GetRequiredService<ObjectPoolProvider>();
    return provider.Create(new StringBuilderPooledObjectPolicy());
});

// Uso
public class FormateadorServicio(ObjectPool<StringBuilder> pool)
{
    public string Formatear(IEnumerable<string> items)
    {
        var sb = pool.Get();
        try
        {
            foreach (var item in items)
                sb.AppendLine(item);
            return sb.ToString();
        }
        finally
        {
            pool.Return(sb); // devuelve al pool, no al GC
        }
    }
}
```

## SIMD con Vector\<T\>

SIMD (Single Instruction, Multiple Data) permite operar sobre múltiples valores en paralelo usando registros del CPU (SSE, AVX, NEON). .NET lo expone a través de `System.Numerics`:

```csharp
using System.Numerics;

// Sumar dos arrays de floats con SIMD
float[] SumarVectores(float[] a, float[] b)
{
    var resultado = new float[a.Length];
    int vectorSize = Vector<float>.Count; // 8 en AVX2 (256-bit)
    int i = 0;

    // Procesar en bloques del tamaño del vector
    for (; i <= a.Length - vectorSize; i += vectorSize)
    {
        var va = new Vector<float>(a, i);
        var vb = new Vector<float>(b, i);
        (va + vb).CopyTo(resultado, i);
    }

    // Procesar el resto escalarmente
    for (; i < a.Length; i++)
        resultado[i] = a[i] + b[i];

    return resultado;
}

// .NET 8+: Vector128, Vector256, Vector512 para control explícito del ancho
using System.Runtime.Intrinsics;
using System.Runtime.Intrinsics.X86;

if (Avx2.IsSupported)
{
    var v = Vector256.LoadUnsafe(ref MemoryMarshal.GetArrayDataReference(array));
    var resultado = Avx2.Add(v, otroVector);
}
```

Para procesamiento numérico intensivo (ML, DSP, criptografía, imágenes), SIMD puede dar speedups de 4x–16x.

## Source Generators para cero reflection

La reflection es cara en hot paths: accede a metadata en runtime y genera presión en el GC. Los Source Generators la reemplazan generando el código en compilación:

```csharp
// System.Text.Json source generation — serialización sin reflection
[JsonSerializable(typeof(Producto))]
[JsonSerializable(typeof(List<Producto>))]
public partial class AppJsonContext : JsonSerializerContext { }

// Uso — misma API, pero sin reflection en runtime
string json = JsonSerializer.Serialize(producto, AppJsonContext.Default.Producto);
Producto? obj = JsonSerializer.Deserialize(json, AppJsonContext.Default.Producto);
// Hasta 3x más rápido, compatible con Native AOT
```

## PGO: Profile-Guided Optimization

PGO es una feature del JIT introducida en .NET 6. El runtime recoge información sobre qué tipos concretos pasan por métodos virtuales o genéricos, y recompila esos métodos con código optimizado para esos tipos específicos.

```bash
# Dynamic PGO — habilitado por defecto desde .NET 8
# No necesitas hacer nada; el JIT lo activa automáticamente

# Para Ahead-of-Time PGO con apps publicadas:
# 1. Ejecutar con instrumentación
dotnet publish -p:PublishReadyToRun=true -p:PublishReadyToRunUseCrossgen2=true

# 2. Recolectar perfil
dotnet-pgo create-mibc --traces trace.nettrace --output profile.mibc

# 3. Publicar con perfil
dotnet publish -p:PublishReadyToRun=true -p:MibcProfilePath=profile.mibc
```

En aplicaciones de servidor, PGO dinámico reduce la latencia de las primeras peticiones (cold start) y optimiza el steady-state según el tráfico real.

## El trío fundamental de optimización

```
1. Medir con BenchmarkDotNet y dotnet-counters
   → ¿Dónde está el tiempo? ¿Cuánto se aloca?

2. Reducir allocations (Span, stackalloc, ArrayPool, ObjectPool)
   → Menos presión en el GC = menos pauses

3. Reducir trabajo (mejores algoritmos, SIMD, caching)
   → Menos CPU = más throughput
```

La mayoría de las optimizaciones reales en producción provienen del punto 1: descubrir que se aloca un `List<T>` de 50.000 elementos cada 10ms, o que un método se llama millones de veces cuando se pensaba que se llamaba cientos.
