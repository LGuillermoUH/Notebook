---
title: "ASP.NET Core Pipeline"
description: "Cómo funciona el pipeline de middleware, routing, filters vs middleware, output caching y rate limiting integrado."
topic: ".NET Avanzado"
tags: ["aspnetcore", "middleware", "pipeline", "routing", "filters", "output-caching", "rate-limiting"]
date: 2026-06-12
order: 6
---

## El pipeline de middleware

Cada petición HTTP en ASP.NET Core pasa por una cadena de middleware. Cada pieza puede:

1. Hacer algo antes de pasar al siguiente.
2. Pasar la petición al siguiente middleware (`await next(context)`).
3. Hacer algo después de que el siguiente haya respondido.
4. Cortocircuitar la cadena (no llamar a `next`) para responder directamente.

```
Request → MW1 → MW2 → MW3 → Endpoint → MW3 → MW2 → MW1 → Response
           ↑           ↑
        puede hacer algo antes y después
```

```csharp
// Program.cs — el orden de los Use* importa
var app = builder.Build();

app.UseExceptionHandler("/error");      // 1. atrapar excepciones no manejadas
app.UseHttpsRedirection();              // 2. redirigir HTTP → HTTPS
app.UseStaticFiles();                   // 3. servir archivos estáticos (cortocircuita aquí si hay match)
app.UseRouting();                       // 4. determinar qué endpoint maneja la petición
app.UseAuthentication();                // 5. autenticar (llenar HttpContext.User)
app.UseAuthorization();                 // 6. autorizar (verificar permisos)
app.UseOutputCache();                   // 7. devolver caché si existe
app.UseRateLimiter();                   // 8. aplicar límites de tasa
app.MapControllers();                   // 9. ejecutar el controller/endpoint
```

## Escribir middleware personalizado

```csharp
// Opción 1: clase convencional (recomendada, testeable)
public class CorrelationIdMiddleware(RequestDelegate next)
{
    private const string Header = "X-Correlation-Id";

    public async Task InvokeAsync(HttpContext context)
    {
        // Antes del endpoint
        if (!context.Request.Headers.TryGetValue(Header, out var correlationId))
            correlationId = Guid.NewGuid().ToString();

        context.Items["CorrelationId"] = correlationId.ToString();
        context.Response.Headers.Append(Header, correlationId);

        await next(context); // pasar al siguiente middleware

        // Después del endpoint (si necesitas algo aquí)
    }
}

// Opción 2: lambda inline para casos simples
app.Use(async (context, next) =>
{
    var sw = Stopwatch.StartNew();
    await next(context);
    sw.Stop();
    context.Response.Headers.Append("X-Response-Time", $"{sw.ElapsedMilliseconds}ms");
});

// Middleware de cortocircuito
app.Use(async (context, next) =>
{
    if (context.Request.Path == "/health/ping")
    {
        await context.Response.WriteAsync("pong");
        return; // no llama a next — responde directamente
    }
    await next(context);
});

// Registrar el middleware de clase
app.UseMiddleware<CorrelationIdMiddleware>();
// o con método de extensión (el patrón profesional)
app.UseCorrelationId();

public static class CorrelationIdExtensions
{
    public static IApplicationBuilder UseCorrelationId(this IApplicationBuilder app)
        => app.UseMiddleware<CorrelationIdMiddleware>();
}
```

## Exception handling global

En producción, las excepciones no manejadas no deben exponer stack traces. ASP.NET Core tiene dos mecanismos:

