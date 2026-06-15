---
title: "CQRS + MediatR"
description: "Separar comandos de consultas con MediatR, pipeline behaviors para crosscutting concerns, y notificaciones para domain events."
topic: ".NET Avanzado"
tags: ["cqrs", "mediatr", "commands", "queries", "pipeline", "mediator-pattern"]
date: 2026-06-12
order: 5
---

## CQRS: Commands y Queries separados

CQRS (Command Query Responsibility Segregation) separa las operaciones en dos tipos:

- **Command**: cambia el estado del sistema, no devuelve datos de negocio (solo un ID o confirmación).
- **Query**: lee el estado del sistema, no lo cambia. Puede estar optimizada para lectura (sin ORM complejo).

```
POST /api/pedidos     → CrearPedidoCommand  → modifica BD → devuelve Guid
GET  /api/pedidos/5   → ObtenerPedidoQuery  → lee BD      → devuelve PedidoDto
```

Esta separación permite escalar y optimizar las lecturas independientemente de las escrituras, y hace explícito en el código qué operaciones mutan estado.

## MediatR: el bus en memoria

MediatR implementa el patrón Mediator: en lugar de que los controllers conozcan los servicios directamente, envían mensajes a través del bus y los handlers los procesan.

```bash
dotnet add package MediatR
```

```csharp
// Program.cs
builder.Services.AddMediatR(cfg =>
    cfg.RegisterServicesFromAssembly(typeof(CrearPedidoCommand).Assembly));
```

## Commands

```csharp
// Application/Pedidos/Commands/CrearPedido/CrearPedidoCommand.cs
// IRequest<TResponse> = este command devuelve Guid
public sealed record CrearPedidoCommand(
    Guid ClienteId,
    IReadOnlyList<LineaComandoDto> Lineas) : IRequest<Guid>;

public sealed record LineaComandoDto(Guid ProductoId, int Cantidad);

// Application/Pedidos/Commands/CrearPedido/CrearPedidoHandler.cs
internal sealed class CrearPedidoHandler(
    IPedidoRepositorio repositorio,
    IUnitOfWork unitOfWork)
    : IRequestHandler<CrearPedidoCommand, Guid>
{
    public async Task<Guid> Handle(CrearPedidoCommand request, CancellationToken ct)
    {
        var pedido = Pedido.Crear(request.ClienteId);
        // ... lógica de dominio ...
        await repositorio.AgregarAsync(pedido, ct);
        await unitOfWork.GuardarAsync(ct);
        return pedido.Id;
    }
}

// Application/Pedidos/Commands/CancelarPedido/CancelarPedidoCommand.cs
// IRequest sin tipo = devuelve Unit (void)
public sealed record CancelarPedidoCommand(Guid PedidoId, string Motivo) : IRequest;

internal sealed class CancelarPedidoHandler(
    IPedidoRepositorio repositorio,
    IUnitOfWork unitOfWork)
    : IRequestHandler<CancelarPedidoCommand>
{
    public async Task Handle(CancelarPedidoCommand request, CancellationToken ct)
    {
        var pedido = await repositorio.ObtenerAsync(request.PedidoId, ct)
            ?? throw new NotFoundException(nameof(Pedido), request.PedidoId);

        pedido.Cancelar(request.Motivo);
        await unitOfWork.GuardarAsync(ct);
    }
}
```

## Queries

Las queries no necesitan tocar el dominio — pueden ir directamente a la base de datos con proyecciones optimizadas:

