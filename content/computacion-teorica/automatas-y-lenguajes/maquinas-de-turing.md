---
title: "Máquinas de Turing y Computabilidad"
description: "Definición formal de la MT, variantes equivalentes, tesis de Church-Turing, problema de la detención e indecidibilidad."
topic: "Ciencias de la Computación Teórica"
tags: ["turing", "computabilidad", "halting-problem", "decidibilidad", "reduccion", "indecidible"]
date: 2026-06-12
order: 4
---

## La máquina de Turing

Propuesta por Alan Turing en 1936, la máquina de Turing (MT) es el modelo matemático de computación más general que conocemos.

### Definición formal

Una MT es una 7-tupla M = (Q, Σ, Γ, δ, q₀, q_aceptar, q_rechazar) donde:
- **Q** = estados finitos
- **Σ** = alfabeto de entrada (no incluye el símbolo blanco ⊔)
- **Γ** = alfabeto de la cinta (Σ ⊂ Γ, ⊔ ∈ Γ)
- **δ: Q × Γ → Q × Γ × {L, R}** = función de transición
  — dado estado y símbolo leído, produce: nuevo estado, símbolo escrito, dirección de movimiento
- **q₀** = estado inicial
- **q_aceptar** = estado de aceptación (halt-accept)
- **q_rechazar** = estado de rechazo (halt-reject)

```
La cinta:
  ← infinita en ambas direcciones (o semi-infinita a la derecha) →
  [...][⊔][⊔][a][b][b][a][⊔][⊔][...]
                 ↑
               cabeza

La MT puede:
  1. Leer el símbolo bajo la cabeza
  2. Escribir un símbolo en esa posición
  3. Mover la cabeza a la izquierda (L) o a la derecha (R)
  4. Cambiar de estado

Termina cuando alcanza q_aceptar o q_rechazar.
Puede ejecutarse para siempre (loop infinito).
```

### Diferencia con autómatas finitos y de pila

```
DFA/NFA:  memoria = estado actual (finita, fija)
PDA:      memoria = estado + pila (infinita pero solo acceso LIFO)
MT:       memoria = estado + cinta (infinita con acceso aleatorio lectura/escritura)

La cinta es tanto el input como el "espacio de trabajo" y el "output".
```

### Ejemplo: MT que decide {0ⁿ1ⁿ | n ≥ 1}

```
Idea: marcar un 0 y un 1 alternativamente hasta agotar ambos.

1. Desde el inicio, escanear derecha buscando un 0 sin marcar.
   Si no hay, ir al paso 5.
2. Marcar el 0 (reemplazar por X).
3. Moverse a la derecha buscando un 1 sin marcar.
   Si se llega a ⊔ sin encontrar 1 → rechazar (más 0's que 1's)
4. Marcar el 1 (reemplazar por Y). Volver al inicio. Ir al paso 1.
5. Verificar que no quedan 1's. Si no hay → aceptar. Si hay → rechazar.

Ejecución de "0011":
  [0][0][1][1][⊔]  estado: inicio, pos: 0
  [X][0][1][1][⊔]  marcar primer 0
  [X][0][Y][1][⊔]  marcar primer 1
  [X][X][Y][1][⊔]  marcar segundo 0
  [X][X][Y][Y][⊔]  marcar segundo 1
  Escanear: no más 0's. No más 1's. → ACEPTA ✓
```

## Variantes equivalentes

Hay muchas variantes de la MT, todas equivalentes en poder computacional:

```
MT multi-cinta:
  k cintas con k cabezas independientes
  Más conveniente para programar pero equivalente a la MT estándar:
  T(n) pasos en MT k-cintas ≤ O(T(n)²) pasos en MT estándar

MT no determinista (NMT):
  δ: Q × Γ → ℘(Q × Γ × {L,R})
  Puede tomar múltiples caminos simultáneamente
  Acepta si ALGÚN camino acepta
  Equivalente a MT determinista (en términos de qué se puede computar)
  Exponencialmente más lenta en la simulación: O(2^{T(n)}) pasos

MT con cinta bidireccional infinita vs semi-infinita:
  Equivalentes (biyección entre ℤ y ℕ)

MT de acceso aleatorio (RAM):
  Modelo más cercano a los computadores reales
  Equivalente a MT con sobrecosto polinomial

Conclusión: el poder de computación no depende de los detalles del modelo.
```

## Tesis de Church-Turing

```
"Todo proceso de computación efectivo puede ser realizado por una Máquina de Turing."

No es un teorema matemático (no puede probarse formalmente).
Es una tesis empírica respaldada por:
  1. Todos los modelos de computación propuestos (λ-cálculo, funciones recursivas, 
     lógica combinatoria) resultan ser equivalentes a la MT.
  2. Nadie ha encontrado un proceso intuitivamente computable que la MT no pueda hacer.
  3. Los computadores físicos (bajo la física clásica) son simulables por MT.

Implicación: para demostrar que algo es "computable", basta con dar cualquier
algoritmo (en pseudocódigo, en C#, en lo que sea) y afirmar que puede codificarse como MT.
No hay que construir la MT explícitamente.

Nota: la computación cuántica NO viola la tesis de Church-Turing en términos de
qué problemas son computables — solo en cuánto tiempo (y eso aún es debatido).
```

## Lenguajes y máquinas de Turing

