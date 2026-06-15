---
title: "Conjuntos, Relaciones y Funciones"
description: "Teoría de conjuntos, operaciones, relaciones de equivalencia y orden, funciones inyectivas/sobreyectivas y cardinalidad de Cantor."
topic: "Matemáticas Discretas"
tags: ["conjuntos", "relaciones", "funciones", "cardinalidad", "cantor", "equivalencia"]
date: 2026-06-12
order: 2
---

## Conjuntos

Un **conjunto** es una colección bien definida de objetos (elementos). La pertenencia es la relación fundamental.

```
Notación:
  A = {1, 2, 3}             — por extensión
  B = {x ∈ ℤ | x² < 10}   — por comprensión (B = {-3,-2,-1,0,1,2,3})
  ∅ = {}                    — conjunto vacío
  |A| = 3                   — cardinalidad (número de elementos)

Conjuntos numéricos estándar:
  ℕ = {0, 1, 2, 3, ...}    — naturales (algunos autores excluyen el 0)
  ℤ = {..., -2, -1, 0, 1, 2, ...}  — enteros
  ℚ = {p/q | p,q ∈ ℤ, q ≠ 0}      — racionales
  ℝ                         — reales
  ℂ = {a + bi | a,b ∈ ℝ}  — complejos
  ℕ ⊂ ℤ ⊂ ℚ ⊂ ℝ ⊂ ℂ
```

### Relaciones entre conjuntos

```
Pertenencia:   a ∈ A   — a es elemento de A
No pertenencia: a ∉ A
Subconjunto:   A ⊆ B   — todo elemento de A está en B (A puede ser igual a B)
Subconjunto propio: A ⊂ B — A ⊆ B y A ≠ B
Igualdad:      A = B   — A ⊆ B y B ⊆ A

Ejemplo:
  {1, 2} ⊆ {1, 2, 3}    → Verdadero
  {1, 2} ⊂ {1, 2, 3}    → Verdadero (propio porque 3 ∉ {1,2})
  {1, 2} ⊆ {1, 2}        → Verdadero
  {1, 2} ⊂ {1, 2}        → Falso (no es propio, son iguales)
  {1, 4} ⊆ {1, 2, 3}    → Falso (4 ∉ {1,2,3})
```

## Operaciones con conjuntos

```
Unión:         A ∪ B = {x | x ∈ A ∨ x ∈ B}
Intersección:  A ∩ B = {x | x ∈ A ∧ x ∈ B}
Diferencia:    A \ B = {x | x ∈ A ∧ x ∉ B}  (también A - B)
Complemento:   Aᶜ = U \ A  (U = conjunto universal)
Diferencia simétrica: A △ B = (A \ B) ∪ (B \ A) = (A ∪ B) \ (A ∩ B)

Producto cartesiano: A × B = {(a,b) | a ∈ A ∧ b ∈ B}
  {1,2} × {a,b} = {(1,a), (1,b), (2,a), (2,b)}
  |A × B| = |A| × |B|
```

### Leyes de conjuntos (espejo de lógica)

```
De Morgan:
  (A ∪ B)ᶜ = Aᶜ ∩ Bᶜ     ← ¬(P ∨ Q) ≡ ¬P ∧ ¬Q
  (A ∩ B)ᶜ = Aᶜ ∪ Bᶜ     ← ¬(P ∧ Q) ≡ ¬P ∨ ¬Q

Distributividad:
  A ∩ (B ∪ C) = (A ∩ B) ∪ (A ∩ C)
  A ∪ (B ∩ C) = (A ∪ B) ∩ (A ∪ C)

Absorción:   A ∪ (A ∩ B) = A,   A ∩ (A ∪ B) = A
Idempotencia: A ∪ A = A,   A ∩ A = A
```

## Conjunto potencia (power set)

El conjunto de todos los subconjuntos de A.

```
A = {1, 2, 3}
℘(A) = {∅, {1}, {2}, {3}, {1,2}, {1,3}, {2,3}, {1,2,3}}
|℘(A)| = 2³ = 8

En general: |℘(A)| = 2^|A|

El conjunto potencia de un conjunto con n elementos tiene 2ⁿ elementos.
Esto aparece constantemente en análisis de algoritmos (subconjuntos).
```

## Relaciones

Una **relación** R sobre A es un subconjunto del producto cartesiano A × A.
Si (a, b) ∈ R, escribimos aRb o R(a, b).

```
Ejemplo: "es divisor de" sobre ℕ
  R = {(1,1), (1,2), (1,3), ..., (2,4), (2,6), ...}
  2R6 → Verdadero (2 divide a 6)
  3R7 → Falso (3 no divide a 7)
```

### Propiedades de relaciones

