---
title: "Transfer Learning y Fine-Tuning"
description: "Feature extraction, fine-tuning completo, LoRA, adaptadores y cuándo aplicar cada estrategia."
topic: "Aprendizaje Profundo Avanzado"
tags: ["transfer-learning", "fine-tuning", "lora", "peft", "bert", "huggingface", "adaptadores"]
date: 2026-06-12
order: 2
---

## Por qué el transfer learning cambió la IA

```
Situación sin transfer learning:
  → Necesitas miles o millones de ejemplos etiquetados por tarea
  → Cada tarea entrena desde cero: costoso en tiempo y compute
  → Problemas de nicho (dominio médico, legal) no tienen suficientes datos

Con transfer learning:
  1. Un modelo grande se preentrena en datos masivos (auto-supervisado, gratuito)
  2. El modelo captura representaciones ricas del mundo
  3. Se adapta a una tarea específica con pocos datos y cómputo mínimo

Analogía:
  Un radiólogo con 20 años de experiencia general aprende a leer una
  nueva modalidad de imagen mucho más rápido que un estudiante de primer año.
```

## Estrategias de adaptación

```
1. Zero-shot:
   Usar el modelo preentrenado sin modificarlo.
   Solo funciona si la tarea está cubierta por el preentrenamiento.
   Ejemplo: CLIP clasifica imágenes sin ver ningún ejemplo de la clase.

2. Few-shot prompting:
   Dar 1–10 ejemplos en el prompt. Solo para LLMs.
   GPT-4, Claude: "Aquí hay 3 ejemplos de X, ahora clasifica este: ..."

3. Feature extraction:
   Congelar todos los pesos del modelo preentrenado.
   Extraer los embeddings de la penúltima capa.
   Entrenar solo un clasificador ligero (MLP, SVM, logistic regression) encima.
   → Rápido, barato, funciona bien cuando el dominio es similar.

4. Fine-tuning parcial:
   Descongelar las últimas N capas (típicamente 1–4).
   Entrenar esas capas + la nueva cabeza con lr muy baja.
   → Más flexible que feature extraction, más barato que fine-tuning completo.

5. Fine-tuning completo:
   Actualizar todos los parámetros del modelo + nueva cabeza.
   Learning rate baja (1e-5 – 5e-5) para no destruir el preentrenamiento.
   Requiere más datos y cómputo, pero mejor rendimiento con datos suficientes.

6. Parameter-Efficient Fine-Tuning (PEFT):
   Añadir pocos parámetros entrenables (LoRA, adaptadores) sin modificar el backbone.
   Solo se guardan/sirven los parámetros añadidos.
   → Estándar para adaptar LLMs grandes (7B–70B+ parámetros).
```

## Feature Extraction en la práctica

```python
import torch
import torch.nn as nn
from torchvision import models, transforms
from torch.utils.data import DataLoader, TensorDataset

# 1. Cargar backbone preentrenado
backbone = models.resnet50(weights='IMAGENET1K_V2')
backbone.fc = nn.Identity()   # eliminar la cabeza original
backbone.eval()

# Congelar todo
for param in backbone.parameters():
    param.requires_grad = False

# 2. Extraer embeddings del dataset completo
device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
backbone = backbone.to(device)

features, labels = [], []
with torch.no_grad():
    for X_batch, y_batch in train_loader:
        emb = backbone(X_batch.to(device))
        features.append(emb.cpu())
        labels.append(y_batch)

X_feat = torch.cat(features).numpy()
y_feat = torch.cat(labels).numpy()

# 3. Entrenar clasificador ligero sobre embeddings
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler

scaler = StandardScaler()
clf = LogisticRegression(C=1.0, max_iter=500)
clf.fit(scaler.fit_transform(X_feat), y_feat)
```

## Fine-tuning de un modelo de texto (Hugging Face)

