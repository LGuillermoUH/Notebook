---
title: "Red Neuronal con PyTorch"
description: "MLP desde cero para clasificación tabular: Dataset, DataLoader, entrenamiento, curvas de aprendizaje y exportación ONNX."
topic: "Construcción de Sistemas de IA"
tags: ["pytorch", "mlp", "entrenamiento", "dataloader", "dataset", "onnx", "clasificacion"]
date: 2026-06-12
order: 2
---

## El proyecto: clasificador de riesgo crediticio

Clasificar si un cliente pagará o no un préstamo usando datos tabulares (características numéricas y categóricas). Dataset sintético reproducible con sklearn.

## 1. Preparar los datos

```python
import torch
import numpy as np
import pandas as pd
from sklearn.datasets import make_classification
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler, LabelEncoder

# Dataset sintético con características realistas
X, y = make_classification(
    n_samples=10_000,
    n_features=20,
    n_informative=12,
    n_redundant=4,
    n_classes=2,
    weights=[0.7, 0.3],    # desbalanceado: 70% paga, 30% no paga
    random_state=42
)

# División en train / val / test
X_train, X_temp, y_train, y_temp = train_test_split(X, y, test_size=0.3, random_state=42, stratify=y)
X_val,   X_test, y_val,   y_test  = train_test_split(X_temp, y_temp, test_size=0.5, random_state=42, stratify=y_temp)

# Normalizar: fit SOLO sobre train
scaler = StandardScaler()
X_train = scaler.fit_transform(X_train)
X_val   = scaler.transform(X_val)
X_test  = scaler.transform(X_test)

print(f"Train: {X_train.shape}, Val: {X_val.shape}, Test: {X_test.shape}")
```

## 2. Dataset y DataLoader

```python
from torch.utils.data import Dataset, DataLoader, WeightedRandomSampler

class CreditDataset(Dataset):
    def __init__(self, X, y):
        self.X = torch.FloatTensor(X)
        self.y = torch.FloatTensor(y)

    def __len__(self):
        return len(self.y)

    def __getitem__(self, idx):
        return self.X[idx], self.y[idx]

# Sampler para balancear clases durante el entrenamiento
class_counts = np.bincount(y_train)
weights = 1.0 / class_counts[y_train]
sampler = WeightedRandomSampler(weights, num_samples=len(y_train), replacement=True)

train_ds = CreditDataset(X_train, y_train)
val_ds   = CreditDataset(X_val,   y_val)
test_ds  = CreditDataset(X_test,  y_test)

train_loader = DataLoader(train_ds, batch_size=256, sampler=sampler, num_workers=2)
val_loader   = DataLoader(val_ds,   batch_size=512, shuffle=False)
test_loader  = DataLoader(test_ds,  batch_size=512, shuffle=False)
```

## 3. Arquitectura del modelo

```python
import torch.nn as nn

class CreditClassifier(nn.Module):
    def __init__(self, input_dim, hidden_dims=(256, 128, 64), dropout=0.3):
        super().__init__()
        
        layers = []
        prev_dim = input_dim
        for hidden_dim in hidden_dims:
            layers.extend([
                nn.Linear(prev_dim, hidden_dim),
                nn.BatchNorm1d(hidden_dim),
                nn.GELU(),
                nn.Dropout(dropout)
            ])
            prev_dim = hidden_dim
        
        layers.append(nn.Linear(prev_dim, 1))  # output sin activación (BCEWithLogitsLoss)
        self.network = nn.Sequential(*layers)
        
        # Inicialización He para GELU
        self._init_weights()
    
    def _init_weights(self):
        for m in self.modules():
            if isinstance(m, nn.Linear):
                nn.init.kaiming_normal_(m.weight, nonlinearity='relu')
                nn.init.zeros_(m.bias)
    
    def forward(self, x):
        return self.network(x).squeeze(1)  # (batch,)

device = torch.device('cuda' if torch.cuda.is_available() else 'cpu')
model = CreditClassifier(input_dim=20).to(device)
print(f"Parámetros: {sum(p.numel() for p in model.parameters()):,}")
```

## 4. Loop de entrenamiento completo

