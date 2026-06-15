---
title: "Regularización y Optimización"
description: "Dropout, batch normalization, optimizadores modernos, learning rate scheduling y gradient clipping."
topic: "Aprendizaje Profundo Avanzado"
tags: ["regularizacion", "dropout", "batch-norm", "adam", "adamw", "lr-scheduling", "optimizacion"]
date: 2026-06-12
order: 1
---

## El problema del overfitting en redes profundas

Las redes neuronales profundas tienen millones de parámetros y pueden memorizar el conjunto de entrenamiento. La regularización reduce la brecha entre error de entrenamiento y error de generalización.

```
Síntomas de overfitting:
  Train loss muy baja, val loss alta (divergencia creciente)
  
Diagnóstico:
  Curvas de aprendizaje: si val loss sube mientras train loss baja → overfit
  
Causas comunes:
  Modelo demasiado grande para el dataset
  Muy pocas épocas de entrenamiento → underfitting
  Muy pocas épocas de datos o mala augmentation
```

## Dropout

Aparte de ser regularización, actúa como un ensamble implícito de modelos.

```
Durante el entrenamiento:
  En cada paso, "apagar" aleatoriamente neuronas con probabilidad p (típicamente 0.1–0.5)
  Los pesos de las neuronas apagadas no se actualizan en esa iteración
  Cada mini-batch entrena una "subred" diferente → 2^n redes posibles

Durante la inferencia:
  Usar TODAS las neuronas, pero escalar sus salidas por (1-p)
  Equivalente a promediar las predicciones de todas las subredes

Efecto:
  La red no puede depender de ninguna neurona individual
  Aprende representaciones más distribuidas y robustas
  Reduce co-adaptación entre neuronas
```

```python
import torch.nn as nn

class DeepNet(nn.Module):
    def __init__(self):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(512, 256), nn.ReLU(), nn.Dropout(0.3),
            nn.Linear(256, 128), nn.ReLU(), nn.Dropout(0.2),
            nn.Linear(128, 10)
        )

# IMPORTANTE: model.train() activa dropout, model.eval() lo desactiva
model.train()   # entrenamiento
model.eval()    # inferencia (con torch.no_grad())
```

## Batch Normalization

Ioffe & Szegedy (2015). Normaliza las activaciones dentro de cada mini-batch.

```
Para cada mini-batch B = {x₁,...,xₘ}:
  μ_B = (1/m) Σᵢ xᵢ             (media del batch)
  σ²_B = (1/m) Σᵢ (xᵢ - μ_B)²  (varianza del batch)
  x̂ᵢ = (xᵢ - μ_B) / √(σ²_B + ε)   (normalizar)
  yᵢ = γ x̂ᵢ + β                 (re-escalar y desplazar; γ,β son aprendibles)

Durante inferencia: usar estadísticas de toda la población (running mean/var)
acumuladas durante el entrenamiento con un momentum exponencial.

Beneficios:
  → Permite learning rates más altas (menos sensible a la inicialización)
  → Reduce la dependencia en la inicialización de pesos
  → Actúa como regularizador débil (ruido del batch)
  → Mitiga el vanishing/exploding gradient

Variantes:
  Layer Norm: normaliza sobre las features de un solo ejemplo (para Transformers)
  Group Norm: normaliza sobre grupos de canales (para batch_size=1)
  RMS Norm:   simplifica Layer Norm (sin restar la media); usado en LLaMA
```

```python
# Para CNNs:     BatchNorm2d normaliza sobre (N, H, W) por canal
# Para MLPs/RNN: BatchNorm1d normaliza sobre (N) por feature
# Para Transformers: LayerNorm normaliza sobre features por token

nn.BatchNorm2d(num_channels)     # después de Conv2d
nn.BatchNorm1d(num_features)     # después de Linear
nn.LayerNorm(normalized_shape)   # en Transformers
```

## Optimizadores modernos

### SGD con momentum

```
v ← β·v - η·∇L         (β=0.9 típicamente)
W ← W + v

Momentum: acumula velocidad en la dirección del gradiente.
Nesterov Momentum: calcular el gradiente en la posición anticipada W+β·v
  → converge más rápido que momentum estándar

Recomendado para: CV con redes tipo ResNet, cuando hay buena tasa de aprendizaje.
```

### Adam

```
m ← β₁·m + (1-β₁)·∇L                  (primer momento)
v ← β₂·v + (1-β₂)·∇L²                  (segundo momento)
m̂ = m/(1-β₁ᵗ),  v̂ = v/(1-β₂ᵗ)          (corrección de bias)
W ← W - η·m̂/(√v̂ + ε)

β₁=0.9, β₂=0.999, ε=1e-8, η=1e-3 o 3e-4

Adapta la learning rate por parámetro.
Robusto → excelente para NLP, redes profundas con distintas escalas de gradiente.
```

