---
title: "Inducción Matemática y Recurrencias"
description: "Inducción débil y fuerte, ejemplos clásicos, relaciones de recurrencia lineales y la ecuación característica."
topic: "Matemáticas Discretas"
tags: ["induccion", "recurrencias", "ecuacion-caracteristica", "demostracion", "fibonacci"]
date: 2026-06-12
order: 5
---

## Inducción matemática

La inducción matemática demuestra que una propiedad P(n) es verdadera para todos los enteros n ≥ n₀.

### Estructura de una demostración por inducción

```
1. Base (caso inicial): demostrar P(n₀) directamente.
2. Paso inductivo: asumir P(k) (hipótesis de inducción) y demostrar P(k+1).

Si ambos pasos son válidos, P(n) es verdadero para todo n ≥ n₀.

Analogía: fichas de dominó
  Base: la primera ficha cae.
  Paso: si la ficha k cae, empuja a la k+1.
  Conclusión: todas las fichas caen.
```

### Ejemplo 1: suma de los primeros n enteros

```
Demostrar: 1 + 2 + 3 + ... + n = n(n+1)/2  para todo n ≥ 1

Base (n=1): 1 = 1×2/2 = 1 ✓

Paso: asumir 1 + 2 + ... + k = k(k+1)/2
  Demostrar: 1 + 2 + ... + k + (k+1) = (k+1)(k+2)/2

  LHS = (1+2+...+k) + (k+1)
       = k(k+1)/2 + (k+1)            [hipótesis de inducción]
       = (k+1)(k/2 + 1)
       = (k+1)(k+2)/2                ✓ = RHS  ∎
```

### Ejemplo 2: desigualdad geométrica

```
Demostrar: 2ⁿ > n²  para todo n ≥ 5

Base (n=5): 2⁵ = 32 > 25 = 5² ✓

Paso: asumir 2ᵏ > k² para algún k ≥ 5
  Demostrar: 2ᵏ⁺¹ > (k+1)²

  2ᵏ⁺¹ = 2 × 2ᵏ > 2k²             [hipótesis]
  Necesitamos: 2k² > (k+1)² = k² + 2k + 1
  ⟺ k² > 2k + 1 = k² - 2k - 1 > 0
  ⟺ k² - 2k - 1 > 0
  Para k ≥ 3: k² - 2k - 1 = k(k-2) - 1 ≥ 3×1 - 1 = 2 > 0 ✓ ∎
```

### Ejemplo 3: divisibilidad

```
Demostrar: 3 | n³ - n  para todo n ≥ 0

Base (n=0): 0³ - 0 = 0, y 3 | 0 ✓

Paso: asumir 3 | k³ - k
  (k+1)³ - (k+1) = k³ + 3k² + 3k + 1 - k - 1
                  = (k³ - k) + 3k² + 3k
                  = (k³ - k) + 3k(k+1)
  
  3 | (k³-k) por hipótesis
  3 | 3k(k+1) obviamente
  ∴ 3 | (k+1)³ - (k+1) ✓ ∎

Nota: también se puede ver que n³-n = n(n-1)(n+1) = producto de 3 consecutivos,
y en 3 consecutivos siempre hay un múltiplo de 3.
```

## Inducción fuerte (o completa)

En la inducción fuerte, la hipótesis asume P(n₀), P(n₀+1), ..., P(k) — no solo P(k).

```
Útil cuando P(k+1) depende de varios casos previos, no solo de P(k).

Ejemplo: Teorema fundamental de la aritmética (existencia)
  Todo n ≥ 2 es primo o producto de primos.

  Base (n=2): 2 es primo ✓

  Paso inductivo: asumir que todo entero m con 2 ≤ m < k+1 es primo o producto de primos.
  Si k+1 es primo → listo.
  Si k+1 es compuesto → k+1 = a × b con 2 ≤ a,b < k+1
  Por hipótesis fuerte, a y b son primos o productos de primos
  → k+1 = producto de primos ✓ ∎
```

### Fibonacci y la inducción fuerte

```
Fib(n): 0, 1, 1, 2, 3, 5, 8, 13, 21, 34, 55, ...
Definición: Fib(0)=0, Fib(1)=1, Fib(n) = Fib(n-1) + Fib(n-2)

Demostrar: Fib(n) < 2ⁿ para todo n ≥ 0

Bases: Fib(0)=0 < 1=2⁰ ✓, Fib(1)=1 < 2=2¹ ✓

Paso (inducción fuerte): asumir Fib(j) < 2ʲ para todo j ≤ k (k ≥ 1)
  Fib(k+1) = Fib(k) + Fib(k-1) < 2ᵏ + 2ᵏ⁻¹ = 3 × 2ᵏ⁻¹ < 4 × 2ᵏ⁻¹ = 2ᵏ⁺¹ ✓ ∎

Resultado exacto — Fórmula de Binet:
  Fib(n) = (φⁿ - ψⁿ) / √5
  donde φ = (1+√5)/2 ≈ 1.618 (la proporción áurea)
        ψ = (1-√5)/2 ≈ -0.618

  → Fib(n) ≈ φⁿ/√5 (crece exponencialmente como φⁿ)
```

## Relaciones de recurrencia

Una relación de recurrencia define una secuencia en términos de sus términos anteriores.

```
T(1) = 1
T(n) = 2T(n/2) + n    ← recurrencia del Merge Sort

a(0) = 1, a(1) = 2
a(n) = 3a(n-1) - 2a(n-2)   ← recurrencia lineal de orden 2
```

### Recurrencias lineales homogéneas con coeficientes constantes

