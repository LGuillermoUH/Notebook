---
title: "Perceptrón y Backpropagation"
description: "Neurona artificial, función de activación, descenso de gradiente y la regla de la cadena como base del aprendizaje profundo."
topic: "Redes Neuronales"
tags: ["perceptron", "backpropagation", "gradiente", "activacion", "mlp", "pytorch"]
date: 2026-06-12
order: 1
---

## El perceptrón: la neurona artificial

```
Neurona biológica  →  Modelo matemático
  Dendritas         →  inputs xᵢ
  Sinapsis          →  pesos wᵢ
  Soma (cuerpo)     →  suma ponderada z = Σ wᵢxᵢ + b
  Axón              →  output: activación a = σ(z)

Perceptrón de Rosenblatt (1958):
  z = w₁x₁ + w₂x₂ + ... + wₙxₙ + b  =  wᵀx + b
  ŷ = σ(z)

Limitación: el perceptrón lineal solo separa clases linealmente separables (problema XOR).
Solución: apilar capas con funciones de activación no-lineales → MLP.
```

## Funciones de activación

```
Sigmoide:  σ(z) = 1/(1+e⁻ᶻ)
  Rango: (0, 1). Usada en la capa de salida para clasificación binaria.
  Problema: gradiente ≈ 0 en los extremos → vanishing gradient.

Tanh:  tanh(z) = (eᶻ - e⁻ᶻ)/(eᶻ + e⁻ᶻ)
  Rango: (-1, 1). Cero-centrada, mejor que sigmoide en capas ocultas.
  Mismo problema de vanishing gradient.

ReLU:  f(z) = max(0, z)
  Gradiente constante = 1 para z > 0. Eficiente. Dominante hoy.
  Dying ReLU: neuronas que siempre producen 0 → gradiente = 0 siempre.

Leaky ReLU: f(z) = max(0.01z, z)   — evita dying ReLU
GELU: f(z) = z·Φ(z)               — usado en BERT, GPT; diferenciable suave
SiLU/Swish: f(z) = z·σ(z)         — usado en redes modernas

Softmax (capa de salida, multiclase):
  softmax(z)ₖ = exp(zₖ) / Σⱼ exp(zⱼ)
  Convierte logits en probabilidades: suma = 1, cada valor ∈ (0,1)
```

## Arquitectura MLP (Multi-Layer Perceptron)

```
Input  →  [Oculta 1]  →  [Oculta 2]  →  ...  →  [Salida]

Capa:   h = σ(Wh + b)
  W ∈ ℝ^{n_out × n_in}  (matriz de pesos)
  b ∈ ℝ^{n_out}          (bias)

Regla de representación universal:
  Un MLP con una capa oculta suficientemente ancha puede aproximar
  cualquier función continua en un compacto (Hornik, 1989).
  Pero en la práctica, la profundidad es más eficiente que la anchura.
```

```python
import torch
import torch.nn as nn

class MLP(nn.Module):
    def __init__(self, input_dim, hidden_dims, output_dim, dropout=0.3):
        super().__init__()
        layers = []
        prev_dim = input_dim
        for h in hidden_dims:
            layers += [
                nn.Linear(prev_dim, h),
                nn.BatchNorm1d(h),
                nn.GELU(),
                nn.Dropout(dropout)
            ]
            prev_dim = h
        layers.append(nn.Linear(prev_dim, output_dim))
        self.net = nn.Sequential(*layers)

    def forward(self, x):
        return self.net(x)

model = MLP(input_dim=784, hidden_dims=[512, 256, 128], output_dim=10)
print(f"Parámetros: {sum(p.numel() for p in model.parameters()):,}")
```

## Función de pérdida

```
Clasificación binaria:
  BCE = -[y log(ŷ) + (1-y) log(1-ŷ)]
  → nn.BCEWithLogitsLoss() combina sigmoide + BCE (más estable numéricamente)

Clasificación multiclase:
  Cross-Entropy = -Σₖ yₖ log(ŷₖ)
  → nn.CrossEntropyLoss() combina softmax + NLL loss

Regresión:
  MSE  = (y - ŷ)²          → nn.MSELoss()
  MAE  = |y - ŷ|           → nn.L1Loss()
  Huber: MSE si |y-ŷ|<δ, MAE si mayor → robusto a outliers
```

