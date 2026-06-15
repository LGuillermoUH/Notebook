---
title: "Patrones Creacionales"
description: "Factory Method, Abstract Factory, Builder, Prototype y Singleton: cómo y cuándo delegar la creación de objetos."
topic: "GoF"
tags: ["patrones", "factory", "builder", "singleton", "prototype", "creacionales"]
date: 2026-06-12
order: 1
---

## Factory Method

**Problema**: una clase necesita crear objetos, pero no quiere depender de la clase concreta de esos objetos. Quiere que las subclases decidan qué instanciar.

**Solución**: define un método abstracto de creación (`CreateProduct()`). Las subclases lo sobreescriben para devolver el tipo concreto que necesitan.

```csharp
// Producto abstracto
public abstract class Notificador
{
    public abstract void Enviar(string mensaje, string destinatario);

    // Template method que usa el factory method
    public void NotificarConLog(string msg, string dest)
    {
        Console.WriteLine($"[LOG] Enviando a {dest}");
        Enviar(msg, dest);
        Console.WriteLine($"[LOG] Enviado");
    }
}

// Productos concretos
public class NotificadorEmail : Notificador
{
    public override void Enviar(string msg, string dest)
        => Console.WriteLine($"Email → {dest}: {msg}");
}

public class NotificadorSMS : Notificador
{
    public override void Enviar(string msg, string dest)
        => Console.WriteLine($"SMS → {dest}: {msg}");
}

// Creador abstracto con el factory method
public abstract class SistemaAlerta
{
    // El factory method — subclases lo implementan
    protected abstract Notificador CrearNotificador();

    // Lógica que usa el producto sin saber cuál es
    public void Alertar(string evento, string contacto)
    {
        var notificador = CrearNotificador();
        notificador.NotificarConLog($"ALERTA: {evento}", contacto);
    }
}

// Creadores concretos
public class SistemaAlertaEmail : SistemaAlerta
{
    protected override Notificador CrearNotificador() => new NotificadorEmail();
}

public class SistemaAlertaSMS : SistemaAlerta
{
    protected override Notificador CrearNotificador() => new NotificadorSMS();
}

// Uso
SistemaAlerta sistema = new SistemaAlertaEmail();
sistema.Alertar("Servidor caído", "admin@empresa.com");
```

**Cuándo usarlo**: cuando el código que usa el objeto no debe depender de qué tipo concreto es, y quieres que las subclases o la configuración decidan el tipo.

**En .NET**: `DbProviderFactory`, `HttpClientFactory`, los factories de ASP.NET Core DI.

---

## Abstract Factory

**Problema**: necesitas crear familias de objetos relacionados (botón + checkbox + ventana) sin saber cuál es la implementación concreta de cada uno (Windows, macOS, Linux).

**Solución**: define una interfaz de fábrica con un método por cada tipo de producto. Cada implementación concreta de la fábrica devuelve objetos de una familia consistente.

```csharp
// Familias de productos: UI para Windows vs macOS
public interface IBoton   { void Renderizar(); }
public interface ICheckbox { void Renderizar(); }

// Familia Windows
public class BotonWindows   : IBoton   { public void Renderizar() => Console.WriteLine("[Win] Botón"); }
public class CheckboxWindows : ICheckbox { public void Renderizar() => Console.WriteLine("[Win] Checkbox"); }

// Familia macOS
public class BotonMac   : IBoton   { public void Renderizar() => Console.WriteLine("[Mac] Botón"); }
public class CheckboxMac : ICheckbox { public void Renderizar() => Console.WriteLine("[Mac] Checkbox"); }

// La fábrica abstracta
public interface IUIFactory
{
    IBoton    CrearBoton();
    ICheckbox CrearCheckbox();
}

// Fábricas concretas — cada una devuelve objetos de su familia
public class WindowsFactory : IUIFactory
{
    public IBoton    CrearBoton()    => new BotonWindows();
    public ICheckbox CrearCheckbox() => new CheckboxWindows();
}

public class MacFactory : IUIFactory
{
    public IBoton    CrearBoton()    => new BotonMac();
    public ICheckbox CrearCheckbox() => new CheckboxMac();
}

// Aplicación — solo conoce las interfaces, nunca las clases concretas
public class Aplicacion(IUIFactory factory)
{
    private readonly IBoton    _boton    = factory.CrearBoton();
    private readonly ICheckbox _checkbox = factory.CrearCheckbox();

    public void RenderizarUI()
    {
        _boton.Renderizar();
        _checkbox.Renderizar();
    }
}

// Configuración decide la familia
IUIFactory factory = RuntimeInformation.IsOSPlatform(OSPlatform.OSX)
    ? new MacFactory()
    : new WindowsFactory();

new Aplicacion(factory).RenderizarUI();
```

