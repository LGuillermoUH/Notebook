---
title: "Caché en .NET"
description: "IMemoryCache, IDistributedCache con Redis, cache-aside pattern, cache stampede, invalidación y Output Cache en ASP.NET Core."
topic: ".NET Avanzado"
tags: ["cache", "redis", "memorycache", "distributed-cache", "output-cache", "dotnet", "performance"]
date: 2026-06-20
order: 10
---

## Por qué cachear

Una API bajo carga real repite las mismas lecturas constantemente. Sin caché:

```
100 usuarios consultan el catálogo de productos simultáneamente
→ 100 queries idénticas a la base de datos
→ 100 veces el mismo trabajo para devolver los mismos datos

Con caché:
→ 1 query a la BD
→ 99 lecturas de memoria (microsegundos vs milisegundos)
→ La BD respira
```

El caché no es una optimización prematura cuando la lectura es costosa (BD, API externa) y los datos cambian infrecuentemente respecto a la tasa de lectura.

## IMemoryCache — caché en proceso

El caché más simple: vive en la memoria del proceso, desaparece con el restart.

```csharp
// Registro
builder.Services.AddMemoryCache();

// Uso básico
public class CatalogoService(IMemoryCache cache, AppDbContext db)
{
    public async Task<List<ProductoDto>> ObtenerCategoriasAsync(CancellationToken ct)
    {
        const string clave = "catalogo:categorias";

        // Patrón GetOrCreate — atómico: si no está, ejecuta el factory
        return await cache.GetOrCreateAsync(clave, async entry =>
        {
            entry.AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(10);
            entry.SlidingExpiration = TimeSpan.FromMinutes(2);  // se renueva con cada acceso
            entry.Priority = CacheItemPriority.High;            // resiste más presión de memoria
            entry.Size = 1;                                     // para el límite de tamaño

            return await db.Categorias
                .AsNoTracking()
                .Select(c => new ProductoDto(c.Id, c.Nombre))
                .ToListAsync(ct);
        }) ?? [];
    }
}
```

### Límite de tamaño y eviction

```csharp
// Limitar el tamaño total del caché (evita que crezca indefinidamente)
builder.Services.AddMemoryCache(opts =>
{
    opts.SizeLimit = 1024;       // unidades arbitrarias — tú defines qué pesa cada entrada
    opts.CompactionPercentage = 0.25;  // cuando llena, elimina el 25% de entradas de baja prioridad
});

// Cada entrada declara su "peso"
entry.Size = productosEnLista.Count;  // una lista de 50 productos pesa 50 unidades
```

### Expiración absoluta vs deslizante

```
AbsoluteExpiration:        la entrada expira a las 10:30 sin importar cuánto se use
                           → bueno para datos que cambian en momentos conocidos

SlidingExpiration:         la entrada expira 5 minutos después del ÚLTIMO acceso
                           → bueno para datos de sesión o por-usuario
                           → riesgo: si hay tráfico constante nunca expira

Combinadas (recomendado):  SlidingExpiration + AbsoluteExpirationRelativeToNow
                           → se renueva con el uso, pero nunca más de X tiempo total
                           → previene datos muy viejos en caché de alta actividad
```

## IDistributedCache con Redis — caché distribuido

`IMemoryCache` no se comparte entre instancias. Con 3 instancias del API corriendo, cada una tiene su propia caché. `IDistributedCache` con Redis resuelve esto.

```csharp
// Registro
builder.Services.AddStackExchangeRedisCache(opts =>
{
    opts.Configuration = builder.Configuration.GetConnectionString("Redis");
    opts.InstanceName  = "miapi:";   // prefijo para todas las claves
});
```

### Wrapper tipado sobre IDistributedCache

`IDistributedCache` solo maneja `byte[]`. Es práctico construir un wrapper tipado:

```csharp
public interface ICacheService
{
    Task<T?> GetAsync<T>(string key, CancellationToken ct = default);
    Task SetAsync<T>(string key, T value, TimeSpan? expiry = null, CancellationToken ct = default);
    Task RemoveAsync(string key, CancellationToken ct = default);
    Task<T> GetOrCreateAsync<T>(string key, Func<Task<T>> factory, TimeSpan? expiry = null, CancellationToken ct = default);
}

public class RedisCacheService(IDistributedCache cache) : ICacheService
{
    private static readonly TimeSpan DefaultExpiry = TimeSpan.FromMinutes(5);

    public async Task<T?> GetAsync<T>(string key, CancellationToken ct = default)
    {
        var bytes = await cache.GetAsync(key, ct);
        return bytes is null ? default : JsonSerializer.Deserialize<T>(bytes);
    }

    public async Task SetAsync<T>(string key, T value, TimeSpan? expiry = null, CancellationToken ct = default)
    {
        var bytes = JsonSerializer.SerializeToUtf8Bytes(value);
        await cache.SetAsync(key, bytes, new DistributedCacheEntryOptions
        {
            AbsoluteExpirationRelativeToNow = expiry ?? DefaultExpiry
        }, ct);
    }

    public Task RemoveAsync(string key, CancellationToken ct = default)
        => cache.RemoveAsync(key, ct);

    public async Task<T> GetOrCreateAsync<T>(
        string key, Func<Task<T>> factory, TimeSpan? expiry = null, CancellationToken ct = default)
    {
        var cached = await GetAsync<T>(key, ct);
        if (cached is not null) return cached;

        var value = await factory();
        await SetAsync(key, value, expiry, ct);
        return value;
    }
}

// Registro
builder.Services.AddSingleton<ICacheService, RedisCacheService>();
```

