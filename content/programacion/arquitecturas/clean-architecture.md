---
title: "Clean Architecture"
description: "La regla de dependencia, capas concéntricas, separación entre dominio y detalles de infraestructura, y cuándo aplicarla."
topic: "Arquitecturas de Aplicación"
tags: ["clean-architecture", "arquitectura", "dominio", "capas", "dependency-rule", "solid"]
date: 2026-06-20
order: 4
---

## El problema que resuelve

Las arquitecturas en capas tradicionales (N-Tier) organizan el código por *tipo técnico*: presentación → negocio → datos. El problema es que la capa de negocio depende de la capa de datos — la base de datos dicta la forma del dominio.

```
Arquitectura N-Tier tradicional:
┌─────────────────────────────┐
│      Presentation Layer     │ ← UI, controllers
└────────────┬────────────────┘
             │ depende de ↓
┌────────────▼────────────────┐
│      Business Layer         │ ← lógica de negocio
└────────────┬────────────────┘
             │ depende de ↓
┌────────────▼────────────────┐
│       Data Layer            │ ← SQL, ORM, BD
└─────────────────────────────┘

Problema: Business Layer conoce la BD. Si cambias de SQL a NoSQL,
tienes que reescribir la capa de negocio.
```

Clean Architecture invierte esta dependencia: el dominio está al centro y no depende de nada externo.

## La regla de dependencia

**Las dependencias del código fuente solo pueden apuntar hacia adentro.**

Una capa interna no puede mencionar nada de una capa externa: ni clases, ni funciones, ni variables, ni frameworks. La dirección de la dependencia es siempre hacia el centro.

```
Clean Architecture — capas concéntricas:

         ┌───────────────────────────────────────┐
         │         Frameworks & Drivers          │  ← capa externa
         │  (ASP.NET, EF Core, Kafka, SMTP...)   │
         │  ┌─────────────────────────────────┐  │
         │  │        Interface Adapters        │  │
         │  │  (Controllers, Repositories,     │  │
         │  │   Presenters, Gateways)          │  │
         │  │  ┌───────────────────────────┐  │  │
         │  │  │    Application / Use Cases │  │  │
         │  │  │  (orquesta el dominio para │  │  │
         │  │  │   cumplir casos de uso)    │  │  │
         │  │  │  ┌─────────────────────┐  │  │  │
         │  │  │  │       Domain        │  │  │  │
         │  │  │  │  (Entities, Rules,  │  │  │  │
         │  │  │  │   Value Objects)    │  │  │  │
         │  │  │  └─────────────────────┘  │  │  │
         │  │  └───────────────────────────┘  │  │
         │  └─────────────────────────────────┘  │
         └───────────────────────────────────────┘

Todas las flechas apuntan hacia el centro. Nunca hacia afuera.
```

## Las cuatro capas

### 1. Domain (Entities)

El núcleo del sistema. Contiene las reglas de negocio que aplican independientemente de si la aplicación es web, CLI o batch. No importa si la BD es SQL Server o MongoDB.

**Lo que vive aquí:**
- Entidades con identidad y reglas propias
- Value Objects (sin identidad, igualdad por valor)
- Domain Events (algo importante ocurrió)
- Reglas de validación de dominio
- Interfaces que serán implementadas por capas externas

**Lo que NO vive aquí:**
- Nada de Entity Framework, NHibernate, Dapper
- Nada de ASP.NET, MediatR, Serilog
- Nada de HttpClient, SMTP, Azure SDK

