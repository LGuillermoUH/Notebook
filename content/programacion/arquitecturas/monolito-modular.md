---
title: "Monolito Modular"
description: "Cómo construir un sistema escalable manteniendo los límites del dominio bien definidos dentro de un único proceso — la alternativa seria a los microservices."
topic: "Arquitecturas de Aplicación"
tags: ["monolito-modular", "modular-monolith", "bounded-context", "arquitectura", "módulos", "ddd"]
date: 2026-06-20
order: 7
---

## El monolito no está muerto

El relato de la industria es que los monolitos son el pasado y los microservices el futuro. La realidad es más matizada. Amazon, Netflix y Shopify empezaron con monolitos. Shopify sigue operando con un monolito modular que procesa miles de millones en transacciones. Stack Overflow también.

El problema nunca fue el monolito. El problema fue el **monolito desordenado** — código sin límites claros donde todo depende de todo, imposible de modificar sin efectos secundarios.

Un **Monolito Modular** toma lo mejor de ambos mundos: la simplicidad operacional del monolito y los límites claros del diseño orientado al dominio.

```
Monolito Desordenado (Big Ball of Mud):
┌────────────────────────────────────────┐
│                                        │
│  Usuarios ←──────→ Pedidos            │
│      ↕                  ↕             │
│  Pagos  ←──────→ Inventario           │
│      ↕                  ↕             │
│  Envíos ←──────→ Reportes             │
│                                        │
│  Todo conoce a todo. Cambiar una       │
│  clase puede romper cualquier otra.    │
└────────────────────────────────────────┘

Monolito Modular:
┌────────────────────────────────────────┐
│ ┌──────────┐  ┌──────────┐            │
│ │ Módulo   │  │ Módulo   │            │
│ │ Usuarios │  │ Pedidos  │            │
│ │          │  │          │            │
│ │ BD propia│  │ BD propia│            │
│ └────┬─────┘  └────┬─────┘            │
│      │  contratos  │                  │
│      └──────────────┘                 │
│                                        │
│  Los módulos se comunican a través     │
│  de interfaces públicas bien definidas │
│  — no acceden directamente a las BDs   │
│  ni clases internas del otro módulo.   │
└────────────────────────────────────────┘
```

## Los tres principios

### 1. Cada módulo es un Bounded Context

Un módulo corresponde a una capacidad de negocio bien definida. Tiene su propio modelo del dominio, su propio lenguaje y sus propios datos.

```csharp
// El concepto "Cliente" existe en varios módulos, pero con significados distintos

// Módulo Pedidos — solo le importa el cliente como quien compra
namespace Pedidos.Domain
{
    public record ClienteInfo(Guid Id, string Email, string DireccionEnvio);
}

// Módulo Fidelizacion — le importa el historial de puntos
namespace Fidelizacion.Domain
{
    public class ClienteFiel
    {
        public Guid ClienteId  { get; private set; }
        public int Puntos      { get; private set; }
        public NivelSocio Nivel { get; private set; }

        public void AcumularPuntos(decimal totalCompra) { ... }
        public bool PuedeRedimir(int puntos) => Puntos >= puntos && Nivel != NivelSocio.Suspendido;
    }
}

// Son el mismo "cliente" del mundo real, pero cada módulo
// tiene su propia representación optimizada para su responsabilidad.
// NO hay una clase Cliente compartida — eso crea acoplamiento invisible.
```

### 2. Cada módulo tiene datos propios

Los módulos no comparten tablas. Si el módulo Pedidos necesita el nombre del cliente, lo consulta a través de la API pública del módulo Usuarios, no haciendo un JOIN a la tabla de usuarios.

