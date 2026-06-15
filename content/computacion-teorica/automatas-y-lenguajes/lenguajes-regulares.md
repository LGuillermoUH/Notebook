---
title: "Lenguajes Regulares"
description: "Propiedades de cierre, lema de bombeo, límites de los lenguajes regulares y equivalencia con expresiones regulares formales."
topic: "Ciencias de la Computación Teórica"
tags: ["lenguajes-regulares", "pumping-lemma", "cierre", "regex", "limites"]
date: 2026-06-12
order: 2
---

## Qué es un lenguaje regular

Un lenguaje L es **regular** si existe un DFA (o equivalentemente un NFA o una expresión regular) que lo reconoce.

```
Lenguajes regulares:
  • Strings binarios con número par de ceros
  • Identificadores válidos (letras/dígitos, empieza por letra)
  • Números decimales con punto flotante
  • Direcciones de email (sin semántica compleja)
  • Strings que contienen "error" como subcadena
  • Lenguaje vacío ∅, lenguaje {ε}, cualquier conjunto finito de strings

Lenguajes NO regulares (spoiler):
  • {aⁿbⁿ | n ≥ 0} — mismo número de a's y b's
  • {ww | w ∈ {0,1}*} — strings que son su propia repetición
  • {aⁿ | n es primo}
  • Código HTML o XML válido (por el anidamiento)
```

## Expresiones regulares formales

Una **expresión regular** (ER) sobre Σ se define recursivamente:

```
Base:
  ∅        — el lenguaje vacío
  ε        — el lenguaje {ε}
  a        — para cada a ∈ Σ, el lenguaje {a}

Inductivo (si R y S son ER):
  R ∪ S    — unión (también escrito R|S)
  R · S    — concatenación (también escrito RS)
  R*       — estrella de Kleene (0 o más repeticiones)

Abreviaciones comunes:
  R⁺ = RR* (una o más)
  R? = ε ∪ R (0 o 1)

Ejemplos:
  (0 ∪ 1)* = Σ* — todos los strings binarios
  0*(10*)* — strings donde los 1's están separados por ceros
  (0 ∪ 1)*001(0 ∪ 1)* — strings que contienen "001"
  1*(01*01*)* — strings binarios con número par de ceros
```

### Construcción de Thompson: Regex → NFA

```
ε → NFA:   →(q₀) --ε--> (q₁)

a → NFA:   →(q₀) --a--> (q₁)

R|S → combinar con estado inicial y final:
  →(q₀) --ε--> NFA_R --ε--> (q_f)
       \-----> NFA_S --ε--> /

R·S → conectar en serie:
  NFA_R --ε--> NFA_S

R* → añadir lazos:
  →(q₀) --ε--> NFA_R --ε--> (q_f)
         ↑__________________|
         |
         └--- ε ---(q_f)
```

## Propiedades de cierre

Los lenguajes regulares son cerrados bajo las siguientes operaciones. Si L₁ y L₂ son regulares, también lo son:

```
Unión:          L₁ ∪ L₂
Intersección:   L₁ ∩ L₂
Complemento:    L₁ᶜ = Σ* \ L₁
Concatenación:  L₁L₂ = {xy | x∈L₁, y∈L₂}
Estrella:       L₁*
Diferencia:     L₁ \ L₂ = L₁ ∩ L₂ᶜ
Inversión:      L₁ᴿ = {wᴿ | w∈L₁} (string al revés)
Homomorfismo:   h(L₁) donde h reemplaza símbolos
```

### Demostración del cierre bajo complemento

```
Sea M un DFA que acepta L.
Construir M' que acepta Lᶜ: simplemente intercambiar estados de aceptación.
  F' = Q \ F (los que no aceptaban ahora aceptan y viceversa)

Esto funciona para DFA (que son siempre "totales") pero NO directamente para NFA.
```

### Demostración del cierre bajo intersección

```
Construcción de producto (product construction):
  M₁ = (Q₁, Σ, δ₁, q₁, F₁), M₂ = (Q₂, Σ, δ₂, q₂, F₂)
  
  M₁ ∩ M₂ = (Q₁×Q₂, Σ, δ, (q₁,q₂), F₁×F₂)
  donde δ((p,q), a) = (δ₁(p,a), δ₂(q,a))

El DFA producto simula los dos DFA en paralelo.
Un par de estados (p,q) es de aceptación si p∈F₁ y q∈F₂.
```

```csharp
// Intersección de dos DFA como producto cartesiano
DFA IntersectarDFA(DFA m1, DFA m2, char[] alfabeto, int n1, int n2)
{
    // Estado (i, j) del producto → índice i*n2 + j
    int TotalEstados = n1 * n2;
    var delta = new Dictionary<(int, char), int>();
    var aceptacion = new HashSet<int>();

    for (int i = 0; i < n1; i++)
        for (int j = 0; j < n2; j++)
        {
            int idCombinado = i * n2 + j;
            if (m1.EsAceptacion(i) && m2.EsAceptacion(j))
                aceptacion.Add(idCombinado);

            foreach (char c in alfabeto)
            {
                int di = m1.Transicion(i, c);
                int dj = m2.Transicion(j, c);
                delta[(idCombinado, c)] = di * n2 + dj;
            }
        }

    return new DFA(0, aceptacion, delta); // (q1_0, q2_0) = (0,0) = índice 0
}
```

## Lema de bombeo (Pumping Lemma)