```
Lenguaje decidible (recursivo):
  Existe una MT M que SIEMPRE para, y:
    M acepta w  ↔  w ∈ L
    M rechaza w ↔  w ∉ L

Lenguaje Turing-reconocible (recursivamente enumerable):
  Existe una MT M tal que:
    M acepta w  ↔  w ∈ L
    Si w ∉ L:  M rechaza O entra en bucle infinito (no hay garantía de parada)

Lenguaje no reconocible (no computable):
  No existe ninguna MT que lo reconozca.

Jerarquía:
  Decidibles ⊂ Turing-reconocibles ⊂ Todos los lenguajes

  Los decidibles son "seguros" — siempre terminan.
  Los Turing-reconocibles pueden no terminar si la respuesta es "no".
  Los no reconocibles son imposibles — ningún programa puede responder.
```

## El problema de la detención (Halting Problem)

El resultado más famoso de la computabilidad: **no existe ningún algoritmo** que, dado un programa P y una entrada x, determine si P termina con la entrada x.

### Demostración (Turing, 1936)

```
Suponer por contradicción que existe HALT(P, x) que devuelve true si P termina con x.

Construir el siguiente programa DIAGONAL:

def DIAGONAL(P):
    if HALT(P, P):     // ¿P termina con su propio código como input?
        while True:    // Si sí → entrar en bucle infinito
            pass
    else:
        return         // Si no → terminar

Ahora ejecutar DIAGONAL(DIAGONAL):

  Caso 1: HALT(DIAGONAL, DIAGONAL) = true  (DIAGONAL termina con sí mismo como input)
    → DIAGONAL entra en bucle infinito → DIAGONAL NO termina
    Contradicción: HALT dijo que terminaba.

  Caso 2: HALT(DIAGONAL, DIAGONAL) = false  (DIAGONAL no termina con sí mismo)
    → DIAGONAL retorna inmediatamente → DIAGONAL SÍ termina
    Contradicción: HALT dijo que no terminaba.

En ambos casos hay contradicción → HALT no puede existir. ∎
```

Esta demostración es esencialmente la **diagonalización de Cantor** aplicada a la computación.

### Consecuencias prácticas

```
No se puede escribir un programa que:
  ✗ Detecte si otro programa tiene un bucle infinito en general
  ✗ Verifique si un programa llega a cierta línea de código en general
  ✗ Determine si un programa produce alguna salida en general
  ✗ Verifique si dos programas son equivalentes (misma función)

Estos problemas son todos indecidibles por reducción al Halting Problem.
```

## Reducciones para probar indecidibilidad

Si A se reduce a B (A ≤ₘ B), entonces:
- Si B es decidible → A es decidible
- Si A es indecidible → B es indecidible

```
Uso: demostrar que B es indecidible asumiendo que A (ya conocido como indecidible) se reduce a B.

Ejemplo: el "problema de aceptación" A_TM = {⟨M,w⟩ | M acepta w} es indecidible.

Demostración: HALT ≤ₘ A_TM
  Suponer A_TM es decidible por R.
  Construir S que decide HALT(M, w):
    1. Construir M' que simula M en w
       Si M acepta: acepta
       Si M rechaza: acepta (!)
       (M' acepta en ambos casos de terminación)
    2. Ejecutar R en ⟨M', w⟩
       Si R acepta ⟨M', w⟩ → M' terminó → M terminó (HALT = true)
       Si R rechaza ⟨M', w⟩ → M' no terminó → M no terminó (HALT = false)
  
  Esto decide HALT → contradicción → A_TM no es decidible. ∎

Otros problemas indecidibles probados por reducción:
  E_TM   = {⟨M⟩ | L(M) = ∅}               — ¿acepta M algún string?
  EQ_TM  = {⟨M₁,M₂⟩ | L(M₁) = L(M₂)}     — ¿dos MT son equivalentes?
  REGULAR_TM = {⟨M⟩ | L(M) es regular}     — ¿es regular el lenguaje de M?
```

## Teorema de Rice

Un resultado devastadoramente general:

```
Teorema de Rice:
  Toda propiedad no trivial del lenguaje de una MT es indecidible.

"Propiedad" P = conjunto de MT. P es trivial si P = ∅ o P = todas las MT.

Ejemplos de propiedades no triviales (todas indecidibles):
  {M | M acepta "hola"}
  {M | L(M) es finito}
  {M | L(M) = Σ*}
  {M | M para en ≤ 1000 pasos con input vacío}

En la práctica: esto explica por qué el análisis estático de programas
es tan difícil. No puedes decidir en general si un programa tiene un bug.
Los analizadores estáticos (Coverity, SonarQube) son necesariamente incompletos
(falsos positivos o falsos negativos).
```

## Máquina de Turing Universal (MTU)

```
La MTU U toma como input (⟨M⟩, w) — el código de otra MT M y un input w —
y simula a M ejecutando w.

U es la base conceptual de los computadores modernos:
  El hardware es la MTU (implementación física)
  El programa es M (código)
  Los datos son w (input)

  "Un único hardware puede ejecutar cualquier programa" — antes de Turing,
  las "computadoras" eran máquinas de propósito específico.

La MTU también demuestra que A_TM es Turing-reconocible (pero no decidible):
  La MTU acepta ⟨M,w⟩ si M acepta w.
  Pero si M no termina, la MTU tampoco termina → no es un decider.
```

## Resumen de la jerarquía de computabilidad

```
Todos los problemas
  │
  ├── No reconocibles (complemento de A_TM, EQ_TM)
  │
  ├── Reconocibles pero no decidibles (A_TM, HALT)
  │
  └── Decidibles
        │
        ├── PSPACE-completos (QBF, TQBF)
        ├── NP-completos (SAT, Vertex Cover, TSP, ...)
        ├── P (sorting, search, MST, shortest path con pesos ≥ 0, ...)
        └── L (log-space: connectivity en grafos, ...)
```
