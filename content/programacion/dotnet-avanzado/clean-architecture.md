---
title: "Clean Architecture"
description: "Cómo estructurar una solución .NET con capas independientes, la regla de dependencia, domain events y casos de uso."
topic: ".NET Avanzado"
tags: ["arquitectura", "clean-architecture", "domain", "use-cases", "ddd", "separation-of-concerns"]
date: 2026-06-12
order: 4
---

## La idea central

Clean Architecture (Robert C. Martin) organiza el código en capas concéntricas donde **las dependencias solo apuntan hacia adentro**. El núcleo del sistema (dominio y casos de uso) no sabe nada de bases de datos, frameworks ni HTTP.

```
┌──────────────────────────────────────────────────┐
│  Presentation (API Controllers, Minimal APIs)    │
│  ┌────────────────────────────────────────────┐  │
│  │  Infrastructure (EF Core, HTTP, Email...)  │  │
│  │  ┌──────────────────────────────────────┐  │  │
│  │  │  Application (Use Cases, Commands)   │  │  │
│  │  │  ┌────────────────────────────────┐  │  │  │
│  │  │  │  Domain (Entities, Rules)      │  │  │  │
│  │  │  └────────────────────────────────┘  │  │  │
│  │  └──────────────────────────────────────┘  │  │
│  └────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────┘
         ← dependencias apuntan hacia adentro
```

## Estructura de la solución

```
src/
├── MiApp.Domain/           → sin dependencias externas de NuGet
│   ├── Entities/
│   ├── ValueObjects/
│   ├── Events/
│   ├── Exceptions/
│   └── Interfaces/         → contratos que Infrastructure implementará
│
├── MiApp.Application/      → depende solo de Domain
│   ├── Common/
│   │   ├── Behaviors/      → pipeline behaviors (logging, validation)
│   │   └── Interfaces/     → ICurrentUser, IEmailService (abstracciones)
│   ├── Pedidos/
│   │   ├── Commands/
│   │   │   └── CrearPedido/
│   │   │       ├── CrearPedidoCommand.cs
│   │   │       └── CrearPedidoHandler.cs
│   │   └── Queries/
│   │       └── ObtenerPedido/
│   │           ├── ObtenerPedidoQuery.cs
│   │           └── ObtenerPedidoHandler.cs
│   └── Usuarios/
│
├── MiApp.Infrastructure/   → depende de Application + Domain
│   ├── Persistence/
│   │   ├── AppDbContext.cs
│   │   ├── Configurations/
│   │   └── Repositories/
│   ├── Services/
│   │   ├── EmailService.cs
│   │   └── CacheService.cs
│   └── DependencyInjection.cs
│
└── MiApp.Api/              → depende de Application + Infrastructure
    ├── Program.cs
    ├── Controllers/
    └── Middleware/
```

## La capa Domain

El dominio contiene las reglas de negocio puras. No importa si el backend es SQL Server o MongoDB; las reglas de un pedido son las mismas.

```csharp
// Domain/Entities/Pedido.cs
public class Pedido
{
    private readonly List<LineaPedido> _lineas = [];
    private readonly List<IDomainEvent> _eventos = [];

    public Guid Id { get; private set; } = Guid.NewGuid();
    public Guid ClienteId { get; private set; }
    public EstadoPedido Estado { get; private set; } = EstadoPedido.Borrador;
    public IReadOnlyList<LineaPedido> Lineas => _lineas.AsReadOnly();
    public IReadOnlyList<IDomainEvent> Eventos => _eventos.AsReadOnly();

    public decimal Total => _lineas.Sum(l => l.Subtotal);

    // Factory method — control total sobre la creación
    public static Pedido Crear(Guid clienteId)
    {
        if (clienteId == Guid.Empty)
            throw new DomainException("El cliente no puede ser vacío");
        return new Pedido { ClienteId = clienteId };
    }

    public void AgregarLinea(Guid productoId, string nombre, decimal precio, int cantidad)
    {
        if (Estado != EstadoPedido.Borrador)
            throw new DomainException("Solo se pueden añadir líneas a pedidos en borrador");
        if (cantidad <= 0)
            throw new DomainException("La cantidad debe ser positiva");

        var existente = _lineas.FirstOrDefault(l => l.ProductoId == productoId);
        if (existente is not null)
            existente.AumentarCantidad(cantidad);
        else
            _lineas.Add(new LineaPedido(productoId, nombre, precio, cantidad));
    }

    public void Confirmar()
    {
        if (Estado != EstadoPedido.Borrador)
            throw new DomainException($"No se puede confirmar un pedido en estado {Estado}");
        if (!_lineas.Any())
            throw new DomainException("El pedido no tiene líneas");

        Estado = EstadoPedido.Confirmado;
        _eventos.Add(new PedidoConfirmadoEvent(Id, ClienteId, Total));
    }

    public void LimpiarEventos() => _eventos.Clear();
}
```

