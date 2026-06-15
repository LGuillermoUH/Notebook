---
title: "Combinatoria"
description: "Principios de conteo, permutaciones, combinaciones, principio del palomar, inclusión-exclusión y funciones generatrices."
topic: "Matemáticas Discretas"
tags: ["combinatoria", "permutaciones", "combinaciones", "conteo", "palomar", "inclusion-exclusion"]
date: 2026-06-12
order: 3
---

## Por qué la combinatoria importa en CS

La combinatoria cuenta objetos sin enumerarlos uno a uno. Es la base del análisis de complejidad, la criptografía, la probabilidad y el diseño de algoritmos.

```
¿Cuántas contraseñas de 8 caracteres con letras y dígitos existen?
  → 36⁸ = 2.821.109.907.456 ≈ 2.8 × 10¹²

¿Cuántos tests son necesarios para probar todas las combinaciones de 30 flags booleanos?
  → 2³⁰ = 1.073.741.824 ≈ 10⁹ (imposible en práctica → por eso existe el testing de cobertura)

¿Cuántas permutaciones tiene un array de 20 elementos?
  → 20! = 2.432.902.008.176.640.000 ≈ 2.4 × 10¹⁸ (el Quick Sort promedio es mucho mejor que esto)
```

## Principios básicos de conteo

### Regla del producto (multiplicación)

Si la tarea A puede hacerse de m formas y la tarea B de n formas, y son independientes, entonces A y B juntas pueden hacerse de **m × n** formas.

```
Ejemplo: un menú tiene 3 entrantes, 4 platos principales y 2 postres.
Menús posibles: 3 × 4 × 2 = 24

Contraseña de 4 dígitos (0-9): 10 × 10 × 10 × 10 = 10⁴ = 10.000
  Con todos distintos: 10 × 9 × 8 × 7 = 5.040
```

### Regla de la suma

Si la tarea A puede hacerse de m formas O la tarea B de n formas (mutuamente excluyentes), el total es **m + n**.

```
Contraseñas que empiezan por letra O por dígito:
  Solo letras en primera posición: 26
  Solo dígitos en primera posición: 10
  Total para la primera posición: 26 + 10 = 36
```

### Regla del complemento

Contar lo que NO queremos y restarlo del total.

```
Contraseñas de 6 caracteres (letras+dígitos) que tienen AL MENOS un dígito:
  Total - (sin ningún dígito) = 36⁶ - 26⁶ = 2.176.782.336 - 308.915.776 = 1.867.866.560

Este truco evita tener que contar: 1 dígito, 2 dígitos, ..., 6 dígitos por separado.
```

## Permutaciones

Una **permutación** es un arreglo ordenado de objetos.

### Sin repetición

P(n, k) = n!/(n-k)! — formas de elegir k elementos de n y ordenarlos.

```
P(5, 3) = 5!/(5-3)! = 5!/2! = 120/2 = 60

¿De cuántas formas pueden llegar primero, segundo y tercero 5 competidores?
  5 × 4 × 3 = 60

P(n, n) = n! — permutaciones de todos los n elementos
  5! = 120 formas de ordenar 5 libros en un estante
```

### Con repetición

Elegir k de n con repetición y orden importa: **nᵏ**

```
Contraseñas de 4 dígitos: 10⁴ = 10.000
Cadenas binarias de longitud 8: 2⁸ = 256
```

### Permutaciones con elementos repetidos

Si hay n objetos donde n₁ son del tipo 1, n₂ del tipo 2, etc.:

```
Permutationes = n! / (n₁! × n₂! × ... × nₖ!)

Anagramas de "MISSISSIPPI":
  M=1, I=4, S=4, P=2 → 11!/(1! × 4! × 4! × 2!) = 39.916.800 / (1×24×24×2) = 34.650

Anagramas de "ABAB": 4!/(2!×2!) = 24/4 = 6
  AABB, ABAB, ABBA, BAAB, BABA, BBAA ✓
```

## Combinaciones

Una **combinación** es una selección sin orden. C(n,k) o "n choose k".

```
C(n,k) = n! / (k! × (n-k)!) = P(n,k) / k!

C(5,3) = 5!/(3!×2!) = 120/12 = 10

¿De cuántas formas elegir 3 personas de 5 para un comité?
  No importa el orden → C(5,3) = 10
  (vs P(5,3)=60 si el orden importara — presidente, vicepresidente, secretario)
```

### Identidades del coeficiente binomial