El lema de bombeo es la herramienta principal para **demostrar que un lenguaje NO es regular**.

### Enunciado

Si L es regular, entonces existe una constante **p** (longitud de bombeo) tal que para todo string w ∈ L con |w| ≥ p, podemos escribir w = xyz donde:
1. |y| > 0 (y no es vacío)
2. |xy| ≤ p
3. Para todo i ≥ 0: xyⁱz ∈ L

**Intuición**: un DFA con p estados no puede "recordar" cuántos caracteres ha visto de un tipo. Al procesar un string largo, debe repetir estados. La parte que causa la repetición se puede "bombear" (repetir) sin salir del lenguaje.

### Cómo usar el lema para demostrar que L NO es regular

```
El lema dice: "si L es regular, ENTONCES ..."
Por contrapositivo: "si el ENTONCES falla, L NO es regular"

Estrategia de demostración:
  1. Asumir por contradicción que L es regular con constante p.
  2. Elegir un string s ∈ L con |s| ≥ p (el adversario elige p).
  3. Para cualquier descomposición s = xyz con |y|>0 y |xy|≤p:
     encontrar un i tal que xyⁱz ∉ L.
  4. Contradicción → L no es regular. ∎

Clave: la elección de s es NUESTRA (debemos elegir astutamente).
       La descomposición xyz es del ADVERSARIO.
       Debemos ganar SIN IMPORTAR qué descomposición elija.
```

### Ejemplo 1: L = {aⁿbⁿ | n ≥ 0}

```
Asumir L regular con constante p.
Elegir s = aᵖbᵖ (|s| = 2p ≥ p). s ∈ L ✓

Cualquier descomposición s = xyz con |y|>0 y |xy|≤p:
  Como |xy| ≤ p y s empieza con aᵖ, entonces xy está en la parte de las a's.
  → y = aᵏ para algún k ≥ 1.
  → x = aʲ, z = aᵖ⁻ʲ⁻ᵏbᵖ

Bombear i=0: xy⁰z = aᵖ⁻ᵏbᵖ
  Este string tiene (p-k) a's y p b's, con p-k < p
  → no está en L (diferente número de a's y b's) ✗

Contradicción → L no es regular. ∎
```

### Ejemplo 2: L = {aⁿ | n es primo}

```
Asumir L regular con constante p.
Elegir s = aᵍ donde q es el primer primo ≥ p+2 (q ≥ p). s ∈ L ✓

Descomposición s = xyz: y = aᵏ (k ≥ 1), x = aʲ, z = a^(q-j-k)

Bombear i = j + q - j - k + 1 = ... (elegir i tal que |xyⁱz| = q-k+ik = q+k(i-1)):
  
  Queremos que q + k(i-1) sea compuesto.
  Elegir i = q+1: |xyⁱz| = q + kq = q(1+k) — compuesto (producto de dos factores > 1)
  
  → xyⁱz = aᵠ⁽¹⁺ᵏ⁾ ∉ L (no es primo) ✗

Contradicción → L no es regular. ∎
```

### Ejemplo 3: L = {ww | w ∈ {0,1}*}

```
Asumir L regular con constante p.
Elegir s = 0ᵖ10ᵖ1 (tiene la forma ww con w = 0ᵖ1). s ∈ L ✓

Descomposición s = xyz con |xy| ≤ p: y = 0ᵏ (solo ceros del principio).
  x = 0ʲ, z = 0^(p-j-k)10ᵖ1

Bombear i=2: xy²z = 0ʲ0²ᵏ0^(p-j-k)10ᵖ1 = 0^(p+k)10ᵖ1
  La primera mitad sería 0^(p+k)1 y la segunda 0^p1... pero los tamaños no coinciden.
  → xy²z ∉ L ✗

Contradicción → L no es regular. ∎
```

## El teorema de Myhill-Nerode

Da una caracterización exacta (no solo una condición necesaria) de regularidad.

```
Definición: para L ⊆ Σ*, la relación ≡_L sobre Σ* es:
  x ≡_L y   iff   ∀z ∈ Σ*: (xz ∈ L ↔ yz ∈ L)

x e y son equivalentes si no hay forma de distinguirlos con ningún sufijo.

Teorema de Myhill-Nerode:
  L es regular si y solo si ≡_L tiene un número finito de clases de equivalencia.

  Además, el número mínimo de estados del DFA mínimo = número de clases de ≡_L.

Aplicación: si L = {aⁿbⁿ | n≥0}, las clases de ≡_L son:
  [aⁿ] para cada n — "haber visto n a's sin b's"
  Hay infinitas clases → L no es regular (sin necesitar el lema de bombeo)
```

## Tabla de lenguajes regulares vs no regulares

| Lenguaje | ¿Regular? | Motivo |
|---|---|---|
| Strings binarios que contienen "01" | ✅ | DFA de 3 estados |
| Identificadores C (letra seguida de letra/dígito) | ✅ | DFA simple |
| Números decimales con punto opcional | ✅ | DFA finito |
| {aⁿbⁿ \| n≥0} | ❌ | Pumping lemma |
| {ww \| w∈Σ*} | ❌ | Pumping lemma |
| Strings de paréntesis balanceados | ❌ | CFL, no regular |
| {aⁿ \| n primo} | ❌ | Pumping lemma |
| HTML/XML válido | ❌ | Requiere pila (CFL) |
| Sintaxis de lenguajes de prog. | ❌ | CFL |