```csharp
// Application/Pedidos/Queries/ObtenerPedido/ObtenerPedidoQuery.cs
public sealed record ObtenerPedidoQuery(Guid Id) : IRequest<PedidoDetalleDto?>;

public sealed record PedidoDetalleDto(
    Guid Id,
    string NombreCliente,
    string Estado,
    decimal Total,
    DateTime FechaCreacion,
    IReadOnlyList<LineaDetalleDto> Lineas);

public sealed record LineaDetalleDto(
    string NombreProducto,
    decimal PrecioUnitario,
    int Cantidad,
    decimal Subtotal);

// Handler — acceso directo a DB, sin pasar por repositorio de dominio
internal sealed class ObtenerPedidoHandler(AppDbContext db)
    : IRequestHandler<ObtenerPedidoQuery, PedidoDetalleDto?>
{
    public async Task<PedidoDetalleDto?> Handle(
        ObtenerPedidoQuery request,
        CancellationToken ct)
    {
        return await db.Pedidos
            .AsNoTracking()
            .Where(p => p.Id == request.Id)
            .Select(p => new PedidoDetalleDto(
                p.Id,
                p.Cliente.NombreCompleto,
                p.Estado.ToString(),
                p.Lineas.Sum(l => l.Precio * l.Cantidad),
                p.CreadoEn,
                p.Lineas.Select(l => new LineaDetalleDto(
                    l.Producto.Nombre,
                    l.Precio,
                    l.Cantidad,
                    l.Precio * l.Cantidad
                )).ToList()
            ))
            .FirstOrDefaultAsync(ct);
    }
}

// Queries de listado con filtros y paginación
public sealed record ListarPedidosQuery(
    Guid? ClienteId,
    EstadoPedido? Estado,
    DateOnly? Desde,
    DateOnly? Hasta,
    int Pagina = 1,
    int TamanoPagina = 20) : IRequest<PagedResult<PedidoResumenDto>>;

public sealed record PagedResult<T>(
    IReadOnlyList<T> Items,
    int TotalItems,
    int Pagina,
    int TotalPaginas);
```

## Pipeline Behaviors

Los behaviors son middleware para el bus de MediatR. Se ejecutan alrededor de cada request, en orden de registro. Aquí van los **crosscutting concerns**: logging, validación, caching, autorización.

```csharp
// Application/Common/Behaviors/LoggingBehavior.cs
public class LoggingBehavior<TRequest, TResponse>(
    ILogger<LoggingBehavior<TRequest, TResponse>> logger,
    ICurrentUser currentUser)
    : IPipelineBehavior<TRequest, TResponse>
    where TRequest : notnull
{
    public async Task<TResponse> Handle(
        TRequest request,
        RequestHandlerDelegate<TResponse> next,
        CancellationToken ct)
    {
        var nombre = typeof(TRequest).Name;
        logger.LogInformation(
            "Ejecutando {Request} para usuario {UserId}",
            nombre, currentUser.UserId);

        var sw = Stopwatch.StartNew();
        try
        {
            var response = await next();
            sw.Stop();
            logger.LogInformation("{Request} completado en {Ms}ms", nombre, sw.ElapsedMilliseconds);
            return response;
        }
        catch (Exception ex)
        {
            sw.Stop();
            logger.LogError(ex, "{Request} falló tras {Ms}ms", nombre, sw.ElapsedMilliseconds);
            throw;
        }
    }
}
```

```csharp
// Application/Common/Behaviors/ValidationBehavior.cs
public class ValidationBehavior<TRequest, TResponse>(
    IEnumerable<IValidator<TRequest>> validators)
    : IPipelineBehavior<TRequest, TResponse>
    where TRequest : notnull
{
    public async Task<TResponse> Handle(
        TRequest request,
        RequestHandlerDelegate<TResponse> next,
        CancellationToken ct)
    {
        if (!validators.Any()) return await next();

        var context = new ValidationContext<TRequest>(request);
        var resultados = await Task.WhenAll(
            validators.Select(v => v.ValidateAsync(context, ct)));

        var errores = resultados
            .SelectMany(r => r.Errors)
            .Where(f => f is not null)
            .ToList();

        if (errores.Count > 0)
            throw new ValidationException(errores);

        return await next();
    }
}
```

```csharp
// Application/Common/Behaviors/CachingBehavior.cs
// Solo aplica a queries que lo solicitan explícitamente
public interface ICacheableQuery
{
    string CacheKey { get; }
    TimeSpan Duracion { get; }
}

public class CachingBehavior<TRequest, TResponse>(IDistributedCache cache)
    : IPipelineBehavior<TRequest, TResponse>
    where TRequest : ICacheableQuery
{
    public async Task<TResponse> Handle(
        TRequest request,
        RequestHandlerDelegate<TResponse> next,
        CancellationToken ct)
    {
        var cached = await cache.GetStringAsync(request.CacheKey, ct);
        if (cached is not null)
            return JsonSerializer.Deserialize<TResponse>(cached)!;

        var response = await next();

        await cache.SetStringAsync(
            request.CacheKey,
            JsonSerializer.Serialize(response),
            new DistributedCacheEntryOptions { AbsoluteExpirationRelativeToNow = request.Duracion },
            ct);

        return response;
    }
}

// Query que usa caché:
public sealed record ObtenerCatalogoQuery : IRequest<CatalogoDto>, ICacheableQuery
{
    public string CacheKey  => "catalogo-completo";
    public TimeSpan Duracion => TimeSpan.FromMinutes(5);
}
```

