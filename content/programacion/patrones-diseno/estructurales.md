---
title: "Patrones Estructurales"
description: "Adapter, Decorator, Facade, Proxy, Composite y Flyweight: cómo componer objetos en estructuras más grandes."
topic: "GoF"
tags: ["patrones", "adapter", "decorator", "facade", "proxy", "composite", "estructurales"]
date: 2026-06-12
order: 2
---

## Adapter

**Problema**: tienes una interfaz que espera tu sistema y una clase (librería de terceros, legacy code) con una interfaz incompatible. No puedes modificar ninguna de las dos.

**Solución**: crea un Adapter que envuelve la clase incompatible y traduce su interfaz a la que espera tu sistema.

```csharp
// Lo que tu sistema espera
public interface IAlmacenamientoArchivos
{
    Task<byte[]> LeerAsync(string ruta);
    Task GuardarAsync(string ruta, byte[] datos);
    Task EliminarAsync(string ruta);
}

// Librería de terceros con API incompatible (no puedes modificarla)
public class LegacyFileStorage
{
    public byte[] Read(string path)          => File.ReadAllBytes(path);
    public void   Write(string path, byte[] d) => File.WriteAllBytes(path, d);
    public void   Delete(string path)          => File.Delete(path);
}

// El Adapter — traduce entre las dos interfaces
public class LegacyFileStorageAdapter(LegacyFileStorage legacy) : IAlmacenamientoArchivos
{
    public Task<byte[]> LeerAsync(string ruta)
        => Task.FromResult(legacy.Read(ruta));

    public Task GuardarAsync(string ruta, byte[] datos)
    {
        legacy.Write(ruta, datos);
        return Task.CompletedTask;
    }

    public Task EliminarAsync(string ruta)
    {
        legacy.Delete(ruta);
        return Task.CompletedTask;
    }
}

// Tu sistema no sabe que usa la librería legacy
IAlmacenamientoArchivos almacenamiento = new LegacyFileStorageAdapter(new LegacyFileStorage());
var datos = await almacenamiento.LeerAsync("datos.bin");
```

**En .NET**: `StreamReader` adapta `Stream` a lectura de texto; `DbDataAdapter` adapta entre `DataSet` y bases de datos; los wrappers de librerías son casi siempre Adapters.

---

## Decorator

**Problema**: quieres añadir comportamiento a un objeto de forma dinámica, sin modificar su clase ni crear una explosión de subclases.

**Solución**: crea un Decorator que implementa la misma interfaz que el objeto original y lo envuelve, añadiendo comportamiento antes/después de delegar.

```csharp
public interface IRepositorioProducto
{
    Task<Producto?> ObtenerAsync(int id);
    Task<List<Producto>> ListarAsync();
}

// Implementación base
public class RepositorioProductoDB(AppDbContext db) : IRepositorioProducto
{
    public async Task<Producto?> ObtenerAsync(int id)
        => await db.Productos.FindAsync(id);

    public async Task<List<Producto>> ListarAsync()
        => await db.Productos.AsNoTracking().ToListAsync();
}

// Decorator de caché — añade caching sin tocar la implementación original
public class RepositorioProductoCached(
    IRepositorioProducto inner,
    IMemoryCache cache) : IRepositorioProducto
{
    public async Task<Producto?> ObtenerAsync(int id)
    {
        var key = $"producto:{id}";
        if (cache.TryGetValue(key, out Producto? cached)) return cached;

        var producto = await inner.ObtenerAsync(id);
        if (producto is not null)
            cache.Set(key, producto, TimeSpan.FromMinutes(10));
        return producto;
    }

    public async Task<List<Producto>> ListarAsync()
    {
        return await cache.GetOrCreateAsync("productos:todos", async entry =>
        {
            entry.AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(5);
            return await inner.ListarAsync();
        }) ?? [];
    }
}

// Decorator de logging — añade logging sin tocar caching ni DB
public class RepositorioProductoLogged(
    IRepositorioProducto inner,
    ILogger<RepositorioProductoLogged> logger) : IRepositorioProducto
{
    public async Task<Producto?> ObtenerAsync(int id)
    {
        logger.LogDebug("Obteniendo producto {Id}", id);
        var sw = Stopwatch.StartNew();
        var resultado = await inner.ObtenerAsync(id);
        logger.LogDebug("Producto {Id} obtenido en {Ms}ms", id, sw.ElapsedMilliseconds);
        return resultado;
    }

    public async Task<List<Producto>> ListarAsync()
    {
        logger.LogDebug("Listando productos");
        var resultado = await inner.ListarAsync();
        logger.LogDebug("Listados {Count} productos", resultado.Count);
        return resultado;
    }
}

// Composición de decorators en DI (con Scrutor)
builder.Services.AddScoped<IRepositorioProducto, RepositorioProductoDB>();
builder.Services.Decorate<IRepositorioProducto, RepositorioProductoCached>();
builder.Services.Decorate<IRepositorioProducto, RepositorioProductoLogged>();
// Llamada final: Logged → Cached → DB
```

