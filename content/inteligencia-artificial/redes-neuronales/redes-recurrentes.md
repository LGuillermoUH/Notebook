---
title: "Redes Recurrentes (RNN / LSTM)"
description: "RNN vanilla, BPTT, gradiente evanescente, LSTM, GRU y sequence-to-sequence."
topic: "Redes Neuronales"
tags: ["rnn", "lstm", "gru", "secuencias", "nlp", "serie-temporal", "seq2seq"]
date: 2026-06-12
order: 3
---

## El problema de las secuencias

Los MLP y las CNN asumen entradas de tamaño fijo e independientes entre sí. Las secuencias tienen longitud variable y dependencias temporales: la palabra "no" cambia el significado de todo lo que viene después.

```
Tareas secuenciales:
  Many-to-one:   [x₁, x₂, ..., xₜ] → y           (clasificación de sentimiento)
  One-to-many:   x → [y₁, y₂, ..., yₜ]           (generación de imagen desde texto)
  Many-to-many:  [x₁,...,xₜ] → [y₁,...,yₜ]       (traducción, seq2seq)
  Many-to-many (aligned): cada xₜ → yₜ            (NER, POS tagging)
```

## RNN vanilla

```
En cada paso de tiempo t:
  hₜ = tanh(Wₕₕ hₜ₋₁ + Wₓₕ xₜ + bₕ)   (estado oculto actualizado)
  yₜ = Wₕᵧ hₜ + bᵧ                       (output en el paso t)

Pesos compartidos: Wₕₕ, Wₓₕ, Wₕᵧ son los MISMOS en todos los pasos.
  → El modelo tiene el mismo número de parámetros sin importar la longitud.
  → Permite procesar secuencias de longitud variable.

Despliegue (unrolling) en el tiempo:
  x₁ → [RNN] → h₁ → y₁
        ↑
  x₂ → [RNN] → h₂ → y₂
        ↑
  x₃ → [RNN] → h₃ → y₃
  
  (Las flechas de h son la misma capa RNN, no una copia)
```

## El problema del gradiente evanescente en RNN

```
Backpropagation Through Time (BPTT):
  El gradiente debe fluir a través de todos los pasos de tiempo.
  
  ∂L/∂h₁ = ∂L/∂hₜ · Πₖ₌₂ᵗ (∂hₖ/∂hₖ₋₁)

  Cada factor  ∂hₖ/∂hₖ₋₁ ≈ Wₕₕ · diag(tanh'(hₖ₋₁))

  Si ||Wₕₕ|| < 1 → gradiente se desvanece exponencialmente con t
  Si ||Wₕₕ|| > 1 → gradiente explota exponencialmente con t

Consecuencia práctica:
  La RNN vanilla "olvida" dependencias de largo plazo.
  Solo puede usar contexto de los últimos ~10 pasos.
```

## LSTM — Long Short-Term Memory

Hochreiter & Schmidhuber (1997). Introduce un "canal de memoria" `cₜ` con puertas que controlan qué se olvida y qué se recuerda.

```
Cuatro operaciones en cada paso t (todas son parámetros aprendibles):

  Puerta de olvido:  fₜ = σ(Wf [hₜ₋₁, xₜ] + bf)
    → Qué fracción del estado de memoria anterior borrar (0=olvidar todo, 1=recordar todo)

  Puerta de entrada: iₜ = σ(Wᵢ [hₜ₋₁, xₜ] + bᵢ)
  Candidato:         c̃ₜ = tanh(Wc [hₜ₋₁, xₜ] + bc)
    → Qué nueva información añadir al estado de memoria

  Estado de celda:   cₜ = fₜ ⊙ cₜ₋₁ + iₜ ⊙ c̃ₜ
    → La memoria a largo plazo: simplemente suma (no multiplica en cadena)

  Puerta de salida:  oₜ = σ(Wo [hₜ₋₁, xₜ] + bo)
  Estado oculto:     hₜ = oₜ ⊙ tanh(cₜ)
    → Qué parte del estado de celda revelar como output

La clave: cₜ = fₜ ⊙ cₜ₋₁ + iₜ ⊙ c̃ₜ
  El gradiente fluye a través de la suma → sin multiplicaciones en cadena repetidas
  → Resuelve el vanishing gradient para dependencias de largo alcance
```