### Registrar behaviors en orden

```csharp
// Program.cs — el orden de registro = orden de ejecución en el pipeline
builder.Services.AddMediatR(cfg =>
{
    cfg.RegisterServicesFromAssembly(typeof(CrearPedidoCommand).Assembly);
    cfg.AddBehavior(typeof(IPipelineBehavior<,>), typeof(LoggingBehavior<,>));
    cfg.AddBehavior(typeof(IPipelineBehavior<,>), typeof(ValidationBehavior<,>));
    cfg.AddBehavior(typeof(IPipelineBehavior<,>), typeof(CachingBehavior<,>));
    // El handler se ejecuta después de todos los behaviors
});
```

El pipeline resultante es:
```
Request → Logging → Validation → Caching → Handler → Caching → Logging → Response
```

## Notificaciones: publicar domain events

MediatR `INotification` es para publicar eventos a múltiples handlers sin saber quiénes son:

```csharp
// Un domain event como notificación
public sealed record PedidoConfirmadoNotification(
    Guid PedidoId,
    Guid ClienteId,
    string EmailCliente,
    decimal Total) : INotification;

// Handler 1: enviar email de confirmación
public class EnviarEmailConfirmacionHandler(IEmailService email)
    : INotificationHandler<PedidoConfirmadoNotification>
{
    public async Task Handle(PedidoConfirmadoNotification notification, CancellationToken ct)
    {
        await email.EnviarAsync(
            notification.EmailCliente,
            "Pedido confirmado",
            $"Tu pedido {notification.PedidoId} por {notification.Total:C2} ha sido confirmado.",
            ct);
    }
}

// Handler 2: actualizar métricas
public class ActualizarMetricasHandler(IMetricsService metrics)
    : INotificationHandler<PedidoConfirmadoNotification>
{
    public Task Handle(PedidoConfirmadoNotification notification, CancellationToken ct)
    {
        metrics.IncrementarPedidos();
        metrics.RegistrarImporte(notification.Total);
        return Task.CompletedTask;
    }
}

// En el handler del command, publicar la notificación
await publisher.Publish(new PedidoConfirmadoNotification(
    pedido.Id, cliente.Id, cliente.Email, pedido.Total), ct);
// MediatR llama a TODOS los handlers registrados para esta notificación
```

## Validación con FluentValidation

```csharp
// Application/Pedidos/Commands/CrearPedido/CrearPedidoCommandValidator.cs
public class CrearPedidoCommandValidator : AbstractValidator<CrearPedidoCommand>
{
    public CrearPedidoCommandValidator()
    {
        RuleFor(x => x.ClienteId)
            .NotEmpty().WithMessage("El cliente es obligatorio");

        RuleFor(x => x.Lineas)
            .NotEmpty().WithMessage("El pedido debe tener al menos una línea")
            .Must(l => l.Count <= 50).WithMessage("Un pedido no puede tener más de 50 líneas");

        RuleForEach(x => x.Lineas).SetValidator(new LineaComandoDtoValidator());
    }
}

public class LineaComandoDtoValidator : AbstractValidator<LineaComandoDto>
{
    public LineaComandoDtoValidator()
    {
        RuleFor(x => x.ProductoId).NotEmpty();
        RuleFor(x => x.Cantidad)
            .GreaterThan(0).WithMessage("La cantidad debe ser mayor que 0")
            .LessThanOrEqualTo(999);
    }
}
```

## Cuándo NO usar CQRS

CQRS añade complejidad (más archivos, más clases). No vale la pena en:

- CRUDs simples sin lógica de negocio
- Prototipos o aplicaciones pequeñas
- Equipos pequeños que no crecerán en complejidad

Vale la pena en:
- Dominios complejos con muchas reglas de negocio
- Cuando lecturas y escrituras tienen requisitos de escala muy distintos
- Equipos grandes donde la modularidad reduce conflictos de merge
- Cuando necesitas auditoría, event sourcing o proyecciones múltiples
