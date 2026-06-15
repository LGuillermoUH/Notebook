---
title: "Redes Neuronales"
description: "Perceptrón, backpropagation, CNNs, RNNs y la arquitectura Transformer desde cero."
topic: "Inteligencia Artificial"
tags: ["redes-neuronales", "deep-learning", "backpropagation", "cnn", "transformer", "pytorch"]
date: 2026-06-12
order: 2
---

## Qué son las redes neuronales

Una red neuronal artificial es una función paramétrica compuesta de capas de transformaciones lineales seguidas de no-linealidades (funciones de activación).

```
Input x ──→ [capa 1] ──→ [capa 2] ──→ ... ──→ [capa L] ──→ output ŷ

Cada capa:  hₗ = σ(Wₗ · hₗ₋₁ + bₗ)
  Wₗ : matriz de pesos  (parámetros aprendibles)
  bₗ : vector de sesgos (parámetros aprendibles)
  σ  : función de activación no-lineal
```

## Mapa de la serie

| # | Artículo | Contenido |
|---|---|---|
| 1 | **Perceptrón y backpropagation** | Neurona, capas, gradiente, descenso de gradiente |
| 2 | **Redes convolucionales (CNN)** | Convolución, pooling, arquitecturas para imágenes |
| 3 | **Redes recurrentes (RNN/LSTM)** | Secuencias, gradiente evanescente, LSTM, GRU |
| 4 | **Transformers y atención** | Self-attention, multi-head, BERT, GPT |

## Por qué el aprendizaje profundo domina

```
Aprendizaje manual de features (pre-2012):
  Ingeniero → diseña features manualmente → modelo clásico

Deep learning (post-2012):
  Red neuronal profunda → aprende features automáticamente de los datos raw

La profundidad importa:
  Capa 1: detecta bordes y texturas simples
  Capa 2: combina bordes en formas
  Capa 3: combina formas en objetos
  Capa N: representa conceptos abstractos (cara, perro, sentimiento)

El escalado es la clave:
  Más datos + más parámetros + más compute → rendimiento sigue mejorando
  (Ley de escala de Kaplan et al. 2020 para LLMs)
```

## Hardware y frameworks

```python
import torch

# Verificar GPU disponible
device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
print(f"Usando: {device}")

# Mover modelo y datos al dispositivo
model = MyModel().to(device)
X = X.to(device)
```