```csharp
// ❌ Prohibido — acceso directo a datos de otro módulo
public class PedidoHandler(AppDbContext db)
{
    public async Task Handle(CrearPedidoCommand cmd)
    {
        // JOIN entre tablas de módulos distintos — viola el límite del módulo
        var cliente = await db.Usuarios
            .Include(u => u.DireccionesEnvio)   // ← accediendo a datos del módulo Usuarios
            .FirstOrDefaultAsync(u => u.Id == cmd.ClienteId);
    }
}

// ✅ Correcto — comunicación a través de la API pública del módulo
public class PedidoHandler(IUsuariosModule usuarios)
{
    public async Task Handle(CrearPedidoCommand cmd)
    {
        var cliente = await usuarios.ObtenerClienteAsync(cmd.ClienteId);
        // Solo recibe lo que el módulo Usuarios decide exponer
    }
}
```

### 3. La comunicación entre módulos es explícita

Los módulos se comunican a través de contratos públicos: interfaces síncronas o eventos de integración. Nada de acceso directo a repositorios internos.

```csharp
// Cada módulo expone su "fachada pública"
namespace Usuarios.Public
{
    public interface IUsuariosModule
    {
        Task<ClienteDto?> ObtenerClienteAsync(Guid clienteId, CancellationToken ct = default);
        Task<bool> ExisteClienteAsync(Guid clienteId, CancellationToken ct = default);
        Task<DireccionDto?> ObtenerDireccionPrincipalAsync(Guid clienteId, CancellationToken ct = default);
    }

    // DTO público — lo que el módulo decide compartir, no su entidad interna
    public record ClienteDto(Guid Id, string Nombre, string Email);
    public record DireccionDto(string Calle, string Ciudad, string CodigoPostal, string Pais);
}

namespace Inventario.Public
{
    public interface IInventarioModule
    {
        Task<bool> HayStockAsync(Guid productoId, int cantidad, CancellationToken ct = default);
        Task ReservarStockAsync(Guid productoId, int cantidad, CancellationToken ct = default);
        Task LiberarReservaAsync(Guid reservaId, CancellationToken ct = default);
    }
}
```

## Estructura del proyecto

```
src/
├── Modules/
│   ├── Usuarios/
│   │   ├── Usuarios.Public/           ← interfaz pública del módulo
│   │   │   ├── IUsuariosModule.cs
│   │   │   └── Dtos/
│   │   │       └── ClienteDto.cs
│   │   └── Usuarios.Internal/         ← implementación privada
│   │       ├── Domain/
│   │       │   ├── Usuario.cs
│   │       │   └── DireccionEnvio.cs
│   │       ├── Application/
│   │       │   └── ObtenerClienteHandler.cs
│   │       ├── Infrastructure/
│   │       │   ├── UsuariosDbContext.cs
│   │       │   └── UsuarioRepository.cs
│   │       ├── Api/
│   │       │   └── UsuariosModuleRegistration.cs
│   │       └── UsuariosModuleImpl.cs   ← implementa IUsuariosModule
│   │
│   ├── Pedidos/
│   │   ├── Pedidos.Public/
│   │   │   └── IPedidosModule.cs
│   │   └── Pedidos.Internal/
│   │       ├── Domain/
│   │       ├── Application/
│   │       └── Infrastructure/
│   │
│   └── Inventario/
│       ├── Inventario.Public/
│       └── Inventario.Internal/
│
├── SharedKernel/                      ← tipos verdaderamente compartidos
│   ├── Events/
│   │   └── IIntegrationEvent.cs
│   ├── Exceptions/
│   │   ├── DomainException.cs
│   │   └── NotFoundException.cs
│   └── Types/
│       └── Pagination.cs
│
└── App/                               ← composición de módulos
    └── Program.cs
```

## Comunicación entre módulos: síncrona vs eventos

### Comunicación síncrona: para datos que necesitas ahora