### Claves de caché con estructura

```csharp
// ✅ Claves consistentes y predecibles
public static class CacheKeys
{
    public static string Producto(Guid id)       => $"producto:{id}";
    public static string ProductosPorCategoria(Guid catId) => $"categoria:{catId}:productos";
    public static string PerfilUsuario(Guid userId)        => $"usuario:{userId}:perfil";
    public static string ConfiguracionGlobal()             => "config:global";
}

// Uso
var producto = await cacheService.GetOrCreateAsync(
    CacheKeys.Producto(id),
    () => db.Productos.FindAsync(id).AsTask(),
    expiry: TimeSpan.FromMinutes(15));
```

## El problema del Cache Stampede (Thundering Herd)

Cuando una entrada expira y hay 1000 requests simultáneos para esa clave, todos detectan el miss y lanzan 1000 queries a la BD al mismo tiempo. En lugar de resolver el problema de carga, lo multiplicas en el momento de la expiración.

```
Entrada expira a las 10:30:00.000
                               ↓
10:30:00.001  Request #1    → miss → lanza query a BD
10:30:00.001  Request #2    → miss → lanza query a BD
10:30:00.001  Request #3    → miss → lanza query a BD
...
10:30:00.001  Request #1000 → miss → lanza query a BD

→ 1000 queries idénticas simultáneas a la BD
```

### Solución 1: SemaphoreSlim por clave

```csharp
public class AntiStampedeCacheService(IMemoryCache cache)
{
    // Un semáforo por clave — solo un request reconstruye, los demás esperan
    private readonly ConcurrentDictionary<string, SemaphoreSlim> _locks = new();

    public async Task<T> GetOrCreateAsync<T>(
        string key, Func<Task<T>> factory, TimeSpan expiry, CancellationToken ct = default)
    {
        // Intento rápido sin lock
        if (cache.TryGetValue(key, out T? cached))
            return cached!;

        var semaphore = _locks.GetOrAdd(key, _ => new SemaphoreSlim(1, 1));

        await semaphore.WaitAsync(ct);
        try
        {
            // Doble check dentro del lock — puede que otro request ya lo reconstruyó
            if (cache.TryGetValue(key, out cached))
                return cached!;

            var value = await factory();
            cache.Set(key, value, expiry);
            return value;
        }
        finally
        {
            semaphore.Release();
            _locks.TryRemove(key, out _);
        }
    }
}
```

### Solución 2: Background refresh (Stale-While-Revalidate)

```csharp
// La entrada "logicamente" expira a los 5 minutos
// pero físicamente vive 6 minutos para que los requests durante el minuto extra
// reciban el dato viejo mientras un proceso background lo renueva

public async Task<T> GetWithBackgroundRefreshAsync<T>(
    string key, Func<Task<T>> factory, CancellationToken ct = default)
{
    var cacheEntry = cache.Get<CacheEntry<T>>(key);

    if (cacheEntry is not null)
    {
        // Si el dato está "lógicamente expirado" pero aún en caché → refresh en background
        if (cacheEntry.ExpiresAt < DateTime.UtcNow)
            _ = Task.Run(() => RefrescarAsync(key, factory), CancellationToken.None);

        return cacheEntry.Value;  // devolver el valor viejo inmediatamente
    }

    // Caché vacío — hay que esperar
    var value = await factory();
    GuardarEnCache(key, value);
    return value;
}

private record CacheEntry<T>(T Value, DateTime ExpiresAt);
```

## Cache-Aside Pattern: el patrón correcto

La aplicación maneja el caché explícitamente. El flujo es siempre:

```
1. Buscar en caché
2. ¿Encontrado? → devolver
3. ¿No encontrado? → ir a la fuente, guardar en caché, devolver
```

```csharp
public class ProductoRepository(AppDbContext db, ICacheService cache)
{
    public async Task<Producto?> ObtenerAsync(Guid id, CancellationToken ct = default)
    {
        // 1. Buscar en caché
        var cacheKey = CacheKeys.Producto(id);
        var enCache = await cache.GetAsync<Producto>(cacheKey, ct);
        if (enCache is not null) return enCache;

        // 2. Ir a la BD
        var producto = await db.Productos
            .AsNoTracking()
            .FirstOrDefaultAsync(p => p.Id == id, ct);

        // 3. Guardar en caché (si existe)
        if (producto is not null)
            await cache.SetAsync(cacheKey, producto, TimeSpan.FromMinutes(10), ct);

        return producto;
    }

    // Invalidar el caché cuando el dato cambia
    public async Task ActualizarAsync(Producto producto, CancellationToken ct = default)
    {
        db.Productos.Update(producto);
        await db.SaveChangesAsync(ct);

        // Invalidar inmediatamente — el siguiente GET irá a la BD
        await cache.RemoveAsync(CacheKeys.Producto(producto.Id), ct);
        await cache.RemoveAsync(CacheKeys.ProductosPorCategoria(producto.CategoriaId), ct);
    }
}
```

