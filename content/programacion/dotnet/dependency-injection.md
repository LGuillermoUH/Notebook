---
title: "Dependency Injection en .NET"
description: "IServiceCollection, lifetimes (Singleton/Scoped/Transient), Options pattern y errores comunes en el contenedor."
topic: ".NET"
tags: ["csharp", "dotnet", "di", "ioc", "servicios", "lifetimes", "options-pattern"]
date: 2026-06-12
order: 7
---

## El contenedor de DI de .NET

.NET incluye un contenedor de IoC (Inversion of Control) en `Microsoft.Extensions.DependencyInjection`, sin necesidad de librerías externas como Autofac o Ninject. Es el que usa ASP.NET Core, Worker Services y .NET MAUI.

```csharp
// Program.cs — punto de entrada en .NET 6+ (minimal hosting)
var builder = WebApplication.CreateBuilder(args);

// Aquí registras tus servicios
builder.Services.AddScoped<IProductoRepositorio, ProductoRepositorio>();
builder.Services.AddSingleton<ICacheServicio, RedisCacheServicio>();
builder.Services.AddTransient<IEmailServicio, SmtpEmailServicio>();

var app = builder.Build();
// El contenedor (IServiceProvider) queda congelado aquí
```

## Los tres lifetimes

### Singleton — una instancia para todo el proceso

```csharp
builder.Services.AddSingleton<IConfiguracion, ConfiguracionApp>();
// O pasando una instancia ya creada:
builder.Services.AddSingleton<IConfiguracion>(new ConfiguracionApp
{
    Ambiente = "Production",
    MaxConexiones = 100
});
```

- Se crea **una sola vez** al primer uso y vive hasta que el proceso termina.
- Debe ser **thread-safe**: múltiples requests acceden a la misma instancia simultáneamente.
- Ideal para: caché en memoria, configuración, clientes HTTP, loggers.
- **No inyectes un Scoped o Transient en un Singleton** — captive dependency.

### Scoped — una instancia por petición (o scope)

```csharp
builder.Services.AddScoped<IUsuarioContexto, UsuarioContexto>();
builder.Services.AddScoped<AppDbContext>(); // EF Core: siempre Scoped
```

- En ASP.NET Core, cada petición HTTP crea un scope nuevo. La misma instancia se reutiliza durante esa petición, y se destruye al terminar.
- Ideal para: `DbContext`, Unit of Work, contexto del usuario autenticado, repositorios.
- En Worker Services necesitas crear el scope manualmente.

### Transient — una instancia nueva cada vez

```csharp
builder.Services.AddTransient<IEmailBuilder, HtmlEmailBuilder>();
```

- Se crea una nueva instancia **cada vez que se resuelve** la dependencia.
- Ideal para: servicios ligeros sin estado, builders, validadores.
- Cuidado: si un Transient tiene recursos que deben liberarse (`IDisposable`), el contenedor los rastrará hasta que el scope termine, lo que puede acumular recursos.

## Captive dependency — el error más común

Una **captive dependency** ocurre cuando un servicio de vida corta queda "capturado" por uno de vida más larga:

```csharp
// ❌ Singleton captura un Scoped — Scoped vive tanto como el Singleton
public class MiSingleton
{
    private readonly AppDbContext _db; // ← Scoped atrapado en Singleton

    public MiSingleton(AppDbContext db) // ← el contenedor lanza InvalidOperationException aquí
    {
        _db = db;
    }
}
```

.NET detecta esto en modo desarrollo y lanza una excepción. Solución: inyectar `IServiceScopeFactory` para crear scopes manualmente.

```csharp
// ✅ Singleton que necesita acceso a la DB
public class CacheWarmer : IHostedService
{
    private readonly IServiceScopeFactory _scopeFactory;

    public CacheWarmer(IServiceScopeFactory scopeFactory)
        => _scopeFactory = scopeFactory;

    public async Task StartAsync(CancellationToken ct)
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        // Usar db de forma segura — el scope se destruye al salir del using
        await CalentarCacheAsync(db, ct);
    }

    public Task StopAsync(CancellationToken ct) => Task.CompletedTask;
}
```

## Resolución de servicios

```csharp
// Constructor injection — la forma correcta
public class PedidoController(
    IPedidoServicio pedidoServicio,
    ILogger<PedidoController> logger)
    : ControllerBase
{
    [HttpPost]
    public async Task<IActionResult> Crear(CrearPedidoDto dto)
    {
        var pedido = await pedidoServicio.CrearAsync(dto);
        logger.LogInformation("Pedido {Id} creado", pedido.Id);
        return Created($"/pedidos/{pedido.Id}", pedido);
    }
}

// Service locator — evítalo, pero a veces necesario
public class DynamicHandler(IServiceProvider sp)
{
    public IHandler ObtenerHandler(string tipo) =>
        tipo switch
        {
            "email" => sp.GetRequiredService<EmailHandler>(),
            "sms"   => sp.GetRequiredService<SmsHandler>(),
            _       => throw new NotSupportedException(tipo)
        };
}
```

### GetRequiredService vs GetService

```csharp
// GetRequiredService — lanza InvalidOperationException si no está registrado
var repo = sp.GetRequiredService<IProductoRepositorio>();

// GetService — devuelve null si no está registrado
var repo2 = sp.GetService<IProductoRepositorio>();
if (repo2 is null) { /* manejar */ }
```

