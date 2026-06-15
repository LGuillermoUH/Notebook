---
title: "Gramáticas Libres de Contexto"
description: "CFG, árboles de derivación, ambigüedad, forma normal de Chomsky, autómatas de pila y el lema de bombeo para CFL."
topic: "Ciencias de la Computación Teórica"
tags: ["cfg", "gramatica", "pda", "chomsky", "derivacion", "ambiguedad", "contexto-libre"]
date: 2026-06-12
order: 3
---

## Gramáticas Libres de Contexto (CFG)

Una CFG define un lenguaje especificando cómo construir sus strings mediante **reglas de producción**.

### Definición formal

Una CFG es una 4-tupla G = (V, Σ, R, S) donde:
- **V** = variables (no terminales) — símbolos intermedios
- **Σ** = terminales (el alfabeto del lenguaje final)
- **R** ⊆ V × (V ∪ Σ)* = reglas de producción
- **S ∈ V** = variable inicial

```
Notación: A → w  dice "la variable A puede reemplazarse por w"

Ejemplo: gramática para {aⁿbⁿ | n ≥ 0}

  G = ({S}, {a,b}, {S → aSb | ε}, S)
  
  Reglas:
    S → aSb
    S → ε

  Derivación de "aabb":
    S → aSb → aaSbb → aaεbb = aabb ✓

  Derivación de "aaabbb":
    S → aSb → aaSbb → aaaSbbb → aaaεbbb = aaabbb ✓
```

### Ejemplos de CFG

```
Lenguaje de expresiones aritméticas:
  S → S + S | S - S | S * S | S / S | (S) | n
  
  Derivación de "3 + 4 * 2":
    S → S + S → n + S → n + S * S → n + n * S → n + n * n

Lenguaje de paréntesis balanceados:
  S → ε | SS | (S)
  
  Derivaciones de "()()":
    S → SS → ()S → ()() ✓
    S → SS → S() → ()() ✓  (misma cadena, derivación distinta = ambigüedad)

Fragmento de gramática de C:
  stmt → if (expr) stmt
       | if (expr) stmt else stmt
       | while (expr) stmt
       | { stmt_list }
       | expr ;
       | ;
```

## Árboles de derivación (parse trees)

Un árbol de derivación representa la estructura jerárquica de una derivación.

```
Árbol para "3 + 4 * 2" con la gramática E → E+E | E*E | n:

          E
        / | \
       E  +  E
       |    / | \
       3   E  *  E
           |     |
           4     2
```

## Ambigüedad

Una gramática es **ambigua** si existe una string con dos o más árboles de derivación distintos (o equivalentemente, dos derivaciones izquierdas distintas).

```
Gramática E → E+E | E*E | n es ambigua para "1+2*3":

  Árbol 1 (+ primero):          Árbol 2 (* primero):
      E                             E
    / | \                         / | \
   E  +  E                       E  *  E
   |    / | \                  / | \   |
   1   E  *  E                E  +  E  3
       |     |                |     |
       2     3                1     2
  Resultado: (1+2)*3 = 9     Resultado: 1+(2*3) = 7

Para lenguajes de programación, la ambigüedad es un problema real.
Soluciones:
  1. Reescribir la gramática para que sea no ambigua
  2. Añadir reglas de precedencia y asociatividad externas a la gramática

Gramática no ambigua para expresiones (precedencia correcta):
  E → E + T | T           ← suma es de menor precedencia
  T → T * F | F           ← producto es de mayor precedencia
  F → (E) | n             ← átomos
```

## Forma Normal de Chomsky (CNF)

Toda CFG puede transformarse en CNF donde todas las producciones tienen la forma:
- A → BC (exactamente dos variables)
- A → a (exactamente un terminal)
- S → ε (solo si ε ∈ L(G))

```
Proceso de transformación:
  1. Eliminar ε-producciones (A → ε)
  2. Eliminar producciones unitarias (A → B)
  3. Convertir producciones largas:
     A → BCDE se convierte en:
       A → BX₁
       X₁ → CX₂
       X₂ → DE

La CNF es útil para el algoritmo CYK (Cocke-Younger-Kasami) que decide si
w ∈ L(G) en O(n³ |G|) — programación dinámica sobre subcadenas.
```

## Autómata de Pila (PDA)

Los PDA son los reconocedores equivalentes a las CFG. A diferencia de los DFA, tienen una **pila** (memoria ilimitada pero con acceso LIFO).

### Definición formal

Un PDA es una 6-tupla M = (Q, Σ, Γ, δ, q₀, F) donde:
- **Γ** = alfabeto de la pila
- **δ: Q × (Σ ∪ {ε}) × (Γ ∪ {ε}) → ℘(Q × (Γ ∪ {ε})*)**
  — dado el estado actual, el símbolo de entrada y el tope de la pila,
    devuelve los posibles (nuevo estado, string a poner en la pila)

```
PDA para {aⁿbⁿ | n ≥ 0}:

Estados: {q₀, q₁, q₂}   — q₀=inicio, q₁=leyendo b's, q₂=aceptación
Σ = {a, b},  Γ = {A, $}   — A representa una 'a' en la pila, $ es el fondo
q₀ = estado inicial, F = {q₀, q₂}

Transiciones:
  (q₀, ε, ε) → (q₀, $)          — inicializar pila con $
  (q₀, a, ε) → (q₀, A)          — leer 'a': apilar A
  (q₀, b, A) → (q₁, ε)          — leer 'b': desapilar A
  (q₁, b, A) → (q₁, ε)          — leer más b's: seguir desapilando
  (q₁, ε, $) → (q₂, ε)          — pila vacía (solo $): aceptar

Ejecución de "aabb":
  (q₀, aabb, ε)
  → (q₀, abb, $)    — apilar $
  → (q₀, bb, $A)    — apilar A
  → (q₀, b, $AA)    — apilar A
  → (q₁, b, $A)     — desapilar A (leyendo b)
  → (q₁, ε, $)      — desapilar A
  → (q₂, ε, ε)      — acepta! ✓
```

