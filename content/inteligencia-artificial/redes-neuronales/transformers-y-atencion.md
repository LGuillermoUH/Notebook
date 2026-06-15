---
title: "Transformers y Atención"
description: "Self-attention, multi-head attention, arquitectura Transformer, BERT, GPT y LLMs modernos."
topic: "Redes Neuronales"
tags: ["transformer", "atencion", "bert", "gpt", "llm", "self-attention", "nlp"]
date: 2026-06-12
order: 4
---

## El mecanismo de atención

Antes del Transformer (2017), la atención se usaba como complemento de los Seq2Seq con LSTM. La idea central: en lugar de un vector de contexto fijo, el decoder puede "mirar" a todos los estados del encoder con pesos variables.

```
Atención de Bahdanau (2014):
  score(hₜ, sₖ) = vᵀ tanh(Wh hₜ + Ws sₖ)
  αₜₖ = softmax(score(hₜ, sₖ))           (pesos de atención — suman 1)
  cₜ   = Σₖ αₜₖ sₖ                        (vector de contexto dinámico)
```

## Scaled Dot-Product Attention

Vaswani et al. (2017): "Attention Is All You Need". El Transformer elimina la recurrencia y usa solo atención.

```
Dado una consulta Q, claves K y valores V:

  Attention(Q, K, V) = softmax(QKᵀ / √dₖ) · V

Interpretación:
  Q (Query):  qué estoy buscando
  K (Key):    qué tiene cada posición para ofrecer
  V (Value):  el contenido real de cada posición
  
  QKᵀ:       similaridad dot-product entre consultas y claves
  / √dₖ:     escalar por la dimensión — evita que los dot-products sean muy grandes
              (softmax saturado → gradientes pequeños)
  softmax:    normalizar → pesos de atención
  · V:        suma ponderada de los valores

Para una secuencia de n tokens:
  Q, K, V ∈ ℝ^{n×d}
  QKᵀ ∈ ℝ^{n×n}   → matriz de atención cuadrada
  Complejidad: O(n²·d)  — cuadrática en la longitud
```

## Multi-Head Attention

En lugar de una sola atención, aprender múltiples "perspectivas" en paralelo.

```
Para h cabezas, cada una con proyecciones propias:
  headᵢ = Attention(Q·Wᵢᴼ, K·Wᵢᴷ, V·Wᵢᵛ)

  MultiHead(Q,K,V) = Concat(head₁,...,headₕ) · W°

  Cada cabeza puede especializar en distintos tipos de relaciones:
    - Cabeza 1: relaciones sintácticas (sujeto-verbo)
    - Cabeza 2: correferencias (pronombres)
    - Cabeza 3: dependencias semánticas a larga distancia
    ...
```

```python
import torch
import torch.nn as nn
import torch.nn.functional as F
import math

class MultiHeadAttention(nn.Module):
    def __init__(self, d_model, num_heads, dropout=0.1):
        super().__init__()
        assert d_model % num_heads == 0
        self.d_k = d_model // num_heads
        self.num_heads = num_heads

        self.W_q = nn.Linear(d_model, d_model)
        self.W_k = nn.Linear(d_model, d_model)
        self.W_v = nn.Linear(d_model, d_model)
        self.W_o = nn.Linear(d_model, d_model)
        self.dropout = nn.Dropout(dropout)

    def forward(self, q, k, v, mask=None):
        B, T, D = q.shape
        h = self.num_heads

        # Proyectar y dividir en cabezas
        Q = self.W_q(q).view(B, T, h, self.d_k).transpose(1, 2)  # (B, h, T, d_k)
        K = self.W_k(k).view(B, T, h, self.d_k).transpose(1, 2)
        V = self.W_v(v).view(B, T, h, self.d_k).transpose(1, 2)

        # Scaled dot-product attention
        scores = torch.matmul(Q, K.transpose(-2, -1)) / math.sqrt(self.d_k)
        if mask is not None:
            scores = scores.masked_fill(mask == 0, float('-inf'))
        attn = self.dropout(F.softmax(scores, dim=-1))

        # Combinar cabezas
        out = torch.matmul(attn, V)          # (B, h, T, d_k)
        out = out.transpose(1, 2).contiguous().view(B, T, D)
        return self.W_o(out)
```

## Arquitectura Transformer completa

```
Encoder (para comprensión: BERT):
  Input tokens → Embeddings + Positional Encoding
  → N × [Multi-Head Self-Attention → Add&Norm → FFN → Add&Norm]
  
  Self-Attention: Q=K=V=la misma secuencia
  Cada token puede atender a todos los demás (bidireccional)

Decoder (para generación: GPT):
  Similar al encoder PERO con Causal (Masked) Self-Attention
  Cada token solo puede atender a los tokens anteriores (autoregresivo)
  
  Predicción:  P(token t+1 | tokens 1..t)

Positional Encoding:
  Sin recurrencia, el Transformer no sabe el orden.
  Se suma un vector sinusoidal dependiente de la posición:
  PE(pos, 2i)   = sin(pos / 10000^(2i/d))
  PE(pos, 2i+1) = cos(pos / 10000^(2i/d))
  
  Alternativa moderna: RoPE (Rotary Position Embedding) — usado en LLaMA, Mistral
```

