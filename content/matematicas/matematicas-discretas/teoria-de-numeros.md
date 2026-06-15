---
title: "Teoría de Números"
description: "Divisibilidad, números primos, MCD con Euclides extendido, aritmética modular, teorema de Euler y fundamentos de RSA."
topic: "Matemáticas Discretas"
tags: ["numeros-primos", "divisibilidad", "mcd", "modular", "euler", "rsa", "criptografia"]
date: 2026-06-12
order: 4
---

## Divisibilidad

Decimos que **a divide a b** (a | b) si existe un entero k tal que b = k × a.

```
Propiedades:
  a | 0   — todo entero divide al 0
  1 | a   — el 1 divide a todo entero
  a | a   — reflexiva
  a | b ∧ b | c → a | c  — transitiva
  a | b ∧ a | c → a | (b ± c)  — si a divide a dos números, divide a su suma y diferencia

Ejemplos:
  6 | 24  (24 = 4 × 6)
  7 | 49  (49 = 7 × 7)
  3 ∤ 7   (7 no es múltiplo de 3)
```

### Algoritmo de la división (teorema)

Para cualquier a ∈ ℤ, b ∈ ℤ⁺, existen únicos q, r ∈ ℤ con 0 ≤ r < b tales que:

```
a = q × b + r

a es el dividendo, b el divisor, q el cociente, r el resto.

17 = 3 × 5 + 2     (17 div 5 = 3, 17 mod 5 = 2)
-7 = -2 × 3 + (-1)  pero r debe ser ≥ 0, así que:
-7 = -3 × 3 + 2    (el resto es 2, no -1)
```

## Números primos

Un número primo p > 1 solo es divisible por 1 y por sí mismo.

```
Primos: 2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, ...
Compuestos: 4=2², 6=2×3, 8=2³, 9=3², 10=2×5, ...
1 no es primo (por definición — así el teorema fundamental de la aritmética funciona)
2 es el único primo par

Teorema fundamental de la aritmética:
  Todo entero n > 1 se puede expresar de forma única como producto de primos.
  n = p₁^e₁ × p₂^e₂ × ... × pₖ^eₖ
  
  360 = 2³ × 3² × 5
  100 = 2² × 5²
  17  = 17¹   (ya es primo)

Hay infinitos primos (Euclides ~300 a.C.):
  Suponer por contradicción que hay finitos: p₁, ..., pₙ
  Sea N = p₁ × p₂ × ... × pₙ + 1
  N no es divisible por ningún pᵢ (siempre da resto 1)
  N es mayor que todos los pᵢ → o N es primo (contradicción) o tiene un factor primo
  no listado (contradicción). ∎
```

### Criba de Eratóstenes

```csharp
// Encontrar todos los primos hasta n — O(n log log n)
bool[] CribaEratostenes(int n)
{
    var esPrimo = new bool[n + 1];
    Array.Fill(esPrimo, true);
    esPrimo[0] = esPrimo[1] = false;

    for (int i = 2; (long)i * i <= n; i++)
    {
        if (esPrimo[i])
        {
            // Marcar todos los múltiplos de i como compuestos
            // Empezamos desde i² porque los múltiplos menores ya fueron marcados
            for (int j = i * i; j <= n; j += i)
                esPrimo[j] = false;
        }
    }
    return esPrimo;
}

// Factorización prima
Dictionary<int, int> Factorizar(int n)
{
    var factores = new Dictionary<int, int>();
    for (int d = 2; (long)d * d <= n; d++)
    {
        while (n % d == 0)
        {
            factores[d] = factores.GetValueOrDefault(d) + 1;
            n /= d;
        }
    }
    if (n > 1) factores[n] = factores.GetValueOrDefault(n) + 1;
    return factores;
}
// 360 → {2:3, 3:2, 5:1}
```

## Máximo Común Divisor (MCD)

MCD(a, b) = el mayor entero que divide tanto a a como a b.

```
MCD(12, 18) = 6   (divisores de 12: 1,2,3,4,6,12; de 18: 1,2,3,6,9,18)
MCD(7, 13)  = 1   (son coprimos)
MCD(0, n)   = n   (convención)

Con factorización:
  12 = 2² × 3,  18 = 2 × 3²
  MCD = 2^min(2,1) × 3^min(1,2) = 2¹ × 3¹ = 6
  MCM = 2^max(2,1) × 3^max(1,2) = 2² × 3² = 36

  MCD(a,b) × MCM(a,b) = a × b
```

### Algoritmo de Euclides

```csharp
// MCD(a, b) = MCD(b, a mod b)
// Caso base: MCD(a, 0) = a
// O(log(min(a,b))) — extraordinariamente eficiente

int MCD(int a, int b)
{
    while (b != 0) (a, b) = (b, a % b);
    return a;
}

// Ejemplo: MCD(48, 18)
// MCD(48, 18) = MCD(18, 48%18) = MCD(18, 12)
// MCD(18, 12) = MCD(12, 18%12) = MCD(12, 6)
// MCD(12, 6)  = MCD(6, 12%6)  = MCD(6, 0) = 6

int MCM(int a, int b) => a / MCD(a, b) * b; // dividir primero para evitar overflow
```