**Diferencia con Factory Method**: Factory Method crea un solo producto; Abstract Factory crea una familia entera de productos coordinados.

---

## Builder

**Problema**: un objeto complejo requiere muchos pasos de construcción, muchos parámetros opcionales, o el proceso de construcción varía según el contexto.

**Solución**: separa la construcción del objeto de su representación. Un Builder acumula el estado paso a paso; al final, `Build()` devuelve el objeto completo.

```csharp
public class Pedido
{
    public string ClienteId    { get; private set; } = "";
    public string Direccion    { get; private set; } = "";
    public List<string> Items  { get; private set; } = [];
    public string? CodigoPromo { get; private set; }
    public bool EnvioExpress   { get; private set; }
    public string Notas        { get; private set; } = "";

    private Pedido() { }

    public class Builder
    {
        private readonly Pedido _pedido = new();

        public Builder ParaCliente(string clienteId)
        {
            _pedido.ClienteId = clienteId;
            return this;
        }

        public Builder ConDireccion(string direccion)
        {
            _pedido.Direccion = direccion;
            return this;
        }

        public Builder AgregarItem(string item)
        {
            _pedido.Items.Add(item);
            return this;
        }

        public Builder ConPromocion(string codigo)
        {
            _pedido.CodigoPromo = codigo;
            return this;
        }

        public Builder ConEnvioExpress()
        {
            _pedido.EnvioExpress = true;
            return this;
        }

        public Builder ConNotas(string notas)
        {
            _pedido.Notas = notas;
            return this;
        }

        public Pedido Build()
        {
            if (string.IsNullOrEmpty(_pedido.ClienteId))
                throw new InvalidOperationException("El cliente es obligatorio");
            if (!_pedido.Items.Any())
                throw new InvalidOperationException("El pedido debe tener al menos un ítem");
            return _pedido;
        }
    }
}

// Uso fluido — legible, sin constructores con 8 parámetros
var pedido = new Pedido.Builder()
    .ParaCliente("cliente-123")
    .ConDireccion("Calle Mayor 1, Madrid")
    .AgregarItem("Teclado")
    .AgregarItem("Monitor")
    .ConPromocion("VERANO10")
    .ConEnvioExpress()
    .Build();
```

**En .NET**: `StringBuilder`, `WebApplication.CreateBuilder()`, `IHostBuilder`, `HttpClient` con `HttpClientHandler`, `EF ModelBuilder`.

Builder es especialmente valioso cuando un objeto tiene más de 3-4 parámetros opcionales. Elimina los constructores telescópicos y hace el código de creación auto-documentado.

---

## Prototype

**Problema**: crear un objeto es caro (requiere I/O, cálculos complejos, configuración extensa) y necesitas muchas copias con pequeñas variaciones.

**Solución**: define un método `Clone()` en el objeto. Nuevas instancias se crean copiando el prototipo, no construyendo desde cero.

