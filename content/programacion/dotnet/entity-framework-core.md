---
title: "Entity Framework Core"
description: "ORM de .NET: DbContext, Code First, migraciones, Fluent API, tracking, y optimizaciones de rendimiento."
topic: ".NET"
tags: ["csharp", "efcore", "orm", "sql", "dbcontext", "migraciones", "linq"]
date: 2026-06-12
order: 8
---

## Qué es EF Core

Entity Framework Core (EF Core) es el ORM (Object-Relational Mapper) oficial de .NET. Permite trabajar con bases de datos relacionales usando objetos C# en lugar de escribir SQL a mano. EF Core traduce LINQ a SQL en tiempo de ejecución.

Proveedores disponibles: SQL Server, PostgreSQL (Npgsql), MySQL, SQLite, Oracle, Cosmos DB y otros.

## Entidades y DbContext

```csharp
// Entidades — clases C# que mapean a tablas
public class Categoria
{
    public int Id { get; set; }
    public string Nombre { get; set; } = "";
    public string? Descripcion { get; set; }
    public List<Producto> Productos { get; set; } = [];
}

public class Producto
{
    public int Id { get; set; }
    public string Nombre { get; set; } = "";
    public decimal Precio { get; set; }
    public bool Activo { get; set; } = true;
    public DateTime CreadoEn { get; set; } = DateTime.UtcNow;

    // Clave foránea + propiedad de navegación
    public int CategoriaId { get; set; }
    public Categoria Categoria { get; set; } = null!;
}

// DbContext — la unidad de trabajo
public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

    public DbSet<Producto> Productos   => Set<Producto>();
    public DbSet<Categoria> Categorias => Set<Categoria>();

    protected override void OnModelCreating(ModelBuilder mb)
    {
        // Aplica todas las configuraciones IEntityTypeConfiguration del assembly
        mb.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);
    }
}
```

## Fluent API — configuración de mapeo

La Fluent API es más potente que los Data Annotations y separa la configuración de la entidad de dominio:

```csharp
// Infrastructure/Configurations/ProductoConfiguration.cs
public class ProductoConfiguration : IEntityTypeConfiguration<Producto>
{
    public void Configure(EntityTypeBuilder<Producto> builder)
    {
        builder.ToTable("Productos");

        builder.HasKey(p => p.Id);

        builder.Property(p => p.Nombre)
            .IsRequired()
            .HasMaxLength(200);

        builder.Property(p => p.Precio)
            .HasColumnType("decimal(18,2)")
            .IsRequired();

        builder.Property(p => p.CreadoEn)
            .HasDefaultValueSql("GETUTCDATE()");

        // Índice
        builder.HasIndex(p => p.Nombre);
        builder.HasIndex(p => new { p.CategoriaId, p.Activo });

        // Relación
        builder.HasOne(p => p.Categoria)
            .WithMany(c => c.Productos)
            .HasForeignKey(p => p.CategoriaId)
            .OnDelete(DeleteBehavior.Restrict);

        // Filtro global — los productos inactivos no aparecen en ninguna query
        builder.HasQueryFilter(p => p.Activo);
    }
}
```

### Query filters globales

```csharp
// Con HasQueryFilter, EF Core agrega automáticamente WHERE Activo = 1 a todas las queries
var todos = await db.Productos.ToListAsync();        // solo activos
var conInactivos = await db.Productos
    .IgnoreQueryFilters()                            // omite el filtro global
    .ToListAsync();
```

## Registro en DI

```csharp
// Program.cs
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseSqlServer(
        builder.Configuration.GetConnectionString("Default"),
        sql => sql
            .CommandTimeout(30)
            .EnableRetryOnFailure(maxRetryCount: 3)
    )
    .EnableSensitiveDataLogging(builder.Environment.IsDevelopment())
    .EnableDetailedErrors(builder.Environment.IsDevelopment())
);
```

## Migraciones

```bash
# Instalar herramienta (una vez por máquina)
dotnet tool install --global dotnet-ef

# Crear migración
dotnet ef migrations add AgregarProductos --project src/Infrastructure --startup-project src/Api

# Aplicar migraciones (actualiza la BD)
dotnet ef database update

# Ver el SQL que generaría la migración
dotnet ef migrations script --idempotent

# Revertir última migración
dotnet ef migrations remove
```