```csharp
// Simulador simplificado de PDA no determinista
public class PDA
{
    // Configuración: (estado, string restante, contenido de la pila)
    private record Config(int Estado, int Pos, Stack<char> Pila);

    private readonly Dictionary<(int estado, char? entrada, char? tope),
                                List<(int nuevoEstado, string? apilar)>> _delta = new();

    private readonly int _estadoInicial;
    private readonly HashSet<int> _aceptacion;

    // Simular por BFS (para NFA-PDA)
    public bool Acepta(string w)
    {
        var visitados = new HashSet<string>();
        var queue = new Queue<(int estado, int pos, string pila)>();
        queue.Enqueue((_estadoInicial, 0, ""));

        while (queue.Count > 0)
        {
            var (estado, pos, pila) = queue.Dequeue();
            string key = $"{estado},{pos},{pila}";
            if (!visitados.Add(key)) continue;

            // ¿Aceptar?
            bool input_consumido = pos == w.Length;
            if (input_consumido && _aceptacion.Contains(estado)) return true;

            char? entrada = pos < w.Length ? w[pos] : null;
            char? tope    = pila.Length > 0 ? pila[^1] : null;

            // Probar todas las transiciones aplicables
            foreach (var (entr, top) in new (char?, char?)[]
                { (entrada, tope), (entrada, null), (null, tope), (null, null) })
            {
                if (!_delta.TryGetValue((estado, entr, top), out var transiciones)) continue;
                foreach (var (nuevoEstado, apilar) in transiciones)
                {
                    var nuevaPila = pila;
                    if (top.HasValue) nuevaPila = nuevaPila[..^1]; // pop
                    if (apilar != null) nuevaPila += apilar;       // push

                    int nuevoPos = entr.HasValue ? pos + 1 : pos;
                    queue.Enqueue((nuevoEstado, nuevoPos, nuevaPila));
                }
            }
        }
        return false;
    }
}
```

## Lema de bombeo para CFL

Los CFL también tienen un lema de bombeo, pero con **dos** partes que se bombean simultáneamente.

### Enunciado

Si L es CFL, existe p tal que para todo w ∈ L con |w| ≥ p, podemos escribir w = uvxyz donde:
1. |vy| > 0 (al menos una de v, y no es vacía)
2. |vxy| ≤ p
3. Para todo i ≥ 0: uvⁱxyⁱz ∈ L

### Ejemplo: L = {aⁿbⁿcⁿ | n ≥ 0} no es CFL

```
Asumir L es CFL con constante p.
Elegir w = aᵖbᵖcᵖ (|w| = 3p ≥ p). w ∈ L ✓

Cualquier descomposición w = uvxyz con |vy|>0 y |vxy|≤p:
  vxy abarca a lo sumo p+1 caracteres consecutivos.
  
  Caso 1: vxy está solo en las a's (o solo en las b's, o solo en las c's):
    Bombear i=2: se aumentan las a's pero no las b's ni c's → no igual número → ∉ L ✗

  Caso 2: vxy cruza la frontera a-b o b-c:
    Como |vxy|≤p, no puede cruzar ambas fronteras → contiene a lo sumo dos tipos de letras.
    v e y solo contienen dos tipos → al bombear i=2, las dos aumentan pero la tercera no.
    → no igual número de a's, b's y c's → ∉ L ✗

En todos los casos se llega a contradicción → L no es CFL. ∎
```

## Propiedades de cierre de CFL

Los CFL son cerrados bajo:
- Unión: L₁ ∪ L₂ (usar S → S₁ | S₂)
- Concatenación: L₁L₂ (usar S → S₁S₂)
- Estrella de Kleene: L₁* (usar S → SS₁ | ε)
- Homomorfismo

Los CFL **NO** son cerrados bajo:
- Intersección (en general)
- Complemento

```
Contraejemplo para cierre bajo intersección:
  L₁ = {aⁿbⁿcᵐ | n,m ≥ 0}  — es CFL (mismo # de a's y b's, c's libres)
  L₂ = {aᵐbⁿcⁿ | n,m ≥ 0}  — es CFL (a's libres, mismo # de b's y c's)
  L₁ ∩ L₂ = {aⁿbⁿcⁿ | n ≥ 0} — NO es CFL (demostrado arriba)

PERO: CFL ∩ Regular = CFL  (la intersección con un regular sí es CFL)
      CFL ∩ CFL no necesariamente es CFL
```

## Aplicaciones: parsers y compiladores

```
La fase de análisis sintáctico (parsing) de un compilador implementa un PDA:
  
  Top-down (LL parsers): DFA + pila, lee de izquierda a derecha, derivación izquierda
    LL(k) = mira k símbolos adelante para decidir qué producción usar
    LL(1) = la mayoría de lenguajes de programación bien diseñados

  Bottom-up (LR parsers): más poderosos
    LR(0), SLR(1), LALR(1), LR(1)
    yacc/bison generan parsers LALR(1)
    
Gramáticas ambiguas → parsers que no saben qué producción elegir → conflictos shift/reduce.
Por eso los lenguajes de programación tienen reglas de precedencia explícitas en su gramática.

ANTLR, PEG parsers: van más allá de los CFL clásicos con predicados semánticos.
```
