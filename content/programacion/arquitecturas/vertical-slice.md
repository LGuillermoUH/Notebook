---
title: "Vertical Slice Architecture"
description: "Organizar el código por features completas en lugar de capas horizontales — cada slice es autónoma de la base de datos a la UI."
topic: "Arquitecturas de Aplicación"
tags: ["vertical-slice", "arquitectura", "features", "mediatr", "slices", "jimmy-bogard"]
date: 2026-06-20
order: 6
---

## El problema con las capas horizontales

En una arquitectura en capas (incluyendo Clean Architecture), agregar una nueva feature requiere tocar múltiples capas:

```
Agregar "Registrar Cliente" en N-Tier:

Controllers/          → ClientesController.cs         ← modificar
Services/             → ClienteService.cs             ← crear
Repositories/         → ClienteRepository.cs          ← crear
Models/               → Cliente.cs                    ← crear
DTOs/                 → ClienteDto.cs                 ← crear
Interfaces/           → IClienteService.cs            ← crear
                        IClienteRepository.cs         ← crear
Validators/           → RegistrarClienteValidator.cs  ← crear
Mappers/              → ClienteMapper.cs              ← crear

8 archivos en 8 carpetas diferentes para una sola feature.
```

Las capas agrupan código por tipo técnico (controllers con controllers, services con services). Pero cuando trabajas en una feature, necesitas *todos* los tipos técnicos a la vez. Cada cambio de feature es un tour por el árbol de carpetas.

## Vertical Slice: organizar por feature

En lugar de cortar el sistema horizontalmente por capa, Vertical Slice Architecture lo corta verticalmente por feature. Cada slice contiene todo lo necesario para completar esa operación:

```
Capas horizontales:              Vertical Slices:

Controllers/                     Features/
Services/         ←─── vs ───→   ├── RegistrarCliente/
Repositories/                    │   ├── RegistrarClienteCommand.cs
DTOs/                            │   ├── RegistrarClienteHandler.cs
                                 │   ├── RegistrarClienteValidator.cs
                                 │   └── RegistrarClienteEndpoint.cs
                                 ├── ObtenerCliente/
                                 │   ├── ObtenerClienteQuery.cs
                                 │   ├── ObtenerClienteHandler.cs
                                 │   └── ObtenerClienteResponse.cs
                                 └── EliminarCliente/
                                     ├── EliminarClienteCommand.cs
                                     └── EliminarClienteHandler.cs
```

**Principio**: el acoplamiento entre slices debe ser mínimo. El acoplamiento dentro de un slice puede ser alto — no hay razón para introducir indirección dentro de una sola operación.

## Implementación con MediatR

MediatR es el mediador entre los endpoints y los handlers. Cada slice es un par Request/Handler:

```csharp
// Features/Clientes/RegistrarCliente/

// El "slice" completo en un solo archivo (perfectamente válido para slices simples)
public static class RegistrarCliente
{
    // Request: lo que entra
    public record Command(
        string Nombre,
        string Email,
        string Telefono,
        DateTime FechaNacimiento) : IRequest<Guid>;

    // Validación — vive junto al command, no en una carpeta Validators separada
    public class Validator : AbstractValidator<Command>
    {
        public Validator()
        {
            RuleFor(x => x.Nombre).NotEmpty().MaximumLength(200);
            RuleFor(x => x.Email).NotEmpty().EmailAddress();
            RuleFor(x => x.Telefono).Matches(@"^\+?[0-9]{8,15}$");
            RuleFor(x => x.FechaNacimiento)
                .LessThan(DateTime.Today.AddYears(-18))
                .WithMessage("Debe ser mayor de edad");
        }
    }

    // Handler: toda la lógica de la operación
    public class Handler(AppDbContext db, IEmailService email) : IRequestHandler<Command, Guid>
    {
        public async Task<Guid> Handle(Command cmd, CancellationToken ct)
        {
            // Verificar duplicado — esta query solo existe aquí, no hay un servicio genérico
            if (await db.Clientes.AnyAsync(c => c.Email == cmd.Email, ct))
                throw new ConflictException($"Ya existe un cliente con el email {cmd.Email}");

            var cliente = new Cliente
            {
                Id              = Guid.NewGuid(),
                Nombre          = cmd.Nombre,
                Email           = cmd.Email,
                Telefono        = cmd.Telefono,
                FechaNacimiento = cmd.FechaNacimiento,
                FechaRegistro   = DateTime.UtcNow
            };

            db.Clientes.Add(cliente);
            await db.SaveChangesAsync(ct);

            // La feature decide si enviar email o no — sin ServicioCliente intermediario
            await email.EnviarBienvenidaAsync(cliente.Email, cliente.Nombre, ct);

            return cliente.Id;
        }
    }

    // Endpoint (Minimal API) — pegado a su feature, no en un Controllers/ separado
    public static void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapPost("/api/clientes", async (Command cmd, ISender sender, CancellationToken ct) =>
        {
            var id = await sender.Send(cmd, ct);
            return Results.Created($"/api/clientes/{id}", new { id });
        })
        .WithName("RegistrarCliente")
        .WithTags("Clientes")
        .ProducesValidationProblem();
    }
}
```