**La potencia del Decorator**: puedes añadir retry, circuit breaker, métricas, compresión, cifrado... a cualquier servicio sin tocar su implementación. Es el patrón detrás de los middleware pipelines.

---

## Facade

**Problema**: un subsistema complejo expone muchas clases y métodos. El código cliente tiene que coordinar varios objetos para hacer una tarea común, creando acoplamiento y repetición.

**Solución**: crea una Facade — una clase con una interfaz simple que orquesta el subsistema complejo. El cliente habla con la Facade, no con los componentes internos.

```csharp
// Subsistema complejo (no deberías cambiar estas clases)
public class AnalizadorAudio    { public byte[] Analizar(Stream s)      => []; }
public class CompresorVideo     { public byte[] Comprimir(Stream s, int q) => []; }
public class MarcadorDeAgua     { public byte[] Marcar(byte[] v, string l)  => []; }
public class SubidorCloudinary  { public string Subir(byte[] d, string n)   => "url"; }
public class NotificadorProceso { public void Notificar(string u, string m) { } }
public class RegistroAuditoria  { public void Registrar(string u, string a) { } }

// La Facade — interfaz simple para una operación compleja
public class ServicioProcesadoVideo(
    AnalizadorAudio audio,
    CompresorVideo compresor,
    MarcadorDeAgua marcador,
    SubidorCloudinary subidor,
    NotificadorProceso notificador,
    RegistroAuditoria auditoria)
{
    // Una sola llamada que orquesta todo el subsistema
    public async Task<string> ProcesarYPublicar(Stream videoOriginal, string usuario, string etiqueta)
    {
        auditoria.Registrar(usuario, "inicio-procesado");

        var audioProcesado = audio.Analizar(videoOriginal);
        var videoComprimido = compresor.Comprimir(videoOriginal, calidad: 80);
        var videoMarcado    = marcador.Marcar(videoComprimido, etiqueta);
        var url             = subidor.Subir(videoMarcado, $"{usuario}-{DateTime.UtcNow:yyyyMMdd}");

        notificador.Notificar(usuario, $"Tu video está listo: {url}");
        auditoria.Registrar(usuario, $"video-publicado:{url}");

        return url;
    }
}

// El controller solo conoce la Facade
public class VideoController(ServicioProcesadoVideo servicio) : ControllerBase
{
    [HttpPost]
    public async Task<IActionResult> Subir(IFormFile video)
    {
        var url = await servicio.ProcesarYPublicar(video.OpenReadStream(), User.Identity!.Name!, "marca");
        return Ok(new { url });
    }
}
```

**Facade vs Adapter**: Adapter hace que una interfaz incompatible se parezca a otra. Facade simplifica un subsistema complejo detrás de una interfaz nueva y simple.

**En .NET**: `File` (facade sobre `FileStream` + `FileInfo`), `Path`, los servicios de aplicación en Clean Architecture son Facades sobre el dominio.

---

## Proxy