Una migración genera dos métodos: `Up` (aplicar) y `Down` (revertir). **Nunca modifiques migraciones ya aplicadas en producción** — crea una nueva migración para corregir.

## Consultas: tracking vs no-tracking

Por defecto, EF Core **rastrease** los objetos que consulta (Change Tracker). Esto permite detectar cambios y guardarlos con `SaveChanges`.

```csharp
// Tracking (por defecto) — para lectura + modificación
var producto = await db.Productos.FindAsync(id);
producto.Precio = 59.99m;
await db.SaveChangesAsync(); // EF detecta el cambio y genera UPDATE

// No-tracking — para lectura pura (más rápido, menos memoria)
var lista = await db.Productos
    .AsNoTracking()
    .Where(p => p.CategoriaId == catId)
    .ToListAsync();

// AsNoTrackingWithIdentityResolution — no-tracking pero desduplicado
// Útil cuando múltiples entidades referencian el mismo objeto
var pedidos = await db.Pedidos
    .AsNoTrackingWithIdentityResolution()
    .Include(p => p.Items).ThenInclude(i => i.Producto)
    .ToListAsync();
```

Para APIs de solo lectura (GETs), usa siempre `AsNoTracking()`. La diferencia de rendimiento es notable en queries con muchos registros.

## Carga de relaciones

```csharp
// Eager loading — una sola query con JOIN
var categorias = await db.Categorias
    .Include(c => c.Productos.Where(p => p.Activo))  // filtro en Include (EF Core 5+)
    .ThenInclude(p => p.Imagenes)
    .ToListAsync();

// Explicit loading — cargar relación cuando la necesitas
var categoria = await db.Categorias.FindAsync(id);
await db.Entry(categoria)
    .Collection(c => c.Productos)
    .LoadAsync();

// Split queries (EF Core 5+) — evita el "cartesian explosion" en JOINs múltiples
var data = await db.Categorias
    .Include(c => c.Productos)
    .ThenInclude(p => p.Imagenes)
    .AsSplitQuery()          // genera múltiples SELECT en lugar de un JOIN enorme
    .ToListAsync();
```

**Lazy loading**: EF Core soporta lazy loading con proxies, pero introduce el problema N+1. Evítalo en la mayoría de los casos.

## Consultas avanzadas

```csharp
// Proyección directa a DTO — más eficiente que cargar toda la entidad
var dtos = await db.Productos
    .Where(p => p.CategoriaId == catId)
    .OrderBy(p => p.Nombre)
    .Select(p => new ProductoDto(p.Id, p.Nombre, p.Precio, p.Categoria.Nombre))
    .ToListAsync();

// GroupBy en SQL (EF Core lo traduce)
var estadisticas = await db.Productos
    .GroupBy(p => p.CategoriaId)
    .Select(g => new
    {
        CategoriaId = g.Key,
        Total       = g.Count(),
        PrecioMedio = g.Average(p => p.Precio),
        PrecioMax   = g.Max(p => p.Precio)
    })
    .ToListAsync();

// FromSqlRaw — cuando LINQ no es suficiente
var productos = await db.Productos
    .FromSqlRaw("SELECT * FROM Productos WHERE FREETEXT(Nombre, {0})", busqueda)
    .Where(p => p.Activo)           // puedes seguir componiendo LINQ
    .AsNoTracking()
    .ToListAsync();

// ExecuteSqlRaw — para comandos que no devuelven entidades
int afectados = await db.Database.ExecuteSqlRawAsync(
    "UPDATE Productos SET Precio = Precio * {0} WHERE CategoriaId = {1}",
    1.10m, catId
);
```

## Operaciones CRUD

```csharp
public class ProductoRepositorio(AppDbContext db)
{
    // CREATE
    public async Task<Producto> AgregarAsync(Producto producto, CancellationToken ct = default)
    {
        db.Productos.Add(producto);
        await db.SaveChangesAsync(ct);
        return producto; // Id asignado por la BD
    }

    // READ
    public async Task<Producto?> ObtenerAsync(int id, CancellationToken ct = default)
        => await db.Productos.FindAsync([id], ct);

    // UPDATE
    public async Task ActualizarAsync(Producto producto, CancellationToken ct = default)
    {
        db.Productos.Update(producto); // marca todos los campos como modificados
        await db.SaveChangesAsync(ct);
    }

    // Actualización parcial — más eficiente
    public async Task ActualizarPrecioAsync(int id, decimal nuevoPrecio, CancellationToken ct = default)
    {
        await db.Productos
            .Where(p => p.Id == id)
            .ExecuteUpdateAsync(
                p => p.SetProperty(x => x.Precio, nuevoPrecio),
                ct
            );
        // Genera: UPDATE Productos SET Precio = @p0 WHERE Id = @p1
        // Sin cargar la entidad al Change Tracker
    }

    // DELETE
    public async Task EliminarAsync(int id, CancellationToken ct = default)
    {
        await db.Productos
            .Where(p => p.Id == id)
            .ExecuteDeleteAsync(ct);
        // Genera: DELETE FROM Productos WHERE Id = @p0
        // Sin FindAsync + Remove
    }
}
```