## GRU — Gated Recurrent Unit

Cho et al. (2014). Versión simplificada del LSTM con menos parámetros.

```
Fusiona el estado de celda y el estado oculto en uno solo.

  Puerta de reset:   rₜ = σ(Wr [hₜ₋₁, xₜ])   → cuánto del pasado ignorar
  Puerta de update:  zₜ = σ(Wz [hₜ₋₁, xₜ])   → cuánto actualizar
  Candidato:         h̃ₜ = tanh(W [rₜ ⊙ hₜ₋₁, xₜ])
  Nuevo estado:      hₜ = (1-zₜ) ⊙ hₜ₋₁ + zₜ ⊙ h̃ₜ

Ventaja: menos parámetros que LSTM, entrenamiento más rápido.
En la práctica: rendimiento similar al LSTM en la mayoría de tareas.
```

```python
import torch.nn as nn
import torch

class LSTMClassifier(nn.Module):
    def __init__(self, vocab_size, embed_dim, hidden_dim, num_classes, num_layers=2, dropout=0.3):
        super().__init__()
        self.embedding = nn.Embedding(vocab_size, embed_dim, padding_idx=0)
        self.lstm = nn.LSTM(
            embed_dim, hidden_dim,
            num_layers=num_layers,
            batch_first=True,
            dropout=dropout,
            bidirectional=True   # BiLSTM: procesa forward Y backward
        )
        self.classifier = nn.Sequential(
            nn.Dropout(dropout),
            nn.Linear(hidden_dim * 2, num_classes)  # ×2 por bidireccional
        )

    def forward(self, x):
        embedded = self.embedding(x)           # (batch, seq, embed)
        out, (hn, cn) = self.lstm(embedded)   # out: (batch, seq, hidden*2)
        
        # Usar el último estado oculto de ambas direcciones
        last_hidden = torch.cat([hn[-2], hn[-1]], dim=1)  # (batch, hidden*2)
        return self.classifier(last_hidden)
```

## Sequence-to-Sequence (Seq2Seq)

Arquitectura encoder-decoder para traducción, resumen, preguntas y respuestas.

```
Encoder:  lee la secuencia de entrada y comprime en un vector de contexto c
Decoder:  genera la secuencia de salida token por token, condicionado en c

Problema del cuello de botella:
  Comprimir toda la secuencia en un solo vector pierde información.
  Especialmente para secuencias largas.

Solución: mecanismo de atención (Bahdanau, 2014)
  En cada paso del decoder, calcular una suma ponderada de TODOS los estados del encoder.
  Los pesos (atención) dicen "qué parte del input mirar ahora".
  
  → Precursor directo de la arquitectura Transformer.
```

## Aplicaciones prácticas de LSTM/GRU

```python
# Predicción de series temporales
class TimeSeriesLSTM(nn.Module):
    def __init__(self, input_size, hidden_size, output_size, num_layers=1):
        super().__init__()
        self.lstm = nn.LSTM(input_size, hidden_size, num_layers, batch_first=True)
        self.linear = nn.Linear(hidden_size, output_size)

    def forward(self, x):
        # x: (batch, seq_len, input_size)
        out, _ = self.lstm(x)
        return self.linear(out[:, -1, :])  # predicción basada en último paso

# Ejemplo: predecir precio del día siguiente dado los últimos 30 días
model = TimeSeriesLSTM(input_size=5, hidden_size=64, output_size=1)
```

## Cuándo usar RNN vs Transformer

```
LSTM/GRU hoy:
  ✓ Series temporales de baja longitud (<500 pasos)
  ✓ Recursos computacionales limitados (edge devices)
  ✓ Streaming: el estado oculto es compacto, no crece con la secuencia

  ✗ Secuencias largas (>500 tokens): Transformer gana
  ✗ Paralelización: RNN es inherentemente secuencial (no paralelizable en el tiempo)
  ✗ NLP moderno: los Transformers dominan completamente

Nota:
  Mamba (2023) y otros SSMs (State Space Models) ofrecen un punto medio:
  Procesamiento secuencial eficiente + capacidad de capturar dependencias largas,
  alternativa competitiva a Transformers para secuencias muy largas.
```