```
Reflexiva:     ∀a ∈ A: aRa
               "= " es reflexiva: a = a ✓
               "< " no es reflexiva: a < a es siempre falso ✗

Simétrica:     ∀a,b ∈ A: aRb → bRa
               "= " es simétrica: a=b → b=a ✓
               "≤" no es simétrica: 2≤3 pero 3≤2 es falso ✗

Antisimétrica: ∀a,b ∈ A: (aRb ∧ bRa) → a=b
               "≤" es antisimétrica ✓ (a≤b y b≤a → a=b)
               "=" es antisimétrica ✓ (trivialmente)

Transitiva:    ∀a,b,c ∈ A: (aRb ∧ bRc) → aRc
               "=" es transitiva ✓
               "< " es transitiva: a<b y b<c → a<c ✓
               "es amigo de" NO es transitiva en general ✗
```

### Relaciones de equivalencia

Una relación R es una **relación de equivalencia** si es reflexiva, simétrica Y transitiva.

```
Ejemplos:
  "≡ (mod n)" — congruencia módulo n
    5 ≡ 2 (mod 3) porque 5-2=3 es divisible por 3
    Es reflexiva:     a ≡ a (mod n) siempre
    Es simétrica:     a ≡ b → b ≡ a (mod n)
    Es transitiva:    a≡b y b≡c → a≡c (mod n)

  "Tener el mismo número de caracteres" sobre strings
  "Ser paralelas" sobre rectas
  "Ser del mismo partido" sobre personas

Clases de equivalencia:
  [a]_R = {b ∈ A | aRb}  — todos los elementos equivalentes a a

  Para ≡ (mod 3) con A = ℤ:
    [0] = {..., -6, -3, 0, 3, 6, ...}
    [1] = {..., -5, -2, 1, 4, 7, ...}
    [2] = {..., -4, -1, 2, 5, 8, ...}

  Las clases de equivalencia forman una partición del conjunto:
    son disjuntas entre sí y su unión es todo A.
```

### Órdenes parciales y totales

Una relación R es un **orden parcial** si es reflexiva, antisimétrica y transitiva.

```
Orden parcial: (ℕ, ≤)    ← ≤ es reflexiva, antisimétrica y transitiva
Orden parcial: (℘(A), ⊆) ← ⊆ tiene las tres propiedades

"Parcial" porque no todos los elementos son comparables:
  {1,2} y {2,3} en (℘({1,2,3}), ⊆): ninguno es subconjunto del otro

Orden total (o lineal): todo par de elementos es comparable
  (ℕ, ≤) es un orden total: ∀a,b ∈ ℕ: a≤b ∨ b≤a

Diagrama de Hasse — representación visual de un orden parcial:
  Solo se dibuja la relación "inmediata" (sin los transitivos redundantes)

  ℘({1,2}):     {1,2}
               /     \
             {1}     {2}
               \     /
                 ∅
```

## Funciones

Una **función** f: A → B asigna a cada elemento de A exactamente un elemento de B.

```
A = dominio, B = codominio
Imagen (rango): Im(f) = {f(a) | a ∈ A} ⊆ B

f: ℝ → ℝ, f(x) = x²
  Dominio: ℝ
  Codominio: ℝ
  Imagen: [0, +∞) — solo valores no negativos

g: {1,2,3} → {a,b,c,d}, g(1)=a, g(2)=b, g(3)=a
  Válida: cada elemento del dominio tiene exactamente una imagen
  No inyectiva: g(1)=g(3)=a (dos elementos van al mismo sitio)
```

### Tipos de funciones

```
Inyectiva (1-a-1): elementos distintos del dominio van a elementos distintos del codominio
  f(a) = f(b) → a = b
  Equivalente: |Im(f)| = |A|

  f(x) = 2x es inyectiva en ℝ (distintas x dan distintos 2x)
  f(x) = x² NO es inyectiva (f(2) = f(-2) = 4)

Sobreyectiva (sobre): Im(f) = B — todo elemento del codominio es imagen de algo
  ∀b ∈ B ∃a ∈ A: f(a) = b

  f: ℤ → ℤ, f(n) = n+1 es sobreyectiva (todo entero es imagen de n-1)
  f: ℕ → ℕ, f(n) = 2n NO es sobreyectiva (los impares no son imagen de nadie)

Biyectiva: inyectiva Y sobreyectiva
  Cada elemento del codominio tiene exactamente un preimage
  Existe la función inversa f⁻¹: B → A

  f: ℝ → ℝ, f(x) = 2x+1 es biyectiva
  f⁻¹(y) = (y-1)/2
```

### Composición de funciones

```
(g ∘ f)(x) = g(f(x))  — aplicar f primero, luego g

f: ℝ → ℝ, f(x) = x + 1
g: ℝ → ℝ, g(x) = x²
(g ∘ f)(x) = g(f(x)) = (x+1)²
(f ∘ g)(x) = f(g(x)) = x² + 1

Generalmente g ∘ f ≠ f ∘ g (la composición no es conmutativa)

Propiedades:
  Composición de inyectivas → inyectiva
  Composición de sobreyectivas → sobreyectiva
  Composición de biyectivas → biyectiva
  (g ∘ f)⁻¹ = f⁻¹ ∘ g⁻¹
```