```csharp
// UseExceptionHandler con Problem Details (RFC 7807)
app.UseExceptionHandler(exApp =>
{
    exApp.Run(async context =>
    {
        var feature = context.Features.Get<IExceptionHandlerFeature>();
        var ex      = feature?.Error;

        var (status, titulo) = ex switch
        {
            ValidationException  => (400, "Validación fallida"),
            NotFoundException    => (404, "No encontrado"),
            UnauthorizedException => (401, "No autorizado"),
            ForbiddenException   => (403, "Prohibido"),
            _                    => (500, "Error interno")
        };

        context.Response.StatusCode  = status;
        context.Response.ContentType = "application/problem+json";

        var problem = new ProblemDetails
        {
            Status = status,
            Title  = titulo,
            Detail = ex?.Message,
            Instance = context.Request.Path
        };

        if (ex is ValidationException ve)
            problem.Extensions["errores"] = ve.Errors
                .GroupBy(e => e.PropertyName)
                .ToDictionary(g => g.Key, g => g.Select(e => e.ErrorMessage).ToArray());

        await context.Response.WriteAsJsonAsync(problem);
    });
});

// Alternativa moderna: IExceptionHandler (NET 8)
public class GlobalExceptionHandler(ILogger<GlobalExceptionHandler> logger)
    : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(
        HttpContext context, Exception ex, CancellationToken ct)
    {
        logger.LogError(ex, "Excepción no manejada en {Path}", context.Request.Path);

        var (status, titulo) = ex switch
        {
            NotFoundException  => (404, "No encontrado"),
            ValidationException => (400, "Datos inválidos"),
            _ => (500, "Error interno del servidor")
        };

        await context.Response.WriteAsJsonAsync(new ProblemDetails
        {
            Status = status,
            Title  = titulo,
            Detail = ex.Message
        }, ct);

        return true; // indica que el error fue manejado
    }
}

// Registro
builder.Services.AddExceptionHandler<GlobalExceptionHandler>();
builder.Services.AddProblemDetails();
app.UseExceptionHandler();
```

## Filters vs Middleware

Los filters son similares al middleware pero operan **dentro del pipeline de MVC/Minimal API**, con acceso a contexto de acción, modelo, resultado, etc.

| | Middleware | Filter |
|---|---|---|
| Alcance | Todo el pipeline | Solo requests que llegan a un controller/endpoint |
| Acceso | HttpContext | + ActionContext, ModelState, Result |
| Orden | Antes del routing | Después del routing |
| Uso típico | Auth, logging global, CORS | Validación, caching por acción, formato de respuesta |

```csharp
// Action filter — ejecuta alrededor de una acción específica
public class ValidarModeloFilter : IActionFilter
{
    public void OnActionExecuting(ActionExecutingContext context)
    {
        if (!context.ModelState.IsValid)
        {
            context.Result = new BadRequestObjectResult(
                new ValidationProblemDetails(context.ModelState));
        }
    }

    public void OnActionExecuted(ActionExecutedContext context) { }
}

// Result filter — transforma la respuesta
public class EnvolvRespuestaFilter : IResultFilter
{
    public void OnResultExecuting(ResultExecutingContext context)
    {
        if (context.Result is ObjectResult obj && obj.Value is not ProblemDetails)
        {
            obj.Value = new ApiResponse<object>(
                Exito: true,
                Datos: obj.Value,
                Mensaje: "OK"
            );
        }
    }
    public void OnResultExecuted(ResultExecutedContext context) { }
}

// Endpoint filter para Minimal APIs (NET 7+)
app.MapPost("/pedidos", async (CrearPedidoRequest req, ISender sender) =>
{
    var id = await sender.Send(new CrearPedidoCommand(req.ClienteId, req.Lineas));
    return Results.Created($"/pedidos/{id}", new { id });
}).AddEndpointFilter(async (ctx, next) =>
{
    // Ejecuta antes del endpoint
    var result = await next(ctx);
    // Ejecuta después
    return result;
});
```

## Output Caching (NET 7+)

Output caching cachea la respuesta HTTP completa, no solo los datos. Es más eficiente que el caché a nivel de aplicación porque evita ejecutar el controller y el middleware de serialización.

```csharp
// Registro
builder.Services.AddOutputCache(options =>
{
    options.AddBasePolicy(b => b.Expire(TimeSpan.FromSeconds(10)));

    options.AddPolicy("Catalogo", b => b
        .Expire(TimeSpan.FromMinutes(5))
        .Tag("catalogo")
        .VaryByRouteValue("categoria"));

    options.AddPolicy("PerUsuario", b => b
        .Expire(TimeSpan.FromMinutes(1))
        .VaryByHeader("Authorization"));
});

app.UseOutputCache();

// Aplicar en controllers
[HttpGet("catalogo/{categoria}")]
[OutputCache(PolicyName = "Catalogo")]
public async Task<IActionResult> ObtenerCatalogo(string categoria, CancellationToken ct)
    => Ok(await _servicio.ObtenerCatalogoPorCategoriaAsync(categoria, ct));

// Aplicar en Minimal APIs
app.MapGet("/catalogo/{cat}", ObtenerCatalogo)
   .CacheOutput("Catalogo");

// Invalidar caché programáticamente
public class ActualizarProductoHandler(IOutputCacheStore cache)
{
    public async Task Handle(ActualizarProductoCommand cmd, CancellationToken ct)
    {
        // ... actualizar producto ...
        await cache.EvictByTagAsync("catalogo", ct); // invalida todo el catálogo
    }
}
```