## Output Cache en ASP.NET Core

Para endpoints de solo lectura, Output Cache guarda la respuesta HTTP completa — no necesitas escribir nada en el handler:

```csharp
// Registro
builder.Services.AddOutputCache(opts =>
{
    // Política por defecto
    opts.AddBasePolicy(policy => policy.Expire(TimeSpan.FromSeconds(30)));

    // Políticas nombradas
    opts.AddPolicy("catalogo", policy => policy
        .Expire(TimeSpan.FromMinutes(5))
        .SetVaryByQuery("categoria", "pagina")  // caché separada por parámetros de query
        .Tag("catalogo"));                      // para invalidar por tag

    opts.AddPolicy("usuario", policy => policy
        .Expire(TimeSpan.FromMinutes(1))
        .SetVaryByRouteValue("userId")          // caché separada por userId en la ruta
        .SetVaryByHeader("Authorization"));     // caché separada por token (usuario)
});

app.UseOutputCache();
```

```csharp
// En los endpoints
app.MapGet("/api/categorias", async (AppDbContext db) =>
{
    return await db.Categorias.AsNoTracking().ToListAsync();
})
.CacheOutput("catalogo");  // usa la política nombrada

app.MapGet("/api/usuarios/{userId}/perfil", async (Guid userId, AppDbContext db) =>
{
    return await db.Usuarios.FindAsync(userId);
})
.CacheOutput("usuario");

// Invalidar por tag (cuando los datos cambian)
app.MapPost("/api/categorias", async (
    NuevaCategoriaRequest req,
    AppDbContext db,
    IOutputCacheStore cacheStore,
    CancellationToken ct) =>
{
    var categoria = new Categoria { Nombre = req.Nombre };
    db.Categorias.Add(categoria);
    await db.SaveChangesAsync(ct);

    // Invalida todas las entradas con el tag "catalogo"
    await cacheStore.EvictByTagAsync("catalogo", ct);

    return Results.Created($"/api/categorias/{categoria.Id}", categoria);
});
```

## Estrategias de invalidación

El problema más difícil del caché: ¿cuándo invalido?

```
1. TTL (Time-To-Live)                     → más simple, eventualmente consistente
   Datos cambian → esperar hasta que expire

2. Invalidación explícita                 → consistente inmediatamente
   Al actualizar el dato → borrar la clave del caché

3. Invalidación por evento                → consistente, desacoplado
   Publicar evento "ProductoActualizado"
   El manejador del evento borra la clave del caché

4. Write-Through                          → siempre actualiza caché y BD juntos
   Más consistencia, más acoplamiento

5. Invalidación por tags/grupos           → invalida múltiples entradas a la vez
   Tag "categoria:5" → todas las entradas relacionadas con categoría 5
```

```csharp
// Invalidación por evento — desacoplada del handler de actualización
public class ProductoActualizadoHandler(ICacheService cache)
    : INotificationHandler<ProductoActualizadoEvent>
{
    public async Task Handle(ProductoActualizadoEvent ev, CancellationToken ct)
    {
        await Task.WhenAll(
            cache.RemoveAsync(CacheKeys.Producto(ev.ProductoId), ct),
            cache.RemoveAsync(CacheKeys.ProductosPorCategoria(ev.CategoriaId), ct));
    }
}
```

## Cuándo NO cachear

```
❌ Datos que cambian con cada request (precios en bolsa, inventario en tiempo real)
❌ Datos de un usuario específico con permisos complejos
   → el caché compartido puede entregar datos de usuario A a usuario B
❌ Resultados de queries que incluyen la hora actual como WHERE
❌ Operaciones de escritura — nunca cachees el resultado de un POST/PUT/DELETE
❌ Datos pequeños con queries rápidas — el overhead del caché puede ser mayor que la BD

✅ Catálogos y listas de referencia (categorías, países, configuración)
✅ Resultados de queries costosas que cambian infrecuentemente
✅ Respuestas de APIs externas (con TTL apropiado)
✅ Aggregates y resúmenes calculados (totales, estadísticas)
✅ Datos de solo lectura compartidos entre todos los usuarios
```

## Comparación de opciones

| | IMemoryCache | IDistributedCache (Redis) | Output Cache |
|---|---|---|---|
| Dónde vive | Memoria del proceso | Redis (externo) | Memoria o Redis |
| Compartido entre instancias | No | Sí | Configurable |
| Serialización | No necesaria | JSON/Protobuf | Automática |
| Invalidación | Manual o TTL | Manual o TTL | TTL o por tags |
| Qué guarda | Cualquier objeto .NET | bytes (serializado) | Respuesta HTTP completa |
| Cuándo usar | Una sola instancia, datos no críticos | Múltiples instancias, sesiones, datos importantes | Endpoints GET públicos |