```
C(n,k) = C(n, n-k)          — elegir k es lo mismo que excluir n-k
C(n,0) = C(n,n) = 1         — solo una forma de elegir 0 o todos
C(n,1) = n                   — n formas de elegir 1

Identidad de Pascal:
  C(n,k) = C(n-1,k-1) + C(n-1,k)

  ← el triángulo de Pascal es directo de esta identidad

Suma de una fila:
  C(n,0) + C(n,1) + ... + C(n,n) = 2ⁿ
  ← hay 2ⁿ subconjuntos de un conjunto de n elementos

Suma alternada:
  C(n,0) - C(n,1) + C(n,2) - ... = 0  (para n>0)
```

### Triángulo de Pascal

```
       1
      1 1
     1 2 1
    1 3 3 1
   1 4 6 4 1
  1 5 10 10 5 1

C(n,k) está en la fila n, posición k (ambos desde 0).
Cada entrada = suma de las dos de arriba.
```

### Teorema binomial

```
(a + b)ⁿ = Σ C(n,k) × aᵏ × bⁿ⁻ᵏ  para k = 0 hasta n

(x + 1)³ = C(3,0)x⁰ + C(3,1)x¹ + C(3,2)x² + C(3,3)x³
          = 1 + 3x + 3x² + x³

(1 + 1)ⁿ = 2ⁿ = Σ C(n,k)  ← la suma de una fila del triángulo de Pascal es 2ⁿ
```

### Combinaciones con repetición

Elegir k de n con repetición (el orden no importa): **C(n+k-1, k)**

```
Elegir 3 sabores de helado de 5 disponibles (con repetición):
  C(5+3-1, 3) = C(7,3) = 35

Esta es la fórmula "estrellas y barras" (stars and bars):
  x₁ + x₂ + ... + xₙ = k  con xᵢ ≥ 0
  Soluciones enteras: C(n+k-1, k)

  ¿De cuántas formas repartir 10 monedas idénticas entre 3 personas?
  x₁ + x₂ + x₃ = 10, xᵢ ≥ 0
  C(3+10-1, 10) = C(12, 10) = C(12, 2) = 66
```

## Principio del palomar (Pigeonhole)

Si n+1 o más palomas entran en n palomares, al menos un palomar tiene 2 o más palomas.

### Forma general

Si más de k×n objetos se distribuyen en n categorías, alguna categoría tiene más de k objetos.

```
Ejemplos:
  • En cualquier grupo de 13 personas, al menos 2 nacen en el mismo mes.
    (13 personas, 12 meses → algún mes tiene ≥ 2 personas)

  • En cualquier conjunto de 5 números del 1 al 8, hay dos cuya suma es 9.
    Pares que suman 9: {1,8}, {2,7}, {3,6}, {4,5}
    5 números, 4 pares → algún par completo está en el conjunto.

  • En un conjunto de n+1 enteros distintos, hay dos con la misma diferencia módulo n.
    → Su diferencia es divisible por n.

Demostración de que en [0,2n] hay n+1 enteros, dos de ellos comparten paridad con diferencia n:
  Divide los 2n+1 enteros en n+1 "pares": {0},{1,n+1},{2,n+2},...,{n,2n}
  → 2n+1 enteros en n+1 "cajones" → algún cajón tiene 2 → esos dos difieren en n.
```

### Pigeonhole en la práctica computacional

```
• Compresión: no existe algoritmo que comprima todos los archivos de n bits.
  (hay 2ⁿ archivos posibles, y cualquier codificación con < n bits
   solo puede representar 2ⁿ⁻¹ + ... + 1 = 2ⁿ - 1 strings)

• Colisiones en hash: si se insertan n+1 elementos en una tabla de n buckets,
  al menos 2 elementos colisionarán.

• Ataques de cumpleaños en criptografía:
  Si el hash tiene k bits, se necesitan ~2^(k/2) entradas para que
  la probabilidad de colisión sea ≥ 50% (paradoja del cumpleaños).
  → MD5 (128 bits) roto con 2⁶⁴ operaciones, no 2¹²⁸.
```

## Principio de inclusión-exclusión

Para contar la unión de conjuntos que se solapan:

```
|A ∪ B| = |A| + |B| - |A ∩ B|

|A ∪ B ∪ C| = |A| + |B| + |C| - |A∩B| - |A∩C| - |B∩C| + |A∩B∩C|

Forma general:
  |A₁ ∪ ... ∪ Aₙ| = Σ|Aᵢ| - Σ|Aᵢ∩Aⱼ| + Σ|Aᵢ∩Aⱼ∩Aₖ| - ...
```