## Rate Limiting (NET 7+)

Rate limiting integrado sin necesidad de middleware externo:

```csharp
using System.Threading.RateLimiting;

builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;

    // Política global: 100 requests por minuto por IP
    options.AddPolicy("global", context =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit        = 100,
                Window             = TimeSpan.FromMinutes(1),
                QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
                QueueLimit          = 10
            }));

    // Política para login: más restrictiva por IP + username
    options.AddPolicy("auth", context =>
        RateLimitPartition.GetSlidingWindowLimiter(
            partitionKey: $"{context.Connection.RemoteIpAddress}:{context.User.Identity?.Name}",
            factory: _ => new SlidingWindowRateLimiterOptions
            {
                PermitLimit         = 5,
                Window              = TimeSpan.FromMinutes(15),
                SegmentsPerWindow   = 3,
                QueueProcessingOrder = QueueProcessingOrder.NewestFirst,
                QueueLimit           = 0
            }));

    // Token bucket: picos de tráfico permitidos
    options.AddPolicy("api", context =>
        RateLimitPartition.GetTokenBucketLimiter(
            partitionKey: context.User.Identity?.Name ?? context.Connection.RemoteIpAddress?.ToString(),
            factory: _ => new TokenBucketRateLimiterOptions
            {
                TokenLimit          = 100,
                ReplenishmentPeriod = TimeSpan.FromSeconds(10),
                TokensPerPeriod     = 20,
                QueueLimit          = 0
            }));
});

app.UseRateLimiter();

// Aplicar a endpoints
app.MapPost("/auth/login", LoginHandler).RequireRateLimiting("auth");
app.MapControllers().RequireRateLimiting("api");

// Respuesta cuando se supera el límite
options.OnRejected = async (context, ct) =>
{
    if (context.Lease.TryGetMetadata(MetadataName.RetryAfter, out var retryAfter))
        context.HttpContext.Response.Headers.RetryAfter =
            ((int)retryAfter.TotalSeconds).ToString();

    await context.HttpContext.Response.WriteAsJsonAsync(new ProblemDetails
    {
        Status = 429,
        Title  = "Too Many Requests",
        Detail = "Has superado el límite de peticiones. Inténtalo más tarde."
    }, ct);
};
```

## Minimal APIs vs Controllers

```csharp
// Controller — más estructura, mejor para APIs grandes y complejas
[ApiController]
[Route("api/[controller]")]
public class ProductosController(ISender sender) : ControllerBase
{
    [HttpGet("{id:guid}")]
    public async Task<ActionResult<ProductoDto>> Get(Guid id, CancellationToken ct)
    {
        var result = await sender.Send(new ObtenerProductoQuery(id), ct);
        return result is null ? NotFound() : Ok(result);
    }
}

// Minimal API — menos boilerplate, ideal para microservicios y APIs pequeñas
app.MapGet("/api/productos/{id:guid}", async (
    Guid id,
    ISender sender,
    CancellationToken ct) =>
{
    var result = await sender.Send(new ObtenerProductoQuery(id), ct);
    return result is null ? Results.NotFound() : Results.Ok(result);
})
.WithName("ObtenerProducto")
.WithOpenApi()
.Produces<ProductoDto>()
.ProducesProblem(404);

// Organizar Minimal APIs en grupos (NET 7+)
var productos = app.MapGroup("/api/productos")
    .RequireAuthorization()
    .WithTags("Productos");

productos.MapGet("/",    ListarProductos);
productos.MapGet("/{id}", ObtenerProducto);
productos.MapPost("/",   CrearProducto);
productos.MapPut("/{id}", ActualizarProducto);
productos.MapDelete("/{id}", EliminarProducto);

// Encapsular en IEndpointRouteBuilderExtensions para Clean Architecture
public static class ProductosEndpoints
{
    public static void MapProductosEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/productos").RequireAuthorization();
        group.MapGet("/", ListarProductos);
        // ...
    }
}
```
