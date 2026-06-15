---
title: "Evaluación y Métricas"
description: "Accuracy, precision, recall, F1, ROC-AUC, cross-validation y cómo evitar el data leakage."
topic: "Fundamentos de ML"
tags: ["metricas", "evaluacion", "accuracy", "f1", "roc-auc", "cross-validation", "confusion-matrix"]
date: 2026-06-12
order: 4
---

## La matriz de confusión

La base de toda métrica de clasificación binaria.

```
                  Predicho Positivo   Predicho Negativo
Real Positivo          TP                  FN
Real Negativo          FP                  TN

TP = True Positive  (acierto: predijo + y era +)
TN = True Negative  (acierto: predijo - y era -)
FP = False Positive (error tipo I: predijo + pero era -)
FN = False Negative (error tipo II: predijo - pero era +)
```

```python
from sklearn.metrics import confusion_matrix, ConfusionMatrixDisplay
import matplotlib.pyplot as plt

cm = confusion_matrix(y_test, y_pred)
disp = ConfusionMatrixDisplay(cm, display_labels=class_names)
disp.plot(cmap='Blues')
plt.title('Matriz de Confusión')
plt.show()
```

## Métricas de clasificación

```
Accuracy = (TP + TN) / (TP + TN + FP + FN)
  Cuántas predicciones son correctas en total.
  ¡Engañosa en datasets desbalanceados!
  Si el 99% es clase 0, predecir siempre 0 da accuracy=99%.

Precision = TP / (TP + FP)
  De los que predije como positivos, ¿cuántos realmente lo eran?
  Alta precision → pocos falsos alarmas.
  Importante cuando un FP es costoso (diagnóstico médico innecesario, spam bloqueando email legítimo).

Recall (Sensitivity) = TP / (TP + FN)
  De los positivos reales, ¿cuántos detecté?
  Alto recall → pocos casos positivos perdidos.
  Importante cuando un FN es costoso (cáncer no detectado, fraude no detectado).

F1 = 2 · (Precision · Recall) / (Precision + Recall)
  Media armónica. Balancea precision y recall.
  Útil cuando la clase positiva es la importante y el dataset está desbalanceado.

F-beta = (1+β²) · (Precision · Recall) / (β²·Precision + Recall)
  β > 1: pesa más el recall (preferimos FN bajos)
  β < 1: pesa más la precision (preferimos FP bajos)
```

```python
from sklearn.metrics import (
    accuracy_score, precision_score, recall_score,
    f1_score, classification_report
)

print(f"Accuracy:  {accuracy_score(y_test, y_pred):.4f}")
print(f"Precision: {precision_score(y_test, y_pred, average='macro'):.4f}")
print(f"Recall:    {recall_score(y_test, y_pred, average='macro'):.4f}")
print(f"F1:        {f1_score(y_test, y_pred, average='macro'):.4f}")

# Reporte completo por clase
print(classification_report(y_test, y_pred, target_names=class_names))
```

## ROC-AUC

La curva ROC muestra el tradeoff entre TPR y FPR al variar el umbral de decisión.

```
TPR (True Positive Rate = Recall) = TP / (TP + FN)
FPR (False Positive Rate)         = FP / (FP + TN)

Curva ROC: barremos todos los umbrales t ∈ [0,1]
  Para cada t: clasificar como positivo si P(y=1|x) > t

AUC (Area Under Curve):
  AUC = 1.0 → clasificador perfecto
  AUC = 0.5 → clasificador aleatorio (diagonal)
  AUC = 0.0 → clasificador perfectamente invertido

AUC-ROC es una métrica robusta:
  ✓ Independiente del umbral
  ✓ Funciona con datasets desbalanceados
  ✓ Representa la probabilidad de que el modelo rankeé un positivo sobre un negativo

PR-AUC (Precision-Recall AUC):
  Mejor que ROC cuando la clase positiva es muy rara (<5%)
```

```python
from sklearn.metrics import roc_curve, roc_auc_score, RocCurveDisplay

y_proba = model.predict_proba(X_test)[:, 1]  # prob. de la clase positiva

auc = roc_auc_score(y_test, y_proba)
print(f"AUC-ROC: {auc:.4f}")

fpr, tpr, thresholds = roc_curve(y_test, y_proba)
RocCurveDisplay(fpr=fpr, tpr=tpr, roc_auc=auc).plot()

# Elegir umbral óptimo (maximizar F1)
from sklearn.metrics import f1_score
f1s = [f1_score(y_test, y_proba > t) for t in thresholds]
best_threshold = thresholds[f1s.index(max(f1s))]
print(f"Umbral óptimo (F1): {best_threshold:.3f}")
```