```csharp
// Domain — sin dependencias externas
public class Cuenta
{
    public Guid Id           { get; private set; }
    public string Titular    { get; private set; }
    public decimal Saldo     { get; private set; }
    public bool EstaActiva   { get; private set; } = true;

    private readonly List<Movimiento> _movimientos = [];
    public IReadOnlyList<Movimiento> Movimientos => _movimientos.AsReadOnly();

    public static Cuenta Abrir(string titular, decimal saldoInicial)
    {
        if (string.IsNullOrWhiteSpace(titular))
            throw new DomainException("El titular no puede estar vacío");
        if (saldoInicial < 0)
            throw new DomainException("El saldo inicial no puede ser negativo");

        return new Cuenta
        {
            Id = Guid.NewGuid(),
            Titular = titular,
            Saldo = saldoInicial
        };
    }

    public void Depositar(decimal cantidad)
    {
        if (!EstaActiva)
            throw new DomainException("La cuenta está cerrada");
        if (cantidad <= 0)
            throw new DomainException("La cantidad debe ser positiva");

        Saldo += cantidad;
        _movimientos.Add(Movimiento.Credito(cantidad, Saldo));
    }

    public void Retirar(decimal cantidad)
    {
        if (!EstaActiva)
            throw new DomainException("La cuenta está cerrada");
        if (cantidad <= 0)
            throw new DomainException("La cantidad debe ser positiva");
        if (cantidad > Saldo)
            throw new DomainException("Fondos insuficientes");

        Saldo -= cantidad;
        _movimientos.Add(Movimiento.Debito(cantidad, Saldo));
    }

    public void Cerrar()
    {
        if (!EstaActiva)
            throw new DomainException("La cuenta ya está cerrada");
        if (Saldo > 0)
            throw new DomainException("No se puede cerrar una cuenta con saldo positivo");
        EstaActiva = false;
    }
}
```

### 2. Application / Use Cases

Orquesta el dominio para cumplir casos de uso concretos. Sabe *qué* hacer pero no *cómo* persistir, enviar emails o llamar APIs externas — para eso define **interfaces** que las capas externas implementarán.

```csharp
// Application — solo depende de Domain

// Contrato definido aquí, implementado en Infrastructure
public interface ICuentaRepository
{
    Task<Cuenta?> ObtenerAsync(Guid id, CancellationToken ct = default);
    Task GuardarAsync(Cuenta cuenta, CancellationToken ct = default);
}

public interface INotificacionService
{
    Task EnviarConfirmacionAsync(string email, string mensaje, CancellationToken ct);
}

// Caso de uso: Transferir dinero entre cuentas
public class TransferirDineroUseCase(
    ICuentaRepository cuentas,
    INotificacionService notificaciones,
    IUnitOfWork uow)
{
    public async Task<TransferenciaResultado> EjecutarAsync(
        Guid origenId, Guid destinoId, decimal cantidad, CancellationToken ct)
    {
        var origen  = await cuentas.ObtenerAsync(origenId, ct)
            ?? throw new NotFoundException($"Cuenta {origenId} no encontrada");
        var destino = await cuentas.ObtenerAsync(destinoId, ct)
            ?? throw new NotFoundException($"Cuenta {destinoId} no encontrada");

        // El dominio aplica las reglas (fondos suficientes, cuenta activa, etc.)
        origen.Retirar(cantidad);
        destino.Depositar(cantidad);

        await cuentas.GuardarAsync(origen, ct);
        await cuentas.GuardarAsync(destino, ct);
        await uow.CommitAsync(ct);

        await notificaciones.EnviarConfirmacionAsync(
            origen.Email,
            $"Transferencia de {cantidad:C} a cuenta {destinoId} completada",
            ct);

        return new TransferenciaResultado(origenId, destinoId, cantidad, DateTime.UtcNow);
    }
}
```

### 3. Interface Adapters

Convierte los datos del formato conveniente para los casos de uso al formato conveniente para frameworks externos, y viceversa. Aquí viven los **controllers**, **repositorios**, **presenters** y **mappers**.

```csharp
// Interface Adapters — traduce entre mundo externo y casos de uso

// Controller: de HTTP a caso de uso
[ApiController, Route("api/cuentas")]
public class CuentasController(TransferirDineroUseCase transferir) : ControllerBase
{
    [HttpPost("{id}/transferencias")]
    public async Task<IActionResult> Transferir(
        Guid id, TransferenciaRequest req, CancellationToken ct)
    {
        var resultado = await transferir.EjecutarAsync(id, req.DestinoId, req.Cantidad, ct);
        return Ok(new TransferenciaResponse(resultado.Id, resultado.FechaEjecucion));
    }
}

// Repository: de Domain interface a EF Core concreto
public class EfCuentaRepository(AppDbContext db) : ICuentaRepository
{
    public async Task<Cuenta?> ObtenerAsync(Guid id, CancellationToken ct = default)
        => await db.Cuentas.Include(c => c.Movimientos).FirstOrDefaultAsync(c => c.Id == id, ct);

    public async Task GuardarAsync(Cuenta cuenta, CancellationToken ct = default)
        => db.Cuentas.Update(cuenta);
}
```

