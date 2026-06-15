---
title: "Aprendizaje Profundo Avanzado"
description: "Regularización, optimizadores modernos, transfer learning y reinforcement learning."
topic: "Inteligencia Artificial"
tags: ["deep-learning", "regularizacion", "transfer-learning", "reinforcement-learning", "optimizadores", "adam"]
date: 2026-06-12
order: 3
---

## Más allá de las arquitecturas básicas

Entrenar redes profundas exige dominar técnicas que van más allá de la arquitectura: cómo evitar el overfitting, cómo converger rápido, cómo aprovechar modelos pre-entrenados y cómo hacer que un agente aprenda por refuerzo.

## Mapa de la serie

| # | Artículo | Contenido |
|---|---|---|
| 1 | **Regularización y optimización** | Dropout, batch norm, Adam, learning rate scheduling |
| 2 | **Transfer learning y fine-tuning** | Feature extraction, fine-tuning, LoRA, adaptadores |
| 3 | **Aprendizaje por refuerzo** | MDP, Q-learning, Policy Gradient, PPO, RLHF |

## El "stack" de entrenamiento moderno

```python
import torch
import torch.nn as nn

model = MyTransformer(d_model=512, nhead=8, num_layers=6)

# Optimizador moderno con weight decay
optimizer = torch.optim.AdamW(
    model.parameters(),
    lr=3e-4,
    betas=(0.9, 0.999),
    weight_decay=0.01
)

# Scheduler: warmup + cosine decay
from torch.optim.lr_scheduler import CosineAnnealingLR
scheduler = CosineAnnealingLR(optimizer, T_max=num_epochs)

# Training loop
for epoch in range(num_epochs):
    model.train()
    for batch in dataloader:
        optimizer.zero_grad()
        loss = criterion(model(batch['x']), batch['y'])
        loss.backward()
        nn.utils.clip_grad_norm_(model.parameters(), max_norm=1.0)  # gradient clipping
        optimizer.step()
    scheduler.step()
```

## Por qué el preentrenamiento cambió todo

```
Antes del preentrenamiento masivo (pre-2018):
  Entrenar desde cero para cada tarea
  Necesitas muchos datos etiquetados por tarea
  Cada modelo es un silo

Era del preentrenamiento:
  1. Preentrenar en datos masivos sin etiquetar (self-supervised)
     → el modelo aprende representaciones ricas del mundo
  2. Fine-tune en la tarea específica con pocos datos etiquetados
     → transfer masivo de conocimiento

Ejemplos:
  BERT → preentrenado en Wikipedia + Books, fine-tune en QA, NER, etc.
  GPT  → preentrenado generativamente, pocas muestras para seguir instrucciones
  CLIP → preentrenado imagen+texto, zero-shot classification de imágenes
  LLaMA/Mistral → preentrenados en tokens, fine-tune con LoRA para casos de uso
```
