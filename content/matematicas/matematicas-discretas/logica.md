---
title: "Lógica Proposicional y de Predicados"
description: "Proposiciones, conectivos lógicos, tablas de verdad, equivalencias, predicados, cuantificadores y reglas de inferencia."
topic: "Matemáticas Discretas"
tags: ["logica", "proposiciones", "predicados", "inferencia", "sat", "tablas-verdad"]
date: 2026-06-12
order: 1
---

## Proposiciones

Una **proposición** es una afirmación que es verdadera (V) o falsa (F), nunca ambas.

```
Proposiciones válidas:
  "2 + 2 = 4"           → Verdadera
  "Todo primo es impar"  → Falsa (2 es primo y par)
  "n > 5"               → No es proposición (depende de n; es un predicado)
  "¿Qué hora es?"       → No es proposición (es una pregunta)
  "Este enunciado es falso" → No es proposición (paradoja del mentiroso)
```

## Conectivos lógicos

Las proposiciones se combinan con conectivos para formar proposiciones más complejas.

### Negación (¬)

```
¬P es verdadera cuando P es falsa.

P  | ¬P
---|----
V  |  F
F  |  V
```

### Conjunción (∧) — AND

```
P ∧ Q es verdadera solo cuando ambas son verdaderas.

P  | Q  | P ∧ Q
---|----|---------
V  | V  |   V
V  | F  |   F
F  | V  |   F
F  | F  |   F
```

### Disyunción (∨) — OR inclusivo

```
P ∨ Q es falsa solo cuando ambas son falsas.

P  | Q  | P ∨ Q
---|----|---------
V  | V  |   V
V  | F  |   V
F  | V  |   V
F  | F  |   F
```

### Implicación (→) — Si...entonces

```
P → Q es falsa solo cuando P es verdadera y Q es falsa.
"Si llueve, el suelo está mojado" — solo es falsa si llueve y el suelo NO está mojado.

P  | Q  | P → Q
---|----|---------
V  | V  |   V
V  | F  |   F    ← el único caso falso
F  | V  |   V    ← "ex falso quodlibet" — de lo falso se sigue cualquier cosa
F  | F  |   V

Formas equivalentes de P → Q:
  • ¬P ∨ Q          (eliminación de implicación)
  • ¬Q → ¬P         (contrarrecíproco — muy útil para demostraciones)
  • ¬(P ∧ ¬Q)       (no puede ser que P sea cierta y Q falsa)
```

### Bicondicional (↔) — si y solo si

```
P ↔ Q es verdadera cuando P y Q tienen el mismo valor de verdad.
Equivale a (P → Q) ∧ (Q → P).

P  | Q  | P ↔ Q
---|----|---------
V  | V  |   V
V  | F  |   F
F  | V  |   F
F  | F  |   V
```

### XOR (⊕) — OR exclusivo

```
P ⊕ Q es verdadera cuando exactamente uno de los dos es verdadero.
Equivale a ¬(P ↔ Q).
Fundamental en criptografía y circuitos digitales.

P ⊕ P = 0  (XOR consigo mismo = falso)
P ⊕ 0 = P  (XOR con falso = P)
P ⊕ 1 = ¬P (XOR con verdadero = negación)
```

## Tautologías, contradicciones y contingencias

```
Tautología: siempre verdadera, sea cual sea la asignación
  P ∨ ¬P          — "o llueve o no llueve"
  P → P
  (P ∧ Q) → P

Contradicción: siempre falsa
  P ∧ ¬P          — "llueve y no llueve"
  ¬(P ∨ ¬P)

Contingencia: verdadera en algunos casos, falsa en otros
  P ∧ Q
  P → Q
```

## Equivalencias lógicas fundamentales

Dos proposiciones son **lógicamente equivalentes** (P ≡ Q) si tienen la misma tabla de verdad.

