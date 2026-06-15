---
title: "Programación Dinámica"
description: "Memoización y tabulación: Fibonacci, 0/1 Knapsack, LCS, Coin Change, LIS y Edit Distance con análisis completo."
topic: "Algoritmos"
tags: ["dp", "programacion-dinamica", "memoizacion", "tabulacion", "knapsack", "lcs"]
date: 2026-06-12
order: 8
---

## Qué es la programación dinámica

La programación dinámica (DP) resuelve problemas descomponiéndolos en **subproblemas solapados** y almacenando sus resultados para no recalcularlos.

Aplica cuando el problema tiene:
1. **Subestructura óptima**: la solución óptima se construye a partir de soluciones óptimas de subproblemas.
2. **Subproblemas solapados**: los mismos subproblemas se repiten muchas veces.

```
Fibonacci(5):
  fib(5) = fib(4) + fib(3)
  fib(4) = fib(3) + fib(2)   ← fib(3) se calcula 2 veces
  fib(3) = fib(2) + fib(1)   ← fib(2) se calcula 3 veces
  ...
  Sin DP: árbol de recursión con llamadas exponenciales
  Con DP: cada subproblema se calcula una sola vez
```

## Memoización (Top-Down)

Recursión con caché. Se resuelve el problema original y se cachea cada subproblema al calcularlo.

```csharp
// Fibonacci con memoización
long Fibonacci(int n, Dictionary<int, long>? memo = null)
{
    memo ??= new Dictionary<int, long>();
    if (n <= 1) return n;
    if (memo.TryGetValue(n, out long cached)) return cached;

    long resultado = Fibonacci(n - 1, memo) + Fibonacci(n - 2, memo);
    memo[n] = resultado;
    return resultado;
}

// O(n) tiempo, O(n) espacio (pila + memo)
// vs O(2ⁿ) sin memoización
```

## Tabulación (Bottom-Up)

Enfoque iterativo. Se resuelven primero los subproblemas pequeños y se construye hacia el problema original.

```csharp
// Fibonacci con tabulación
long FibonacciDP(int n)
{
    if (n <= 1) return n;
    var dp = new long[n + 1];
    dp[0] = 0; dp[1] = 1;
    for (int i = 2; i <= n; i++)
        dp[i] = dp[i - 1] + dp[i - 2];
    return dp[n];
}

// O(n) tiempo, O(n) espacio
// Optimización: solo necesitamos los últimos 2 valores
long FibonacciOptimizado(int n)
{
    if (n <= 1) return n;
    long a = 0, b = 1;
    for (int i = 2; i <= n; i++) (a, b) = (b, a + b);
    return b;
}
// O(n) tiempo, O(1) espacio
```

## 0/1 Knapsack (Mochila)

```
Problema: n objetos, cada uno con peso[i] y valor[i].
Mochila con capacidad W.
¿Qué objetos elegir para maximizar el valor sin superar W?
0/1 = cada objeto se puede incluir (1) o excluir (0), no fraccionar.

dp[i][w] = máximo valor usando los primeros i objetos con capacidad w
         = max(dp[i-1][w],                     ← no incluir objeto i
               dp[i-1][w - peso[i]] + valor[i]) ← incluir objeto i (si cabe)
```

```csharp
int Knapsack(int[] pesos, int[] valores, int capacidad)
{
    int n = pesos.Length;
    var dp = new int[n + 1, capacidad + 1];

    for (int i = 1; i <= n; i++)
    {
        for (int w = 0; w <= capacidad; w++)
        {
            dp[i, w] = dp[i - 1, w]; // no incluir
            if (pesos[i - 1] <= w)   // el objeto i-1 cabe
                dp[i, w] = Math.Max(dp[i, w],
                                    dp[i - 1, w - pesos[i - 1]] + valores[i - 1]);
        }
    }
    return dp[n, capacidad];
}
// O(n × W) tiempo y espacio

// Optimización de espacio: solo necesitamos la fila anterior
int KnapsackOptimizado(int[] pesos, int[] valores, int capacidad)
{
    var dp = new int[capacidad + 1];
    for (int i = 0; i < pesos.Length; i++)
        // IMPORTANTE: iterar de der a izq para no usar el mismo objeto dos veces
        for (int w = capacidad; w >= pesos[i]; w--)
            dp[w] = Math.Max(dp[w], dp[w - pesos[i]] + valores[i]);
    return dp[capacidad];
}
// O(n × W) tiempo, O(W) espacio

// Reconstruir los objetos elegidos
(int valor, bool[] elegidos) KnapsackConReconstruccion(int[] pesos, int[] valores, int capacidad)
{
    int n = pesos.Length;
    var dp = new int[n + 1, capacidad + 1];

    for (int i = 1; i <= n; i++)
        for (int w = 0; w <= capacidad; w++)
        {
            dp[i, w] = dp[i - 1, w];
            if (pesos[i - 1] <= w)
                dp[i, w] = Math.Max(dp[i, w], dp[i - 1, w - pesos[i - 1]] + valores[i - 1]);
        }

    // Retroceder para saber qué objetos se eligieron
    var elegidos = new bool[n];
    int cap = capacidad;
    for (int i = n; i > 0; i--)
    {
        if (dp[i, cap] != dp[i - 1, cap]) // el objeto i-1 fue incluido
        {
            elegidos[i - 1] = true;
            cap -= pesos[i - 1];
        }
    }
    return (dp[n, capacidad], elegidos);
}
```

