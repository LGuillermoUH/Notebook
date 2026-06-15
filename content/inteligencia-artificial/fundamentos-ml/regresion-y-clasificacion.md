---
title: "Regresión y Clasificación"
description: "Regresión lineal, logística, SVM y KNN: intuición matemática e implementación en scikit-learn."
topic: "Fundamentos de ML"
tags: ["regresion", "clasificacion", "svm", "knn", "logistica", "sklearn"]
date: 2026-06-12
order: 2
---

## Regresión lineal

Modela la relación entre variables con una función lineal.

```
ŷ = w₀ + w₁x₁ + w₂x₂ + ... + wₙxₙ  =  wᵀx

Función de pérdida: MSE (Mean Squared Error)
  L(w) = (1/m) Σᵢ (yᵢ - ŷᵢ)²

Solución analítica (para datasets pequeños):
  w* = (XᵀX)⁻¹ Xᵀy

Gradiente (para descenso de gradiente):
  ∇L = -(2/m) Xᵀ(y - Xw)
```

```python
from sklearn.linear_model import LinearRegression, Ridge, Lasso
import numpy as np

# Regresión lineal simple
model = LinearRegression()
model.fit(X_train, y_train)
print(f"R²: {model.score(X_test, y_test):.3f}")

# Ridge: penaliza ||w||² — reduce varianza, no elimina features
ridge = Ridge(alpha=1.0)  # alpha controla la regularización

# Lasso: penaliza ||w||₁ — tiende a poner pesos en 0 (selección de features)
lasso = Lasso(alpha=0.1)
lasso.fit(X_train, y_train)
print(f"Features seleccionadas: {(lasso.coef_ != 0).sum()}")
```

### Cuándo usar regularización

```
Sin regularización: útil cuando hay pocas features y muchos datos (n >> p)
Ridge:  cuando todas las features contribuyen algo (problema multicolinealidad)
Lasso:  cuando sospechas que pocas features son relevantes (quieres sparsidad)
ElasticNet = combina Ridge + Lasso: alpha·L1 + (1-alpha)·L2
```

## Regresión logística (clasificación)

A pesar del nombre, es un modelo de **clasificación** que estima P(y=1|x).

```
ŷ = σ(wᵀx)    donde  σ(z) = 1 / (1 + e⁻ᶻ)  (función sigmoide)

Función de pérdida: Binary Cross-Entropy (Log-loss)
  L(w) = -(1/m) Σᵢ [yᵢ log(ŷᵢ) + (1-yᵢ) log(1-ŷᵢ)]

Decisión: clasificar como 1 si ŷ > 0.5 (umbral ajustable)

Para multiclase → Softmax:
  P(y=k|x) = exp(wₖᵀx) / Σⱼ exp(wⱼᵀx)
```

```python
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report

clf = LogisticRegression(
    C=1.0,            # inverso de regularización (C grande = menos regularización)
    max_iter=1000,
    solver='lbfgs',
    multi_class='auto'
)
clf.fit(X_train, y_train)

y_pred = clf.predict(X_test)
print(classification_report(y_test, y_pred, target_names=class_names))

# Probabilidades (útil para calibración y umbral ajustable)
probs = clf.predict_proba(X_test)  # shape: (n_samples, n_classes)
```

## Support Vector Machine (SVM)

Encuentra el hiperplano de máximo margen que separa las clases.

```
Problema de optimización:
  Minimizar:  (1/2)||w||²
  Sujeto a:   yᵢ(wᵀxᵢ + b) ≥ 1  para todo i

El "margen" es la distancia entre el hiperplano y los puntos más cercanos
(los support vectors). Maximizar margen → mejor generalización.

Soft-margin (datos no linealmente separables):
  Minimizar: (1/2)||w||² + C Σᵢ ξᵢ
  C grande: pocos errores (puede overfit)
  C pequeño: tolera más errores (puede underfit)

Kernel trick — mapear a espacio de alta dimensión sin calcularlo explícitamente:
  Linear:    K(x,x') = xᵀx'
  RBF:       K(x,x') = exp(-γ||x-x'||²)   ← muy popular
  Polynomial: K(x,x') = (xᵀx' + c)^d
```

```python
from sklearn.svm import SVC
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import Pipeline

# SVM es sensible a la escala → siempre escalar
svm_pipe = Pipeline([
    ('scaler', StandardScaler()),
    ('svc', SVC(
        kernel='rbf',
        C=10,
        gamma='scale',
        probability=True   # para predict_proba (más lento)
    ))
])
svm_pipe.fit(X_train, y_train)
```

### Cuándo usar SVM

```
Ventajas:
  ✓ Funciona bien en espacios de alta dimensión (p >> n)
  ✓ Efectivo con pocos datos
  ✓ Robusto a outliers (soft-margin)
  ✓ Flexible con kernels

Desventajas:
  ✗ Lento para n > 100k (O(n²) a O(n³))
  ✗ Difícil de interpretar
  ✗ Requiere tunear C y γ
```

## K-Nearest Neighbors (KNN)

El clasificador más intuitivo: la clase de un punto nuevo es la mayoría entre sus k vecinos más cercanos.

```
Algoritmo:
  1. Dado x nuevo, calcular distancia a todos los puntos de entrenamiento
  2. Tomar los k más cercanos
  3. Clase predicha = moda de sus etiquetas
  4. Probabilidad = fracción de vecinos de cada clase

Distancias comunes:
  Euclidiana: d(a,b) = √Σ(aᵢ-bᵢ)²
  Manhattan:  d(a,b) = Σ|aᵢ-bᵢ|
  Coseno:     d(a,b) = 1 - (a·b)/(||a||·||b||)

Elección de k:
  k=1: muy sensible a ruido (overfit)
  k grande: frontera más suave pero puede perder detalles (underfit)
  Regla práctica: k = √n  (n = tamaño del train set)
```

```python
from sklearn.neighbors import KNeighborsClassifier
from sklearn.model_selection import GridSearchCV

knn = KNeighborsClassifier()

# Buscar el mejor k
param_grid = {'n_neighbors': [3, 5, 7, 11, 15, 21]}
grid = GridSearchCV(knn, param_grid, cv=5, scoring='accuracy')
grid.fit(X_train_scaled, y_train)

print(f"Mejor k: {grid.best_params_['n_neighbors']}")
print(f"CV accuracy: {grid.best_score_:.3f}")
```

## Comparación de algoritmos

| Algoritmo | Velocidad train | Velocidad predict | Interpretable | No-lineal | Escalable |
|---|---|---|---|---|---|
| Regresión lineal/logística | Rápido | Rápido | Sí | No | Sí |
| SVM (lineal) | Medio | Rápido | Parcial | No | Sí |
| SVM (RBF) | Lento | Medio | No | Sí | No (>100k) |
| KNN | Inmediato | Lento | Parcial | Sí | No (>100k) |
| Random Forest | Medio | Medio | Parcial | Sí | Sí |
| XGBoost | Medio | Rápido | Parcial | Sí | Sí |
| Red neuronal | Lento | Rápido | No | Sí | Sí |
