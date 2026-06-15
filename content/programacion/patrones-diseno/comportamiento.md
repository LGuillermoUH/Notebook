---
title: "Patrones de Comportamiento"
description: "Strategy, Observer, Command, Chain of Responsibility, Template Method, State, Iterator y Mediator: cómo los objetos se comunican y distribuyen responsabilidades."
topic: "GoF"
tags: ["patrones", "strategy", "observer", "command", "chain-of-responsibility", "state", "comportamiento"]
date: 2026-06-12
order: 3
---

## Strategy

**Problema**: un algoritmo varía según el contexto (ordenar por precio vs. por nombre, calcular impuesto según país, comprimir con ZIP vs. GZIP). Incrustar las variantes con `if/else` viola OCP.

**Solución**: encapsula cada variante en su propia clase que implementa una interfaz común. El contexto recibe la estrategia como dependencia y la delega.

```csharp
public interface IEstrategiaOrdenacion<T>
{
    IEnumerable<T> Ordenar(IEnumerable<T> items);
}

public class OrdenarPorPrecioAsc : IEstrategiaOrdenacion<Producto>
{
    public IEnumerable<Producto> Ordenar(IEnumerable<Producto> items)
        => items.OrderBy(p => p.Precio);
}

public class OrdenarPorNombre : IEstrategiaOrdenacion<Producto>
{
    public IEnumerable<Producto> Ordenar(IEnumerable<Producto> items)
        => items.OrderBy(p => p.Nombre);
}

public class OrdenarPorPopularidad : IEstrategiaOrdenacion<Producto>
{
    private readonly IAnalyticsServicio _analytics;
    public OrdenarPorPopularidad(IAnalyticsServicio analytics) => _analytics = analytics;

    public IEnumerable<Producto> Ordenar(IEnumerable<Producto> items)
        => items.OrderByDescending(p => _analytics.ObtenerVisualizaciones(p.Id));
}

// Contexto — usa la estrategia sin saber cuál es
public class CatalogoBuscador(IEstrategiaOrdenacion<Producto> estrategia)
{
    public List<Producto> Buscar(string termino, List<Producto> catalogo)
    {
        var filtrados = catalogo.Where(p => p.Nombre.Contains(termino, StringComparison.OrdinalIgnoreCase));
        return estrategia.Ordenar(filtrados).ToList();
    }
}

// Con lambdas — Strategy sin clases (para casos simples)
public class CatalogoBuscadorFuncional
{
    private Func<IEnumerable<Producto>, IEnumerable<Producto>> _ordenar = x => x;

    public void UsarOrdenacion(Func<IEnumerable<Producto>, IEnumerable<Producto>> estrategia)
        => _ordenar = estrategia;

    public List<Producto> Buscar(string termino, List<Producto> catalogo)
        => _ordenar(catalogo.Where(p => p.Nombre.Contains(termino))).ToList();
}

// Uso
buscador.UsarOrdenacion(items => items.OrderByDescending(p => p.Precio));
```

Strategy y el patrón de función de primera clase son equivalentes en lenguajes que las soportan. En C#, un `Func<T, T>` es una estrategia.

---

## Observer

**Problema**: cuando un objeto cambia de estado, otros objetos deben ser notificados automáticamente, sin que el primero sepa quiénes son ni cuántos son.

**Solución**: el sujeto mantiene una lista de observadores y los notifica cuando cambia. Los observadores se suscriben y desuscriben dinámicamente.