### AdamW — Adam con Weight Decay correcto

```
Problema de Adam: L2 regularización en Adam ≠ weight decay
  Adam normaliza el gradiente por √v̂ → también normaliza la penalización L2
  → Weight decay no tiene el efecto esperado

AdamW (Loshchilov & Hutter, 2017):
  m̂ = m/(1-β₁ᵗ),  v̂ = v/(1-β₂ᵗ)
  W ← W - η·m̂/(√v̂ + ε) - η·λ·W      (λ·W: weight decay directo, no normalizado)

  → Mejor generalización que Adam en la práctica
  → Estándar en Transformers (BERT, GPT, LLaMA)

torch.optim.AdamW(model.parameters(), lr=3e-4, weight_decay=0.01)
```

## Learning Rate Scheduling

La learning rate óptima cambia durante el entrenamiento.

```python
import torch.optim as optim
from torch.optim.lr_scheduler import (
    CosineAnnealingLR, OneCycleLR, LinearLR, SequentialLR
)

optimizer = optim.AdamW(model.parameters(), lr=3e-4)

# Cosine Annealing: lr decrece suavemente como un coseno
scheduler = CosineAnnealingLR(optimizer, T_max=num_epochs, eta_min=1e-6)

# One Cycle (Smith, 2018): warmup lineal → pico → descenso coseno
# Excelente para entrenamiento corto (< 50 épocas)
scheduler = OneCycleLR(
    optimizer,
    max_lr=1e-3,
    steps_per_epoch=len(train_loader),
    epochs=num_epochs
)

# Warmup + Cosine (estándar en Transformers)
warmup = LinearLR(optimizer, start_factor=0.01, total_iters=warmup_steps)
cosine = CosineAnnealingLR(optimizer, T_max=total_steps - warmup_steps)
scheduler = SequentialLR(optimizer, [warmup, cosine], milestones=[warmup_steps])

# En el training loop: scheduler.step() después de cada step (o época)
for batch in loader:
    ...
    optimizer.step()
    scheduler.step()
```

## Gradient Clipping

```python
# Previene exploding gradients
nn.utils.clip_grad_norm_(model.parameters(), max_norm=1.0)

# IMPORTANTE: llamar DESPUÉS de loss.backward() y ANTES de optimizer.step()
loss.backward()
nn.utils.clip_grad_norm_(model.parameters(), max_norm=1.0)
optimizer.step()
```

## Early Stopping

```python
class EarlyStopping:
    def __init__(self, patience=10, min_delta=1e-4):
        self.patience = patience
        self.min_delta = min_delta
        self.best_loss = float('inf')
        self.counter = 0

    def __call__(self, val_loss, model):
        if val_loss < self.best_loss - self.min_delta:
            self.best_loss = val_loss
            self.counter = 0
            torch.save(model.state_dict(), 'best_model.pt')  # guardar mejor
        else:
            self.counter += 1
        return self.counter >= self.patience   # True = detener

stopper = EarlyStopping(patience=15)
for epoch in range(max_epochs):
    train_loss = train_epoch(...)
    val_loss   = evaluate(...)
    if stopper(val_loss, model):
        print(f"Early stopping en época {epoch}")
        break

model.load_state_dict(torch.load('best_model.pt'))  # restaurar el mejor
```

## Resumen: receta de entrenamiento estándar

```
1. Arquitectura:       ResNet / Transformer con LayerNorm
2. Inicialización:     He (ReLU) o Xavier (Tanh/Sigmoide)
3. Normalización:      BatchNorm en CNNs, LayerNorm en Transformers
4. Regularización:     Dropout (0.1–0.3) + Weight Decay (1e-2 en AdamW)
5. Optimizador:        AdamW (NLP/general) o SGD+momentum (CV con ResNet)
6. LR Scheduling:      Warmup + Cosine Decay o OneCycleLR
7. Gradient clipping:  max_norm=1.0
8. Augmentation:       Data augmentation específica del dominio
9. Early stopping:     patience=10–20 épocas

Debugging del entrenamiento:
  - Si val_loss oscila mucho: bajar lr o aumentar batch size
  - Si train_loss no baja: lr demasiado baja o modelo muy pequeño
  - Si gradientes son NaN: lr demasiado alta, gradients exploding
  - Si train_loss baja pero val_loss sube: overfitting → más regularización
```