### 4. Frameworks & Drivers

La capa más externa: EF Core, ASP.NET Core, Kafka, Serilog, Azure SDK. Son detalles de implementación. Esta capa sabe cómo hablar con el mundo exterior pero no sabe nada del dominio.

```csharp
// Program.cs — conecta todas las capas
var builder = WebApplication.CreateBuilder(args);

builder.Services
    .AddDbContext<AppDbContext>(opts =>
        opts.UseSqlServer(builder.Configuration.GetConnectionString("Default")))
    .AddScoped<ICuentaRepository, EfCuentaRepository>()
    .AddScoped<INotificacionService, SmtpNotificacionService>()
    .AddScoped<IUnitOfWork>(sp => sp.GetRequiredService<AppDbContext>())
    .AddScoped<TransferirDineroUseCase>()
    .AddControllers();
```

## Inversión de dependencias: el mecanismo clave

El Domain define una interfaz (`ICuentaRepository`). Infrastructure la implementa (`EfCuentaRepository`). La **dirección de dependencia del código fuente** va de Infrastructure → Domain, aunque en tiempo de ejecución sea el Use Case el que llama al repositorio.

```
Tiempo de compilación (dependencias del código):
  Domain define:          ICuentaRepository  ←─── EfCuentaRepository (Infrastructure)
  Application usa:        ICuentaRepository

Tiempo de ejecución (flujo de control):
  UseCase → ICuentaRepository → [EF Core → SQL Server]

La dependencia del código apunta al revés del flujo de control.
Este es el Dependency Inversion Principle aplicado a la arquitectura.
```

## Clean Architecture vs N-Tier tradicional

| | N-Tier Tradicional | Clean Architecture |
|---|---|---|
| Organización | Por tipo técnico (UI / BL / DAL) | Por regla de dependencia (dominio al centro) |
| Dependencias | Presentación → Negocio → Datos | Todo → Dominio, nada sale del dominio |
| BD | El ORM influye en el modelo de dominio | El dominio ignora la BD |
| Testing | Difícil sin la BD real | El dominio y use cases se testean sin BD |
| Cambio de BD | Afecta la capa de negocio | Solo afecta Infrastructure |
| Complejidad | Menor para proyectos pequeños | Mayor setup inicial, más mantenible a largo plazo |

## Cuándo usarla

**Sí tiene sentido cuando:**
- El dominio tiene lógica de negocio no trivial (reglas, flujos, validaciones de negocio).
- El proyecto va a vivir más de 2 años y el equipo va a crecer.
- Necesitas testear la lógica de negocio de forma aislada.
- Es posible que la BD, el framework web o servicios externos cambien.

**No tiene sentido cuando:**
- La aplicación es mayoritariamente CRUD sin lógica de negocio.
- Es un proyecto de corta duración o prototipo.
- El equipo es de 1-2 personas y la sobrecarga de capas es mayor al beneficio.
- **En esos casos, un N-Tier simple o Vertical Slice son mejores.**

## El error más común

Crear las carpetas correctas pero romper la regla de dependencia:

```csharp
// ❌ La entidad de dominio depende de EF Core — viola la regla de dependencia
using Microsoft.EntityFrameworkCore; // ← esto no debería estar en Domain

[Table("Cuentas")] // ← anotación de EF Core en el dominio
public class Cuenta
{
    [Key]
    public Guid Id { get; set; }  // setter público para EF
    ...
}

// ✅ El dominio no sabe nada de EF Core
// La configuración de EF se hace en Infrastructure
public class CuentaConfiguration : IEntityTypeConfiguration<Cuenta>
{
    public void Configure(EntityTypeBuilder<Cuenta> builder)
    {
        builder.ToTable("Cuentas");
        builder.HasKey(c => c.Id);
        builder.Property(c => c.Saldo).HasPrecision(18, 2);
        // EF accede a los private setters mediante reflection o backing fields
    }
}
```

La arquitectura está en las dependencias, no en los nombres de las carpetas.