### Slice de query: puede ser radicalmente simple

```csharp
public static class ObtenerCliente
{
    public record Query(Guid Id) : IRequest<Response?>;

    // Response: el contrato de salida definido aquí mismo
    public record Response(
        Guid Id,
        string Nombre,
        string Email,
        int TotalPedidos,
        decimal ValorTotalCompras);

    public class Handler(AppDbContext db) : IRequestHandler<Query, Response?>
    {
        public async Task<Response?> Handle(Query query, CancellationToken ct)
        {
            // Query directa optimizada para ESTA pantalla específica
            // Sin mapeo a dominio y de vuelta — no necesario para una lectura
            return await db.Clientes
                .Where(c => c.Id == query.Id)
                .Select(c => new Response(
                    c.Id,
                    c.Nombre,
                    c.Email,
                    c.Pedidos.Count,
                    c.Pedidos.Sum(p => p.Total)))
                .FirstOrDefaultAsync(ct);
        }
    }

    public static void MapEndpoint(IEndpointRouteBuilder app)
    {
        app.MapGet("/api/clientes/{id:guid}", async (Guid id, ISender sender, CancellationToken ct) =>
        {
            var result = await sender.Send(new Query(id), ct);
            return result is null ? Results.NotFound() : Results.Ok(result);
        });
    }
}
```

## El registro automático de endpoints

```csharp
// Program.cs — registra todos los endpoints automáticamente
var app = builder.Build();

// Reflection: encuentra todas las clases que tienen MapEndpoint
var featureTypes = Assembly.GetExecutingAssembly()
    .GetTypes()
    .Where(t => t.IsClass && !t.IsAbstract)
    .Where(t => t.GetMethod("MapEndpoint", BindingFlags.Public | BindingFlags.Static) is not null);

foreach (var type in featureTypes)
    type.GetMethod("MapEndpoint")!.Invoke(null, [app]);

// O con una interfaz explícita (más claro):
public interface IEndpoint
{
    static abstract void MapEndpoint(IEndpointRouteBuilder app);
}

// Los slices implementan la interfaz
public static class RegistrarCliente : IEndpoint { ... }

// Registro
foreach (var endpointType in GetTypes<IEndpoint>())
    endpointType.GetMethod(nameof(IEndpoint.MapEndpoint))!.Invoke(null, [app]);
```

## Compartir código entre slices

Vertical Slice no prohíbe compartir código — prohíbe el acoplamiento innecesario. Hay dos tipos de código compartido válidos:

### 1. Código de infraestructura cross-cutting

```csharp
// Shared/Behaviors/ — se aplica a todos los slices mediante el pipeline de MediatR
public class ValidationBehavior<TRequest, TResponse>(IEnumerable<IValidator<TRequest>> validators)
    : IPipelineBehavior<TRequest, TResponse>
    where TRequest : IRequest<TResponse>
{
    public async Task<TResponse> Handle(
        TRequest request, RequestHandlerDelegate<TResponse> next, CancellationToken ct)
    {
        var context = new ValidationContext<TRequest>(request);
        var failures = validators
            .Select(v => v.Validate(context))
            .SelectMany(r => r.Errors)
            .Where(f => f is not null)
            .ToList();

        if (failures.Count > 0)
            throw new ValidationException(failures);

        return await next();
    }
}

// Logging, auditoría, performance — misma idea
public class LoggingBehavior<TRequest, TResponse>(ILogger<TRequest> logger)
    : IPipelineBehavior<TRequest, TResponse>
    where TRequest : IRequest<TResponse>
{
    public async Task<TResponse> Handle(
        TRequest request, RequestHandlerDelegate<TResponse> next, CancellationToken ct)
    {
        logger.LogInformation("Handling {RequestType}", typeof(TRequest).Name);
        var response = await next();
        logger.LogInformation("Handled {RequestType}", typeof(TRequest).Name);
        return response;
    }
}
```

### 2. Abstracciones de dominio que múltiples slices necesitan

```csharp
// Shared/Domain/ — conceptos de negocio reales, no capas técnicas
public class Cliente
{
    public Guid Id { get; set; }
    public string Nombre { get; set; } = "";
    public string Email { get; set; } = "";
    // Solo los campos que pertenecen al dominio compartido
}

// Las entidades NO son compartidas por arquitectura — son compartidas porque
// el negocio genuinamente las comparte entre operaciones.
```