## Cardinalidad

La cardinalidad mide el "tamaño" de un conjunto. Para conjuntos finitos es simplemente su número de elementos. Para infinitos, la cosa se complica.

```
Dos conjuntos A y B tienen la misma cardinalidad si existe una biyección f: A → B.
Notación: |A| = |B|
```

### Conjuntos contablemente infinitos

```
ℕ es el conjunto infinito "más pequeño". Un conjunto es contable si existe
una biyección con ℕ (o con algún subconjunto de ℕ).

Sorprendentemente:
  |ℕ| = |ℤ|   — los enteros son contables
    Biyección: 0→0, 1→1, -1→2, 2→3, -2→4, 3→5, ...
    f(n) = 2n si n≥0, 2|n|-1 si n<0

  |ℕ| = |ℚ|   — los racionales son contables
    Biyección por el argumento diagonal de Cantor:
    Enumerar p/q en una tabla y recorrerla en zig-zag

  |ℕ| = |ℕ × ℕ|  — los pares de naturales son contables
    f(m,n) = (m+n)(m+n+1)/2 + m  (función de Cantor)
```

### El argumento diagonal de Cantor — ℝ es incontable

```
Suponer por contradicción que ℝ (o solo [0,1]) es contable.
Entonces podemos listar todos sus elementos:
  r₁ = 0.a₁₁ a₁₂ a₁₃ a₁₄ ...
  r₂ = 0.a₂₁ a₂₂ a₂₃ a₂₄ ...
  r₃ = 0.a₃₁ a₃₂ a₃₃ a₃₄ ...
  ...

Construir d = 0.d₁ d₂ d₃ ... donde:
  dᵢ = 1 si aᵢᵢ ≠ 1
  dᵢ = 2 si aᵢᵢ = 1

d difiere de r₁ en el dígito 1, de r₂ en el dígito 2, etc.
→ d no está en la lista → contradicción

|ℝ| > |ℕ|. Se denota |ℝ| = c = 2^ℵ₀ (cardinalidad del continuo).
```

### Jerarquía de infinitos

```
ℵ₀ = |ℕ| (aleph-cero) — el infinito contable
c  = |ℝ| = 2^ℵ₀      — el continuo
2^c = |℘(ℝ)|          — y así sucesivamente...

Teorema de Cantor: para cualquier conjunto A, |A| < |℘(A)|
→ No existe un conjunto "más grande de todos" — siempre hay uno mayor.
```

## Aplicaciones en ciencias de la computación

```
Conjuntos → tipos en programación, teoría de tipos
Relaciones → tablas en SQL, grafos, dependencias
Funciones  → mapas en programación funcional, hashing
Cardinalidad → ¿cuántos programas posibles existen?
               Hay ℵ₀ programas (strings finitos sobre alfabeto finito)
               Pero |ℝ| funciones ℕ→ℕ
               → hay más funciones que programas → la mayoría de funciones son
                 incomputables (Cantor + Turing)
Órdenes parciales → dependencias de compilación, topological sort
Relaciones de equivalencia → clases de equivalencia en compiladores,
                              minimización de autómatas
```

```csharp
// Implementación de conjuntos y relaciones en C#
var A = new HashSet<int> { 1, 2, 3, 4 };
var B = new HashSet<int> { 3, 4, 5, 6 };

var union        = A.Union(B).ToHashSet();           // {1,2,3,4,5,6}
var interseccion = A.Intersect(B).ToHashSet();       // {3,4}
var diferencia   = A.Except(B).ToHashSet();          // {1,2}
var difSimetrica = union.Except(interseccion).ToHashSet(); // {1,2,5,6}

// Verificar propiedades de una relación sobre un conjunto
bool EsReflexiva<T>(IEnumerable<T> dominio, HashSet<(T,T)> R)
    => dominio.All(a => R.Contains((a, a)));

bool EsSimetrica<T>(HashSet<(T,T)> R)
    => R.All(par => R.Contains((par.Item2, par.Item1)));

bool EsTransitiva<T>(IEnumerable<T> dominio, HashSet<(T,T)> R)
    => R.All(par1 =>
        R.Where(par2 => par2.Item1.Equals(par1.Item2))
         .All(par2 => R.Contains((par1.Item1, par2.Item2))));

bool EsEquivalencia<T>(IEnumerable<T> dominio, HashSet<(T,T)> R)
    => EsReflexiva(dominio, R) && EsSimetrica(R) && EsTransitiva(dominio, R);

// Conjunto potencia
IEnumerable<IEnumerable<T>> ConjuntoPotencia<T>(List<T> conjunto)
{
    if (conjunto.Count == 0) return [[]];
    var head = conjunto[0];
    var tail = conjunto.Skip(1).ToList();
    var sinHead = ConjuntoPotencia(tail);
    var conHead  = sinHead.Select(s => s.Prepend(head));
    return sinHead.Concat(conHead);
}
```