```csharp
// Módulo Pedidos necesita verificar que el cliente existe ANTES de crear el pedido
// → comunicación síncrona

public class CrearPedidoHandler(
    IUsuariosModule usuarios,
    IInventarioModule inventario,
    IPedidoRepository repositorio)
    : IRequestHandler<CrearPedidoCommand, Guid>
{
    public async Task<Guid> Handle(CrearPedidoCommand cmd, CancellationToken ct)
    {
        // Verificación síncrona — necesito saber si el cliente existe ahora
        if (!await usuarios.ExisteClienteAsync(cmd.ClienteId, ct))
            throw new DomainException("El cliente no existe");

        // Verificación síncrona — no puedo crear el pedido sin confirmar el stock
        foreach (var linea in cmd.Lineas)
            if (!await inventario.HayStockAsync(linea.ProductoId, linea.Cantidad, ct))
                throw new DomainException($"Stock insuficiente para el producto {linea.ProductoId}");

        var pedido = Pedido.Crear(cmd.ClienteId, cmd.Lineas);
        await repositorio.GuardarAsync(pedido, ct);

        // Comunicación asíncrona para el resto
        return pedido.Id;
    }
}
```

### Comunicación asíncrona: eventos de integración

Los eventos de integración comunican que algo ocurrió en un módulo, para que otros módulos reaccionen de forma desacoplada:

```csharp
// SharedKernel/Events/
public interface IIntegrationEvent
{
    Guid EventId { get; }
    DateTime OccurredAt { get; }
}

// El módulo Pedidos publica este evento cuando confirma un pedido
// Vive en Pedidos.Public para que otros módulos puedan suscribirse
namespace Pedidos.Public.Events
{
    public record PedidoConfirmadoEvent(
        Guid EventId,
        DateTime OccurredAt,
        Guid PedidoId,
        Guid ClienteId,
        List<LineaEventDto> Lineas,
        decimal Total) : IIntegrationEvent;
}

// Módulo Inventario reacciona al evento
namespace Inventario.Internal.Application
{
    public class ReservarStockAlConfirmarPedido
        : INotificationHandler<PedidoConfirmadoEvent>
    {
        private readonly IInventarioRepository _repo;

        public async Task Handle(PedidoConfirmadoEvent evento, CancellationToken ct)
        {
            foreach (var linea in evento.Lineas)
                await _repo.ReservarAsync(linea.ProductoId, linea.Cantidad, evento.PedidoId, ct);
        }
    }
}

// Módulo Fidelización reacciona al mismo evento
namespace Fidelizacion.Internal.Application
{
    public class AcumularPuntosAlConfirmarPedido
        : INotificationHandler<PedidoConfirmadoEvent>
    {
        public async Task Handle(PedidoConfirmadoEvent evento, CancellationToken ct)
        {
            var cliente = await _clientesFielRepo.ObtenerAsync(evento.ClienteId, ct);
            cliente.AcumularPuntos(evento.Total);
            await _clientesFielRepo.GuardarAsync(cliente, ct);
        }
    }
}
```

## Base de datos: esquemas separados por módulo

En lugar de un esquema compartido, cada módulo tiene su propio esquema. En el mismo servidor de BD, pero con límites claros:

```csharp
// Módulo Usuarios — solo escribe en el esquema "usuarios"
public class UsuariosDbContext(DbContextOptions<UsuariosDbContext> opts) : DbContext(opts)
{
    public DbSet<Usuario> Usuarios => Set<Usuario>();
    public DbSet<DireccionEnvio> Direcciones => Set<DireccionEnvio>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        builder.HasDefaultSchema("usuarios");
        builder.ApplyConfigurationsFromAssembly(typeof(UsuariosDbContext).Assembly);
    }
}

// Módulo Pedidos — solo escribe en el esquema "pedidos"
public class PedidosDbContext(DbContextOptions<PedidosDbContext> opts) : DbContext(opts)
{
    public DbSet<Pedido> Pedidos => Set<Pedido>();
    public DbSet<LineaPedido> LineasPedido => Set<LineaPedido>();

    protected override void OnModelCreating(ModelBuilder builder)
    {
        builder.HasDefaultSchema("pedidos");
        builder.ApplyConfigurationsFromAssembly(typeof(PedidosDbContext).Assembly);
    }
}

// Cada módulo tiene sus migrations independientes
// dotnet ef migrations add Init --context UsuariosDbContext --project Usuarios.Internal
// dotnet ef migrations add Init --context PedidosDbContext  --project Pedidos.Internal
```