### Value Objects

Un Value Object no tiene identidad: dos instancias con los mismos valores son iguales.

```csharp
// Domain/ValueObjects/Dinero.cs
public sealed record Dinero(decimal Cantidad, string Moneda)
{
    public static Dinero Cero(string moneda) => new(0, moneda);

    public static Dinero operator +(Dinero a, Dinero b)
    {
        if (a.Moneda != b.Moneda)
            throw new DomainException($"No se pueden sumar {a.Moneda} y {b.Moneda}");
        return new Dinero(a.Cantidad + b.Cantidad, a.Moneda);
    }

    public override string ToString() => $"{Cantidad:N2} {Moneda}";
}

// Domain/ValueObjects/Email.cs
public sealed record Email
{
    public string Valor { get; }

    public Email(string valor)
    {
        if (string.IsNullOrWhiteSpace(valor))
            throw new DomainException("El email no puede estar vacío");
        if (!valor.Contains('@'))
            throw new DomainException($"'{valor}' no es un email válido");
        Valor = valor.ToLowerInvariant();
    }
}
```

### Domain Events

Los domain events permiten que diferentes partes del dominio reaccionen a lo que ocurre sin acoplamiento directo:

```csharp
// Domain/Events/
public interface IDomainEvent { }

public record PedidoConfirmadoEvent(
    Guid PedidoId,
    Guid ClienteId,
    decimal Total) : IDomainEvent;

public record UsuarioRegistradoEvent(
    Guid UsuarioId,
    string Email,
    DateTime FechaRegistro) : IDomainEvent;
```

## La capa Application

Application orquesta el dominio para cumplir casos de uso. No contiene lógica de negocio: llama al dominio, persiste y publica eventos.

```csharp
// Application/Pedidos/Commands/CrearPedido/CrearPedidoCommand.cs
public record CrearPedidoCommand(
    Guid ClienteId,
    List<LineaDto> Lineas) : IRequest<Guid>;

public record LineaDto(Guid ProductoId, int Cantidad);

// Application/Pedidos/Commands/CrearPedido/CrearPedidoHandler.cs
public class CrearPedidoHandler(
    IPedidoRepositorio repositorio,
    IProductoCatalogo catalogo,
    IUnitOfWork unitOfWork,
    IPublisher publisher)
    : IRequestHandler<CrearPedidoCommand, Guid>
{
    public async Task<Guid> Handle(CrearPedidoCommand cmd, CancellationToken ct)
    {
        // 1. Crear entidad de dominio
        var pedido = Pedido.Crear(cmd.ClienteId);

        // 2. Enriquecer con datos del catálogo
        foreach (var linea in cmd.Lineas)
        {
            var producto = await catalogo.ObtenerAsync(linea.ProductoId, ct)
                ?? throw new NotFoundException(nameof(Producto), linea.ProductoId);

            pedido.AgregarLinea(
                producto.Id, producto.Nombre,
                producto.Precio, linea.Cantidad);
        }

        pedido.Confirmar();

        // 3. Persistir
        await repositorio.AgregarAsync(pedido, ct);
        await unitOfWork.GuardarAsync(ct);

        // 4. Publicar domain events
        foreach (var evento in pedido.Eventos)
            await publisher.Publish(evento, ct);

        pedido.LimpiarEventos();
        return pedido.Id;
    }
}
```

