---
title: "Fundamentos de Machine Learning"
description: "Tipos de aprendizaje, flujo de trabajo ML, regresión, clasificación, árboles, métricas de evaluación."
topic: "Inteligencia Artificial"
tags: ["machine-learning", "ml", "fundamentos", "sklearn", "supervised", "unsupervised"]
date: 2026-06-12
order: 1
---

## Qué es Machine Learning

Machine Learning es la disciplina que permite a los sistemas aprender patrones a partir de datos sin ser programados explícitamente para cada regla.

```
Paradigma clásico:
  input → [reglas escritas por humanos] → output

Paradigma ML:
  input + output → [algoritmo aprende las reglas] → modelo

El modelo captura la función f : X → Y  que mejor generaliza los datos.
```

## Mapa de la serie

| # | Artículo | Contenido |
|---|---|---|
| 1 | **Tipos de aprendizaje** | Supervisado, no supervisado, RL, semi-supervisado |
| 2 | **Regresión y clasificación** | Regresión lineal/logística, SVM, KNN |
| 3 | **Árboles y ensambles** | Decision tree, Random Forest, Gradient Boosting, XGBoost |
| 4 | **Evaluación y métricas** | Accuracy, precision, recall, F1, ROC-AUC, cross-validation |

## El flujo de trabajo estándar

```python
# Pipeline típico en scikit-learn
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split, cross_val_score

# 1. Cargar y dividir datos
X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.2, random_state=42, stratify=y
)

# 2. Definir pipeline (preprocesado + modelo)
pipe = Pipeline([
    ('scaler', StandardScaler()),
    ('clf', RandomForestClassifier(n_estimators=100, random_state=42))
])

# 3. Entrenar
pipe.fit(X_train, y_train)

# 4. Evaluar (nunca usar test set para ajustar hiperparámetros)
cv_scores = cross_val_score(pipe, X_train, y_train, cv=5, scoring='f1_macro')
print(f"CV F1: {cv_scores.mean():.3f} ± {cv_scores.std():.3f}")

# 5. Evaluación final solo una vez al final
test_score = pipe.score(X_test, y_test)
```

## Por qué importa la generalización

```
Underfitting (sesgo alto):
  El modelo no captura el patrón real.
  Error alto en train y test.
  Solución: más capacidad (modelo más complejo, más features).

Overfitting (varianza alta):
  El modelo memoriza ruido del conjunto de entrenamiento.
  Error bajo en train, alto en test.
  Solución: regularización, más datos, dropout, early stopping.

Sweet spot:
  Bias-variance tradeoff: minimizar E[error] = Bias² + Variance + Noise

  Complejidad del modelo  →  bias ↓, variance ↑
  Simplicidad del modelo  →  bias ↑, variance ↓
```
