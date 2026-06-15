---
title: "Tipos de Aprendizaje"
description: "Supervisado, no supervisado, semi-supervisado y por refuerzo: cuándo usar cada paradigma."
topic: "Fundamentos de ML"
tags: ["supervisado", "no-supervisado", "reinforcement-learning", "semi-supervisado", "clustering"]
date: 2026-06-12
order: 1
---

## Aprendizaje supervisado

Se aprende una función `f : X → Y` a partir de pares etiquetados `(xᵢ, yᵢ)`.

```
Datos: {(x₁,y₁), (x₂,y₂), ..., (xₙ,yₙ)}

Tipos de salida:
  Continua → Regresión
    y ∈ ℝ  (precio de una casa, temperatura mañana)
  
  Categórica → Clasificación
    y ∈ {0,1}       binaria (spam/no spam)
    y ∈ {1,...,k}   multiclase (dígito 0-9)
    y ∈ {0,1}ᵏ      multilabel (etiquetas de una imagen)

Algoritmos comunes:
  Regresión lineal / Ridge / Lasso
  Regresión logística
  SVM (Support Vector Machine)
  k-NN (k-Nearest Neighbors)
  Decision Tree / Random Forest / XGBoost
  Redes neuronales profundas
```

### Cuándo usarlo

Cuando tienes datos etiquetados en cantidad suficiente para la tarea objetivo. Es el paradigma más directo y el que mejor funciona cuando tienes etiquetas de calidad.

## Aprendizaje no supervisado

No hay etiquetas. El objetivo es descubrir estructura latente en los datos.

```
Datos: {x₁, x₂, ..., xₙ}  (sin yᵢ)

Tareas principales:

  Clustering — agrupar puntos similares:
    K-Means: asignar cada punto al centroide más cercano
    DBSCAN: densidad — encuentra clusters de forma arbitraria
    Gaussian Mixture Models: clusters probabilísticos
    Hierarchical clustering: dendrograma de fusiones

  Reducción de dimensionalidad — comprimir preservando estructura:
    PCA: proyección lineal que maximiza varianza
    t-SNE: preserva estructura local (visualización 2D/3D)
    UMAP: más rápido que t-SNE, preserva mejor estructura global
    Autoencoder: compresión no-lineal con red neuronal

  Modelado generativo — aprender la distribución P(X):
    VAE (Variational Autoencoder)
    GAN (Generative Adversarial Network)
    Diffusion models (Stable Diffusion, DALL-E)
```

```python
from sklearn.cluster import KMeans
from sklearn.decomposition import PCA
import matplotlib.pyplot as plt

# Reducir a 2D para visualizar
pca = PCA(n_components=2)
X_2d = pca.fit_transform(X)
print(f"Varianza explicada: {pca.explained_variance_ratio_.sum():.2%}")

# Clustering
km = KMeans(n_clusters=4, random_state=42, n_init='auto')
labels = km.fit_predict(X_2d)

plt.scatter(X_2d[:, 0], X_2d[:, 1], c=labels, cmap='tab10', alpha=0.6)
plt.title('K-Means sobre PCA')
plt.show()
```

## Aprendizaje semi-supervisado

Pocos datos etiquetados + muchos datos no etiquetados. El modelo usa la estructura no supervisada para mejorar la clasificación supervisada.

```
Escenario típico:
  1000 imágenes etiquetadas + 100 000 imágenes sin etiquetar

Técnicas:
  Self-training: el modelo etiqueta sus predicciones de alta confianza y re-entrena
  Co-training: dos modelos se enseñan mutuamente desde vistas diferentes
  Label propagation: propagar etiquetas por similaridad en un grafo
  Pseudo-labeling (usado en LLMs): 
    preentrenar en datos sin etiquetar → fine-tune con pocos ejemplos etiquetados
```

## Aprendizaje auto-supervisado (self-supervised)

Caso especial de no supervisado: las etiquetas se crean artificialmente desde los datos mismos.

```
Técnicas de preentrenamiento modernas:

  Masked Language Modeling (BERT):
    Input:  "El [MASK] es redondo"
    Target: "El mundo es redondo"
    El modelo aprende representaciones del lenguaje sin etiquetar nada

  Contrastive Learning (SimCLR, CLIP):
    Dada una imagen, dos augmentaciones distintas deben tener embeddings similares
    Imágenes distintas deben tener embeddings alejados

  Next-token prediction (GPT):
    Input: "La capital de Francia"
    Target: "es París"
    Predecir el siguiente token — aprende todo el conocimiento implícito del corpus
```

## Aprendizaje por refuerzo

Un agente aprende a actuar en un entorno tomando acciones y recibiendo recompensas.

```
Componentes del MDP (Markov Decision Process):
  S — espacio de estados
  A — espacio de acciones
  P(s'|s,a) — función de transición (dinámica del entorno)
  R(s,a,s') — función de recompensa
  γ ∈ [0,1] — factor de descuento

Objetivo: aprender política π(a|s) que maximice la recompensa acumulada descontada:
  G_t = r_t + γ·r_{t+1} + γ²·r_{t+2} + ...

Aplicaciones:
  Juegos: AlphaGo, OpenAI Five (Dota), AlphaStar (StarCraft II)
  Robótica: aprender a caminar, manipular objetos
  RLHF: fine-tune LLMs para seguir instrucciones humanas (ChatGPT, Claude)
  Trading algorítmico, sistemas de recomendación
```

## Tabla de selección de paradigma

| Situación | Paradigma recomendado |
|---|---|
| Tengo etiquetas suficientes | Supervisado |
| Tengo muy pocas etiquetas | Semi-supervisado o transfer learning |
| No tengo etiquetas, quiero estructura | No supervisado (clustering / dim. reduction) |
| Quiero generar datos realistas | Generativo (GAN, Diffusion, VAE) |
| Quiero que un agente tome decisiones | Refuerzo (RL) |
| Quiero preentrenar para luego fine-tunear | Auto-supervisado |