## Métricas de regresión

```
MSE  (Mean Squared Error)   = (1/n) Σ(yᵢ - ŷᵢ)²
  Penaliza mucho los errores grandes (outliers tienen gran impacto).

RMSE = √MSE
  En las mismas unidades que y. Más interpretable que MSE.

MAE  (Mean Absolute Error)  = (1/n) Σ|yᵢ - ŷᵢ|
  Más robusto a outliers. En las mismas unidades que y.

R² (Coeficiente de determinación) = 1 - MSE/Var(y)
  0 = predice la media (baseline), 1 = predicción perfecta.
  Puede ser negativo si el modelo es peor que la media.

MAPE (Mean Absolute Percentage Error) = (1/n) Σ|yᵢ - ŷᵢ|/|yᵢ|
  Porcentaje de error. Útil para comparar entre escalas distintas.
  Problema: indefinido cuando yᵢ = 0.
```

## Cross-validation

Evaluar el modelo en múltiples splits para una estimación más robusta.

```
K-Fold (k=5 o k=10):
  Dividir los datos en k partes iguales.
  Entrenar en k-1 partes, evaluar en la parte restante.
  Repetir k veces y promediar las métricas.

  Ventaja: cada muestra aparece en el test set exactamente una vez.

Stratified K-Fold:
  Mantiene la proporción de clases en cada fold.
  Obligatorio para datasets desbalanceados.

Leave-One-Out (LOO):
  k = n. Muy costoso pero sin sesgo en estimación.

Time Series Split:
  Para datos temporales: el test siempre está DESPUÉS del train.
  Evita data leakage temporal.
```

```python
from sklearn.model_selection import (
    cross_val_score, StratifiedKFold, cross_validate
)

cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)

# Una métrica
scores = cross_val_score(model, X, y, cv=cv, scoring='f1_macro', n_jobs=-1)
print(f"F1: {scores.mean():.4f} ± {scores.std():.4f}")

# Múltiples métricas
results = cross_validate(
    model, X, y, cv=cv,
    scoring=['accuracy', 'f1_macro', 'roc_auc'],
    return_train_score=True
)
for metric in ['accuracy', 'f1_macro', 'roc_auc']:
    test_scores = results[f'test_{metric}']
    print(f"{metric}: {test_scores.mean():.4f} ± {test_scores.std():.4f}")
```

## Data leakage — el error más peligroso

```
Data leakage = el modelo ve (directa o indirectamente) información del test set durante el entrenamiento.

Resultado: el modelo parece excelente en evaluación, falla en producción.

Formas comunes:
  1. Escalar usando estadísticas del conjunto completo (antes de dividir):
     ✗ scaler.fit(X)        → fit sobre train+test
     ✓ scaler.fit(X_train)  → fit solo sobre train, transform sobre test

  2. Imputar valores faltantes con la media total antes de dividir.

  3. Feature engineering que incluye información futura en datos temporales.
     (e.g., la media de ventas de los próximos 7 días como feature para predecir hoy)

  4. Muestras duplicadas en train y test (con ligeras variaciones).

  5. Selección de features fuera del CV loop:
     ✗ Seleccionar features en todo X, luego CV → las features ya "saben" del test
     ✓ Selección de features dentro del pipeline → se aplica en cada fold

Regla de oro: todo preprocesado que aprende del train (escalers, imputadores,
encoders, selección de features) debe estar dentro del Pipeline o ColumnTransformer
y entrenarse solo con fit(X_train).
```

## Datasets desbalanceados

```
Técnicas cuando la clase minoritaria es rara:

  Métricas correctas:
    Usar F1, PR-AUC, Matthews Correlation Coefficient (MCC)
    Evitar accuracy como métrica principal

  Re-muestreo:
    Oversampling:  SMOTE — generar muestras sintéticas de la clase minoritaria
    Undersampling: RandomUnderSampler — eliminar muestras de la clase mayoritaria
    pip install imbalanced-learn

  Pesos de clase:
    Penalizar más los errores en la clase minoritaria
    class_weight='balanced' en LogisticRegression, SVC, RFC...

  Umbral ajustable:
    Bajar el umbral de 0.5 a 0.3 → más recall, menos precision
```

```python
from imblearn.over_sampling import SMOTE
from imblearn.pipeline import Pipeline as ImbPipeline

# Pipeline compatible con imbalanced-learn
pipe = ImbPipeline([
    ('smote', SMOTE(random_state=42)),
    ('scaler', StandardScaler()),
    ('clf', LogisticRegression(class_weight='balanced'))
])
```