## Longest Common Subsequence (LCS)

```
Problema: dadas dos strings, encontrar la subsecuencia común más larga.
"ABCBDAB" y "BDCAB" → LCS = "BCAB" (longitud 4)

Nota: subsecuencia ≠ substring. Los caracteres no necesitan ser contiguos.

dp[i][j] = longitud del LCS de s1[0..i-1] y s2[0..j-1]
  si s1[i-1] == s2[j-1]: dp[i][j] = dp[i-1][j-1] + 1
  si no:                  dp[i][j] = max(dp[i-1][j], dp[i][j-1])
```

```csharp
int LCS(string s1, string s2)
{
    int m = s1.Length, n = s2.Length;
    var dp = new int[m + 1, n + 1];

    for (int i = 1; i <= m; i++)
        for (int j = 1; j <= n; j++)
            dp[i, j] = s1[i - 1] == s2[j - 1]
                ? dp[i - 1, j - 1] + 1
                : Math.Max(dp[i - 1, j], dp[i, j - 1]);

    return dp[m, n];
}

// Reconstruir la subsecuencia
string LCSString(string s1, string s2)
{
    int m = s1.Length, n = s2.Length;
    var dp = new int[m + 1, n + 1];

    for (int i = 1; i <= m; i++)
        for (int j = 1; j <= n; j++)
            dp[i, j] = s1[i - 1] == s2[j - 1]
                ? dp[i - 1, j - 1] + 1
                : Math.Max(dp[i - 1, j], dp[i, j - 1]);

    // Retroceder
    var lcs = new StringBuilder();
    int r = m, c = n;
    while (r > 0 && c > 0)
    {
        if (s1[r - 1] == s2[c - 1]) { lcs.Append(s1[r - 1]); r--; c--; }
        else if (dp[r - 1, c] > dp[r, c - 1]) r--;
        else                                    c--;
    }
    var result = lcs.ToString().ToCharArray();
    Array.Reverse(result);
    return new string(result);
}
// O(m × n) tiempo y espacio
```

## Coin Change

```
Problema: dado un conjunto de monedas y un monto objetivo,
encontrar el mínimo número de monedas para alcanzar el monto.
Monedas = [1, 5, 6, 9], monto = 11
Óptimo: 6+5 = 2 monedas (¡greedy falla! Greedy daría 9+1+1 = 3)

dp[w] = mínimo número de monedas para alcanzar el monto w
```

```csharp
int CoinChange(int[] monedas, int monto)
{
    var dp = new int[monto + 1];
    Array.Fill(dp, monto + 1); // inicializar con "infinito"
    dp[0] = 0;

    for (int w = 1; w <= monto; w++)
        foreach (int moneda in monedas)
            if (moneda <= w)
                dp[w] = Math.Min(dp[w], dp[w - moneda] + 1);

    return dp[monto] > monto ? -1 : dp[monto];
}
// O(monto × |monedas|) tiempo, O(monto) espacio

// Variante: número de formas de alcanzar el monto (Coin Change II)
int FormasDeCambio(int[] monedas, int monto)
{
    var dp = new int[monto + 1];
    dp[0] = 1; // 1 forma de hacer monto=0 (no usar ninguna moneda)

    foreach (int moneda in monedas) // iterar por moneda primero → sin repetición de combinaciones
        for (int w = moneda; w <= monto; w++)
            dp[w] += dp[w - moneda];

    return dp[monto];
}
// monedas=[1,2,5], monto=5 → 4 formas: [1+1+1+1+1], [1+1+1+2], [1+2+2], [5]
```

## Longest Increasing Subsequence (LIS)

```
Problema: encontrar la subsecuencia creciente más larga.
arr = [10, 9, 2, 5, 3, 7, 101, 18]
LIS  = [2, 3, 7, 101] → longitud 4

dp[i] = longitud del LIS terminado en arr[i]
```

