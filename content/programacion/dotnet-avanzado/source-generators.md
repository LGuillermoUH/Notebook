---
title: "Source Generators y Reflection"
description: "Roslyn Source Generators para generar código en compilación, reemplazar reflection en hot paths y compatibilidad con Native AOT."
topic: ".NET Avanzado"
tags: ["source-generators", "roslyn", "reflection", "aot", "codegen", "compilacion"]
date: 2026-06-12
order: 8
---

## Reflection: potente pero costosa

La reflection permite inspeccionar y invocar tipos, métodos y propiedades en runtime. Es la base de muchos frameworks (serialización, DI, ORM), pero tiene costos reales:

```csharp
// Reflection básica
Type tipo = typeof(Producto);

// Obtener propiedades
PropertyInfo[] props = tipo.GetProperties(BindingFlags.Public | BindingFlags.Instance);
foreach (var prop in props)
    Console.WriteLine($"{prop.Name}: {prop.PropertyType.Name}");

// Invocar método por nombre (sin type-safety)
MethodInfo metodo = tipo.GetMethod("Calcular")!;
object? resultado = metodo.Invoke(instancia, new object[] { 42 });

// Crear instancia dinámicamente
object instanciaNew = Activator.CreateInstance(tipo)!;
```

El problema: `GetProperties`, `GetMethod` y `Invoke` son **órdenes de magnitud más lentos** que el acceso directo, y crean presión en el GC. En un hot path esto es inaceptable.

## Expression Trees: compilar reflection a delegates

Los Expression Trees permiten construir código como un árbol sintáctico y **compilarlo a un delegate** una sola vez. Después, el delegate es tan rápido como código estático:

```csharp
// Acceso a propiedad mediante reflection — lento
PropertyInfo prop = typeof(Producto).GetProperty("Precio")!;
decimal precio    = (decimal)prop.GetValue(instancia)!; // boxing + invoke

// Con Expression Tree compilado — rápido tras la primera compilación
Func<Producto, decimal> getter = CompiladorDeGetter<Producto, decimal>("Precio");
decimal precio2 = getter(instancia); // tan rápido como instancia.Precio

static Func<T, TValue> CompiladorDeGetter<T, TValue>(string nombrePropiedad)
{
    var parametro  = Expression.Parameter(typeof(T), "x");
    var propiedad  = Expression.Property(parametro, nombrePropiedad);
    var conversion = Expression.Convert(propiedad, typeof(TValue));
    return Expression.Lambda<Func<T, TValue>>(conversion, parametro).Compile();
}

// Setter compilado
Action<Producto, decimal> setter = CompiladorDeSetter<Producto, decimal>("Precio");
setter(instancia, 99.99m);

static Action<T, TValue> CompiladorDeSetter<T, TValue>(string nombrePropiedad)
{
    var obj     = Expression.Parameter(typeof(T), "obj");
    var valor   = Expression.Parameter(typeof(TValue), "val");
    var prop    = Expression.Property(obj, nombrePropiedad);
    var asignar = Expression.Assign(prop, valor);
    return Expression.Lambda<Action<T, TValue>>(asignar, obj, valor).Compile();
}

// Patrón: compilar una vez en el constructor, ejecutar muchas veces
public class MappeadorRapido<T>
{
    private readonly Dictionary<string, Func<T, object?>> _getters;

    public MappeadorRapido()
    {
        _getters = typeof(T)
            .GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .ToDictionary(
                p => p.Name,
                p => CompilarGetter<T>(p)
            );
    }

    public Dictionary<string, object?> MapearADiccionario(T obj)
        => _getters.ToDictionary(kv => kv.Key, kv => kv.Value(obj));

    private static Func<T, object?> CompilarGetter<TObj>(PropertyInfo prop)
    {
        var param  = Expression.Parameter(typeof(TObj), "x");
        var acceso = Expression.Property(param, prop);
        var boxeo  = Expression.Convert(acceso, typeof(object));
        return Expression.Lambda<Func<TObj, object?>>(boxeo, param).Compile();
    }
}
```

## Source Generators: reflection en tiempo de compilación

Los Source Generators son la evolución: Roslyn analiza tu código durante la compilación y **genera código C# adicional** que se compila junto con el tuyo. El resultado es código estático sin reflection en runtime.

```
Tu código C#  →  Roslyn Compiler  →  Source Generator analiza
                                          ↓
                               Genera código C# adicional
                                          ↓
                     Roslyn compila TODO junto → assembly final
```

### System.Text.Json Source Generation

El ejemplo más usado en la BCL:

```csharp
// Sin source generation — usa reflection en runtime
string json   = JsonSerializer.Serialize(producto);
Producto? obj = JsonSerializer.Deserialize<Producto>(json);

// Con source generation — cero reflection, compatible con AOT
[JsonSerializable(typeof(Producto))]
[JsonSerializable(typeof(List<Producto>))]
[JsonSerializable(typeof(PagedResult<Producto>))]
[JsonSourceGenerationOptions(
    PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase,
    WriteIndented = false,
    DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull)]
public partial class AppJsonContext : JsonSerializerContext { }

// Uso — misma API pero generada estáticamente
string json2   = JsonSerializer.Serialize(producto, AppJsonContext.Default.Producto);
Producto? obj2 = JsonSerializer.Deserialize(json, AppJsonContext.Default.Producto);

// En ASP.NET Core — configurar para toda la API
builder.Services.ConfigureHttpJsonOptions(opts =>
    opts.SerializerOptions.TypeInfoResolver = AppJsonContext.Default);
```

