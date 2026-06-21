---
title: "Arquitectura Hexagonal (Ports & Adapters)"
description: "El hexágono, puertos como contratos y adaptadores como implementaciones — cómo aislar el núcleo de la aplicación del mundo exterior."
topic: "Arquitecturas de Aplicación"
tags: ["hexagonal", "ports-adapters", "arquitectura", "alistair-cockburn", "adaptadores", "puertos"]
date: 2026-06-20
order: 5
---

## El origen

Alistair Cockburn describió la Arquitectura Hexagonal en 2005 con una idea simple: el núcleo de la aplicación no debería saber si está siendo llamado por un usuario humano, un test automatizado, otra aplicación o un proceso batch. Tampoco debería saber si persiste en PostgreSQL, MongoDB o un archivo JSON.

El nombre "hexagonal" no tiene significado matemático — el hexágono es solo una representación visual que comunica que hay múltiples puntos de entrada y salida, y que todos son equivalentes desde el punto de vista del núcleo.

También se llama **Ports & Adapters** que describe mejor la mecánica: el núcleo expone *puertos* (interfaces) y el mundo exterior provee *adaptadores* (implementaciones).

## La estructura

```
                  HTTP Request    Test    CLI
                       │           │      │
                       ▼           ▼      ▼
               ┌───────────────────────────────┐
               │      Primary Adapters         │
               │  (Controllers, Test Doubles,  │
               │   CLI Handlers)               │
               └─────────────┬─────────────────┘
                             │ llaman a
                             ▼
               ┌─────────────────────────────────┐
               │                                 │
               │    ╔═══════════════════════╗    │
               │    ║                       ║    │
               │    ║  Application Core     ║    │
               │    ║                       ║    │
               │    ║  (Domain + Use Cases) ║    │
               │    ║                       ║    │
               │    ╚═══════════════════════╝    │
               │                                 │
               └─────────────┬─────────────────┘
                             │ llaman a
                             ▼
               ┌───────────────────────────────┐
               │      Secondary Adapters       │
               │  (Repositories, Email,        │
               │   Message Bus, External APIs) │
               └───────────────────────────────┘
                       │           │      │
                       ▼           ▼      ▼
                  PostgreSQL    SMTP   Kafka
```

## Puertos: los contratos del núcleo

Un **puerto** es simplemente una interfaz. Define *qué* necesita o expone el núcleo sin especificar el *cómo*.

Hay dos tipos:

### Puertos primarios (Driving Ports)
Definen *cómo se puede usar* el núcleo de la aplicación. Son las APIs que el núcleo expone.

```csharp
// Puerto primario — cómo el mundo externo puede usar la aplicación
public interface IGestorPrestamos
{
    Task<PrestamoDto> SolicitarPrestamoAsync(SolicitudPrestamo solicitud, CancellationToken ct);
    Task<EstadoPrestamoDto> ConsultarEstadoAsync(Guid prestamoId, CancellationToken ct);
    Task AprobarPrestamoAsync(Guid prestamoId, string aprobadoPor, CancellationToken ct);
    Task RechazarPrestamoAsync(Guid prestamoId, string motivo, CancellationToken ct);
}
```

### Puertos secundarios (Driven Ports)
Definen *qué necesita* el núcleo del mundo exterior. Son los contratos que las implementaciones externas deben cumplir.

```csharp
// Puertos secundarios — lo que el núcleo necesita del mundo exterior
public interface IPrestamoRepository
{
    Task<Prestamo?> ObtenerAsync(Guid id, CancellationToken ct = default);
    Task GuardarAsync(Prestamo prestamo, CancellationToken ct = default);
    Task<IReadOnlyList<Prestamo>> ObtenerPendientesAsync(CancellationToken ct = default);
}

public interface ICalificadorCredito
{
    Task<CalificacionCredito> CalificarAsync(Guid clienteId, decimal monto, CancellationToken ct);
}

public interface INotificadorCliente
{
    Task NotificarAprobacionAsync(Guid clienteId, decimal monto, CancellationToken ct);
    Task NotificarRechazoAsync(Guid clienteId, string motivo, CancellationToken ct);
}
```

## El núcleo de la aplicación

El núcleo implementa los puertos primarios y usa los puertos secundarios:

```csharp
// Application Core — implementa IGestorPrestamos, usa los puertos secundarios
public class GestorPrestamos(
    IPrestamoRepository repositorio,
    ICalificadorCredito calificador,
    INotificadorCliente notificador) : IGestorPrestamos
{
    public async Task<PrestamoDto> SolicitarPrestamoAsync(
        SolicitudPrestamo solicitud, CancellationToken ct)
    {
        // Regla de dominio: montos entre 1.000 y 500.000
        if (solicitud.Monto is < 1_000 or > 500_000)
            throw new ReglaDeNegocioException("El monto debe estar entre 1.000 y 500.000");

        // Puerto secundario: calificar al cliente
        var calificacion = await calificador.CalificarAsync(solicitud.ClienteId, solicitud.Monto, ct);

        var prestamo = Prestamo.Crear(
            solicitud.ClienteId,
            solicitud.Monto,
            solicitud.PlazoMeses,
            calificacion);

        await repositorio.GuardarAsync(prestamo, ct);

        return PrestamoDto.Desde(prestamo);
    }

    public async Task AprobarPrestamoAsync(Guid prestamoId, string aprobadoPor, CancellationToken ct)
    {
        var prestamo = await repositorio.ObtenerAsync(prestamoId, ct)
            ?? throw new EntidadNoEncontradaException(prestamoId);

        prestamo.Aprobar(aprobadoPor);  // regla de dominio
        await repositorio.GuardarAsync(prestamo, ct);

        // Puerto secundario: notificar
        await notificador.NotificarAprobacionAsync(prestamo.ClienteId, prestamo.Monto, ct);
    }

    public async Task RechazarPrestamoAsync(Guid prestamoId, string motivo, CancellationToken ct)
    {
        var prestamo = await repositorio.ObtenerAsync(prestamoId, ct)
            ?? throw new EntidadNoEncontradaException(prestamoId);

        prestamo.Rechazar(motivo);
        await repositorio.GuardarAsync(prestamo, ct);

        await notificador.NotificarRechazoAsync(prestamo.ClienteId, motivo, ct);
    }

    public async Task<EstadoPrestamoDto> ConsultarEstadoAsync(Guid prestamoId, CancellationToken ct)
    {
        var prestamo = await repositorio.ObtenerAsync(prestamoId, ct)
            ?? throw new EntidadNoEncontradaException(prestamoId);
        return EstadoPrestamoDto.Desde(prestamo);
    }
}
```

## Adaptadores: las implementaciones concretas

### Adaptadores primarios (llaman al núcleo)

```csharp
// Adaptador primario: HTTP Controller
[ApiController, Route("api/prestamos")]
public class PrestamosController(IGestorPrestamos gestor) : ControllerBase
{
    [HttpPost]
    public async Task<IActionResult> Solicitar(
        SolicitudPrestamoRequest req, CancellationToken ct)
    {
        var dto = await gestor.SolicitarPrestamoAsync(
            new SolicitudPrestamo(User.GetClienteId(), req.Monto, req.PlazoMeses), ct);
        return Created($"/api/prestamos/{dto.Id}", dto);
    }

    [HttpPost("{id}/aprobar")]
    public async Task<IActionResult> Aprobar(Guid id, CancellationToken ct)
    {
        await gestor.AprobarPrestamoAsync(id, User.GetNombre(), ct);
        return NoContent();
    }
}

// Adaptador primario: proceso batch (otro adaptador, mismo núcleo)
public class ProcesadorPrestamosPendientes(IGestorPrestamos gestor) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        // El núcleo no sabe si lo llama HTTP o un proceso batch
        // El puerto primario es el mismo
        await foreach (var pendiente in gestor.ObtenerPendientesAsync(ct))
            await gestor.EvaluarAutoAprobacionAsync(pendiente.Id, ct);
    }
}
```

### Adaptadores secundarios (implementan los puertos)

```csharp
// Adaptador secundario: repositorio con EF Core
public class EfPrestamoRepository(AppDbContext db) : IPrestamoRepository
{
    public async Task<Prestamo?> ObtenerAsync(Guid id, CancellationToken ct = default)
        => await db.Prestamos.Include(p => p.Historial).FirstOrDefaultAsync(p => p.Id == id, ct);

    public async Task GuardarAsync(Prestamo prestamo, CancellationToken ct = default)
    {
        if (db.Entry(prestamo).State == EntityState.Detached)
            db.Prestamos.Add(prestamo);
        await db.SaveChangesAsync(ct);
    }

    public async Task<IReadOnlyList<Prestamo>> ObtenerPendientesAsync(CancellationToken ct = default)
        => await db.Prestamos.Where(p => p.Estado == EstadoPrestamo.Pendiente).ToListAsync(ct);
}

// Adaptador secundario: calificador real con API externa
public class EquifaxCalificadorCredito(HttpClient http) : ICalificadorCredito
{
    public async Task<CalificacionCredito> CalificarAsync(
        Guid clienteId, decimal monto, CancellationToken ct)
    {
        var response = await http.PostAsJsonAsync("score", new { clienteId, monto }, ct);
        var result = await response.Content.ReadFromJsonAsync<EquifaxResponse>(ct);
        return new CalificacionCredito(result!.Score, result.RiesgoCategoria);
    }
}

// Adaptador secundario: notificador por email
public class SmtpNotificadorCliente(IEmailService email) : INotificadorCliente
{
    public Task NotificarAprobacionAsync(Guid clienteId, decimal monto, CancellationToken ct)
        => email.EnviarAsync(clienteId, "Préstamo aprobado", $"Tu préstamo de {monto:C} fue aprobado.", ct);

    public Task NotificarRechazoAsync(Guid clienteId, string motivo, CancellationToken ct)
        => email.EnviarAsync(clienteId, "Solicitud rechazada", motivo, ct);
}
```

## El beneficio clave: testabilidad total

