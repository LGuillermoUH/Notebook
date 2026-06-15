---
title: "Diseño de APIs REST"
description: "Versionado, Problem Details, FluentValidation, OpenAPI, health checks y las convenciones que hacen una API mantenible."
topic: ".NET Avanzado"
tags: ["api", "rest", "versioning", "openapi", "swagger", "problem-details", "health-checks", "validation"]
date: 2026-06-12
order: 7
---

## Convenciones REST que importan

Una API REST bien diseñada es predecible. Cualquier desarrollador debería poder inferir las URLs y comportamientos sin leer la documentación.

```
GET    /api/pedidos           → listar pedidos (colección)
POST   /api/pedidos           → crear pedido
GET    /api/pedidos/{id}      → obtener pedido específico
PUT    /api/pedidos/{id}      → reemplazar pedido completo
PATCH  /api/pedidos/{id}      → actualizar campos parciales
DELETE /api/pedidos/{id}      → eliminar pedido

GET    /api/pedidos/{id}/lineas         → subrecurso
POST   /api/pedidos/{id}/confirmar      → acción de dominio (verbo en URL, aceptable)
POST   /api/pedidos/{id}/cancelar

# Filtros y paginación en query string
GET /api/pedidos?estado=confirmado&desde=2026-01-01&pagina=2&tamanio=20
```

### Códigos HTTP correctos

```
200 OK              — respuesta exitosa con cuerpo
201 Created         — recurso creado, incluir Location header
204 No Content      — éxito sin cuerpo (DELETE, PUT sin respuesta)
400 Bad Request     — datos inválidos del cliente
401 Unauthorized    — no autenticado (a pesar del nombre)
403 Forbidden       — autenticado pero sin permiso
404 Not Found       — recurso no existe
409 Conflict        — conflicto de estado (ej: pedido ya confirmado)
422 Unprocessable   — semánticamente inválido (alternativa a 400 para validación)
429 Too Many Req    — rate limit superado
500 Internal Error  — error del servidor (nunca exponer detalle)
```

## Problem Details (RFC 7807)

Problem Details es el estándar para respuestas de error. Todos los errores tienen el mismo formato:

```json
{
  "type":     "https://tools.ietf.org/html/rfc7231#section-6.5.1",
  "title":    "Bad Request",
  "status":   400,
  "detail":   "El campo 'email' no tiene un formato válido",
  "instance": "/api/usuarios",
  "traceId":  "00-abc123-def456-00",
  "errores": {
    "email":    ["El email no es válido"],
    "nombre":   ["El nombre es obligatorio", "El nombre no puede superar 100 caracteres"]
  }
}
```

```csharp
// Configurar Problem Details globalmente
builder.Services.AddProblemDetails(options =>
{
    options.CustomizeProblemDetails = ctx =>
    {
        ctx.ProblemDetails.Instance = ctx.HttpContext.Request.Path;
        ctx.ProblemDetails.Extensions["traceId"] =
            Activity.Current?.Id ?? ctx.HttpContext.TraceIdentifier;
    };
});

// Lanzar Problem Details desde el código
public class ProductosController : ControllerBase
{
    [HttpGet("{id}")]
    public async Task<ActionResult<ProductoDto>> Get(Guid id)
    {
        var producto = await _repo.ObtenerAsync(id);
        if (producto is null)
            return Problem(
                detail:     $"El producto {id} no existe",
                statusCode: 404,
                title:      "Producto no encontrado"
            );
        return Ok(producto);
    }
}
```

## Versionado de APIs

Las APIs cambian. Los clientes existentes no deben romperse. La estrategia más común en .NET es versionar por URL o por header.

```bash
dotnet add package Asp.Versioning.Mvc
dotnet add package Asp.Versioning.Mvc.ApiExplorer
```

```csharp
// Program.cs
builder.Services.AddApiVersioning(options =>
{
    options.DefaultApiVersion         = new ApiVersion(1, 0);
    options.AssumeDefaultVersionWhenUnspecified = true;
    options.ReportApiVersions         = true; // añade headers api-supported-versions
    options.ApiVersionReader          = ApiVersionReader.Combine(
        new UrlSegmentApiVersionReader(),      // /api/v1/productos
        new HeaderApiVersionReader("X-API-Version"), // X-API-Version: 1.0
        new QueryStringApiVersionReader("api-version") // ?api-version=1.0
    );
}).AddApiExplorer(options =>
{
    options.GroupNameFormat           = "'v'VVV";
    options.SubstituteApiVersionInUrl = true;
});

// Controller con versiones
[ApiController]
[ApiVersion("1.0")]
[ApiVersion("2.0")]
[Route("api/v{version:apiVersion}/[controller]")]
public class ProductosController : ControllerBase
{
    [HttpGet]
    [MapToApiVersion("1.0")]
    public async Task<IActionResult> ListarV1() => Ok(await _repo.ListarV1Async());

    [HttpGet]
    [MapToApiVersion("2.0")]
    public async Task<IActionResult> ListarV2() => Ok(await _repo.ListarV2Async());

    // Deprecar una versión (sigue funcionando pero avisa)
    [ApiVersion("1.0", Deprecated = true)]
    [HttpGet("{id}")]
    public async Task<IActionResult> ObtenerV1(Guid id) { /* ... */ }
}
```