### Contratos de la capa Application

La capa Application define las interfaces que Infrastructure implementará (DIP):

```csharp
// Application/Common/Interfaces/
public interface IPedidoRepositorio
{
    Task<Pedido?> ObtenerAsync(Guid id, CancellationToken ct = default);
    Task AgregarAsync(Pedido pedido, CancellationToken ct = default);
}

public interface IUnitOfWork
{
    Task<int> GuardarAsync(CancellationToken ct = default);
}

public interface IEmailService
{
    Task EnviarAsync(string to, string subject, string body, CancellationToken ct = default);
}

public interface ICurrentUser
{
    Guid UserId { get; }
    string Email { get; }
    bool EsAdmin { get; }
}
```

## La capa Infrastructure

Implementa los contratos de Application usando tecnologías concretas:

```csharp
// Infrastructure/Persistence/Repositories/PedidoRepositorio.cs
public class PedidoRepositorio(AppDbContext db) : IPedidoRepositorio
{
    public async Task<Pedido?> ObtenerAsync(Guid id, CancellationToken ct = default)
        => await db.Pedidos
            .Include(p => p.Lineas)
            .FirstOrDefaultAsync(p => p.Id == id, ct);

    public async Task AgregarAsync(Pedido pedido, CancellationToken ct = default)
        => db.Pedidos.Add(pedido);
}

// Infrastructure/DependencyInjection.cs
public static class InfrastructureExtensions
{
    public static IServiceCollection AddInfrastructure(
        this IServiceCollection services,
        IConfiguration config)
    {
        services.AddDbContext<AppDbContext>(opts =>
            opts.UseSqlServer(config.GetConnectionString("Default")));

        services.AddScoped<IPedidoRepositorio, PedidoRepositorio>();
        services.AddScoped<IUnitOfWork>(sp => sp.GetRequiredService<AppDbContext>());
        services.AddTransient<IEmailService, SmtpEmailService>();
        services.AddHttpContextAccessor();
        services.AddScoped<ICurrentUser, HttpCurrentUser>();

        return services;
    }
}
```

## La capa Presentation

La API no contiene lógica: recibe la petición, delega al caso de uso y formatea la respuesta.

```csharp
// Api/Controllers/PedidosController.cs
[ApiController]
[Route("api/[controller]")]
[Authorize]
public class PedidosController(ISender mediator) : ControllerBase
{
    [HttpPost]
    [ProducesResponseType(typeof(Guid), StatusCodes.Status201Created)]
    [ProducesResponseType(typeof(ProblemDetails), StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> Crear(
        CrearPedidoRequest request,
        CancellationToken ct)
    {
        var command = new CrearPedidoCommand(
            ClienteId: User.GetUserId(),
            Lineas:    request.Lineas.Select(l => new LineaDto(l.ProductoId, l.Cantidad)).ToList()
        );

        var pedidoId = await mediator.Send(command, ct);
        return CreatedAtAction(nameof(Obtener), new { id = pedidoId }, pedidoId);
    }
}
```

## El flujo completo de una petición

```
HTTP POST /api/pedidos
       ↓
[Controller]  → construye CrearPedidoCommand
       ↓
[MediatR Pipeline]
  → LoggingBehavior (loguea entrada/salida)
  → ValidationBehavior (FluentValidation)
  → AuthorizationBehavior (permisos)
       ↓
[CrearPedidoHandler]
  → crea Pedido (dominio)
  → persiste (repositorio)
  → publica domain events
       ↓
[EventHandlers]
  → EnviarEmailConfirmacion
  → ActualizarInventario
       ↓
HTTP 201 Created
```

Este flujo es predecible, testeable y extensible. Agregar un nuevo paso al pipeline (rate limiting, auditoría, caching) no toca los handlers existentes.
