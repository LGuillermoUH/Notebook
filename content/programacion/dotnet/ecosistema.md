---
title: "Ecosistema .NET"
description: "Cómo funciona el runtime, qué es el CLR, la historia de .NET Framework vs .NET Core, y cómo navegar el SDK."
topic: ".NET"
tags: ["dotnet", "clr", "runtime", "sdk", "jit", "gc"]
date: 2026-06-12
order: 1
---

## La historia en tres actos

**Acto 1 — .NET Framework (2002–2019)**: la plataforma original de Microsoft, solo para Windows. Incluía ASP.NET, WinForms, WPF y COM interop. Estable y maduro, pero atado al sistema operativo y al ciclo de lanzamiento de Windows.

**Acto 2 — .NET Core (2016–2020)**: reescritura cross-platform y open-source. Más rápido, más ligero, pero una API surface diferente. Corrió en paralelo con .NET Framework durante años, lo que creó confusión.

**Acto 3 — .NET 5+ (2020–hoy)**: unificación. ".NET Core" dejó de llamarse así; se saltó la versión 4 para evitar confusión con .NET Framework 4.x. Desde .NET 5, hay una sola plataforma: cross-platform, open-source y con ciclo anual de lanzamiento.

```
.NET Framework 1.0  →  4.8  (Windows only, soporte legacy hasta 2029)
.NET Core 1.0  →  3.1
.NET 5  →  6 (LTS)  →  7  →  8 (LTS)  →  9  →  10 (LTS) ...
```

**LTS (Long Term Support)** = 3 años de soporte. Las versiones pares son LTS: 6, 8, 10. Las impares = 18 meses. En producción, siempre usa una LTS.

## El CLR: Common Language Runtime

El CLR es la máquina virtual de .NET. Cuando compilas C#, el compilador (`csc` o Roslyn) no genera código máquina directamente: genera **IL (Intermediate Language)**, también llamado CIL o MSIL. El CLR toma ese IL y lo convierte a código nativo cuando lo ejecuta.

```
Tu código C#
     ↓  Roslyn (compilador)
  Assembly .dll / .exe  (contiene IL)
     ↓  CLR (en tiempo de ejecución)
     ↓  JIT Compiler (Just-In-Time)
  Código nativo x64/ARM
     ↓
  Ejecución
```

### JIT (Just-In-Time) compiler

El JIT compila cada método la primera vez que se llama. Desde .NET 6 hay **PGO (Profile-Guided Optimization)**: el JIT recompila métodos calientes con más información de uso real, logrando código nativo más óptimo que muchos lenguajes compilados estáticamente.

### AOT (Ahead-of-Time) compilation

Con `.NET 7+` puedes publicar como **Native AOT**: el compilador genera código máquina directamente, sin runtime JIT. El binario arranca en milisegundos, es más pequeño y no necesita tener .NET instalado. Ideal para CLIs, lambdas y contenedores pequeños.

```bash
dotnet publish -r linux-x64 -p:PublishAot=true
```

### Garbage Collector

El GC de .NET es generacional:

- **Gen 0**: objetos de vida corta (la mayoría). Se recolecta con frecuencia, muy rápido.
- **Gen 1**: supervivientes de Gen 0. Buffer intermedio.
- **Gen 2**: objetos de larga vida (singletons, cachés). Se recolecta raramente.
- **LOH (Large Object Heap)**: objetos > 85 KB. Se recolecta junto a Gen 2.

En .NET 5+ el GC es **concurrent** por defecto: corre en threads separados para minimizar los stop-the-world pauses. Para aplicaciones de baja latencia existe el modo `Server GC` (un thread GC por CPU) vs `Workstation GC` (un thread).

```json
// runtimeconfig.json — GC tuning
{
  "configProperties": {
    "System.GC.Server": true,
    "System.GC.HeapHardLimit": 1073741824
  }
}
```

## BCL: Base Class Library

La BCL es el conjunto de tipos que vienen incluidos en .NET: `System.String`, `System.Collections.Generic`, `System.IO`, `System.Net.Http`, `System.Threading`, etc. No necesitas NuGet para usarlos.

Encima de la BCL hay librerías de framework: ASP.NET Core, Entity Framework Core, gRPC, SignalR. Esas sí vienen como paquetes NuGet aunque Microsoft las mantiene.