## OpenAPI / Swagger

```bash
dotnet add package Swashbuckle.AspNetCore
# o Microsoft.AspNetCore.OpenApi (NET 9, más ligero)
```

```csharp
// Con Swashbuckle
builder.Services.AddSwaggerGen(options =>
{
    options.SwaggerDoc("v1", new OpenApiInfo
    {
        Title   = "Mi API",
        Version = "v1",
        Contact = new OpenApiContact { Name = "Equipo Backend", Email = "dev@empresa.com" }
    });

    // Incluir comentarios XML de los controllers
    var xmlFile = $"{Assembly.GetExecutingAssembly().GetName().Name}.xml";
    options.IncludeXmlComments(Path.Combine(AppContext.BaseDirectory, xmlFile));

    // Autenticación JWT en Swagger UI
    options.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Type        = SecuritySchemeType.Http,
        Scheme      = "bearer",
        BearerFormat = "JWT"
    });
    options.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Bearer" }
            },
            Array.Empty<string>()
        }
    });
});

app.UseSwagger();
app.UseSwaggerUI(opts =>
{
    opts.SwaggerEndpoint("/swagger/v1/swagger.json", "v1");
    opts.RoutePrefix = string.Empty; // Swagger en la raíz
});

// Documentar acciones con atributos
/// <summary>Crea un nuevo pedido para el usuario autenticado.</summary>
/// <param name="request">Datos del pedido a crear.</param>
/// <returns>El ID del pedido creado.</returns>
/// <response code="201">Pedido creado exitosamente.</response>
/// <response code="400">Los datos del pedido son inválidos.</response>
[HttpPost]
[ProducesResponseType(typeof(Guid), StatusCodes.Status201Created)]
[ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
public async Task<IActionResult> Crear([FromBody] CrearPedidoRequest request) { /* ... */ }
```

## Paginación consistente

```csharp
// Siempre paginar colecciones, nunca devolver todo
public record PagedResult<T>(
    IReadOnlyList<T> Items,
    int Pagina,
    int TamanoPagina,
    int TotalItems)
{
    public int TotalPaginas => (int)Math.Ceiling(TotalItems / (double) TamanoPagina);
    public bool TieneSiguiente => Pagina < TotalPaginas;
    public bool TieneAnterior  => Pagina > 1;
}

// Parámetros de paginación reutilizables
public record PaginacionParams(
    [Range(1, int.MaxValue)] int Pagina = 1,
    [Range(1, 100)] int TamanoPagina = 20);

// En el controller
[HttpGet]
public async Task<ActionResult<PagedResult<PedidoDto>>> Listar(
    [FromQuery] PaginacionParams paginacion,
    [FromQuery] string? estado,
    CancellationToken ct)
{
    var resultado = await _sender.Send(
        new ListarPedidosQuery(estado, paginacion.Pagina, paginacion.TamanoPagina), ct);

    // Añadir headers de paginación (algunos prefieren esto a incluirlo en el body)
    Response.Headers.Append("X-Total-Count", resultado.TotalItems.ToString());
    Response.Headers.Append("X-Total-Pages", resultado.TotalPaginas.ToString());

    return Ok(resultado);
}
```

## Health Checks

Los health checks permiten que Kubernetes, load balancers y monitoring tools sepan si tu aplicación está lista y viva:

```csharp
builder.Services.AddHealthChecks()
    .AddSqlServer(
        connectionString: config.GetConnectionString("Default")!,
        name: "database",
        tags: ["db", "sql", "ready"])
    .AddRedis(
        redisConnectionString: config.GetConnectionString("Redis")!,
        name: "redis",
        tags: ["cache", "ready"])
    .AddUrlGroup(
        uri: new Uri("https://api.externa.com/health"),
        name: "external-api",
        tags: ["external"])
    .AddCheck<MiHealthCheck>("custom-check", tags: ["business"]);

// Endpoints de health
app.MapHealthChecks("/health/live", new HealthCheckOptions
{
    // Liveness: ¿el proceso está vivo? Solo verifica que la app arrancó
    Predicate = _ => false,
    ResponseWriter = WriteResponse
});

app.MapHealthChecks("/health/ready", new HealthCheckOptions
{
    // Readiness: ¿está lista para recibir tráfico? Verifica BD, caché, etc.
    Predicate = check => check.Tags.Contains("ready"),
    ResponseWriter = WriteResponse
});

// Formato JSON de respuesta
static async Task WriteResponse(HttpContext context, HealthReport report)
{
    context.Response.ContentType = "application/json";
    await JsonSerializer.SerializeAsync(context.Response.Body, new
    {
        estado   = report.Status.ToString(),
        duracion = report.TotalDuration,
        checks   = report.Entries.Select(e => new
        {
            nombre   = e.Key,
            estado   = e.Value.Status.ToString(),
            duracion = e.Value.Duration,
            error    = e.Value.Exception?.Message
        })
    });
}

// Health check personalizado
public class MiHealthCheck(AppDbContext db) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(
        HealthCheckContext context, CancellationToken ct)
    {
        try
        {
            var puedeConectar = await db.Database.CanConnectAsync(ct);
            if (!puedeConectar)
                return HealthCheckResult.Unhealthy("No se puede conectar a la base de datos");

            var pendientes = await db.Pedidos.CountAsync(p => p.Estado == EstadoPedido.Pendiente, ct);
            if (pendientes > 10_000)
                return HealthCheckResult.Degraded(
                    $"Cola de pedidos muy larga: {pendientes} pendientes",
                    data: new Dictionary<string, object> { ["pendientes"] = pendientes });

            return HealthCheckResult.Healthy("OK");
        }
        catch (Exception ex)
        {
            return HealthCheckResult.Unhealthy("Error verificando salud", ex);
        }
    }
}
```

## Autenticación JWT

```csharp
// Registro
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer           = true,
            ValidIssuer              = config["Jwt:Issuer"],
            ValidateAudience         = true,
            ValidAudience            = config["Jwt:Audience"],
            ValidateLifetime         = true,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey         = new SymmetricSecurityKey(
                Encoding.UTF8.GetBytes(config["Jwt:Secret"]!)),
            ClockSkew = TimeSpan.FromSeconds(30)
        };

        // Para SignalR y output caching con tokens en query string
        options.Events = new JwtBearerEvents
        {
            OnMessageReceived = ctx =>
            {
                var token = ctx.Request.Query["access_token"];
                if (!string.IsNullOrEmpty(token) &&
                    ctx.HttpContext.Request.Path.StartsWithSegments("/hubs"))
                    ctx.Token = token;
                return Task.CompletedTask;
            }
        };
    });

builder.Services.AddAuthorization(opts =>
{
    opts.AddPolicy("Admin",     p => p.RequireRole("admin"));
    opts.AddPolicy("Lectura",   p => p.RequireClaim("permiso", "leer"));
    opts.AddPolicy("Escritura", p => p.RequireClaim("permiso", "escribir"));

    // Política por defecto: requiere autenticación en todos los endpoints
    opts.FallbackPolicy = new AuthorizationPolicyBuilder()
        .RequireAuthenticatedUser()
        .Build();
});

// Generar tokens JWT
public class JwtService(IOptions<JwtOptions> opts)
{
    public string GenerarToken(Usuario usuario)
    {
        var claims = new List<Claim>
        {
            new(ClaimTypes.NameIdentifier, usuario.Id.ToString()),
            new(ClaimTypes.Email,          usuario.Email),
            new(ClaimTypes.Role,           usuario.Rol),
            new("permiso",                 "leer"),
        };

        var key  = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(opts.Value.Secret));
        var cred = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

        var token = new JwtSecurityToken(
            issuer:   opts.Value.Issuer,
            audience: opts.Value.Audience,
            claims:   claims,
            expires:  DateTime.UtcNow.AddHours(8),
            signingCredentials: cred
        );

        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}
```

## CORS

```csharp
builder.Services.AddCors(opts =>
{
    opts.AddPolicy("Frontend", policy => policy
        .WithOrigins("https://app.empresa.com", "https://staging.empresa.com")
        .AllowAnyHeader()
        .AllowAnyMethod()
        .AllowCredentials());

    opts.AddPolicy("Publico", policy => policy
        .AllowAnyOrigin()
        .WithHeaders("Content-Type", "Authorization")
        .WithMethods("GET"));
});

app.UseCors("Frontend");

// Por endpoint
app.MapGet("/api/publico", Handler).RequireCors("Publico");
```

## Lista de verificación para una API production-ready

```
✅ Problem Details en todos los errores
✅ Versionado desde el día 1
✅ Rate limiting por IP y por usuario autenticado
✅ Output caching en endpoints de solo lectura pesados
✅ Health checks: /health/live y /health/ready
✅ OpenAPI / Swagger actualizado
✅ Paginación en todas las colecciones (nunca devolver todo)
✅ Logging estructurado (Serilog + Application Insights / Seq)
✅ Correlation ID trazable entre servicios
✅ Timeout en todas las operaciones externas (CancellationToken + timeout)
✅ Validación en la frontera (FluentValidation antes del handler)
✅ Nunca exponer excepciones o stack traces en producción
```
