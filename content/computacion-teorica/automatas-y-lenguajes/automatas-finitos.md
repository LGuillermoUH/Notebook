---
title: "Autómatas Finitos"
description: "DFA y NFA: definición formal, ejemplos, conversión NFA→DFA por construcción de subconjuntos y minimización de DFA."
topic: "Ciencias de la Computación Teórica"
tags: ["dfa", "nfa", "automata", "estados", "transicion", "reconocedor"]
date: 2026-06-12
order: 1
---

## Autómata Finito Determinista (DFA)

Un DFA es el modelo computacional más simple. Tiene memoria finita (un estado), lee el input de izquierda a derecha y acepta o rechaza.

### Definición formal

Un DFA es una 5-tupla M = (Q, Σ, δ, q₀, F) donde:
- **Q** = conjunto finito de estados
- **Σ** = alfabeto de entrada
- **δ: Q × Σ → Q** = función de transición (determinista: exactamente una transición por estado y símbolo)
- **q₀ ∈ Q** = estado inicial
- **F ⊆ Q** = conjunto de estados de aceptación

```
Ejemplo: DFA que acepta strings binarios con número par de ceros

Q = {par, impar}
Σ = {0, 1}
q₀ = par
F = {par}

Tabla de transición:
  Estado | 0     | 1
  -------|-------|------
  par    | impar | par
  impar  | par   | impar

Diagrama de estados:
  →(par) --1--> (par)   [doble círculo = estado de aceptación]
     ↑ \        /↑
     |  0      0  |
     |   \    /   |
     └-1-(impar)--┘

Ejecución de "001011":
  par →⁰ impar →⁰ par →¹ par →⁰ impar →¹ impar →¹ impar
  Estado final: impar → RECHAZA (hay 3 ceros, impar)

Ejecución de "0011":
  par →⁰ impar →⁰ par →¹ par →¹ par
  Estado final: par → ACEPTA ✓
```

### Configuración y cómputo

```
Configuración = (estado_actual, sufijo_pendiente)
  Inicial: (q₀, w) donde w es el string completo
  Final: (q, ε) — el string fue consumido completamente
  
M acepta w si la configuración final tiene q ∈ F.
M rechaza w si la configuración final tiene q ∉ F.

Lenguaje reconocido: L(M) = {w ∈ Σ* | M acepta w}
```

### Implementación en C\#

```csharp
public class DFA
{
    private readonly int _estadoInicial;
    private readonly HashSet<int> _estadosAceptacion;
    // Tabla de transición: transición[estado][simbolo] = siguiente estado
    private readonly Dictionary<(int estado, char simbolo), int> _delta;

    public DFA(int estadoInicial, HashSet<int> aceptacion,
               Dictionary<(int, char), int> delta)
    {
        _estadoInicial = estadoInicial;
        _estadosAceptacion = aceptacion;
        _delta = delta;
    }

    public bool Acepta(string input)
    {
        int estadoActual = _estadoInicial;
        foreach (char c in input)
        {
            if (!_delta.TryGetValue((estadoActual, c), out int siguiente))
                return false; // transición indefinida → trampa implícita
            estadoActual = siguiente;
        }
        return _estadosAceptacion.Contains(estadoActual);
    }
}

// DFA que acepta strings con número par de ceros
var dfaParesZeros = new DFA(
    estadoInicial: 0,
    aceptacion: new HashSet<int> { 0 },   // estado 0 = par
    delta: new Dictionary<(int, char), int>
    {
        { (0, '0'), 1 }, { (0, '1'), 0 },
        { (1, '0'), 0 }, { (1, '1'), 1 }
    }
);

Console.WriteLine(dfaParesZeros.Acepta("001011")); // False (3 ceros)
Console.WriteLine(dfaParesZeros.Acepta("0011"));   // True  (2 ceros)
Console.WriteLine(dfaParesZeros.Acepta("1111"));   // True  (0 ceros, par)
```

## Autómata Finito No Determinista (NFA)

Un NFA puede tener múltiples transiciones desde el mismo estado con el mismo símbolo, y transiciones ε (sin consumir input).

### Definición formal

