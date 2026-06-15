---
title: "OOP en C#"
description: "Clases, interfaces con implementación por defecto, herencia, abstract, sealed, y cuándo preferir composición."
topic: ".NET"
tags: ["csharp", "oop", "clases", "interfaces", "herencia", "abstract", "sealed"]
date: 2026-06-12
order: 3
---

## Clases: el bloque fundamental

```csharp
public class Cuenta
{
    // Campo privado — encapsulación
    private decimal _saldo;

    // Propiedad auto-implementada
    public string Titular { get; private set; }

    // Propiedad con lógica
    public decimal Saldo
    {
        get => _saldo;
        private set
        {
            if (value < 0) throw new InvalidOperationException("Saldo negativo");
            _saldo = value;
        }
    }

    // Propiedad de solo inicialización (C# 9)
    public string Iban { get; init; }

    // Constructor principal
    public Cuenta(string titular, string iban, decimal saldoInicial = 0)
    {
        Titular = titular ?? throw new ArgumentNullException(nameof(titular));
        Iban    = iban;
        Saldo   = saldoInicial;
    }

    // Métodos de dominio
    public void Depositar(decimal cantidad)
    {
        if (cantidad <= 0) throw new ArgumentException("La cantidad debe ser positiva");
        Saldo += cantidad;
    }

    public void Retirar(decimal cantidad)
    {
        if (cantidad > Saldo) throw new InvalidOperationException("Fondos insuficientes");
        Saldo -= cantidad;
    }

    // Override de ToString
    public override string ToString() => $"Cuenta[{Titular}] {Saldo:C2}";
}
```

### Primary constructors (C# 12)

C# 12 introduce constructores primarios en clases (ya existían en records):

```csharp
// Antes
public class ServicioEmail
{
    private readonly ILogger<ServicioEmail> _logger;
    private readonly SmtpClient _smtp;

    public ServicioEmail(ILogger<ServicioEmail> logger, SmtpClient smtp)
    {
        _logger = logger;
        _smtp   = smtp;
    }
}

// Con primary constructor (C# 12)
public class ServicioEmail(ILogger<ServicioEmail> logger, SmtpClient smtp)
{
    public void Enviar(string to, string subject, string body)
    {
        logger.LogInformation("Enviando email a {To}", to);
        smtp.Send(to, subject, body);
    }
}
```

## Interfaces

Las interfaces definen contratos. En C# 8+ pueden incluir implementaciones por defecto.

```csharp
public interface IRepositorio<T> where T : class
{
    Task<T?> ObtenerPorIdAsync(int id, CancellationToken ct = default);
    Task<IReadOnlyList<T>> ObtenerTodosAsync(CancellationToken ct = default);
    Task<T> AgregarAsync(T entidad, CancellationToken ct = default);
    Task ActualizarAsync(T entidad, CancellationToken ct = default);
    Task EliminarAsync(int id, CancellationToken ct = default);

    // Implementación por defecto (C# 8) — opcional sobreescribir
    async Task<bool> ExisteAsync(int id, CancellationToken ct = default)
    {
        return await ObtenerPorIdAsync(id, ct) is not null;
    }
}

// Implementación concreta
public class ProductoRepositorio : IRepositorio<Producto>
{
    private readonly AppDbContext _db;

    public ProductoRepositorio(AppDbContext db) => _db = db;

    public async Task<Producto?> ObtenerPorIdAsync(int id, CancellationToken ct = default)
        => await _db.Productos.FindAsync([id], ct);

    public async Task<IReadOnlyList<Producto>> ObtenerTodosAsync(CancellationToken ct = default)
        => await _db.Productos.AsNoTracking().ToListAsync(ct);

    public async Task<Producto> AgregarAsync(Producto entidad, CancellationToken ct = default)
    {
        _db.Productos.Add(entidad);
        await _db.SaveChangesAsync(ct);
        return entidad;
    }

    // ... etc
}
```

### Implementar múltiples interfaces

```csharp
public interface IExportable
{
    byte[] ExportarCSV();
    byte[] ExportarPDF();
}

public interface IAuditable
{
    DateTime CreadoEn { get; }
    string CreadoPor { get; }
}

// Una clase puede implementar tantas interfaces como necesite
public class Reporte : IExportable, IAuditable
{
    public DateTime CreadoEn { get; } = DateTime.UtcNow;
    public string CreadoPor { get; }

    public Reporte(string usuario) => CreadoPor = usuario;

    public byte[] ExportarCSV()  { /* ... */ return []; }
    public byte[] ExportarPDF()  { /* ... */ return []; }
}
```

## Herencia