**Problema**: quieres controlar el acceso a un objeto — para añadir lazy loading, control de acceso, logging, caché, o protección de recursos remotos — sin que el cliente lo sepa.

**Solución**: crea un Proxy que implementa la misma interfaz que el objeto real y controla cuándo y cómo se accede a él.

```csharp
public interface IServicioIA
{
    Task<string> GenerarTexto(string prompt);
}

public class OpenAIServicio : IServicioIA
{
    public async Task<string> GenerarTexto(string prompt)
    {
        // Llamada real a la API (costosa, de pago)
        await Task.Delay(1000); // simula latencia
        return $"Respuesta generada para: {prompt}";
    }
}

// Proxy con caché + rate limiting + logging
public class ProxyServicioIA(
    IServicioIA real,
    IMemoryCache cache,
    ILogger<ProxyServicioIA> logger) : IServicioIA
{
    private static int _llamadasUltimoMinuto = 0;
    private static DateTime _ventana = DateTime.UtcNow;
    private const int MaxLlamadasPorMinuto = 60;

    public async Task<string> GenerarTexto(string prompt)
    {
        // 1. Rate limiting
        if ((DateTime.UtcNow - _ventana).TotalMinutes >= 1)
        {
            _llamadasUltimoMinuto = 0;
            _ventana = DateTime.UtcNow;
        }
        if (++_llamadasUltimoMinuto > MaxLlamadasPorMinuto)
            throw new InvalidOperationException("Límite de llamadas a IA superado");

        // 2. Caché por prompt (evita llamadas idénticas)
        var cacheKey = $"ia:{prompt.GetHashCode()}";
        if (cache.TryGetValue(cacheKey, out string? cached))
        {
            logger.LogDebug("IA cache hit para prompt hash {Hash}", cacheKey);
            return cached!;
        }

        // 3. Llamada real con logging
        logger.LogInformation("Llamando a OpenAI ({Llamadas}/min)", _llamadasUltimoMinuto);
        var resultado = await real.GenerarTexto(prompt);
        cache.Set(cacheKey, resultado, TimeSpan.FromHours(1));
        return resultado;
    }
}
```

Tipos de Proxy:
- **Virtual Proxy**: lazy initialization (EF Core navigation properties)
- **Protection Proxy**: control de acceso
- **Remote Proxy**: representa un objeto en otro proceso/red (gRPC stubs)
- **Caching Proxy**: añade caché
- **Logging Proxy**: añade logging (= Decorator con acceso controlado)

**Proxy vs Decorator**: Proxy controla el acceso al objeto real; Decorator añade comportamiento. La diferencia es intencional, no estructural.

---

## Composite

**Problema**: tienes objetos que forman jerarquías árbol (carpetas contienen archivos y otras carpetas; un menú contiene ítems y submenús). El cliente debe tratar un nodo hoja y un nodo compuesto de la misma forma.

**Solución**: define una interfaz común para hojas y compuestos. Los compuestos delegan las operaciones a sus hijos.