Un NFA es una 5-tupla M = (Q, Σ, δ, q₀, F) donde:
- **δ: Q × (Σ ∪ {ε}) → ℘(Q)** = función de transición (devuelve un CONJUNTO de estados)

```
Ejemplo: NFA que acepta strings que terminan en "01"

Q = {q₀, q₁, q₂}
Σ = {0, 1}
q₀ = estado inicial
F = {q₂}

Tabla (cada celda es un conjunto de estados):
  Estado | 0        | 1     | ε
  -------|----------|-------|----
  q₀     | {q₀,q₁} | {q₀} | ∅
  q₁     | ∅        | {q₂} | ∅
  q₂     | ∅        | ∅    | ∅

El NFA "adivina" cuándo empieza la subcadena final "01".
No determinismo: desde q₀ con '0', puede ir a q₀ O a q₁.

Ejecución de "101":
  Caminos posibles:
    q₀ →¹ q₀ →⁰ q₀ →¹ q₀  (rechaza, q₀ no es aceptación... espera)
    q₀ →¹ q₀ →⁰ q₁ →¹ q₂  (acepta! ✓)
  
  Un NFA ACEPTA si EXISTE AL MENOS UN camino aceptador.
```

### ε-clausura

```
ε-clausura(q) = conjunto de estados alcanzables desde q usando solo transiciones ε

ε-clausura(q₀) = {q₀} si no hay transiciones ε desde q₀

Al procesar un símbolo:
  1. Calcular ε-clausura del estado actual
  2. Desde cada estado en esa clausura, tomar la transición con el símbolo
  3. Calcular ε-clausura del resultado
```

## Conversión NFA → DFA (construcción de subconjuntos)

**Teorema**: para todo NFA existe un DFA equivalente que reconoce el mismo lenguaje.

La idea: cada estado del DFA equivale a un **conjunto de estados** del NFA — los estados en los que el NFA podría estar simultáneamente.

```
Algoritmo:
  Estado inicial del DFA: ε-clausura({q₀})
  Para cada "estado DFA" S y cada símbolo a:
    Siguiente = ε-clausura(⋃ δ(q, a) para q ∈ S)
  Estado DFA S es de aceptación si S ∩ F ≠ ∅
```

```csharp
public class NFA
{
    private readonly int _estadoInicial;
    private readonly HashSet<int> _aceptacion;
    private readonly Dictionary<(int, char?), HashSet<int>> _delta;
    // char? null = transición epsilon

    public NFA(int q0, HashSet<int> F, Dictionary<(int, char?), HashSet<int>> delta)
    {
        _estadoInicial = q0;
        _aceptacion    = F;
        _delta         = delta;
    }

    // ε-clausura de un conjunto de estados
    private HashSet<int> EpsilonCierre(HashSet<int> estados)
    {
        var cierre = new HashSet<int>(estados);
        var stack  = new Stack<int>(estados);
        while (stack.Count > 0)
        {
            int q = stack.Pop();
            if (_delta.TryGetValue((q, null), out var eps))
                foreach (int r in eps)
                    if (cierre.Add(r)) stack.Push(r); // Add devuelve true si es nuevo
        }
        return cierre;
    }

    // Transición del conjunto S con símbolo c
    private HashSet<int> Transicion(HashSet<int> S, char c)
    {
        var resultado = new HashSet<int>();
        foreach (int q in S)
            if (_delta.TryGetValue((q, c), out var dest))
                resultado.UnionWith(dest);
        return EpsilonCierre(resultado);
    }

    public bool Acepta(string input)
    {
        var estadoActual = EpsilonCierre(new HashSet<int> { _estadoInicial });
        foreach (char c in input)
            estadoActual = Transicion(estadoActual, c);
        return estadoActual.Overlaps(_aceptacion);
    }

    // Convertir a DFA explícito — construcción de subconjuntos
    public DFA ConvertirADFA(IEnumerable<char> alfabeto)
    {
        var q0DFA = EpsilonCierre(new HashSet<int> { _estadoInicial });
        var estadosNumerados = new Dictionary<HashSet<int>, int>(HashSet<int>.CreateSetComparer());
        var cola   = new Queue<HashSet<int>>();
        var delta  = new Dictionary<(int, char), int>();
        int contador = 0;

        estadosNumerados[q0DFA] = contador++;
        cola.Enqueue(q0DFA);

        while (cola.Count > 0)
        {
            var S = cola.Dequeue();
            int idS = estadosNumerados[S];

            foreach (char c in alfabeto)
            {
                var T = Transicion(S, c);
                if (!estadosNumerados.TryGetValue(T, out int idT))
                {
                    estadosNumerados[T] = idT = contador++;
                    cola.Enqueue(T);
                }
                delta[(idS, c)] = idT;
            }
        }

        var aceptacion = estadosNumerados
            .Where(kv => kv.Key.Overlaps(_aceptacion))
            .Select(kv => kv.Value)
            .ToHashSet();

        return new DFA(0, aceptacion, delta);
    }
}
```

