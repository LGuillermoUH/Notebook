---
title: "Árboles y Ensambles"
description: "Decision Tree, Random Forest, Gradient Boosting y XGBoost: cómo funcionan y cuándo domina cada uno."
topic: "Fundamentos de ML"
tags: ["arboles", "random-forest", "xgboost", "gradient-boosting", "ensambles", "decision-tree"]
date: 2026-06-12
order: 3
---

## Decision Tree

Un árbol de decisión divide recursivamente el espacio de features por umbrales que maximizan la "pureza" en las hojas.

```
Criterios de división (clasificación):
  Gini impurity: G = 1 - Σₖ pₖ²
    0 = nodo puro, 0.5 = máxima impureza (binario)

  Entropía de información: H = -Σₖ pₖ log₂(pₖ)
    Information gain = H(padre) - Σᵢ (nᵢ/n) H(hijoᵢ)

Para regresión: minimizar la varianza de y en cada hoja.

Ventajas: interpretable, sin necesidad de escalar, maneja categorías
Problemas: overfit masivo sin poda → solución: ensambles
```

```python
from sklearn.tree import DecisionTreeClassifier, export_text, plot_tree
import matplotlib.pyplot as plt

tree = DecisionTreeClassifier(
    max_depth=5,           # profundidad máxima (poda implícita)
    min_samples_leaf=10,   # mínimo de muestras por hoja
    criterion='gini'
)
tree.fit(X_train, y_train)

# Visualizar el árbol (hasta depth=3 para legibilidad)
fig, ax = plt.subplots(figsize=(20, 10))
plot_tree(tree, max_depth=3, feature_names=feature_names,
          class_names=class_names, filled=True, ax=ax)

# Reglas legibles
print(export_text(tree, feature_names=feature_names, max_depth=3))
```

## Random Forest — Bagging

Promedia muchos árboles poco correlacionados. La magia es la combinación de dos fuentes de aleatoridad:

```
Algoritmo:
  Para t = 1 a T:
    1. Muestrear n filas CON reemplazo del train set (bootstrap sample)
    2. Entrenar un árbol profundo, pero en cada split:
       seleccionar aleatoriamente m features (m ≈ √p para clasificación)
    3. El árbol crece hasta pureza o min_samples_leaf

Predicción:
  Clasificación: voto mayoritario entre los T árboles
  Regresión:     promedio de las predicciones

Por qué funciona:
  Cada árbol tiene alta varianza pero bajo sesgo.
  Al promediar árboles poco correlacionados, la varianza baja √T veces.
  El sesgo se mantiene (en regresión: E[promedio] = E[un árbol])
```

```python
from sklearn.ensemble import RandomForestClassifier
import pandas as pd

rf = RandomForestClassifier(
    n_estimators=300,       # más árboles → más estable (pero más lento)
    max_depth=None,         # crecer hasta pureza
    max_features='sqrt',    # √p features por split
    min_samples_leaf=2,
    n_jobs=-1,              # usar todos los cores
    random_state=42
)
rf.fit(X_train, y_train)

# Feature importance (media de impureza reducida por cada feature)
importances = pd.Series(rf.feature_importances_, index=feature_names)
importances.sort_values(ascending=False).head(10).plot(kind='bar')
```

## Gradient Boosting

Donde Random Forest usa paralelismo (árboles independientes), Gradient Boosting usa secuencias: cada árbol corrige los errores del anterior.

```
Algoritmo (Friedman 2001):
  Inicializar: F₀(x) = argmin_γ Σᵢ L(yᵢ, γ)   (constante óptima)
  
  Para m = 1 a M:
    1. Calcular residuos "pseudo":
       rᵢₘ = -∂L(yᵢ, F(xᵢ))/∂F(xᵢ)    (negativo del gradiente)
    
    2. Entrenar un árbol pequeño hₘ sobre los residuos rᵢₘ
    
    3. Actualizar:
       Fₘ(x) = Fₘ₋₁(x) + η · hₘ(x)
       η = learning rate (0.01 – 0.3)

Para MSE: los pseudo-residuos son simplemente yᵢ - F(xᵢ)  (residuos reales)
Para log-loss: pseudo-residuos son pᵢ - yᵢ  (diferencia entre prob. y etiqueta)
```

## XGBoost — Gradient Boosting escalable

XGBoost (eXtreme Gradient Boosting) añade regularización y optimizaciones de hardware:

```
Diferencias clave sobre GBM clásico:
  L2 regularización sobre los pesos de las hojas: λ Σⱼ wⱼ²
  L1 regularización: α Σⱼ |wⱼ|
  Poda de árboles: crece el árbol completo y poda si la ganancia < γ
  Manejo nativo de valores faltantes (aprende la dirección óptima)
  Histograma de features: agrupa valores en bins para acelerar splits
  Soporte nativo para GPU

Score por nodo (ganancia del split):
  Gain = ½ [GL²/(HL+λ) + GR²/(HR+λ) - (GL+GR)²/(HL+HR+λ)] - γ
```

```python
import xgboost as xgb
from sklearn.model_selection import cross_val_score

model = xgb.XGBClassifier(
    n_estimators=500,
    max_depth=6,
    learning_rate=0.05,
    subsample=0.8,           # fracción de filas por árbol (como bagging)
    colsample_bytree=0.8,    # fracción de features por árbol
    reg_alpha=0.1,           # L1
    reg_lambda=1.0,          # L2
    use_label_encoder=False,
    eval_metric='logloss',
    early_stopping_rounds=50,
    device='cuda'            # GPU si disponible
)

# Early stopping en validation set
model.fit(
    X_train, y_train,
    eval_set=[(X_val, y_val)],
    verbose=100
)

scores = cross_val_score(model, X, y, cv=5, scoring='roc_auc')
print(f"AUC: {scores.mean():.4f} ± {scores.std():.4f}")
```

## LightGBM y CatBoost

```
LightGBM (Microsoft):
  Leaf-wise tree growth vs level-wise de XGBoost
  → más rápido, misma precisión, riesgo de overfit con pocos datos
  
  pip install lightgbm
  import lightgbm as lgb
  model = lgb.LGBMClassifier(num_leaves=31, learning_rate=0.05)

CatBoost (Yandex):
  Manejo especial de variables categóricas (sin necesidad de encoding)
  Ordered boosting: evita target leakage durante el entrenamiento
  
  pip install catboost
  from catboost import CatBoostClassifier
  model = CatBoostClassifier(cat_features=['ciudad', 'categoría'])
```

## Cuándo usar cada ensamble

| Situación | Recomendación |
|---|---|
| Baseline rápido, datos tabulares | Random Forest |
| Máxima precisión en Kaggle/tabular | XGBoost o LightGBM |
| Muchas variables categóricas | CatBoost |
| Necesitas interpretabilidad | Decision Tree o Random Forest (con SHAP) |
| Dataset pequeño (<1k filas) | Random Forest (bagging reduce sobreajuste) |
| Dataset grande (>1M filas) | LightGBM (más rápido) |
| Datos de imagen/texto/audio | Red neuronal profunda |

## SHAP — interpretar modelos de caja negra

```python
import shap

explainer = shap.TreeExplainer(model)
shap_values = explainer.shap_values(X_test)

# Gráfico de importancia global (beeswarm)
shap.summary_plot(shap_values, X_test, feature_names=feature_names)

# Explicar una predicción individual
shap.waterfall_plot(explainer(X_test)[0])
```