## Registro de módulos en Program.cs

```csharp
var builder = WebApplication.CreateBuilder(args);

// Cada módulo registra sus propias dependencias
builder.Services
    .AddUsuariosModule(builder.Configuration)
    .AddPedidosModule(builder.Configuration)
    .AddInventarioModule(builder.Configuration)
    .AddFidelizacionModule(builder.Configuration);

// Extension methods por módulo
public static class UsuariosModuleExtensions
{
    public static IServiceCollection AddUsuariosModule(
        this IServiceCollection services, IConfiguration config)
    {
        services
            .AddDbContext<UsuariosDbContext>(opts =>
                opts.UseSqlServer(config.GetConnectionString("Default")))
            .AddScoped<IUsuarioRepository, EfUsuarioRepository>()
            .AddScoped<IUsuariosModule, UsuariosModuleImpl>()
            .AddMediatR(cfg => cfg.RegisterServicesFromAssembly(typeof(UsuariosModuleExtensions).Assembly));

        return services;
    }
}
```

## Cuándo un monolito modular es la respuesta correcta

```
Tamaño del equipo       Complejidad del dominio    Recomendación
───────────────────────────────────────────────────────────────────
1–5 personas            Cualquiera                 Monolito modular
5–15 personas           Media–alta                 Monolito modular
5–15 personas           Muy alta con partes        Módulos selectivos
                        con escala muy distinta    como microservices
15+ personas            Alta, equipos autónomos    Microservices
```

**El monolito modular es superior a los microservices cuando:**
- El equipo no supera los 10–15 ingenieros de backend.
- Las transacciones cruzan frecuentemente los límites de módulo (difícil con microservices).
- No tienes DevOps maduro (CI/CD por servicio, service discovery, trazabilidad distribuida).
- El dominio no está bien entendido todavía — mejor entender los límites antes de distribuirlos.

## El camino a microservices

Un monolito modular bien construido es el mejor punto de partida para microservices. Cuando un módulo necesita escalar de forma independiente, lo extraes:

```
Paso 1: Monolito modular con módulos bien separados
┌─────────────────────────────────────────────┐
│  [Usuarios] [Pedidos] [Inventario] [Pagos]  │
│  Comunicación: interfaces en memoria        │
└─────────────────────────────────────────────┘

Paso 2: Extraer solo el módulo con requisitos de escala distintos
┌──────────────────────────────┐      ┌───────────────┐
│  [Usuarios] [Pedidos]        │      │  [Inventario] │ ← necesita escala propia
│  [Pagos]                     │ ←──→ │               │
│  Comunicación: interfaces    │ HTTP │  Su propia BD │
│  en memoria (para el resto)  │      └───────────────┘
└──────────────────────────────┘

Paso 3: A medida que el equipo crece, extrae más módulos
```

Extraer un módulo de un monolito bien diseñado requiere principalmente cambiar la comunicación (de interfaz en memoria a HTTP/mensajes). Si el módulo ya tiene sus propios datos y contratos públicos claros, la extracción es quirúrgica.

Comparado con extraer código de un monolito desordenado — que requiere rediseñar la mitad del sistema.

## Monolito Modular vs Microservices

| | Monolito Modular | Microservices |
|---|---|---|
| Despliegue | Un artefacto | N artefactos independientes |
| Transacciones | ACID entre módulos posible | Solo sagas/compensaciones |
| Latencia | Llamadas en memoria (microsegundos) | Red (milisegundos) |
| Debugging | Stack trace completo | Trazabilidad distribuida necesaria |
| Escala | Todo el proceso escala junto | Cada servicio escala independiente |
| Complejidad operacional | Baja | Alta (service mesh, discovery, etc.) |
| Complejidad de desarrollo | Media | Alta |
| Equipo necesario | 3–15 personas | 15+ personas |
| Cuando tiene sentido | Mayoría de sistemas B2B y SaaS | Organizaciones grandes con equipos autónomos |
