---
title: "Aprendizaje por Refuerzo"
description: "MDP, Q-learning, Deep Q-Network, Policy Gradient, PPO y RLHF para alinear LLMs."
topic: "Aprendizaje Profundo Avanzado"
tags: ["reinforcement-learning", "rl", "q-learning", "ppo", "rlhf", "mdp", "agente"]
date: 2026-06-12
order: 3
---

## El problema de aprendizaje por refuerzo

Un agente aprende a tomar decisiones secuenciales interactuando con un entorno. No hay etiquetas: el único feedback es la recompensa recibida.

```
Loop de interacción:
  Estado sₜ ──→ Agente (política π) ──→ Acción aₜ
                                          ↓
  Estado sₜ₊₁ ←── Entorno ←── Recompensa rₜ

La política π(a|s) define qué acción tomar en cada estado.
El objetivo: encontrar π* que maximice la recompensa acumulada esperada.

Diferencia con supervisado:
  Supervisado: "aquí la acción correcta para cada situación"
  RL: "aquí la recompensa total al final de una secuencia de acciones"
  → El feedback es retrasado y escaso.
```

## Elementos del MDP

```
MDP = (S, A, P, R, γ)

S: espacio de estados
  Discreto: s ∈ {0,1,...,n} (posición en un tablero)
  Continuo: s ∈ ℝⁿ (posición y velocidad de un robot)

A: espacio de acciones
  Discreto: a ∈ {izquierda, derecha, saltar}
  Continuo: a ∈ ℝᵐ (par de torsión de cada motor)

P(s'|s,a): probabilidad de llegar al estado s' desde s tomando a
R(s,a,s'): recompensa inmediata al transitar de s a s' con a

γ ∈ [0,1]: factor de descuento
  γ=0: solo importa la recompensa inmediata (miope)
  γ=1: igual peso a recompensas futuras (solo en episodios finitos)
  γ=0.99: típico en la práctica
```

## Función de valor

```
Retorno (return) desde el paso t:
  Gₜ = rₜ + γrₜ₊₁ + γ²rₜ₊₂ + ... = Σₖ₌₀^∞ γᵏ rₜ₊ₖ

Función de valor del estado (V-function):
  Vπ(s) = Eπ[Gₜ | Sₜ=s]
  "Valor esperado de seguir la política π desde el estado s"

Función de valor acción-estado (Q-function):
  Qπ(s,a) = Eπ[Gₜ | Sₜ=s, Aₜ=a]
  "Valor esperado de tomar acción a en estado s, luego seguir π"

Ecuación de Bellman:
  Vπ(s) = Σₐ π(a|s) Σₛ' P(s'|s,a) [R(s,a,s') + γVπ(s')]

Política óptima:
  Q*(s,a) = R(s,a) + γ Σₛ' P(s'|s,a) max_a' Q*(s',a')
  π*(s) = argmaxₐ Q*(s,a)
```

## Q-Learning

```
Actualización temporal difference (TD):
  Q(s,a) ← Q(s,a) + α [r + γ max_a' Q(s',a') - Q(s,a)]

  r + γ max_a' Q(s',a') = target (bootstrapped)
  Q(s,a)                = estimación actual
  α                     = learning rate

Es off-policy: el target usa max_a' aunque la política actual sea diferente.
Converge a Q* con α decreciente y suficiente exploración.

Exploración vs explotación (ε-greedy):
  Con probabilidad ε: tomar acción aleatoria (explorar)
  Con probabilidad 1-ε: tomar argmax Q(s,a) (explotar)
  Decaer ε durante el entrenamiento: ε_t = ε_0 · decay^t
```

## Deep Q-Network (DQN)

Mnih et al. (2015). Usar una red neuronal para aproximar Q(s,a).