```python
from transformers import (
    AutoTokenizer, AutoModelForSequenceClassification,
    TrainingArguments, Trainer
)
from datasets import load_dataset
import numpy as np
from sklearn.metrics import accuracy_score, f1_score

# 1. Dataset y tokenizador
dataset = load_dataset("imdb")
tokenizer = AutoTokenizer.from_pretrained("distilbert-base-uncased")

def tokenize(batch):
    return tokenizer(batch['text'], truncation=True, padding='max_length', max_length=256)

tokenized = dataset.map(tokenize, batched=True)

# 2. Modelo
model = AutoModelForSequenceClassification.from_pretrained(
    "distilbert-base-uncased",
    num_labels=2
)

# 3. Métricas
def compute_metrics(eval_pred):
    logits, labels = eval_pred
    preds = np.argmax(logits, axis=-1)
    return {
        'accuracy': accuracy_score(labels, preds),
        'f1': f1_score(labels, preds, average='macro')
    }

# 4. Entrenamiento
args = TrainingArguments(
    output_dir='./results',
    num_train_epochs=3,
    per_device_train_batch_size=32,
    per_device_eval_batch_size=64,
    learning_rate=2e-5,          # muy baja para no destruir pesos preentrenados
    weight_decay=0.01,
    warmup_ratio=0.1,
    lr_scheduler_type='cosine',
    evaluation_strategy='epoch',
    save_strategy='epoch',
    load_best_model_at_end=True,
    metric_for_best_model='f1',
    fp16=True,                   # entrenamiento en float16 — 2× más rápido
    report_to='none'
)

trainer = Trainer(
    model=model,
    args=args,
    train_dataset=tokenized['train'],
    eval_dataset=tokenized['test'],
    compute_metrics=compute_metrics
)
trainer.train()
```

## LoRA — Low-Rank Adaptation

Hu et al. (2021). El método PEFT más popular para adaptar LLMs.

```
Idea: las actualizaciones de pesos durante el fine-tuning tienen rango bajo intrínseco.
En lugar de aprender ΔW ∈ ℝ^{d×k}, aprender ΔW = B·A donde:
  A ∈ ℝ^{r×k}  (r << min(d,k))
  B ∈ ℝ^{d×r}
  inicialmente B=0, A~N(0, σ²) → ΔW=0 al inicio → el modelo empieza desde el preentrenado

Forward: h = W₀x + (α/r)·BAx
  α: hiperparámetro de escala (típicamente α = r, o r/2)

Rango r:
  r=4–16: adaptación muy eficiente (solo 0.1–1% de parámetros originales)
  r=64: más expresivo, útil para tareas muy distintas al preentrenamiento

¿Dónde aplicar LoRA?
  En cada capa de atención: Q, K, V, proyección de salida
  Opcionalmente: capas FFN (más parámetros, mayor precisión)

QLoRA: LoRA + cuantización del backbone a 4-bit (NF4)
  → Fine-tune de modelos 7B–70B en una GPU de 24GB de VRAM
```

```python
from peft import LoraConfig, get_peft_model, TaskType
from transformers import AutoModelForCausalLM

model = AutoModelForCausalLM.from_pretrained(
    "meta-llama/Llama-3.2-3B",
    torch_dtype=torch.bfloat16,
    device_map='auto'
)

lora_config = LoraConfig(
    task_type=TaskType.CAUSAL_LM,
    r=16,                   # rango
    lora_alpha=32,          # escala (α)
    lora_dropout=0.05,
    target_modules=["q_proj", "k_proj", "v_proj", "o_proj"],
    bias="none"
)

model = get_peft_model(model, lora_config)
model.print_trainable_parameters()
# Entrenable: 0.1% de los parámetros totales
```

## QLoRA — Fine-tuning de 70B en una GPU

```python
import torch
from transformers import BitsAndBytesConfig

quantization_config = BitsAndBytesConfig(
    load_in_4bit=True,
    bnb_4bit_compute_dtype=torch.bfloat16,
    bnb_4bit_quant_type='nf4',            # NormalFloat4
    bnb_4bit_use_double_quant=True        # cuantizar también los factores de cuantización
)

model = AutoModelForCausalLM.from_pretrained(
    "meta-llama/Meta-Llama-3-70B",
    quantization_config=quantization_config,
    device_map='auto'
)

# Preparar para training con gradientes en float32 para los adaptadores LoRA
from peft import prepare_model_for_kbit_training
model = prepare_model_for_kbit_training(model)

# Añadir LoRA como antes
model = get_peft_model(model, lora_config)
```

## Cuándo usar cada estrategia

| Situación | Estrategia |
|---|---|
| Dominio similar, pocos datos (<1k) | Feature extraction |
| Dominio similar, datos medios (1k–10k) | Fine-tuning parcial (últimas capas) |
| Dominio distinto o datos suficientes | Fine-tuning completo |
| LLM 1B–7B, GPU ≥ 16GB | Full fine-tuning o LoRA |
| LLM 7B–70B, GPU 24GB | QLoRA |
| LLM >70B o sin GPU potente | API + few-shot prompting |
| Necesitas servir muchos adaptadores | LoRA (un backbone, múltiples adaptadores) |