## Descenso de gradiente

```
Objetivo: minimizar L(W) ajustando todos los parámetros W.

Gradient Descent (batch):
  W ← W - η · ∇_W L   (usando el dataset completo)
  Lento para datasets grandes.

SGD (Stochastic):
  W ← W - η · ∇_W L(xᵢ, yᵢ)   (un ejemplo a la vez)
  Ruidoso, converge más rápido inicialmente.

Mini-batch SGD (estándar):
  W ← W - η · ∇_W L(batch)   (batch_size = 32, 64, 256...)
  Balance entre velocidad y estabilidad.

Adam (Adaptive Moment Estimation):
  m ← β₁m + (1-β₁)∇L          (primer momento: promedio exponencial del gradiente)
  v ← β₂v + (1-β₂)∇L²         (segundo momento: promedio exponencial del gradiente²)
  m̂ = m/(1-β₁ᵗ),  v̂ = v/(1-β₂ᵗ)   (corrección de sesgo)
  W ← W - η · m̂/√(v̂+ε)
  
  β₁=0.9, β₂=0.999, ε=1e-8  (defaults en PyTorch)
  Adapta la learning rate por parámetro. Robusto al tuning de lr.
```

## Backpropagation

El algoritmo que calcula el gradiente de L respecto a todos los pesos usando la regla de la cadena.

```
Forward pass:
  Calcular la predicción ŷ = f(x; W) y la pérdida L(y, ŷ).
  Guardar las activaciones intermedias.

Backward pass (backprop):
  ∂L/∂W = ∂L/∂ŷ · ∂ŷ/∂z · ∂z/∂W

  Regla de la cadena aplicada capa por capa, de salida a entrada.
  Para la capa l:
    δˡ = (Wˡ⁺¹)ᵀ δˡ⁺¹ ⊙ σ'(zˡ)      (error retropropagado)
    ∂L/∂Wˡ = δˡ (hˡ⁻¹)ᵀ              (gradiente de los pesos)
    ∂L/∂bˡ = δˡ                       (gradiente del bias)
```

```python
import torch
import torch.nn as nn
import torch.optim as optim

device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
model = MLP(784, [512, 256], 10).to(device)
criterion = nn.CrossEntropyLoss()
optimizer = optim.AdamW(model.parameters(), lr=3e-4, weight_decay=1e-4)

def train_epoch(model, loader, criterion, optimizer):
    model.train()
    total_loss, correct = 0, 0
    for X_batch, y_batch in loader:
        X_batch, y_batch = X_batch.to(device), y_batch.to(device)
        
        optimizer.zero_grad()           # 1. limpiar gradientes
        logits = model(X_batch)        # 2. forward pass
        loss = criterion(logits, y_batch)  # 3. calcular pérdida
        loss.backward()                # 4. backpropagation
        
        nn.utils.clip_grad_norm_(model.parameters(), 1.0)  # 5. clip gradients
        optimizer.step()               # 6. actualizar pesos
        
        total_loss += loss.item()
        correct += (logits.argmax(1) == y_batch).sum().item()
    
    return total_loss / len(loader), correct / len(loader.dataset)
```

## Problemas del gradiente

```
Vanishing gradient:
  En redes profundas con sigmoide/tanh, el gradiente se multiplica en cada capa.
  Si cada factor < 1, el gradiente llega casi a 0 en las capas iniciales.
  → Pesos de las primeras capas no se actualizan → no aprenden.
  
  Soluciones:
    - ReLU (gradiente = 1 cuando activo)
    - Batch normalization
    - Residual connections (ResNet)
    - Inicialización cuidadosa (He, Xavier)

Exploding gradient:
  Lo opuesto: gradiente crece exponencialmente → NaN en los pesos.
  
  Soluciones:
    - Gradient clipping: torch.nn.utils.clip_grad_norm_(params, max_norm=1.0)
    - Learning rate más pequeño
    - Batch normalization
```

## Inicialización de pesos

```python
# Xavier/Glorot — para tanh y sigmoide
nn.init.xavier_uniform_(layer.weight)

# He/Kaiming — para ReLU (escala el factor por √2)
nn.init.kaiming_uniform_(layer.weight, nonlinearity='relu')

# Regla general:
# ReLU → He initialization
# Tanh → Xavier initialization
# El bias generalmente se inicializa a 0
```