`ExecuteUpdateAsync` y `ExecuteDeleteAsync` (EF Core 7+) son la forma más eficiente de hacer updates/deletes masivos sin cargar entidades en memoria.

## Concurrencia optimista

```csharp
public class Producto
{
    public int Id { get; set; }
    public string Nombre { get; set; } = "";
    public decimal Precio { get; set; }

    // Token de concurrencia — EF lo incluye en el WHERE del UPDATE
    [Timestamp]
    public byte[] RowVersion { get; set; } = [];
}

// Si alguien más modificó el registro entre tu lectura y tu escritura:
try
{
    await db.SaveChangesAsync();
}
catch (DbUpdateConcurrencyException ex)
{
    // Resolver el conflicto
    var entry   = ex.Entries.Single();
    var actual  = await entry.GetDatabaseValuesAsync();

    if (actual is null)
        throw new InvalidOperationException("El registro fue eliminado");

    // Opción 1: sobrescribir con tus valores (client wins)
    entry.OriginalValues.SetValues(actual);
    await db.SaveChangesAsync();

    // Opción 2: descartar tus cambios (database wins)
    entry.CurrentValues.SetValues(actual);
}
```

## Rendimiento: los 5 errores más comunes

```csharp
// ❌ 1. N+1: iterar y hacer query por cada elemento
foreach (var cat in await db.Categorias.ToListAsync())
{
    var count = await db.Productos.CountAsync(p => p.CategoriaId == cat.Id); // N queries!
}

// ✅ Un solo query
var counts = await db.Categorias
    .Select(c => new { c.Nombre, Total = c.Productos.Count() })
    .ToListAsync();

// ❌ 2. Cargar más columnas de las necesarias
var nombres = await db.Productos.ToListAsync(); // carga TODAS las columnas
var soloNombres = nombres.Select(p => p.Nombre).ToList(); // filtra en C#

// ✅ Proyección en la query
var soloNombres2 = await db.Productos.Select(p => p.Nombre).ToListAsync();

// ❌ 3. ToList() antes de tiempo
var productos = await db.Productos.ToListAsync(); // trae todo a memoria
var filtrados = productos.Where(p => p.Precio > 100); // filtra en C#

// ✅ Componer la query antes de materializar
var filtrados2 = await db.Productos.Where(p => p.Precio > 100).ToListAsync();

// ❌ 4. Tracking innecesario en lectura
var lista = await db.Productos.ToListAsync(); // Change Tracker activo

// ✅ AsNoTracking para GETs
var lista2 = await db.Productos.AsNoTracking().ToListAsync();

// ❌ 5. SaveChanges dentro de un bucle
foreach (var p in productos)
{
    p.Precio *= 1.1m;
    await db.SaveChangesAsync(); // una transacción por producto
}

// ✅ SaveChanges una vez fuera del bucle
foreach (var p in productos)
    p.Precio *= 1.1m;
await db.SaveChangesAsync(); // una sola transacción
// O mejor: ExecuteUpdateAsync sin cargar entidades
```

## Herramientas de diagnóstico

```csharp
// Logging de SQL generado
builder.Services.AddDbContext<AppDbContext>(opts =>
    opts.UseLoggerFactory(LoggerFactory.Create(b =>
        b.AddConsole().SetMinimumLevel(LogLevel.Information)))
);

// En desarrollo, ver el SQL en la consola
// En producción, usar MiniProfiler o Application Insights
```

```bash
# Ver el plan de la query sin ejecutarla
dotnet ef dbcontext script
```

Con `EnableSensitiveDataLogging(true)` en desarrollo verás los valores de los parámetros. **Nunca en producción** — expone datos sensibles en los logs.