### Algoritmo de Euclides extendido

Encuentra x, y tales que **ax + by = MCD(a, b)** (Identidad de Bézout).

```csharp
// Retorna (mcd, x, y) tal que a*x + b*y = mcd
(int mcd, int x, int y) EuclidesExtendido(int a, int b)
{
    if (b == 0) return (a, 1, 0);
    var (mcd, x1, y1) = EuclidesExtendido(b, a % b);
    return (mcd, y1, x1 - (a / b) * y1);
}

// Ejemplo: EuclidesExtendido(30, 20)
// = EuclidesExtendido(20, 10) → EuclidesExtendido(10, 0) = (10, 1, 0)
// ← (10, 0, 1 - 2×0) = (10, 0, 1)
// ← (10, 1, 0 - 1×1) = (10, 1, -1)
// Verificar: 30×1 + 20×(-1) = 30 - 20 = 10 ✓

// Aplicación: inverso modular (fundamental para RSA)
// Si MCD(a, m) = 1, entonces a tiene inverso módulo m: a × a⁻¹ ≡ 1 (mod m)
int? InversoModular(int a, int m)
{
    var (mcd, x, _) = EuclidesExtendido(a, m);
    if (mcd != 1) return null; // no existe si a y m no son coprimos
    return ((x % m) + m) % m; // asegurar resultado positivo
}
// InversoModular(3, 7) = 5  porque 3×5 = 15 ≡ 1 (mod 7)
```

## Aritmética modular

Trabajamos con el **resto** de la división. Dos números son congruentes módulo m si tienen el mismo resto al dividir entre m.

```
a ≡ b (mod m)  ↔  m | (a - b)

17 ≡ 2  (mod 5)  [17 = 3×5 + 2, 2 = 0×5 + 2]
-1 ≡ 6  (mod 7)  [-1 - 6 = -7, y 7 | -7]
```

### Propiedades — la aritmética "se porta bien"

```
Si a ≡ b (mod m) y c ≡ d (mod m), entonces:
  a + c ≡ b + d  (mod m)
  a - c ≡ b - d  (mod m)
  a × c ≡ b × d  (mod m)
  aⁿ    ≡ bⁿ    (mod m)

PERO: la división en mod no siempre está definida.
  6 ≡ 2 (mod 4) y 4 ≡ 0 (mod 4)
  6/2 = 3, 4/2 = 2... pero 3 ≢ 2 (mod 4)
  → solo se puede dividir por a si a tiene inverso modular (MCD(a,m)=1)
```

### Clases de residuos y ℤₘ

```
ℤₘ = {0, 1, 2, ..., m-1}  — el conjunto de residuos módulo m

ℤ₅ = {0, 1, 2, 3, 4}
  2 + 4 = 6 ≡ 1 (mod 5)
  3 × 4 = 12 ≡ 2 (mod 5)
  3⁻¹ ≡ 2 (mod 5) porque 3×2 = 6 ≡ 1 (mod 5)

Si m es primo, ℤₘ es un cuerpo (field) — todos los elementos no nulos tienen inverso.
```

## Potenciación modular rápida

Calcular aⁿ mod m directamente es O(n). La **exponenciación por cuadrados** es O(log n).

```csharp
// aⁿ mod m en O(log n)
long PotMod(long base_, long exp, long mod)
{
    long resultado = 1;
    base_ %= mod;
    while (exp > 0)
    {
        if ((exp & 1) == 1) resultado = resultado * base_ % mod; // si el bit menos significativo es 1
        base_ = base_ * base_ % mod; // cuadrar la base
        exp >>= 1;                    // siguiente bit
    }
    return resultado;
}

// Ejemplo: 2¹⁰ mod 1000
// exp=10 (1010₂): base=2
//   bit0=0: result=1, base=4
//   bit1=1: result=4, base=16
//   bit2=0: result=4, base=256
//   bit3=1: result=4×256 mod 1000 = 1024 mod 1000 = 24
// 2¹⁰ = 1024 ≡ 24 (mod 1000) ✓

// PotMod(2, 10, 1000) = 24
// PotMod(3, 1000000, 1000000007) — un millón de potencias en ~20 operaciones
```

## Teorema de Fermat y Euler

### Pequeño teorema de Fermat

Si p es primo y MCD(a, p) = 1, entonces:
```
aᵖ⁻¹ ≡ 1 (mod p)
aᵖ   ≡ a (mod p)   ← forma equivalente

Ejemplos:
  2⁶ mod 7 = 64 mod 7 = 1  ✓  (p=7, p-1=6)
  3⁴ mod 5 = 81 mod 5 = 1  ✓  (p=5, p-1=4)

Corolario: a⁻¹ ≡ aᵖ⁻² (mod p)  para p primo
  → Inverso modular sin el algoritmo extendido (pero más lento: O(log p))
  → La base del protocolo Diffie-Hellman
```