## El SDK de .NET

El SDK incluye el runtime + compilador + CLI + templates. La CLI es la interfaz de línea de comandos principal:

```bash
# Crear proyecto
dotnet new webapi -n MiApi --use-controllers
dotnet new classlib -n MiLibreria

# Gestión de paquetes
dotnet add package Microsoft.EntityFrameworkCore.SqlServer
dotnet remove package Newtonsoft.Json
dotnet list package --outdated

# Build y run
dotnet build
dotnet run
dotnet run --configuration Release

# Tests
dotnet test
dotnet test --filter "Category=Integration"

# Publicar
dotnet publish -c Release -r linux-x64 --self-contained
```

### global.json — anclar la versión del SDK

Si tu proyecto necesita una versión específica del SDK (importante en CI/CD):

```json
// global.json en la raíz del repositorio
{
  "sdk": {
    "version": "8.0.300",
    "rollForward": "latestPatch"
  }
}
```

`rollForward: "latestPatch"` acepta patches más nuevos (8.0.301, 8.0.302…) pero no minor ni major. En un equipo grande, esto evita que diferentes desarrolladores usen SDKs incompatibles.

## Estructura de un proyecto moderno

```
MiProyecto/
├── MiProyecto.sln             ← solution file (agrupa proyectos)
├── src/
│   ├── MiProyecto.Api/        ← proyecto ASP.NET Core
│   │   ├── MiProyecto.Api.csproj
│   │   ├── Program.cs
│   │   └── Controllers/
│   ├── MiProyecto.Core/       ← lógica de negocio (sin dependencias de framework)
│   │   └── MiProyecto.Core.csproj
│   └── MiProyecto.Infrastructure/  ← EF Core, HTTP clients, etc.
│       └── MiProyecto.Infrastructure.csproj
└── tests/
    ├── MiProyecto.UnitTests/
    └── MiProyecto.IntegrationTests/
```

```xml
<!-- MiProyecto.Api.csproj -->
<Project Sdk="Microsoft.NET.Sdk.Web">
  <PropertyGroup>
    <TargetFramework>net8.0</TargetFramework>
    <Nullable>enable</Nullable>
    <ImplicitUsings>enable</ImplicitUsings>
    <TreatWarningsAsErrors>true</TreatWarningsAsErrors>
  </PropertyGroup>

  <ItemGroup>
    <ProjectReference Include="..\MiProyecto.Core\MiProyecto.Core.csproj" />
    <ProjectReference Include="..\MiProyecto.Infrastructure\MiProyecto.Infrastructure.csproj" />
  </ItemGroup>
</Project>
```

`<Nullable>enable</Nullable>` activa el análisis de nullable reference types en todo el proyecto — una de las mejores decisiones que puedes tomar al empezar un proyecto nuevo.

## NuGet: el gestor de paquetes

NuGet es el equivalente de npm para .NET. Los paquetes se resuelven contra `nuget.org` por defecto.

```bash
dotnet add package Serilog.AspNetCore --version 8.*
```

El archivo `*.csproj` registra las dependencias:

```xml
<ItemGroup>
  <PackageReference Include="Serilog.AspNetCore" Version="8.0.2" />
  <PackageReference Include="FluentValidation.AspNetCore" Version="11.3.0" />
</ItemGroup>
```

En producción, usa **Central Package Management** para sincronizar versiones en toda la solución:

```xml
<!-- Directory.Packages.props en la raíz -->
<Project>
  <PropertyGroup>
    <ManagePackageVersionsCentrally>true</ManagePackageVersionsCentrally>
  </PropertyGroup>
  <ItemGroup>
    <PackageVersion Include="Serilog.AspNetCore" Version="8.0.2" />
  </ItemGroup>
</Project>
```

## Cuándo usar qué

| Tecnología | Cuándo |
|---|---|
| **ASP.NET Core** | APIs REST, gRPC, WebSockets, MVC, Razor Pages |
| **Blazor** | UI web con C# en lugar de JavaScript |
| **.NET MAUI** | Apps móviles y desktop cross-platform |
| **Worker Services** | Background services, procesamiento de colas |
| **Native AOT** | CLIs, lambdas, microservicios con arranque rápido |
| **Unity** | Videojuegos (usa Mono, no el CLR estándar) |