```python
import torch.optim as optim
from torch.optim.lr_scheduler import OneCycleLR

criterion = nn.BCEWithLogitsLoss()   # sigmoide + BCE, más estable numéricamente
optimizer = optim.AdamW(model.parameters(), lr=1e-3, weight_decay=1e-3)
scheduler = OneCycleLR(
    optimizer,
    max_lr=1e-3,
    steps_per_epoch=len(train_loader),
    epochs=50,
    pct_start=0.3     # 30% del tiempo en warmup
)

def compute_metrics(logits, labels):
    probs = torch.sigmoid(logits)
    preds = (probs > 0.5).float()
    acc = (preds == labels).float().mean().item()
    # AUC: necesitaría sklearn, así que lo hacemos en la evaluación final
    return acc

def run_epoch(model, loader, criterion, optimizer=None, scheduler=None):
    training = optimizer is not None
    model.train() if training else model.eval()
    
    total_loss, total_acc, n = 0, 0, 0
    
    ctx = torch.no_grad() if not training else torch.enable_grad()
    with ctx:
        for X_batch, y_batch in loader:
            X_batch, y_batch = X_batch.to(device), y_batch.to(device)
            
            logits = model(X_batch)
            loss = criterion(logits, y_batch)
            
            if training:
                optimizer.zero_grad()
                loss.backward()
                nn.utils.clip_grad_norm_(model.parameters(), 1.0)
                optimizer.step()
                if scheduler:
                    scheduler.step()
            
            acc = compute_metrics(logits, y_batch)
            total_loss += loss.item() * len(y_batch)
            total_acc  += acc * len(y_batch)
            n += len(y_batch)
    
    return total_loss / n, total_acc / n

# Entrenamiento con early stopping
history = {'train_loss': [], 'val_loss': [], 'train_acc': [], 'val_acc': []}
best_val_loss = float('inf')
patience, patience_counter = 15, 0

for epoch in range(1, 101):
    tr_loss, tr_acc = run_epoch(model, train_loader, criterion, optimizer, scheduler)
    va_loss, va_acc = run_epoch(model, val_loader, criterion)
    
    history['train_loss'].append(tr_loss)
    history['val_loss'].append(va_loss)
    history['train_acc'].append(tr_acc)
    history['val_acc'].append(va_acc)
    
    if va_loss < best_val_loss:
        best_val_loss = va_loss
        patience_counter = 0
        torch.save(model.state_dict(), 'best_credit_model.pt')
    else:
        patience_counter += 1
        if patience_counter >= patience:
            print(f"Early stopping en época {epoch}")
            break
    
    if epoch % 10 == 0:
        print(f"Epoch {epoch:3d}  "
              f"Train Loss={tr_loss:.4f} Acc={tr_acc:.4f}  "
              f"Val Loss={va_loss:.4f} Acc={va_acc:.4f}")
```

## 5. Visualizar curvas de aprendizaje

```python
import matplotlib.pyplot as plt

fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(12, 4))

ax1.plot(history['train_loss'], label='Train')
ax1.plot(history['val_loss'],   label='Validation')
ax1.set_xlabel('Época')
ax1.set_ylabel('Loss (BCE)')
ax1.set_title('Curva de Pérdida')
ax1.legend()
ax1.grid(True, alpha=0.3)

ax2.plot(history['train_acc'], label='Train')
ax2.plot(history['val_acc'],   label='Validation')
ax2.set_xlabel('Época')
ax2.set_ylabel('Accuracy')
ax2.set_title('Curva de Accuracy')
ax2.legend()
ax2.grid(True, alpha=0.3)

plt.tight_layout()
plt.savefig('learning_curves.png', dpi=150)
plt.show()
```

## 6. Evaluación final

```python
from sklearn.metrics import (
    classification_report, roc_auc_score, 
    confusion_matrix, ConfusionMatrixDisplay
)

# Cargar el mejor modelo
model.load_state_dict(torch.load('best_credit_model.pt'))
model.eval()

all_logits, all_labels = [], []
with torch.no_grad():
    for X_batch, y_batch in test_loader:
        logits = model(X_batch.to(device))
        all_logits.append(logits.cpu())
        all_labels.append(y_batch)

logits_np = torch.cat(all_logits).numpy()
labels_np = torch.cat(all_labels).numpy()
probs_np  = 1 / (1 + np.exp(-logits_np))  # sigmoide manual
preds_np  = (probs_np > 0.5).astype(int)

# Métricas
print(f"AUC-ROC: {roc_auc_score(labels_np, probs_np):.4f}")
print(classification_report(labels_np, preds_np, target_names=['Paga', 'No paga']))

# Optimizar umbral para F1
from sklearn.metrics import f1_score
thresholds = np.arange(0.1, 0.9, 0.05)
f1s = [f1_score(labels_np, probs_np > t) for t in thresholds]
best_t = thresholds[np.argmax(f1s)]
print(f"\nUmbral óptimo para F1: {best_t:.2f}")
print(f"F1 en umbral óptimo: {max(f1s):.4f}")
```

## 7. Exportar a ONNX para producción

```python
import torch.onnx

model.eval()
dummy_input = torch.randn(1, 20)  # batch_size=1, input_dim=20

torch.onnx.export(
    model,
    dummy_input,
    'credit_model.onnx',
    input_names=['features'],
    output_names=['logit'],
    dynamic_axes={
        'features': {0: 'batch_size'},
        'logit':    {0: 'batch_size'}
    },
    opset_version=17
)

# Verificar con onnxruntime
import onnxruntime as ort
import numpy as np

session = ort.InferenceSession('credit_model.onnx')
test_input = np.random.randn(5, 20).astype(np.float32)
logits_onnx = session.run(['logit'], {'features': test_input})[0]
probs_onnx = 1 / (1 + np.exp(-logits_onnx))
print(f"Predicciones ONNX: {probs_onnx.flatten()}")
```

## 8. Guardar el pipeline completo

```python
import joblib
import json

# Guardar scaler (importante: también se necesita en inferencia)
joblib.dump(scaler, 'feature_scaler.pkl')

# Guardar metadata
model_info = {
    'input_dim': 20,
    'hidden_dims': [256, 128, 64],
    'dropout': 0.3,
    'threshold': float(best_t),
    'auc_roc_test': float(roc_auc_score(labels_np, probs_np))
}
with open('model_info.json', 'w') as f:
    json.dump(model_info, f, indent=2)

print("Artefactos guardados:")
print("  credit_model.onnx  ← modelo para servir")
print("  feature_scaler.pkl ← preprocesado")
print("  model_info.json    ← metadata")
```