```python
class TransformerBlock(nn.Module):
    def __init__(self, d_model, num_heads, d_ff, dropout=0.1):
        super().__init__()
        self.attn = MultiHeadAttention(d_model, num_heads, dropout)
        self.ff = nn.Sequential(
            nn.Linear(d_model, d_ff),
            nn.GELU(),
            nn.Dropout(dropout),
            nn.Linear(d_ff, d_model),
        )
        self.norm1 = nn.LayerNorm(d_model)
        self.norm2 = nn.LayerNorm(d_model)
        self.dropout = nn.Dropout(dropout)

    def forward(self, x, mask=None):
        # Pre-LayerNorm (más estable que Post-LN)
        x = x + self.dropout(self.attn(self.norm1(x), self.norm1(x), self.norm1(x), mask))
        x = x + self.dropout(self.ff(self.norm2(x)))
        return x
```

## BERT — Bidirectional Encoder Representations

```
Preentrenamiento (Devlin et al., 2018):
  1. Masked Language Modeling (MLM):
     Enmascarar el 15% de los tokens aleatoriamente.
     El modelo predice el token enmascarado usando contexto bidireccional.

  2. Next Sentence Prediction (NSP):
     Dado dos oraciones, ¿es la segunda la continuación real de la primera?
     (Desacreditado: RoBERTa elimina NSP sin pérdida de rendimiento)

Fine-tuning para clasificación:
  Añadir una capa lineal sobre el token [CLS]
  Entrenar todo el modelo con los datos de la tarea

Variantes: RoBERTa, ALBERT, DeBERTa, XLM-R
```

```python
from transformers import AutoTokenizer, AutoModelForSequenceClassification
import torch

model_name = "distilbert-base-uncased"
tokenizer = AutoTokenizer.from_pretrained(model_name)
model = AutoModelForSequenceClassification.from_pretrained(model_name, num_labels=2)

# Tokenizar
texts = ["This movie was fantastic!", "Terrible film, wasted my time."]
inputs = tokenizer(texts, padding=True, truncation=True,
                   max_length=128, return_tensors='pt')

# Inferencia
model.eval()
with torch.no_grad():
    outputs = model(**inputs)
    predictions = outputs.logits.argmax(dim=-1)
    print(predictions)  # tensor([1, 0]) → positivo, negativo
```

## GPT — Generative Pretrained Transformer

```
Arquitectura: Transformer decoder only
  Causal masking: el token t solo ve los tokens 1..t-1
  Objetivo: predecir el siguiente token (Language Modeling)

Generación autoregresiva:
  Para generar una secuencia:
    1. Comenzar con un prompt
    2. Predecir el token más probable (o samplear)
    3. Añadirlo al contexto
    4. Repetir hasta [EOS] o longitud máxima

Scaling laws (Kaplan et al., 2020):
  L(N,D) ∝ N⁻ᵃ + D⁻ᵇ    (N=parámetros, D=datos)
  La pérdida sigue una ley de potencias con los parámetros y los datos.
  → Más parámetros + más datos = mejor, sin saturación observada hasta ahora.

GPT-2 → GPT-3 (175B) → GPT-4 → ChatGPT (con RLHF)
LLaMA → Mistral → LLaMA 3 → Llama 4 (open weights)
Claude 1 → Claude 2 → Claude 3 → Claude 4
```

## Atención eficiente para contextos largos

```
Problema: Softmax attention es O(n²) en tiempo y espacio
  GPT-3: contexto de 2048 tokens
  LLaMA 3: 128K tokens
  Gemini 1.5: 1M tokens

Técnicas de atención eficiente:
  Flash Attention (Dao et al., 2022):
    Recomputa la atención durante el backward pass
    Evita materializar la matriz n×n en HBM (GPU memory)
    Mismo resultado matemático, 3-8× más rápido, O(n) espacio

  Grouped Query Attention (GQA):
    Compartir claves/valores entre varias cabezas de query
    Reduce el KV-cache sin pérdida significativa de precisión
    Usado en: LLaMA 2/3, Mistral, Gemma

  Sliding Window Attention (Mistral):
    Cada token solo atiende a una ventana de los últimos w tokens
    O(n·w) en lugar de O(n²)
    Con capas intercaladas: contexto efectivo crece exponencialmente
```

## Resumen de la evolución

| Año | Hito | Impacto |
|---|---|---|
| 2017 | Transformer | Elimina recurrencia, paralelizable |
| 2018 | BERT | Preentrenamiento bidireccional masivo |
| 2019 | GPT-2 | Generación de texto coherente larga |
| 2020 | GPT-3 (175B) | Few-shot learning emergente |
| 2021 | CLIP | Multimodal texto+imagen |
| 2022 | ChatGPT | RLHF → modelo usable por humanos |
| 2023 | LLaMA, Mistral | Open weights competitivos |
| 2024 | Llama 3, Claude 3 | Multimodal, contextos largos |
| 2025 | Razonamiento (o3, Claude 4) | Cadena de pensamiento larga |
