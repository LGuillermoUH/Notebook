---
title: "Clasificador con scikit-learn"
description: "Pipeline completo: carga de datos, preprocesado, entrenamiento, evaluación y exportación de un clasificador."
topic: "Construcción de Sistemas de IA"
tags: ["sklearn", "clasificador", "pipeline", "practica", "iris", "titanic", "mlflow"]
date: 2026-06-12
order: 1
---

## El proyecto: clasificador de texto de noticias

Vamos a construir un clasificador que asigna noticias a 20 categorías (20 Newsgroups). Dataset incluido en scikit-learn, sin necesidad de descargar nada.

## 1. Cargar y explorar los datos

```python
from sklearn.datasets import fetch_20newsgroups
import pandas as pd
import numpy as np
import matplotlib.pyplot as plt

# Cargar solo 4 categorías para rapidez
categories = ['comp.graphics', 'sci.med', 'talk.politics.misc', 'rec.sport.hockey']

train_data = fetch_20newsgroups(
    subset='train',
    categories=categories,
    remove=('headers', 'footers', 'quotes'),  # limpiar artefactos
    random_state=42
)
test_data = fetch_20newsgroups(
    subset='test',
    categories=categories,
    remove=('headers', 'footers', 'quotes'),
    random_state=42
)

print(f"Train: {len(train_data.data)} documentos")
print(f"Test:  {len(test_data.data)} documentos")
print(f"Clases: {train_data.target_names}")

# Ver distribución de clases
unique, counts = np.unique(train_data.target, return_counts=True)
for name, count in zip(train_data.target_names, counts):
    print(f"  {name}: {count}")
```

## 2. Preprocesado de texto

```python
from sklearn.feature_extraction.text import TfidfVectorizer

# TF-IDF: Term Frequency × Inverse Document Frequency
# TF(t,d)   = frecuencia del término t en documento d (normalizada)
# IDF(t)    = log(N / df(t))  — penaliza términos muy comunes
# TF-IDF(t,d) = TF(t,d) × IDF(t)

vectorizer = TfidfVectorizer(
    max_features=20_000,     # vocabulario máximo
    ngram_range=(1, 2),      # unigramas y bigramas
    sublinear_tf=True,       # aplicar log(1+tf) en lugar de tf
    min_df=3,                # ignorar términos en < 3 documentos
    max_df=0.9,              # ignorar términos en > 90% de documentos
    strip_accents='unicode',
    analyzer='word',
    token_pattern=r'\b[a-zA-Z][a-zA-Z]+\b'  # solo palabras de ≥2 letras
)

X_train = vectorizer.fit_transform(train_data.data)  # fit SOLO sobre train
X_test  = vectorizer.transform(test_data.data)       # transform sobre test
y_train = train_data.target
y_test  = test_data.target

print(f"Matriz train: {X_train.shape}")  # (n_docs, n_features) — dispersa
```

## 3. Entrenar varios modelos

```python
from sklearn.linear_model import LogisticRegression, SGDClassifier
from sklearn.naive_bayes import MultinomialNB
from sklearn.svm import LinearSVC
from sklearn.metrics import classification_report, f1_score
import time

models = {
    'Naive Bayes':    MultinomialNB(alpha=0.1),
    'Logistic Reg':   LogisticRegression(C=5, max_iter=1000, solver='saga', n_jobs=-1),
    'LinearSVC':      LinearSVC(C=1.0, max_iter=2000),
    'SGD (SVM)':      SGDClassifier(loss='hinge', alpha=1e-4, max_iter=100, random_state=42),
}

results = {}
for name, model in models.items():
    t0 = time.time()
    model.fit(X_train, y_train)
    t_train = time.time() - t0
    
    y_pred = model.predict(X_test)
    f1 = f1_score(y_test, y_pred, average='macro')
    results[name] = {'f1': f1, 'time': t_train}
    print(f"{name:20s}  F1={f1:.4f}  t={t_train:.2f}s")

# Mejor modelo
best_name = max(results, key=lambda k: results[k]['f1'])
print(f"\nMejor: {best_name} con F1={results[best_name]['f1']:.4f}")
```

## 4. Pipeline integrado con GridSearchCV