La forma es:
```
a(n) = c₁a(n-1) + c₂a(n-2) + ... + cₖa(n-k)

La solución tiene la forma a(n) = r₁ⁿ donde r es raíz de la
ecuación característica: rᵏ - c₁rᵏ⁻¹ - ... - cₖ = 0
```

### Método de la ecuación característica

**Caso 1: k raíces distintas r₁, r₂, ..., rₖ**

```
a(n) = A₁r₁ⁿ + A₂r₂ⁿ + ... + Aₖrₖⁿ

Las constantes A₁...Aₖ se determinan con las condiciones iniciales.
```

**Ejemplo: Fibonacci**

```
Fib(n) = Fib(n-1) + Fib(n-2)
Ecuación característica: r² = r + 1 → r² - r - 1 = 0

Raíces: r = (1 ± √5)/2
  r₁ = (1+√5)/2 = φ ≈ 1.618
  r₂ = (1-√5)/2 = ψ ≈ -0.618

Solución general: Fib(n) = A×φⁿ + B×ψⁿ

Condiciones iniciales: Fib(0)=0, Fib(1)=1
  Fib(0) = A + B = 0       → B = -A
  Fib(1) = Aφ + Bψ = 1     → A(φ-ψ) = 1 → A = 1/(φ-ψ) = 1/√5

Fib(n) = (φⁿ - ψⁿ)/√5  ← fórmula de Binet
```

**Ejemplo 2: recurrencia simple**

```
a(n) = 3a(n-1) - 2a(n-2)  con a(0)=1, a(1)=2

Ecuación característica: r² - 3r + 2 = 0
  (r-1)(r-2) = 0 → r₁=1, r₂=2

Solución general: a(n) = A×1ⁿ + B×2ⁿ = A + B×2ⁿ

Condiciones: a(0)=1 → A+B=1
             a(1)=2 → A+2B=2
  → B=1, A=0

a(n) = 2ⁿ  (verificar: a(2) = 3×2 - 2×1 = 4 = 2² ✓, a(3) = 3×4-2×2 = 8 = 2³ ✓)
```

**Caso 2: raíz r de multiplicidad m**

```
Si r es raíz de multiplicidad m:
  a(n) incluye los términos: (A₁ + A₂n + A₃n² + ... + Aₘnᵐ⁻¹) × rⁿ

Ejemplo: a(n) = 2a(n-1) - a(n-2) con a(0)=1, a(1)=3
  r² - 2r + 1 = 0 → (r-1)² = 0 → r=1 (multiplicidad 2)

  a(n) = (A + Bn) × 1ⁿ = A + Bn

  a(0)=1 → A=1
  a(1)=3 → 1+B=3 → B=2

  a(n) = 1 + 2n  (secuencia aritmética de diferencia 2)
```

### Recurrencias no homogéneas

Cuando hay un término "extra" f(n):
```
a(n) = c₁a(n-1) + ... + cₖa(n-k) + f(n)

Método: Solución particular + solución homogénea
  a(n) = a_hom(n) + a_part(n)

Si f(n) es un polinomio de grado d → probar a_part(n) = polinomio de grado d
Si f(n) = bⁿ → probar a_part(n) = C×bⁿ
Si f(n) = n×bⁿ → probar a_part(n) = (Cn+D)×bⁿ
```

**Ejemplo: Torre de Hanói**

```
T(1) = 1
T(n) = 2T(n-1) + 1   ← mover n discos = mover n-1 (2 veces) + mover el grande

Homogénea: T_hom(n) = A×2ⁿ
Particular: T_part(n) = C  (constante)
  C = 2C + 1 → -C = 1 → C = -1

T(n) = A×2ⁿ - 1

T(1) = 1 → 2A - 1 = 1 → A = 1

T(n) = 2ⁿ - 1

Con 64 discos: T(64) = 2⁶⁴ - 1 ≈ 1.8 × 10¹⁹ movimientos.
A un movimiento por segundo → 585 mil millones de años.
```

## Master Theorem desde la perspectiva matemática

```
Para T(n) = aT(n/b) + f(n):

Sea c_crit = log_b(a)

El árbol de recursión tiene log_b(n) niveles.
El nivel i tiene aⁱ subproblemas de tamaño n/bⁱ.
El trabajo en el nivel i es aⁱ × f(n/bⁱ).

Trabajo total en las hojas: a^(log_b n) = n^(log_b a) = n^c_crit

Caso 1: f(n) = O(n^(c_crit-ε)) — trabajo de las hojas domina
  T(n) = Θ(n^c_crit)

Caso 2: f(n) = Θ(n^c_crit log^k n) — trabajo similar en cada nivel
  T(n) = Θ(n^c_crit log^(k+1) n)

Caso 3: f(n) = Ω(n^(c_crit+ε)) — trabajo de la raíz domina
  T(n) = Θ(f(n))
```

```csharp
// Verificar la fórmula de Fibonacci vs la computación directa
double FibBinet(int n)
{
    double phi = (1 + Math.Sqrt(5)) / 2;
    double psi = (1 - Math.Sqrt(5)) / 2;
    return (Math.Pow(phi, n) - Math.Pow(psi, n)) / Math.Sqrt(5);
}

// Para n grande, usar inducción + memoización
long[] FibArray(int maxN)
{
    var fib = new long[maxN + 1];
    fib[0] = 0; if (maxN > 0) fib[1] = 1;
    for (int i = 2; i <= maxN; i++) fib[i] = fib[i-1] + fib[i-2];
    return fib;
}

// Suma de los primeros n enteros (fórmula demostrada por inducción)
long SumaGauss(int n) => (long)n * (n + 1) / 2;

// Torre de Hanói — T(n) = 2ⁿ - 1 movimientos
long HanoiMovimientos(int n) => (1L << n) - 1; // 2ⁿ-1
```