```csharp
public abstract class Forma
{
    // Propiedad abstracta: las subclases DEBEN implementarla
    public abstract double Area { get; }
    public abstract double Perimetro { get; }

    // Método concreto que usa los abstractos
    public string Describir() =>
        $"{GetType().Name}: área={Area:F2}, perímetro={Perimetro:F2}";

    // Método virtual: las subclases PUEDEN sobreescribirlo
    public virtual string Color { get; set; } = "Gris";
}

public class Circulo : Forma
{
    public double Radio { get; }
    public Circulo(double radio) => Radio = radio;

    public override double Area      => Math.PI * Radio * Radio;
    public override double Perimetro => 2 * Math.PI * Radio;
}

public class Rectangulo : Forma
{
    public double Ancho { get; }
    public double Alto  { get; }

    public Rectangulo(double ancho, double alto)
    {
        Ancho = ancho;
        Alto  = alto;
    }

    public override double Area      => Ancho * Alto;
    public override double Perimetro => 2 * (Ancho + Alto);
}

// Uso polimórfico
List<Forma> formas = [new Circulo(5), new Rectangulo(4, 6), new Circulo(3)];
double areaTotal = formas.Sum(f => f.Area);
foreach (var forma in formas)
    Console.WriteLine(forma.Describir());
```

### sealed: prevenir herencia o sobreescritura

```csharp
// sealed class: nadie puede heredar de esta clase
public sealed class ConfiguracionApp
{
    public string ConnectionString { get; init; } = "";
    public int MaxConnections { get; init; } = 100;
}

// sealed override: nadie puede sobreescribir este método específico
public class Cuadrado : Rectangulo
{
    public Cuadrado(double lado) : base(lado, lado) { }

    // Evita que alguien herede de Cuadrado y rompa la invariante lado=lado
    public sealed override double Area => Ancho * Ancho;
}
```

`sealed` también tiene un beneficio de rendimiento: el JIT puede hacer dispatch estático (devirtualization) en métodos sellados, evitando el costo de la vtable.

## Composición vs herencia

Un error común es abusar de la herencia. La regla es: **usa herencia solo cuando la relación IS-A es semánticamente correcta y el contrato del padre aplica completamente al hijo**. En la práctica, la composición es más flexible.

```csharp
// ❌ Herencia incorrecta: Stack hereda de List para "reutilizar" Add/Remove
public class MiStack<T> : List<T>
{
    public void Push(T item) => Add(item);
    public T Pop()
    {
        var last = this[Count - 1];
        RemoveAt(Count - 1);
        return last;
    }
    // Problema: el usuario puede llamar Insert(0, item) y romper la semántica de stack
}

// ✅ Composición: Stack usa una List internamente
public class MiStack<T>
{
    private readonly List<T> _items = [];

    public void Push(T item) => _items.Add(item);
    public T Pop()
    {
        if (_items.Count == 0) throw new InvalidOperationException("Stack vacío");
        var last = _items[^1];
        _items.RemoveAt(_items.Count - 1);
        return last;
    }
    public T Peek()  => _items.Count > 0 ? _items[^1] : throw new InvalidOperationException();
    public int Count => _items.Count;
    public bool IsEmpty => _items.Count == 0;
}
```

## Operadores de conversión y comparación

```csharp
public readonly struct Temperatura
{
    public double Celsius { get; }
    public Temperatura(double celsius) => Celsius = celsius;

    // Conversión explícita desde double
    public static explicit operator Temperatura(double celsius)
        => new(celsius);

    // Conversión implícita a double
    public static implicit operator double(Temperatura t)
        => t.Celsius;

    public static Temperatura operator +(Temperatura a, Temperatura b)
        => new(a.Celsius + b.Celsius);

    public double EnFahrenheit => Celsius * 9.0 / 5.0 + 32;

    public override string ToString() => $"{Celsius:F1}°C ({EnFahrenheit:F1}°F)";
}

// Uso
var t1 = (Temperatura)20.0;      // conversión explícita
var t2 = (Temperatura)5.0;
var t3 = t1 + t2;               // 25°C
double valor = t3;               // conversión implícita a double
```

## Tipos anidados y clases parciales

```csharp
// Partial class: divide la implementación en múltiples archivos
// Archivo: Pedido.cs
public partial class Pedido
{
    public int Id { get; set; }
    public List<LineaPedido> Lineas { get; } = [];
    public decimal Total => Lineas.Sum(l => l.Subtotal);
}

// Archivo: Pedido.Validacion.cs
public partial class Pedido
{
    public IEnumerable<string> Validar()
    {
        if (!Lineas.Any()) yield return "El pedido debe tener al menos una línea";
        if (Lineas.Any(l => l.Cantidad <= 0)) yield return "Las cantidades deben ser positivas";
    }
}
```

Las clases parciales son útiles en generación de código (Source Generators, EF, MAUI) donde una parte del código es generada automáticamente y la otra la escribe el desarrollador.

## Cuándo usar record, struct o class

| Criterio | `class` | `record class` | `struct` | `record struct` |
|---|---|---|---|---|
| Semántica | Identidad | Valor | Valor | Valor |
| Mutabilidad | Mutable | Inmutable* | Mutable* | Inmutable* |
| Igualdad por defecto | Referencia | Valor | Valor | Valor |
| Herencia | Sí | Sí (limitada) | No | No |
| Ubicación | Heap | Heap | Stack | Stack |
| Mejor para | Servicios, entidades con identidad | DTOs, eventos, resultados | Datos pequeños (< 16 B) | Coordenadas, rangos inmutables |

*se puede modificar con `init` o hacerlo `readonly`