```python
from sklearn.pipeline import Pipeline
from sklearn.model_selection import GridSearchCV, StratifiedKFold

# Pipeline: todo dentro → no hay posibilidad de data leakage
pipe = Pipeline([
    ('tfidf', TfidfVectorizer(sublinear_tf=True, strip_accents='unicode')),
    ('clf',   LogisticRegression(solver='saga', n_jobs=-1, max_iter=500))
])

param_grid = {
    'tfidf__max_features': [10_000, 30_000],
    'tfidf__ngram_range':  [(1,1), (1,2)],
    'tfidf__min_df':       [2, 5],
    'clf__C':              [1.0, 5.0, 10.0],
}

cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
grid = GridSearchCV(
    pipe, param_grid, cv=cv,
    scoring='f1_macro', n_jobs=-1, verbose=1
)
grid.fit(train_data.data, y_train)

print(f"Mejores params: {grid.best_params_}")
print(f"CV F1: {grid.best_score_:.4f}")

# Evaluación final (solo una vez)
best_model = grid.best_estimator_
y_pred = best_model.predict(test_data.data)
print(classification_report(y_test, y_pred, target_names=categories))
```

## 5. Análisis de errores

```python
from sklearn.metrics import confusion_matrix, ConfusionMatrixDisplay

# Matriz de confusión
cm = confusion_matrix(y_test, y_pred)
disp = ConfusionMatrixDisplay(cm, display_labels=[c.split('.')[-1] for c in categories])
disp.plot(cmap='Blues', colorbar=False)
plt.title('Matriz de Confusión')
plt.tight_layout()
plt.show()

# Documentos mal clasificados
misclassified = [
    i for i, (true, pred) in enumerate(zip(y_test, y_pred)) if true != pred
]
print(f"\nErrores: {len(misclassified)} de {len(y_test)}")

# Ver un error concreto
idx = misclassified[0]
print(f"\nTexto: {test_data.data[idx][:300]}...")
print(f"Real: {categories[y_test[idx]]}")
print(f"Predicho: {categories[y_pred[idx]]}")

# Features más importantes por clase (en clasificadores lineales)
feature_names = best_model.named_steps['tfidf'].get_feature_names_out()
coefs = best_model.named_steps['clf'].coef_

for i, cat in enumerate(categories):
    top_features = feature_names[coefs[i].argsort()[-10:]]
    print(f"\n{cat}: {', '.join(top_features[::-1])}")
```

## 6. Guardar y cargar el modelo

```python
import joblib
import json

# Guardar
joblib.dump(best_model, 'news_classifier.pkl')

# Metadatos del modelo
metadata = {
    'categories': categories,
    'f1_macro_test': float(f1_score(y_test, y_pred, average='macro')),
    'best_params': grid.best_params_,
    'n_train': len(train_data.data),
    'n_test':  len(test_data.data)
}
with open('model_metadata.json', 'w') as f:
    json.dump(metadata, f, indent=2)

# Cargar y usar
loaded_model = joblib.load('news_classifier.pkl')
new_texts = [
    "The goalkeeper made an incredible save in overtime",
    "The MRI scan revealed inflammation in the left knee"
]
predictions = loaded_model.predict(new_texts)
for text, pred in zip(new_texts, predictions):
    print(f"'{text[:50]}...' → {categories[pred]}")
```

## 7. API de predicción con FastAPI

```python
# api.py
from fastapi import FastAPI
from pydantic import BaseModel
import joblib
import json

app = FastAPI(title="News Classifier API")
model = joblib.load("news_classifier.pkl")

with open("model_metadata.json") as f:
    metadata = json.load(f)

class PredictRequest(BaseModel):
    text: str

class PredictResponse(BaseModel):
    category: str
    confidence: float

@app.post("/predict", response_model=PredictResponse)
def predict(req: PredictRequest):
    proba = model.predict_proba([req.text])[0]
    pred_idx = proba.argmax()
    return PredictResponse(
        category=metadata["categories"][pred_idx],
        confidence=float(proba[pred_idx])
    )

@app.get("/health")
def health():
    return {"status": "ok", "model_f1": metadata["f1_macro_test"]}

# uvicorn api:app --reload
```