```csharp
// El sistema de eventos de C# ES el patrón Observer implementado en el lenguaje
public class Pedido
{
    // Los eventos son la lista de observadores
    public event EventHandler<PedidoCreadoEventArgs>? PedidoCreado;
    public event EventHandler<EstadoCambiadoEventArgs>? EstadoCambiado;

    private EstadoPedido _estado;

    public EstadoPedido Estado
    {
        get => _estado;
        private set
        {
            var anterior = _estado;
            _estado = value;
            // Notifica a todos los suscriptores
            EstadoCambiado?.Invoke(this, new EstadoCambiadoEventArgs(anterior, value));
        }
    }

    public void Confirmar()
    {
        Estado = EstadoPedido.Confirmado;
    }
}

// Observadores — se suscriben al sujeto
public class ServicioEmail
{
    public void SuscribirA(Pedido pedido)
    {
        pedido.EstadoCambiado += OnEstadoCambiado;
    }

    private void OnEstadoCambiado(object? sender, EstadoCambiadoEventArgs e)
    {
        if (e.NuevoEstado == EstadoPedido.Confirmado)
            Console.WriteLine($"Email: Pedido confirmado");
    }
}

// Con IObservable<T> — el protocolo reactivo moderno de .NET
public class SensorTemperatura : IObservable<double>
{
    private readonly List<IObserver<double>> _observadores = [];

    public IDisposable Subscribe(IObserver<double> observer)
    {
        _observadores.Add(observer);
        return new Suscripcion(() => _observadores.Remove(observer));
    }

    public void EmitirLectura(double temperatura)
    {
        foreach (var obs in _observadores)
            obs.OnNext(temperatura);
    }
}

// Con System.Reactive (Rx.NET) — composición poderosa de streams
var sensor = new SensorTemperatura();
sensor
    .Where(t => t > 80.0)           // filtrar
    .Throttle(TimeSpan.FromSeconds(5)) // deduplicar lecturas frecuentes
    .Subscribe(t => Alertar($"Temperatura crítica: {t}°C"));
```

---

## Command

**Problema**: quieres parametrizar operaciones, soportar deshacer/rehacer, encolar comandos para ejecución posterior, o mantener un historial de acciones.

**Solución**: encapsula cada operación como un objeto Command con `Execute()` y opcionalmente `Undo()`. Los comandos se pueden almacenar, transmitir y ejecutar más tarde.

```csharp
public interface ICommand
{
    void Execute();
    void Undo();
}

// Receptor — sabe cómo hacer el trabajo
public class EditorTexto
{
    private string _texto = "";
    public string Texto => _texto;

    public void InsertarTexto(string texto, int posicion)
        => _texto = _texto.Insert(posicion, texto);

    public void EliminarTexto(int posicion, int longitud)
        => _texto = _texto.Remove(posicion, longitud);
}

// Comandos concretos
public class ComandoInsertar(EditorTexto editor, string texto, int posicion) : ICommand
{
    public void Execute() => editor.InsertarTexto(texto, posicion);
    public void Undo()    => editor.EliminarTexto(posicion, texto.Length);
}

public class ComandoEliminar(EditorTexto editor, int posicion, int longitud) : ICommand
{
    private string _textoEliminado = "";

    public void Execute()
    {
        _textoEliminado = editor.Texto.Substring(posicion, longitud);
        editor.EliminarTexto(posicion, longitud);
    }

    public void Undo() => editor.InsertarTexto(_textoEliminado, posicion);
}

// Invocador — gestiona el historial y ejecuta comandos
public class HistorialComandos
{
    private readonly Stack<ICommand> _historial  = new();
    private readonly Stack<ICommand> _redoStack  = new();

    public void Ejecutar(ICommand cmd)
    {
        cmd.Execute();
        _historial.Push(cmd);
        _redoStack.Clear(); // al ejecutar algo nuevo, se borra el redo
    }

    public void Deshacer()
    {
        if (_historial.Count == 0) return;
        var cmd = _historial.Pop();
        cmd.Undo();
        _redoStack.Push(cmd);
    }

    public void Rehacer()
    {
        if (_redoStack.Count == 0) return;
        var cmd = _redoStack.Pop();
        cmd.Execute();
        _historial.Push(cmd);
    }
}

// El patrón Command en arquitectura: los Commands de CQRS/MediatR
// son exactamente este patrón aplicado a casos de uso completos
```

---

## Chain of Responsibility

**Problema**: una petición puede ser manejada por múltiples handlers, pero no se sabe en tiempo de compilación cuál lo hará ni en qué orden.

**Solución**: encadena los handlers. Cada uno decide si maneja la petición o la pasa al siguiente en la cadena.