```csharp
// O(n²) — DP clásica
int LIS(int[] arr)
{
    int n = arr.Length;
    var dp = new int[n];
    Array.Fill(dp, 1); // cada elemento es LIS de longitud 1

    for (int i = 1; i < n; i++)
        for (int j = 0; j < i; j++)
            if (arr[j] < arr[i])
                dp[i] = Math.Max(dp[i], dp[j] + 1);

    return dp.Max();
}

// O(n log n) — con patience sorting y búsqueda binaria
int LISOptimizado(int[] arr)
{
    var tails = new List<int>(); // tails[i] = menor elemento final de LIS de longitud i+1

    foreach (int x in arr)
    {
        // Buscar la primera posición en tails donde tails[pos] >= x
        int pos = LowerBound(tails, x);
        if (pos == tails.Count)
            tails.Add(x); // x extiende la LIS más larga
        else
            tails[pos] = x; // reemplazar para mantener el menor valor posible
    }
    return tails.Count;

    int LowerBound(List<int> list, int target)
    {
        int lo = 0, hi = list.Count;
        while (lo < hi)
        {
            int mid = lo + (hi - lo) / 2;
            if (list[mid] < target) lo = mid + 1;
            else hi = mid;
        }
        return lo;
    }
}
```

## Edit Distance (Levenshtein)

```
Problema: mínimo número de operaciones (insertar, eliminar, reemplazar)
para transformar una string en otra.
"kitten" → "sitting": 3 operaciones
  kitten → sitten (s reemplaza k)
  sitten → sittin (i reemplaza e)
  sittin → sitting (g insertada)

dp[i][j] = edit distance entre s1[0..i-1] y s2[0..j-1]
  si s1[i-1] == s2[j-1]: dp[i][j] = dp[i-1][j-1]          (sin operación)
  si no:  dp[i][j] = 1 + min(dp[i-1][j],     ← eliminar de s1
                              dp[i][j-1],      ← insertar en s1
                              dp[i-1][j-1])    ← reemplazar
```

```csharp
int EditDistance(string s1, string s2)
{
    int m = s1.Length, n = s2.Length;
    var dp = new int[m + 1, n + 1];

    // Casos base: transformar string vacía
    for (int i = 0; i <= m; i++) dp[i, 0] = i; // eliminar i caracteres
    for (int j = 0; j <= n; j++) dp[0, j] = j; // insertar j caracteres

    for (int i = 1; i <= m; i++)
        for (int j = 1; j <= n; j++)
            dp[i, j] = s1[i - 1] == s2[j - 1]
                ? dp[i - 1, j - 1]
                : 1 + Math.Min(dp[i - 1, j],
                      Math.Min(dp[i, j - 1],
                               dp[i - 1, j - 1]));

    return dp[m, n];
}
// O(m × n) tiempo y espacio

// Optimización de espacio: solo necesitamos 2 filas
int EditDistanceOptimizado(string s1, string s2)
{
    int m = s1.Length, n = s2.Length;
    var prev = Enumerable.Range(0, n + 1).ToArray();
    var curr = new int[n + 1];

    for (int i = 1; i <= m; i++)
    {
        curr[0] = i;
        for (int j = 1; j <= n; j++)
            curr[j] = s1[i - 1] == s2[j - 1]
                ? prev[j - 1]
                : 1 + Math.Min(prev[j], Math.Min(curr[j - 1], prev[j - 1]));
        (prev, curr) = (curr, prev);
    }
    return prev[n];
}
```

## Matriz de caminos únicos

```csharp
// Cuántos caminos únicos hay desde [0,0] hasta [m-1,n-1]
// solo moviéndose derecha o abajo

int CaminosUnicos(int m, int n)
{
    var dp = new int[m, n];
    for (int i = 0; i < m; i++) dp[i, 0] = 1; // solo un camino en la columna 0
    for (int j = 0; j < n; j++) dp[0, j] = 1; // solo un camino en la fila 0

    for (int i = 1; i < m; i++)
        for (int j = 1; j < n; j++)
            dp[i, j] = dp[i - 1, j] + dp[i, j - 1];

    return dp[m - 1, n - 1];
}
// Es C(m+n-2, m-1) — combinatoria, pero la DP es más general (permite obstáculos)
```

## Cómo abordar un problema de DP

```
1. Identificar el estado: ¿qué necesito para describir un subproblema?
   → Usualmente: índice, índice+capacidad, índice+índice

2. Definir la recurrencia: ¿cómo se relaciona dp[i] con subproblemas anteriores?
   → Siempre dibuja los casos con ejemplos pequeños

3. Determinar los casos base: ¿qué valores iniciales son conocidos?

4. Decidir dirección de cómputo: top-down (memo) o bottom-up (tabla)
   → Top-down: más intuitivo, solo calcula lo necesario
   → Bottom-up: mejor para optimizar espacio, sin overhead de recursión

5. Optimizar espacio si es posible (ej. de O(n²) a O(n))
```

## Comparación memoización vs tabulación

| Aspecto | Memoización (top-down) | Tabulación (bottom-up) |
|---|---|---|
| Estilo de código | Recursivo | Iterativo |
| ¿Calcula todo? | Solo lo necesario | Toda la tabla |
| Overhead | Pila de recursión | Ninguno |
| Optimización de espacio | Difícil | Fácil |
| Facilidad para empezar | Mayor | Requiere pensar el orden |
| Riesgo de Stack Overflow | Sí (n > ~10000) | No |