## Estructura de carpetas recomendada

```
src/
├── Features/
│   ├── Clientes/
│   │   ├── RegistrarCliente.cs      ← command + handler + validator + endpoint
│   │   ├── ObtenerCliente.cs
│   │   ├── ListarClientes.cs
│   │   ├── ActualizarCliente.cs
│   │   └── EliminarCliente.cs
│   ├── Pedidos/
│   │   ├── CrearPedido.cs
│   │   ├── ConfirmarPedido.cs
│   │   ├── CancelarPedido.cs
│   │   └── ObtenerPedido.cs
│   └── Reportes/
│       ├── ReporteVentasMensuales.cs
│       └── ResumenClienteTop.cs
│
├── Shared/
│   ├── Domain/
│   │   ├── Cliente.cs               ← entidades compartidas
│   │   └── Pedido.cs
│   ├── Infrastructure/
│   │   ├── AppDbContext.cs
│   │   └── EmailService.cs
│   └── Behaviors/
│       ├── ValidationBehavior.cs
│       └── LoggingBehavior.cs
│
└── Program.cs
```

## Cuando un slice crece: sub-slices

Si `ConfirmarPedido` tiene mucha lógica, la divides en clases dentro del mismo namespace, no en capas:

```csharp
// Features/Pedidos/ConfirmarPedido/
//   ConfirmarPedidoCommand.cs
//   ConfirmarPedidoHandler.cs     ← orquesta los pasos
//   ConfirmarPedidoValidator.cs
//   ConfirmarPedidoEndpoint.cs
//   VerificadorStock.cs           ← paso interno del slice
//   CalculadorDescuento.cs        ← paso interno del slice
//   NotificadorConfirmacion.cs    ← paso interno del slice

// El handler coordina:
public class ConfirmarPedidoHandler(
    VerificadorStock stock,
    CalculadorDescuento descuentos,
    NotificadorConfirmacion notificador,
    AppDbContext db) : IRequestHandler<ConfirmarPedidoCommand, ConfirmacionDto>
{
    public async Task<ConfirmacionDto> Handle(ConfirmarPedidoCommand cmd, CancellationToken ct)
    {
        var pedido = await db.Pedidos.Include(p => p.Lineas)
            .FirstOrDefaultAsync(p => p.Id == cmd.PedidoId, ct)
            ?? throw new NotFoundException(cmd.PedidoId);

        await stock.VerificarDisponibilidadAsync(pedido.Lineas, ct);
        var descuento = await descuentos.CalcularAsync(pedido, ct);
        pedido.Confirmar(descuento);
        await db.SaveChangesAsync(ct);
        await notificador.EnviarAsync(pedido, ct);

        return ConfirmacionDto.Desde(pedido);
    }
}
```

## Vertical Slice vs Clean Architecture

| | Vertical Slice | Clean Architecture |
|---|---|---|
| Organización | Por feature (vertical) | Por capa (horizontal) |
| Acoplamiento | Alto dentro del slice, bajo entre slices | Bajo entre capas, medio entre features |
| Consistencia | Cada slice puede tener su propio patrón | Todas las features siguen el mismo patrón |
| Overhead | Mínimo para CRUD y features simples | Mayor setup, beneficio en dominio complejo |
| Localidad del cambio | Una feature vive en una carpeta | Una feature toca N capas |
| Reglas de dominio | Puede dispersarse entre slices | Centralizada en la capa Domain |
| Cuándo brilla | APIs con muchas operaciones CRUD + alguna lógica | Dominio rico con reglas de negocio complejas |

**Regla práctica**: si el 70% de tus operaciones son CRUD y el 30% tienen lógica compleja, usa Vertical Slice con dominio enriquecido solo donde lo necesitas. Si el 70% tiene reglas de negocio complejas, Clean Architecture te da más estructura.

## No son mutuamente excluyentes

Puedes combinar ambas. Vertical Slice para la organización de features + Clean Architecture para el dominio:

```
Features/
├── ConfirmarPedido/
│   ├── ConfirmarPedidoHandler.cs   ← orquesta el dominio (uso de use case)
│   └── ConfirmarPedidoEndpoint.cs
│
Domain/                             ← dominio compartido (reglas de negocio)
│   ├── Pedido.cs
│   └── LineaPedido.cs
│
Infrastructure/                     ← implementaciones concretas
    ├── AppDbContext.cs
    └── Repositories/
```

Jimmy Bogard (autor de MediatR) recomienda esta combinación: Vertical Slice como guía organizacional, dominio rico cuando el negocio lo justifica.