### Función phi de Euler φ(n)

φ(n) = número de enteros en [1, n] que son coprimos con n.

```
φ(1) = 1
φ(p) = p - 1    para p primo (todos son coprimos con p)
φ(pᵏ) = pᵏ - pᵏ⁻¹ = pᵏ(1 - 1/p)
φ(mn) = φ(m)φ(n)  si MCD(m,n)=1  (función multiplicativa)

φ(12) = φ(4)×φ(3) = (4-2)×(3-1) = 2×2 = 4
  {1, 5, 7, 11} son coprimos con 12 ✓
```

### Teorema de Euler (generalización de Fermat)

Si MCD(a, n) = 1, entonces:
```
aᵠ⁽ⁿ⁾ ≡ 1 (mod n)

Para n primo: φ(n) = n-1 → recuperamos el pequeño teorema de Fermat.
```

## RSA — Criptografía de clave pública

RSA se basa en la dificultad de factorizar el producto de dos primos grandes.

```
Generación de claves:
  1. Elegir dos primos grandes p, q  (por ejemplo, de 2048 bits cada uno)
  2. n = p × q   (n es la clave pública, |n| ≈ 4096 bits)
  3. φ(n) = (p-1)(q-1)
  4. Elegir e con 1 < e < φ(n) y MCD(e, φ(n)) = 1  (común: e = 65537)
  5. d = e⁻¹ mod φ(n)  (usando Euclides extendido)

  Clave pública: (n, e)
  Clave privada: (n, d)  ← nunca se comparte

Cifrado: C ≡ Mᵉ (mod n)
Descifrado: M ≡ Cᵈ (mod n)

Corrección:
  Cᵈ = (Mᵉ)ᵈ = Mᵉᵈ ≡ M^(ed mod φ(n)) × M^(φ(n)×k) ≡ M¹ × 1 = M (mod n)
  Por el teorema de Euler: M^φ(n) ≡ 1 (mod n)

Seguridad: para descifrar sin la clave privada hay que factorizar n.
  No existe algoritmo eficiente para factorizar números de 4096 bits.
  (El mejor algoritmo conocido, el cribo del cuerpo de números, tarda 2^(n^(1/3)) pasos)
```

```csharp
// Mini-RSA (solo ilustrativo — con números pequeños)
class MiniRSA
{
    private readonly long _n, _e, _d;

    public MiniRSA(long p, long q)
    {
        _n = p * q;
        long phi = (p - 1) * (q - 1);

        // Elegir e coprimo con phi
        _e = 65537;
        while (MCD(_e, phi) != 1) _e += 2;

        // d = inverso de e módulo phi
        _d = InversoModular(_e, phi)!.Value;
    }

    public long Cifrar(long m)   => PotMod(m, _e, _n);
    public long Descifrar(long c) => PotMod(c, _d, _n);

    private static long MCD(long a, long b) { while (b != 0) (a, b) = (b, a % b); return a; }
    private static (long mcd, long x, long y) Ext(long a, long b)
        => b == 0 ? (a, 1, 0) : Ext(b, a % b) switch { var (m, x, y) => (m, y, x - a/b*y) };
    private static long? InversoModular(long a, long m)
    {
        var (mcd, x, _) = Ext(a, m);
        return mcd == 1 ? ((x % m) + m) % m : null;
    }
    private static long PotMod(long b, long e, long m)
    {
        long r = 1; b %= m;
        for (; e > 0; e >>= 1) { if ((e & 1) == 1) r = r * b % m; b = b * b % m; }
        return r;
    }
}

// Uso
var rsa = new MiniRSA(p: 61, q: 53); // n=3233
long cifrado   = rsa.Cifrar(65);       // 65 → 2790
long descifrado = rsa.Descifrar(2790); // 2790 → 65 ✓
```

## Teorema chino del resto (TCR)

Resuelve sistemas de congruencias simultáneas.

```
Problema: encontrar x tal que
  x ≡ 2 (mod 3)
  x ≡ 3 (mod 5)
  x ≡ 2 (mod 7)

Si m₁, m₂, ..., mₖ son coprimos dos a dos, existe solución única módulo M = m₁×m₂×...×mₖ.

Algoritmo:
  M = 3×5×7 = 105
  M₁ = 105/3 = 35,  M₂ = 105/5 = 21,  M₃ = 105/7 = 15
  y₁ = 35⁻¹ mod 3 = 2 (35≡2, 2×2=4≡1)
  y₂ = 21⁻¹ mod 5 = 1 (21≡1, 1×1=1)
  y₃ = 15⁻¹ mod 7 = 1 (15≡1, 1×1=1)

  x = 2×35×2 + 3×21×1 + 2×15×1 = 140 + 63 + 30 = 233 ≡ 233 mod 105 = 23

  Verificar: 23 mod 3 = 2 ✓, 23 mod 5 = 3 ✓, 23 mod 7 = 2 ✓
```

El TCR es fundamental en criptografía (optimización de RSA con la forma CRT) y en computación paralela.