```
Leyes de De Morgan (clave en CS):
  ¬(P ∧ Q) ≡ ¬P ∨ ¬Q
  ¬(P ∨ Q) ≡ ¬P ∧ ¬Q

  En código: !(a && b) == (!a || !b)
             !(a || b) == (!a && !b)

Doble negación:     ¬¬P ≡ P
Idempotencia:       P ∧ P ≡ P,   P ∨ P ≡ P
Absorción:          P ∧ (P ∨ Q) ≡ P,   P ∨ (P ∧ Q) ≡ P
Conmutatividad:     P ∧ Q ≡ Q ∧ P,     P ∨ Q ≡ Q ∨ P
Asociatividad:      (P ∧ Q) ∧ R ≡ P ∧ (Q ∧ R)
Distributividad:    P ∧ (Q ∨ R) ≡ (P ∧ Q) ∨ (P ∧ R)
                    P ∨ (Q ∧ R) ≡ (P ∨ Q) ∧ (P ∨ R)
Eliminación de imp: P → Q ≡ ¬P ∨ Q
Contrarrecíproco:   P → Q ≡ ¬Q → ¬P
Exportación:        P → (Q → R) ≡ (P ∧ Q) → R
```

## Lógica de predicados (primer orden)

Un **predicado** es una función que toma uno o más argumentos y devuelve un valor de verdad.

```
P(x) = "x es primo"
P(7) → Verdadero
P(4) → Falso

Mayor(x, y) = "x es mayor que y"
Mayor(5, 3) → Verdadero
Mayor(2, 8) → Falso
```

### Cuantificadores

```
∀x P(x)  — "Para todo x del dominio, P(x) es verdadero"
∃x P(x)  — "Existe al menos un x en el dominio tal que P(x) es verdadero"
∃!x P(x) — "Existe exactamente un x tal que P(x)" (unicidad)

Ejemplo con dominio ℤ (enteros):
  ∀x (x + 0 = x)          → Verdadero
  ∃x (x² = -1)            → Falso en ℝ, verdadero en ℂ
  ∀x ∃y (y > x)           → Verdadero (siempre hay un entero mayor)
  ∃x ∀y (y > x)           → Falso (no existe mínimo en ℤ)
```

### Negación de cuantificadores

```
¬(∀x P(x)) ≡ ∃x ¬P(x)
¬(∃x P(x)) ≡ ∀x ¬P(x)

Ejemplo:
  Afirmación:  "Todos los programas terminan" → ∀p Termina(p)
  Negación:    "Existe algún programa que no termina" → ∃p ¬Termina(p)
  (La negación es verdadera — es el problema de la detención)
```

## Reglas de inferencia

Las reglas de inferencia permiten derivar conclusiones a partir de premisas.

```
Modus Ponens (la más importante):
  Premisa 1:  P → Q
  Premisa 2:  P
  Conclusión: Q

  Si "está nublado → va a llover" y "está nublado",
  entonces "va a llover".

Modus Tollens (contrarrecíproco):
  Premisa 1:  P → Q
  Premisa 2:  ¬Q
  Conclusión: ¬P

  Si "está nublado → va a llover" y "no llueve",
  entonces "no está nublado".

Silogismo hipotético (transitividad):
  P → Q
  Q → R
  ─────
  P → R

Silogismo disyuntivo:
  P ∨ Q
  ¬P
  ─────
  Q

Adición:
  P
  ─────
  P ∨ Q    (de P solo, podemos afirmar P ∨ cualquier cosa)

Simplificación:
  P ∧ Q
  ─────
  P        (de P ∧ Q podemos concluir P)

Resolución (base de SAT solvers):
  P ∨ Q
  ¬P ∨ R
  ─────
  Q ∨ R
```

## Técnicas de demostración