```
Problema de Q-Learning tabular:
  Si el espacio de estados es continuo o grande, no podemos tabular Q(s,a).
  Solución: Q_θ(s,a) ← red neuronal con parámetros θ.

Dos innovaciones clave de DQN:

  1. Experience Replay:
     Almacenar transiciones (s,a,r,s') en un buffer.
     Muestrear mini-batches aleatorios para entrenar.
     → Rompe la correlación temporal entre muestras consecutivas.
     → Cada transición puede usarse múltiples veces.

  2. Target Network:
     Usar una copia "congelada" Q_θ₋ para calcular el target:
       y = r + γ max_a' Q_θ₋(s',a')
     Actualizar θ₋ ← θ cada N pasos (e.g., N=10000).
     → Estabiliza el entrenamiento (evita que target y estimación se persigan).
```

```python
import torch
import torch.nn as nn
import torch.optim as optim
import random
from collections import deque

class DQN(nn.Module):
    def __init__(self, state_dim, action_dim):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(state_dim, 128), nn.ReLU(),
            nn.Linear(128, 128),       nn.ReLU(),
            nn.Linear(128, action_dim)
        )
    def forward(self, x):
        return self.net(x)

class ReplayBuffer:
    def __init__(self, capacity=10_000):
        self.buffer = deque(maxlen=capacity)

    def push(self, transition):
        self.buffer.append(transition)

    def sample(self, batch_size):
        batch = random.sample(self.buffer, batch_size)
        s, a, r, s_, done = zip(*batch)
        return (torch.FloatTensor(s), torch.LongTensor(a),
                torch.FloatTensor(r), torch.FloatTensor(s_),
                torch.FloatTensor(done))

    def __len__(self):
        return len(self.buffer)

# Training loop esquemático
def train_step(online_net, target_net, replay_buf, optimizer, gamma=0.99, batch_size=64):
    if len(replay_buf) < batch_size:
        return
    s, a, r, s_, done = replay_buf.sample(batch_size)

    # Q(s,a) actual
    q_values = online_net(s).gather(1, a.unsqueeze(1)).squeeze(1)

    # Target: r + γ max Q_θ₋(s', a')
    with torch.no_grad():
        q_next = target_net(s_).max(1).values
        target = r + gamma * q_next * (1 - done)

    loss = nn.HuberLoss()(q_values, target)
    optimizer.zero_grad()
    loss.backward()
    nn.utils.clip_grad_norm_(online_net.parameters(), 10.0)
    optimizer.step()
```

## Policy Gradient — REINFORCE

En lugar de aprender Q(s,a), aprender directamente la política π_θ(a|s).

```
Objetivo:
  J(θ) = Eτ~πθ [G(τ)]   (retorno esperado sobre trayectorias)

Gradiente de la política (Policy Gradient Theorem):
  ∇_θ J(θ) = Eτ [Σₜ ∇_θ log π_θ(aₜ|sₜ) · Gₜ]

REINFORCE (Williams, 1992):
  Para cada episodio τ = (s₀,a₀,r₀,...,sₜ,aₜ,rₜ):
    Calcular los retornos Gₜ para cada paso t
    θ ← θ + α Σₜ ∇_θ log π_θ(aₜ|sₜ) · Gₜ

Intuición:
  Si Gₜ > 0: aumentar la probabilidad de las acciones tomadas
  Si Gₜ < 0: disminuir la probabilidad de las acciones tomadas
  Escalado por la magnitud del retorno
```

## PPO — Proximal Policy Optimization

Schulman et al. (2017). El algoritmo de RL más usado en la práctica para LLMs.

```
Problema de REINFORCE:
  Actualizaciones grandes de θ pueden destruir la política de golpe.
  Alta varianza → entrenamiento inestable.

PPO: limitar cuánto puede cambiar la política en cada actualización.

Ratio de política:
  rₜ(θ) = π_θ(aₜ|sₜ) / π_θ_old(aₜ|sₜ)

Objetivo clipped:
  L_CLIP(θ) = E [min(rₜ(θ)·Aₜ,  clip(rₜ(θ), 1-ε, 1+ε)·Aₜ)]
  ε = 0.1 o 0.2

  Aₜ = ventaja estimada = Qπ(s,a) - Vπ(s)
  (si la acción fue mejor que el promedio, aumentar su prob; si peor, disminuir)

El clip previene que el ratio sea demasiado grande o pequeño.
→ Garantiza que la nueva política no se aleje demasiado de la anterior.
→ Actualizaciones estables y eficientes.
```