## Minimización de DFA

Dos estados q y r son **distinguibles** si existe un string w tal que uno lleva a un estado de aceptación y el otro no.

El algoritmo de Hopcroft (O(n log n)) encuentra el DFA mínimo equivalente.

```csharp
// Algoritmo de tabla de relleno (filling algorithm) — O(n²)
// Base: marcar (p,q) como distinguibles si uno ∈ F y el otro ∉ F
// Paso: marcar (p,q) si existe c tal que (δ(p,c), δ(q,c)) ya está marcado

DFA MinimizarDFA(DFA dfa, char[] alfabeto, int numEstados)
{
    // Representar el DFA como arrays para eficiencia
    // distinguible[i,j] = true si i y j son distinguibles
    var distinguible = new bool[numEstados, numEstados];

    // Base: estados de aceptación vs no aceptación
    for (int i = 0; i < numEstados; i++)
        for (int j = i + 1; j < numEstados; j++)
            if (dfa.EsAceptacion(i) != dfa.EsAceptacion(j))
                distinguible[i, j] = distinguible[j, i] = true;

    // Propagar
    bool cambio = true;
    while (cambio)
    {
        cambio = false;
        for (int i = 0; i < numEstados; i++)
            for (int j = i + 1; j < numEstados; j++)
                if (!distinguible[i, j])
                    foreach (char c in alfabeto)
                    {
                        int di = dfa.Transicion(i, c);
                        int dj = dfa.Transicion(j, c);
                        if (di != dj && distinguible[di, dj])
                        {
                            distinguible[i, j] = distinguible[j, i] = true;
                            cambio = true;
                            break;
                        }
                    }
    }

    // Los pares no marcados son equivalentes → fusionarlos
    // (implementación omitida — agrupar estados indistinguibles)
    return dfa; // simplificado
}
```

## Equivalencia DFA = NFA = Regex

```
Teorema de Kleene:
  Los siguientes modelos son equivalentes — reconocen exactamente los mismos lenguajes:
  
  1. DFA
  2. NFA (con o sin transiciones ε)
  3. Expresiones regulares

  DFA → NFA: trivial (un DFA es un NFA donde δ devuelve siempre un conjunto de tamaño 1)
  NFA → DFA: construcción de subconjuntos (demostrado arriba)
  DFA → Regex: eliminación de estados (GNFA)
  Regex → NFA: construcción de Thompson

Esta equivalencia justifica por qué grep, sed y motores de regex son tan eficientes:
  un regex se compila a un NFA que se convierte a un DFA, garantizando O(|texto|) por string.
  (Los backtracking engines como PCRE no siguen este modelo y pueden ser exponenciales)
```

## Tabla comparativa DFA vs NFA

| Aspecto | DFA | NFA |
|---|---|---|
| Transiciones por (estado, símbolo) | Exactamente 1 | 0, 1 o más |
| Transiciones ε | No | Sí |
| Aceptación | Estado final es de aceptación | Algún camino lleva a aceptación |
| Simulación | O(|input|) | O(|input| × |estados|) |
| Número de estados | Puede ser exponencialmente mayor | Más compacto |
| Poder expresivo | = NFA | = DFA |
| Facilidad de diseño | Más difícil | Más intuitivo |