### Ejemplo: derangements (permutaciones sin punto fijo)

Un **derangement** es una permutación donde ningún elemento queda en su posición original. Ejemplo: si 4 personas dejan sus sombreros y los reciben al azar, ¿cuántas formas hay de que nadie recupere el suyo?

```
Usando inclusión-exclusión:

Sea Aᵢ = "la persona i recupera su sombrero"
|A₁ ∪ ... ∪ Aₙ| = número de permutaciones con al menos un punto fijo

Derangements = n! - |A₁ ∪ ... ∪ Aₙ|

Aplicando IE:
  D(n) = n! × (1 - 1/1! + 1/2! - 1/3! + ... ± 1/n!)
        = n! × Σ (-1)ᵏ/k!  para k=0..n

D(4) = 24 × (1 - 1 + 1/2 - 1/6 + 1/24) = 24 × 3/8 = 9

Nota: D(n)/n! → 1/e ≈ 0.368 cuando n→∞
→ hay aproximadamente un 36.8% de probabilidad de un derangement aleatorio.
```

## Función generatriz (introducción)

Las funciones generatrices convierten problemas de conteo en álgebra de polinomios.

```
La función generatriz de una secuencia a₀, a₁, a₂, ... es:
  G(x) = a₀ + a₁x + a₂x² + a₃x³ + ...

Ejemplo: aₙ = 1 para todo n → G(x) = 1 + x + x² + ... = 1/(1-x)

Uso en conteo:
  ¿Formas de obtener suma k lanzando 2 dados (cada dado 1-6)?
  Dado 1: x + x² + x³ + x⁴ + x⁵ + x⁶
  Dado 2: x + x² + x³ + x⁴ + x⁵ + x⁶
  Producto: el coeficiente de xᵏ da el número de formas

  (x+x²+...+x⁶)² = x²(1+x+...+x⁵)² = x²(1-x⁶)²/(1-x)²
  Coeficiente de x⁷: 6 (pueden ser: 1+6, 2+5, 3+4, 4+3, 5+2, 6+1)
```

## Implementación en C\#

```csharp
// Coeficiente binomial con programación dinámica (triángulo de Pascal)
long CombinacionDP(int n, int k)
{
    if (k > n) return 0;
    var dp = new long[n + 1, n + 1];
    for (int i = 0; i <= n; i++)
    {
        dp[i, 0] = 1;
        for (int j = 1; j <= i; j++)
            dp[i, j] = dp[i - 1, j - 1] + dp[i - 1, j];
    }
    return dp[n, k];
}

// Permutaciones sin repetición
long Permutacion(int n, int k)
{
    long resultado = 1;
    for (int i = n; i > n - k; i--) resultado *= i;
    return resultado;
}

// Factorial
long Factorial(int n) => n <= 1 ? 1 : n * Factorial(n - 1);

// Derangements
long Derangement(int n)
{
    if (n == 0) return 1;
    if (n == 1) return 0;
    return (n - 1) * (Derangement(n - 1) + Derangement(n - 2)); // recurrencia D(n) = (n-1)(D(n-1)+D(n-2))
}

// Generar todas las combinaciones de k elementos de un array
IEnumerable<List<T>> Combinaciones<T>(T[] arr, int k)
{
    if (k == 0) { yield return []; yield break; }
    for (int i = 0; i <= arr.Length - k; i++)
    {
        foreach (var resto in Combinaciones(arr[(i + 1)..], k - 1))
        {
            var combo = new List<T> { arr[i] };
            combo.AddRange(resto);
            yield return combo;
        }
    }
}

// Generar todas las permutaciones de un array
IEnumerable<T[]> Permutaciones<T>(T[] arr)
{
    if (arr.Length <= 1) { yield return arr; yield break; }
    for (int i = 0; i < arr.Length; i++)
    {
        var resto = arr.Where((_, j) => j != i).ToArray();
        foreach (var perm in Permutaciones(resto))
            yield return perm.Prepend(arr[i]).ToArray();
    }
}

// Paradoja del cumpleaños: probabilidad de colisión con n personas
double ProbabilidadCumpleaños(int n, int dias = 365)
{
    double prob = 1.0;
    for (int i = 0; i < n; i++)
        prob *= (double)(dias - i) / dias;
    return 1 - prob;
}
// ProbabilidadCumpleaños(23) ≈ 0.507 — con solo 23 personas hay >50% de coincidencia!
```