Prefiere siempre `GetRequiredService` para dependencias obligatorias. El fallo rápido en startup es mejor que un NullReferenceException en producción.

## Múltiples implementaciones de la misma interfaz

```csharp
// Registrar varias implementaciones
builder.Services.AddScoped<INotificador, EmailNotificador>();
builder.Services.AddScoped<INotificador, SmsNotificador>();
builder.Services.AddScoped<INotificador, PushNotificador>();

// Inyectar todas con IEnumerable
public class SistemaAlertas(IEnumerable<INotificador> notificadores)
{
    public async Task AlertarAsync(string mensaje, CancellationToken ct)
    {
        var tareas = notificadores.Select(n => n.NotificarAsync(mensaje, ct));
        await Task.WhenAll(tareas);
    }
}
```

Cuando registras múltiples implementaciones, `GetService<T>()` devuelve la **última registrada**. `GetServices<T>()` / `IEnumerable<T>` devuelve todas.

## Keyed services (C# .NET 8)

```csharp
// Registrar con clave
builder.Services.AddKeyedSingleton<ICacheServicio, MemoryCacheServicio>("memoria");
builder.Services.AddKeyedSingleton<ICacheServicio, RedisCacheServicio>("redis");

// Inyectar por clave
public class ProductoController(
    [FromKeyedServices("redis")] ICacheServicio cache)
    : ControllerBase { }

// O resolver manualmente
var cache = sp.GetRequiredKeyedService<ICacheServicio>("redis");
```

## Options pattern — configuración tipada

El Options pattern evita leer `IConfiguration` directamente en los servicios, lo que los hace difíciles de testear.

```csharp
// appsettings.json
{
  "Email": {
    "SmtpHost": "smtp.empresa.com",
    "SmtpPort": 587,
    "DefaultFrom": "no-reply@empresa.com",
    "TimeoutSegundos": 30
  }
}

// Clase de opciones — simple POCO
public class EmailOptions
{
    public const string SectionName = "Email";
    public string SmtpHost { get; set; } = "";
    public int SmtpPort { get; set; } = 25;
    public string DefaultFrom { get; set; } = "";
    public int TimeoutSegundos { get; set; } = 60;
}

// Registro
builder.Services.Configure<EmailOptions>(
    builder.Configuration.GetSection(EmailOptions.SectionName));

// También con validación (FluentValidation o DataAnnotations)
builder.Services
    .AddOptions<EmailOptions>()
    .BindConfiguration(EmailOptions.SectionName)
    .ValidateDataAnnotations()
    .ValidateOnStart(); // falla al arrancar si hay error de configuración

// Inyección en el servicio
public class EmailServicio(IOptions<EmailOptions> opciones)
{
    private readonly EmailOptions _opts = opciones.Value;

    public Task EnviarAsync(string to, string subject, string body)
    {
        using var client = new SmtpClient(_opts.SmtpHost, _opts.SmtpPort);
        // ...
        return Task.CompletedTask;
    }
}
```

### IOptions vs IOptionsSnapshot vs IOptionsMonitor

```csharp
// IOptions<T> — Singleton, valor fijado al arrancar, NO se actualiza en caliente
IOptions<EmailOptions>         // para Singleton services

// IOptionsSnapshot<T> — Scoped, recalculado por request, se actualiza en caliente
IOptionsSnapshot<EmailOptions> // para Scoped y Transient services

// IOptionsMonitor<T> — Singleton, callback cuando cambia, se actualiza en caliente
IOptionsMonitor<EmailOptions>  // para Singleton services que necesitan hot-reload
```

## Extensión con métodos de extensión

Es buena práctica agrupar el registro de servicios relacionados en métodos de extensión:

```csharp
// Infrastructure/DependencyInjection.cs
public static class InfrastructureExtensions
{
    public static IServiceCollection AddInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        services.AddDbContext<AppDbContext>(opts =>
            opts.UseSqlServer(configuration.GetConnectionString("Default")));

        services.AddScoped<IProductoRepositorio, ProductoRepositorio>();
        services.AddScoped<IPedidoRepositorio, PedidoRepositorio>();
        services.AddScoped<IUnitOfWork, EfUnitOfWork>();

        services.AddStackExchangeRedisCache(opts =>
            opts.Configuration = configuration.GetConnectionString("Redis"));

        return services;
    }
}

// Program.cs — limpio y legible
builder.Services.AddInfrastructure(builder.Configuration);
builder.Services.AddApplication();
builder.Services.AddPresentation();
```

## Decoradores

```csharp
// Decorar un servicio existente con logging sin tocar la implementación
public class LoggingRepositorioDecorador<T>(
    IRepositorio<T> inner,
    ILogger<LoggingRepositorioDecorador<T>> logger) : IRepositorio<T>
    where T : class
{
    public async Task<T?> ObtenerPorIdAsync(int id, CancellationToken ct = default)
    {
        logger.LogDebug("Obteniendo {Tipo} con Id={Id}", typeof(T).Name, id);
        var result = await inner.ObtenerPorIdAsync(id, ct);
        if (result is null) logger.LogWarning("{Tipo} {Id} no encontrado", typeof(T).Name, id);
        return result;
    }
    // ... resto de métodos
}

// Registro con Scrutor (NuGet) o manualmente
builder.Services.AddScoped<IRepositorio<Producto>, ProductoRepositorio>();
builder.Services.Decorate<IRepositorio<Producto>, LoggingRepositorioDecorador<Producto>>();
```