```csharp
public abstract class ValidadorPedido
{
    private ValidadorPedido? _siguiente;

    public ValidadorPedido SetSiguiente(ValidadorPedido siguiente)
    {
        _siguiente = siguiente;
        return siguiente; // permite fluent chaining
    }

    public virtual ValidationResult Validar(Pedido pedido)
    {
        if (_siguiente is null) return ValidationResult.Ok();
        return _siguiente.Validar(pedido);
    }
}

public class ValidadorStockDisponible : ValidadorPedido
{
    private readonly IInventario _inventario;
    public ValidadorStockDisponible(IInventario inv) => _inventario = inv;

    public override ValidationResult Validar(Pedido pedido)
    {
        foreach (var linea in pedido.Lineas)
        {
            if (!_inventario.HayStock(linea.ProductoId, linea.Cantidad))
                return ValidationResult.Error($"Sin stock para producto {linea.ProductoId}");
        }
        return base.Validar(pedido); // pasa al siguiente
    }
}

public class ValidadorLimiteCredito : ValidadorPedido
{
    private readonly ICreditoServicio _credito;
    public ValidadorLimiteCredito(ICreditoServicio cred) => _credito = cred;

    public override ValidationResult Validar(Pedido pedido)
    {
        var limiteDisponible = _credito.ObtenerLimite(pedido.ClienteId);
        if (pedido.Total > limiteDisponible)
            return ValidationResult.Error($"Límite de crédito superado ({limiteDisponible:C2} disponibles)");
        return base.Validar(pedido);
    }
}

public class ValidadorDireccionEnvio : ValidadorPedido
{
    public override ValidationResult Validar(Pedido pedido)
    {
        if (string.IsNullOrEmpty(pedido.DireccionEnvio))
            return ValidationResult.Error("La dirección de envío es obligatoria");
        return base.Validar(pedido);
    }
}

// Construir la cadena
var cadena = new ValidadorStockDisponible(inventario);
cadena
    .SetSiguiente(new ValidadorLimiteCredito(credito))
    .SetSiguiente(new ValidadorDireccionEnvio());

var resultado = cadena.Validar(pedido);
```

**En .NET**: el pipeline de middleware de ASP.NET Core es Chain of Responsibility. Los pipeline behaviors de MediatR también. El sistema de autenticación de ASP.NET Core (múltiples esquemas de auth) también.

---

## Template Method

**Problema**: un algoritmo tiene pasos fijos y pasos variables. Quieres definir el esqueleto en la clase base y dejar que las subclases implementen los pasos variables.

```csharp
public abstract class GeneradorInforme
{
    // Template Method — el algoritmo fijo (sealed evita que se sobreescriba)
    public sealed string Generar(DateTime desde, DateTime hasta)
    {
        var datos    = ObtenerDatos(desde, hasta);   // paso variable
        var filtrado = FiltrarDatos(datos);           // paso variable
        var formateado = FormatearDatos(filtrado);    // paso variable
        return EnvolvEnCabecera(formateado);          // paso fijo
    }

    protected abstract IEnumerable<object> ObtenerDatos(DateTime desde, DateTime hasta);
    protected abstract IEnumerable<object> FiltrarDatos(IEnumerable<object> datos);
    protected abstract string FormatearDatos(IEnumerable<object> datos);

    // Hook — puede sobreescribirse o no
    private string EnvolvEnCabecera(string contenido)
        => $"=== Informe generado el {DateTime.Now:dd/MM/yyyy} ===\n{contenido}";
}

public class InformeVentas(IVentasRepositorio repo) : GeneradorInforme
{
    protected override IEnumerable<object> ObtenerDatos(DateTime desde, DateTime hasta)
        => repo.ObtenerVentas(desde, hasta);

    protected override IEnumerable<object> FiltrarDatos(IEnumerable<object> datos)
        => datos.Cast<Venta>().Where(v => v.Completada);

    protected override string FormatearDatos(IEnumerable<object> datos)
        => string.Join("\n", datos.Cast<Venta>().Select(v => $"{v.Fecha}: {v.Total:C2}"));
}
```

---

## State

**Problema**: un objeto cambia radicalmente de comportamiento según su estado interno. Modelarlo con `if/switch` es frágil y difícil de extender.

**Solución**: encapsula cada estado en su propia clase. El contexto delega las operaciones al estado actual.