El adaptador primario más valioso es el test. Puedes probar el 100% de la lógica de negocio sin HTTP, sin BD, sin servicios externos:

```csharp
public class GestorPrestamosTests
{
    // Adaptadores secundarios de test (Fakes, no Mocks)
    private readonly InMemoryPrestamoRepository _repositorio = new();
    private readonly CalificadorCreditoFake _calificador = new();
    private readonly NotificadorFake _notificador = new();

    // El núcleo real — sin frameworks
    private readonly IGestorPrestamos _gestor;

    public GestorPrestamosTests()
    {
        _gestor = new GestorPrestamos(_repositorio, _calificador, _notificador);
    }

    [Fact]
    public async Task Aprobar_prestamo_notifica_al_cliente()
    {
        var prestamoId = await CrearPrestamoAsync(monto: 10_000);

        await _gestor.AprobarPrestamoAsync(prestamoId, "analista@banco.com", CancellationToken.None);

        var prestamo = await _repositorio.ObtenerAsync(prestamoId, default);
        Assert.Equal(EstadoPrestamo.Aprobado, prestamo!.Estado);
        Assert.Single(_notificador.AprobacionesEnviadas);
    }

    [Fact]
    public async Task Solicitar_con_monto_fuera_de_rango_lanza_excepcion()
    {
        var solicitud = new SolicitudPrestamo(Guid.NewGuid(), Monto: 999, PlazoMeses: 12);

        await Assert.ThrowsAsync<ReglaDeNegocioException>(
            () => _gestor.SolicitarPrestamoAsync(solicitud, CancellationToken.None));
    }

    [Fact]
    public async Task Calificacion_baja_deja_prestamo_en_revision_manual()
    {
        _calificador.ForzarCalificacion(Score: 320, Riesgo: "Alto");
        var prestamoId = await CrearPrestamoAsync(monto: 50_000);

        var estado = await _gestor.ConsultarEstadoAsync(prestamoId, CancellationToken.None);

        Assert.Equal("Revision", estado.Estado);
    }
}

// Fake de repositorio — implementa el puerto secundario en memoria
public class InMemoryPrestamoRepository : IPrestamoRepository
{
    private readonly Dictionary<Guid, Prestamo> _store = [];

    public Task<Prestamo?> ObtenerAsync(Guid id, CancellationToken ct = default)
        => Task.FromResult(_store.GetValueOrDefault(id));

    public Task GuardarAsync(Prestamo p, CancellationToken ct = default)
    {
        _store[p.Id] = p;
        return Task.CompletedTask;
    }

    public Task<IReadOnlyList<Prestamo>> ObtenerPendientesAsync(CancellationToken ct = default)
        => Task.FromResult<IReadOnlyList<Prestamo>>(_store.Values.Where(p => p.Estado == EstadoPrestamo.Pendiente).ToList());
}
```

## Estructura de carpetas

```
src/
├── Core/                           ← el hexágono
│   ├── Domain/
│   │   ├── Prestamo.cs             ← entidad con reglas
│   │   ├── CalificacionCredito.cs  ← value object
│   │   └── EstadoPrestamo.cs
│   ├── Ports/
│   │   ├── Driving/                ← puertos primarios
│   │   │   └── IGestorPrestamos.cs
│   │   └── Driven/                 ← puertos secundarios
│   │       ├── IPrestamoRepository.cs
│   │       ├── ICalificadorCredito.cs
│   │       └── INotificadorCliente.cs
│   └── Application/
│       └── GestorPrestamos.cs      ← implementa puertos primarios, usa secundarios
│
├── Adapters/
│   ├── Primary/                    ← adaptadores primarios
│   │   ├── Http/
│   │   │   └── PrestamosController.cs
│   │   └── Batch/
│   │       └── ProcesadorPendientes.cs
│   └── Secondary/                  ← adaptadores secundarios
│       ├── Persistence/
│       │   ├── AppDbContext.cs
│       │   └── EfPrestamoRepository.cs
│       ├── ExternalApis/
│       │   └── EquifaxCalificadorCredito.cs
│       └── Messaging/
│           └── SmtpNotificadorCliente.cs
│
└── Composition/
    └── Program.cs                  ← conecta puertos con adaptadores
```

## Hexagonal vs Clean Architecture

Ambas arquitecturas comparten el mismo principio fundamental: proteger el núcleo de los detalles externos. La diferencia es de énfasis:

| | Hexagonal | Clean Architecture |
|---|---|---|
| Énfasis | Simetría de puertos: múltiples entradas y salidas equivalentes | Capas concéntricas con regla de dependencia estricta |
| Terminología | Ports & Adapters, Driving/Driven | Domain, Application, Infrastructure, Presentation |
| Organización | Por tipo de adaptador (primario/secundario) | Por capa (de dentro a fuera) |
| Testing | El test como adaptador primario de primera clase | Testing a nivel de use case con mocks |
| Granularidad | Un puerto por capacidad de negocio | Interfaces más granulares por repositorio/servicio |

En la práctica se complementan: muchos proyectos usan la organización en capas de Clean Architecture con la terminología de Ports & Adapters de Hexagonal.