```
Demostración directa: asumir P y derivar Q
  P → Q

Demostración por contrarrecíproco: asumir ¬Q y derivar ¬P
  Útil cuando la negación es más fácil de trabajar
  ¬Q → ¬P ≡ P → Q

Demostración por contradicción (reductio ad absurdum):
  Asumir ¬P y derivar una contradicción → P es verdadero
  Clásico: √2 es irracional

Demostración por casos:
  Dividir en casos exhaustivos y demostrar cada uno
  Si P ≡ P₁ ∨ P₂ ∨ ... ∨ Pₙ, demostrar Q en cada Pᵢ
```

### Ejemplo: √2 es irracional (por contradicción)

```
Asumir que √2 es racional → √2 = p/q con p,q enteros, MCD(p,q)=1 (fracción irreducible)

Entonces: 2 = p²/q² → 2q² = p²
  → p² es par → p es par (si p fuera impar, p²=impar)
  → p = 2k para algún entero k
  → 2q² = (2k)² = 4k² → q² = 2k²
  → q² es par → q es par

Pero si p y q son ambos pares, MCD(p,q) ≥ 2, contradiciendo MCD(p,q)=1. ∎
```

## SAT y su importancia en CS

El **problema de satisfacibilidad** (SAT) pregunta: ¿existe una asignación de verdad que satisfaga una fórmula booleana?

```
¿Es satisfacible (P ∨ Q) ∧ (¬P ∨ R) ∧ ¬R?

Intentar R=F:  (P ∨ Q) ∧ (¬P ∨ F) ∧ T = (P ∨ Q) ∧ ¬P
              ¬P → P=F → (F ∨ Q) → Q=V
              Solución: P=F, Q=V, R=F ✓
```

SAT fue el primer problema demostrado NP-completo (Cook-Levin, 1971). Los SAT solvers modernos (miniSAT, Z3, CryptoMiniSAT) resuelven instancias con millones de variables y se usan en:
- Verificación formal de hardware y software
- Compiladores (optimización, análisis de flujo)
- Planificación automática (IA)
- Criptoanálisis

## Implementación: evaluador de proposiciones

```csharp
// Representar y evaluar fórmulas proposicionales en C#
public abstract record Prop
{
    public abstract bool Evaluar(Dictionary<string, bool> asignacion);
}

public record Var(string Nombre) : Prop
{
    public override bool Evaluar(Dictionary<string, bool> a) => a[Nombre];
}

public record No(Prop P) : Prop
{
    public override bool Evaluar(Dictionary<string, bool> a) => !P.Evaluar(a);
}

public record Y(Prop P, Prop Q) : Prop
{
    public override bool Evaluar(Dictionary<string, bool> a) => P.Evaluar(a) && Q.Evaluar(a);
}

public record O(Prop P, Prop Q) : Prop
{
    public override bool Evaluar(Dictionary<string, bool> a) => P.Evaluar(a) || Q.Evaluar(a);
}

public record Implica(Prop P, Prop Q) : Prop
{
    public override bool Evaluar(Dictionary<string, bool> a) => !P.Evaluar(a) || Q.Evaluar(a);
}

// Generar tabla de verdad para una fórmula
void TablaDeVerdad(Prop formula, string[] variables)
{
    int n = variables.Length;
    Console.WriteLine(string.Join(" | ", variables) + " | Resultado");

    for (int mascara = 0; mascara < (1 << n); mascara++)
    {
        var asignacion = new Dictionary<string, bool>();
        var fila = new List<string>();
        for (int i = 0; i < n; i++)
        {
            bool valor = ((mascara >> (n - 1 - i)) & 1) == 1;
            asignacion[variables[i]] = valor;
            fila.Add(valor ? "V" : "F");
        }
        bool resultado = formula.Evaluar(asignacion);
        fila.Add(resultado ? "V" : "F");
        Console.WriteLine(string.Join(" | ", fila));
    }
}

// Uso: P → Q
var p = new Var("P");
var q = new Var("Q");
var formula = new Implica(p, q);
TablaDeVerdad(formula, ["P", "Q"]);
// P | Q | Resultado
// V | V | V
// V | F | F
// F | V | V
// F | F | V
```