```csharp
public interface IEstadoPedido
{
    void Confirmar(Pedido pedido);
    void Enviar(Pedido pedido);
    void Entregar(Pedido pedido);
    void Cancelar(Pedido pedido);
    string Nombre { get; }
}

public class EstadoBorrador : IEstadoPedido
{
    public string Nombre => "Borrador";
    public void Confirmar(Pedido p) => p.CambiarEstado(new EstadoConfirmado());
    public void Enviar(Pedido p)    => throw new InvalidOperationException("Confirma el pedido primero");
    public void Entregar(Pedido p)  => throw new InvalidOperationException("El pedido no está enviado");
    public void Cancelar(Pedido p)  => p.CambiarEstado(new EstadoCancelado());
}

public class EstadoConfirmado : IEstadoPedido
{
    public string Nombre => "Confirmado";
    public void Confirmar(Pedido p) => throw new InvalidOperationException("Ya está confirmado");
    public void Enviar(Pedido p)    => p.CambiarEstado(new EstadoEnviado());
    public void Entregar(Pedido p)  => throw new InvalidOperationException("No está enviado aún");
    public void Cancelar(Pedido p)  => p.CambiarEstado(new EstadoCancelado());
}

public class EstadoEnviado : IEstadoPedido
{
    public string Nombre => "Enviado";
    public void Confirmar(Pedido p) => throw new InvalidOperationException("Ya confirmado");
    public void Enviar(Pedido p)    => throw new InvalidOperationException("Ya enviado");
    public void Entregar(Pedido p)  => p.CambiarEstado(new EstadoEntregado());
    public void Cancelar(Pedido p)  => throw new InvalidOperationException("No se puede cancelar un pedido enviado");
}

// El contexto delega al estado actual
public class Pedido
{
    private IEstadoPedido _estado = new EstadoBorrador();

    public string EstadoActual => _estado.Nombre;

    internal void CambiarEstado(IEstadoPedido nuevoEstado)
    {
        Console.WriteLine($"Pedido: {_estado.Nombre} → {nuevoEstado.Nombre}");
        _estado = nuevoEstado;
    }

    public void Confirmar() => _estado.Confirmar(this);
    public void Enviar()    => _estado.Enviar(this);
    public void Entregar()  => _estado.Entregar(this);
    public void Cancelar()  => _estado.Cancelar(this);
}
```

---

## Iterator

**Problema**: quieres recorrer una colección sin exponer su estructura interna (árbol, grafo, lista enlazada, etc.).

```csharp
// C# tiene Iterator integrado en el lenguaje con IEnumerable<T> y yield
public class ArbolBinario<T> : IEnumerable<T>
{
    private Nodo<T>? _raiz;

    // yield return genera automáticamente la máquina de estados del iterador
    public IEnumerator<T> GetEnumerator() => RecorrerInorden(_raiz).GetEnumerator();
    IEnumerator IEnumerable.GetEnumerator() => GetEnumerator();

    private IEnumerable<T> RecorrerInorden(Nodo<T>? nodo)
    {
        if (nodo is null) yield break;

        foreach (var valor in RecorrerInorden(nodo.Izquierdo))
            yield return valor;

        yield return nodo.Valor;

        foreach (var valor in RecorrerInorden(nodo.Derecho))
            yield return valor;
    }
}

// El consumidor no sabe que es un árbol — solo itera
var arbol = new ArbolBinario<int>();
foreach (var valor in arbol) // usa el Iterator transparentemente
    Console.Write(valor + " ");

// LINQ funciona sobre cualquier IEnumerable<T>
var pares = arbol.Where(n => n % 2 == 0).ToList();
```

---

## Mediator

**Problema**: muchos objetos se comunican directamente entre sí, creando un grafo de dependencias complejo (todos saben de todos).

**Solución**: introduce un Mediator que centraliza la comunicación. Los objetos solo conocen al mediator, no entre sí.

```csharp
// El patrón Mediator en su forma más común en .NET moderno es MediatR
// (ya cubierto en el artículo de CQRS + MediatR)

// Ejemplo clásico: sala de chat
public interface IMediadorChat
{
    void Enviar(string mensaje, string remitenteId);
    void Registrar(ParticipanteChat participante);
}

public class SalaChat : IMediadorChat
{
    private readonly List<ParticipanteChat> _participantes = [];

    public void Registrar(ParticipanteChat p) => _participantes.Add(p);

    public void Enviar(string mensaje, string remitenteId)
    {
        foreach (var p in _participantes.Where(p => p.Id != remitenteId))
            p.Recibir(mensaje);
    }
}

public class ParticipanteChat(string id, IMediadorChat mediador)
{
    public string Id => id;

    public void Hablar(string mensaje) => mediador.Enviar($"[{id}]: {mensaje}", id);
    public void Recibir(string mensaje) => Console.WriteLine(mensaje);
}
```

**En la práctica**: MediatR, el EventAggregator en Prism/MAUI, los message brokers (RabbitMQ, Azure Service Bus) son Mediators entre servicios.