```csharp
public abstract class Documento
{
    public string Titulo      { get; set; } = "";
    public string Autor       { get; set; } = "";
    public List<string> Secciones { get; set; } = [];

    // Clone abstracto — cada subclase sabe cómo copiarse
    public abstract Documento Clone();

    // Copiar el estado base
    protected void CopiarBaseEn(Documento destino)
    {
        destino.Titulo  = Titulo;
        destino.Autor   = Autor;
        destino.Secciones = new List<string>(Secciones); // copia profunda
    }
}

public class Informe : Documento
{
    public string Departamento { get; set; } = "";
    public DateTime Periodo    { get; set; }

    public override Documento Clone()
    {
        var clon = new Informe
        {
            Departamento = Departamento,
            Periodo      = Periodo
        };
        CopiarBaseEn(clon);
        return clon;
    }
}

// Registro de prototipos — evita crear desde cero cada vez
public class RegistroDocumentos
{
    private readonly Dictionary<string, Documento> _prototipos = [];

    public void Registrar(string clave, Documento prototipo)
        => _prototipos[clave] = prototipo;

    public Documento Crear(string clave)
    {
        if (!_prototipos.TryGetValue(clave, out var proto))
            throw new KeyNotFoundException($"Prototipo '{clave}' no registrado");
        return proto.Clone();
    }
}

// Precargar una plantilla costosa de construir, clonar para cada uso
var registro = new RegistroDocumentos();

// Se construye UNA vez (caro)
var plantillaInforme = new Informe
{
    Titulo      = "Informe Mensual",
    Autor       = "Sistema",
    Secciones   = ["Resumen", "Detalle", "Conclusiones"],
    Departamento = "Ventas"
};
registro.Registrar("informe-mensual", plantillaInforme);

// Se clona muchas veces (barato)
var informeEnero = (Informe)registro.Crear("informe-mensual");
informeEnero.Periodo = new DateTime(2026, 1, 1);

var informeFebrero = (Informe)registro.Crear("informe-mensual");
informeFebrero.Periodo = new DateTime(2026, 2, 1);
```

**En .NET**: `ICloneable` (legacy, prefiere un método `Clone()` tipado), `MemberwiseClone()` para copias superficiales, `record with { }` para copias inmutables.

---

## Singleton

**Problema**: exactamente una instancia de una clase debe existir en todo el proceso, y debe ser accesible globalmente.

**Solución**: el constructor es privado. La clase expone una propiedad estática que devuelve siempre la misma instancia.

```csharp
// Implementación thread-safe con Lazy<T>
public sealed class Configuracion
{
    private static readonly Lazy<Configuracion> _instancia =
        new(() => new Configuracion(), isThreadSafe: true);

    public static Configuracion Instancia => _instancia.Value;

    public string AmbienteActual { get; private set; }
    public int MaxConexiones     { get; private set; }

    private Configuracion()
    {
        // Inicialización costosa que debe ocurrir solo una vez
        AmbienteActual = Environment.GetEnvironmentVariable("APP_ENV") ?? "development";
        MaxConexiones  = 100;
    }
}

// Uso
var env = Configuracion.Instancia.AmbienteActual;
```

**El problema real con Singleton**: es estado global. Dificulta el testing (no puedes sustituirlo por un mock fácilmente), crea acoplamiento implícito y puede causar bugs difíciles de reproducir en sistemas concurrentes.

**La alternativa moderna**: registrar como `AddSingleton<T>()` en el contenedor de DI. El contenedor gestiona el ciclo de vida; el código consume la interfaz inyectada, no un `Instancia` estático. Misma semántica, testeable.

```csharp
// Con DI — mejor en la práctica
builder.Services.AddSingleton<IConfiguracion, Configuracion>();

// El código lo recibe por inyección, no por acceso estático
public class MiServicio(IConfiguracion config) { /* ... */ }
```

El Singleton puro (sin DI) solo tiene sentido para infraestructura de bajo nivel donde el DI no está disponible (loggers de bajo nivel, drivers de hardware).