```csharp
// Componente — interfaz común para hojas y compuestos
public abstract class ComponenteUI
{
    public string Nombre { get; }
    protected ComponenteUI(string nombre) => Nombre = nombre;

    public abstract void Renderizar(int indentacion = 0);
    public abstract decimal CalcularAncho();

    public virtual void Agregar(ComponenteUI c)    => throw new NotSupportedException();
    public virtual void Eliminar(ComponenteUI c)   => throw new NotSupportedException();
}

// Hoja — no tiene hijos
public class Boton(string nombre, decimal ancho) : ComponenteUI(nombre)
{
    public override void Renderizar(int i = 0)
        => Console.WriteLine($"{new string(' ', i * 2)}[Botón: {Nombre}]");
    public override decimal CalcularAncho() => ancho;
}

public class CampoTexto(string nombre, decimal ancho) : ComponenteUI(nombre)
{
    public override void Renderizar(int i = 0)
        => Console.WriteLine($"{new string(' ', i * 2)}[Campo: {Nombre}]");
    public override decimal CalcularAncho() => ancho;
}

// Compuesto — tiene hijos y delega
public class Panel(string nombre) : ComponenteUI(nombre)
{
    private readonly List<ComponenteUI> _hijos = [];

    public override void Agregar(ComponenteUI c)  => _hijos.Add(c);
    public override void Eliminar(ComponenteUI c)  => _hijos.Remove(c);

    public override void Renderizar(int i = 0)
    {
        Console.WriteLine($"{new string(' ', i * 2)}[Panel: {Nombre}]");
        foreach (var hijo in _hijos)
            hijo.Renderizar(i + 1); // delega recursivamente
    }

    // El ancho total es la suma de los hijos
    public override decimal CalcularAncho() => _hijos.Sum(h => h.CalcularAncho());
}

// El cliente trata todo por igual — no distingue hoja de compuesto
var formulario = new Panel("Formulario Login");
var campoEmail = new CampoTexto("Email", 200);
var campoPass  = new CampoTexto("Password", 200);

var panelBotones = new Panel("Acciones");
panelBotones.Agregar(new Boton("Entrar", 80));
panelBotones.Agregar(new Boton("Cancelar", 80));

formulario.Agregar(campoEmail);
formulario.Agregar(campoPass);
formulario.Agregar(panelBotones);

formulario.Renderizar();
Console.WriteLine($"Ancho total: {formulario.CalcularAncho()}");
```

**En .NET**: `IEnumerable<T>` + LINQ componen jerarquías sin distinción; el sistema de archivos en `DirectoryInfo`/`FileInfo`; expresiones de árbol en LINQ.

---

## Flyweight

**Problema**: necesitas crear millones de objetos similares que comparten la mayor parte de su estado. La memoria se agota.

**Solución**: separa el estado **intrínseco** (compartido, inmutable) del **extrínseco** (único por contexto). Cachea y reutiliza los objetos con estado intrínseco.

```csharp
// Estado intrínseco — compartido entre miles de instancias
public class FormatoCaracter
{
    public string Fuente   { get; init; } = "";
    public int Tamaño      { get; init; }
    public bool Negrita    { get; init; }
    public ConsoleColor Color { get; init; }

    // El Flyweight se renderiza con estado extrínseco pasado como parámetro
    public void Renderizar(char caracter, int posX, int posY)
    {
        Console.ForegroundColor = Color;
        Console.SetCursorPosition(posX, posY);
        Console.Write(caracter); // estado extrínseco: posición + carácter
    }
}

// Flyweight Factory — cachea y reutiliza formatos
public class FactoryFormato
{
    private readonly Dictionary<string, FormatoCaracter> _cache = [];

    public FormatoCaracter Obtener(string fuente, int tamaño, bool negrita, ConsoleColor color)
    {
        var key = $"{fuente}:{tamaño}:{negrita}:{color}";
        if (!_cache.TryGetValue(key, out var formato))
        {
            formato = new FormatoCaracter { Fuente = fuente, Tamaño = tamaño, Negrita = negrita, Color = color };
            _cache[key] = formato;
        }
        return formato; // mismo objeto para miles de caracteres con igual formato
    }
}

// Editor de texto con millones de caracteres
public class EditorTexto
{
    private readonly FactoryFormato _factory = new();
    private readonly List<(char c, int x, int y, FormatoCaracter fmt)> _caracteres = [];

    public void InsertarCaracter(char c, int x, int y, string fuente, int tamaño, ConsoleColor color)
    {
        var formato = _factory.Obtener(fuente, tamaño, false, color);
        _caracteres.Add((c, x, y, formato)); // el char+posición son extrínsecos (únicos)
    }

    public void RenderizarTodo()
    {
        foreach (var (c, x, y, fmt) in _caracteres)
            fmt.Renderizar(c, x, y); // el formato se comparte
    }
}
```

**En .NET**: `string.Intern()` para strings repetidos; `char` es immutable y el CLR reutiliza instancias de caracteres ASCII; los tipos de valor evitan el Flyweight manual porque ya viven en el stack.