## RLHF — Reinforcement Learning from Human Feedback

La técnica detrás de ChatGPT, Claude y los LLMs alineados con instrucciones humanas.

```
3 fases:

Fase 1 — SFT (Supervised Fine-Tuning):
  Fine-tune el LLM preentrenado en ejemplos de alta calidad de pares (prompt, respuesta).
  Objetivo: imitar el comportamiento deseado.
  Datos: curados manualmente por anotadores humanos.

Fase 2 — Reward Model Training:
  Mostrar a anotadores humanos pares de respuestas del LLM.
  Los anotadores eligen cuál respuesta prefieren.
  Entrenar un modelo de recompensa RM(prompt, respuesta) que predice la preferencia humana.
  Datos de Bradley-Terry: P(A ≻ B) = σ(RM(A) - RM(B))

Fase 3 — RL con PPO:
  Usar el RM como función de recompensa.
  Fine-tune el SFT model con PPO para maximizar RM(prompt, respuesta).
  Penalización KL: mantener la política cerca del SFT para evitar mode collapse.
  
  Recompensa total:
    r = RM(prompt, respuesta) - β · KL(π_RL || π_SFT)

DPO (Direct Preference Optimization, 2023):
  Simplifica RLHF eliminando el modelo de recompensa explícito.
  Entrena directamente sobre pares de preferencias.
  Más simple y estable → adoptado ampliamente.

GRPO (Group Relative Policy Optimization, 2024):
  Usado por DeepSeek-R1. Elimina el value model.
  Genera múltiples respuestas, usa las recompensas relativas como señal.
```

```python
# Fine-tuning con DPO usando trl (Transformer Reinforcement Learning)
from trl import DPOTrainer, DPOConfig
from transformers import AutoModelForCausalLM, AutoTokenizer
from datasets import load_dataset

model = AutoModelForCausalLM.from_pretrained("meta-llama/Llama-3.2-1B-Instruct")
ref_model = AutoModelForCausalLM.from_pretrained("meta-llama/Llama-3.2-1B-Instruct")
tokenizer = AutoTokenizer.from_pretrained("meta-llama/Llama-3.2-1B-Instruct")

# Dataset de preferencias: prompt + chosen + rejected
dataset = load_dataset("HuggingFaceH4/ultrafeedback_binarized", split="train_prefs")

training_args = DPOConfig(
    output_dir="./dpo-llama",
    num_train_epochs=1,
    per_device_train_batch_size=4,
    learning_rate=5e-7,      # muy baja — ya es un modelo fino
    beta=0.1,                # peso de la penalización KL
    fp16=True
)

trainer = DPOTrainer(
    model=model,
    ref_model=ref_model,
    args=training_args,
    train_dataset=dataset,
    tokenizer=tokenizer
)
trainer.train()
```

## Resumen de algoritmos RL

| Algoritmo | Tipo | Espacio A | Cuándo usar |
|---|---|---|---|
| Q-Learning | Value-based | Discreto | Entornos simples tabularizables |
| DQN | Value-based | Discreto | Juegos Atari, estados continuos |
| REINFORCE | Policy-based | Discreto/Continuo | Baseline educativo |
| PPO | Actor-Critic | Discreto/Continuo | Robótica, juegos, RLHF |
| SAC | Actor-Critic | Continuo | Robótica, control |
| TD3 | Actor-Critic | Continuo | Robótica determinista |
| DPO | Preference | LLMs | Alineación de LLMs (más simple que RLHF) |