Benchmarks típicos: 2–4x más rápido en serialización, 50–80% menos allocations.

### Regex Source Generator (NET 7+)

```csharp
// ❌ Compilado en runtime — paga el costo cada vez o requiere static field
Regex emailRegex = new Regex(@"^[^\s@]+@[^\s@]+\.[^\s@]+$", RegexOptions.Compiled);

// ✅ Source generator — el automaton se genera en compilación
public partial class Validador
{
    [GeneratedRegex(@"^[^\s@]+@[^\s@]+\.[^\s@]+$", RegexOptions.IgnoreCase)]
    private static partial Regex EmailRegex();

    [GeneratedRegex(@"^\+?[1-9]\d{1,14}$")]
    private static partial Regex TelefonoRegex();

    public bool EsEmailValido(string email) => EmailRegex().IsMatch(email);
    public bool EsTelefonoValido(string tel) => TelefonoRegex().IsMatch(tel);
}
```

### Escribir tu propio Source Generator

Un Source Generator es una clase que implementa `IIncrementalGenerator`:

```csharp
// Proyecto separado: MiApp.SourceGenerators.csproj
// TargetFramework: netstandard2.0 (requerido por Roslyn)

[Generator]
public class ToStringGenerator : IIncrementalGenerator
{
    public void Initialize(IncrementalGeneratorInitializationContext context)
    {
        // 1. Encontrar clases marcadas con [GenerateToString]
        var clases = context.SyntaxProvider
            .CreateSyntaxProvider(
                predicate: static (node, _) =>
                    node is ClassDeclarationSyntax c &&
                    c.AttributeLists.Count > 0,
                transform: static (ctx, _) =>
                    GetClaseConAtributo(ctx))
            .Where(static c => c is not null);

        // 2. Combinar con la compilación
        var compilacionYClases = context.CompilationProvider.Combine(clases.Collect());

        // 3. Generar código
        context.RegisterSourceOutput(compilacionYClases,
            static (ctx, source) => Generar(ctx, source.Left, source.Right));
    }

    private static void Generar(
        SourceProductionContext ctx,
        Compilation compilacion,
        ImmutableArray<ClassDeclarationSyntax?> clases)
    {
        foreach (var clase in clases)
        {
            if (clase is null) continue;

            var modelo = compilacion.GetSemanticModel(clase.SyntaxTree);
            var simbolo = modelo.GetDeclaredSymbol(clase) as INamedTypeSymbol;
            if (simbolo is null) continue;

            var propiedades = simbolo.GetMembers()
                .OfType<IPropertySymbol>()
                .Where(p => p.DeclaredAccessibility == Accessibility.Public)
                .Select(p => $"{{nameof({p.Name})}}: {{{p.Name}}}");

            var partes    = string.Join(", ", propiedades);
            var nameSpace = simbolo.ContainingNamespace.ToDisplayString();
            var nombre    = simbolo.Name;

            var codigo = $$"""
                namespace {{nameSpace}};

                partial class {{nombre}}
                {
                    public override string ToString()
                        => $"{{nombre}} { {{partes}} }";
                }
                """;

            ctx.AddSource($"{nombre}.ToString.g.cs", SourceText.From(codigo, Encoding.UTF8));
        }
    }
}

// Uso en el proyecto que consume el generator:
[GenerateToString]
public partial class Producto
{
    public int Id { get; set; }
    public string Nombre { get; set; } = "";
    public decimal Precio { get; set; }
}

// El generator produce automáticamente:
// public override string ToString() => $"Producto { Id: {Id}, Nombre: {Nombre}, Precio: {Precio} }";
```

## Native AOT: eliminar el runtime

Con Native AOT (.NET 7+), el compilador genera un binario nativo sin runtime JIT. Esto elimina la reflection en runtime — por eso los Source Generators son críticos para AOT.

```xml
<!-- Api.csproj -->
<PublishAot>true</PublishAot>
<InvariantGlobalization>true</InvariantGlobalization>
```

```bash
dotnet publish -r linux-x64 -c Release
# Resultado: binario de ~15 MB, arranque en < 10ms, sin .NET Runtime instalado
```

Restricciones de AOT:
- No puedes usar `Assembly.Load`, `Activator.CreateInstance` con tipos desconocidos en compilación, ni reflection sobre tipos privados.
- Las librerías de terceros deben ser AOT-compatible (muchas ya lo son en NET 8+).
- Usa `[DynamicallyAccessedMembers]` para anotar qué reflection es necesaria y no será recortada.

```csharp
// Marcar qué miembros necesitas preservar para el linker de AOT
public static object Crear([DynamicallyAccessedMembers(
    DynamicallyAccessedMemberTypes.PublicConstructors)] Type tipo)
{
    return Activator.CreateInstance(tipo)!;
}
```

## Cuándo usar qué

| Técnica | Cuándo |
|---|---|
| **Reflection directa** | Tools, análisis de código, frameworks internos donde el rendimiento no es crítico |
| **Expression Trees compilados** | Hot paths que necesitan reflection pero deben ser rápidos (mappers, serializadores custom) |
| **Source Generators** | Cualquier cosa repetitiva que puedas generar en compilación: ToString, mappers, serialización, proxies |
| **Native AOT** | CLIs, lambdas, microservicios donde el arranque y el tamaño del binario importan |
