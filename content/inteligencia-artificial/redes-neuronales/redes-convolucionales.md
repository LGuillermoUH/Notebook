---
title: "Redes Convolucionales (CNN)"
description: "Convolución, pooling, arquitecturas clásicas (LeNet, VGG, ResNet) y detección de objetos."
topic: "Redes Neuronales"
tags: ["cnn", "convolucion", "resnet", "pooling", "imagenes", "pytorch", "vision"]
date: 2026-06-12
order: 2
---

## Por qué no usar un MLP para imágenes

```
Imagen 224×224×3 = 150 528 dimensiones de entrada.
Un MLP con primera capa de 1024 neuronas → 154 millions de pesos solo en esa capa.

Problemas:
  1. Demasiados parámetros → overfit, lento
  2. No aprovecha la localidad espacial (un pixel solo se relaciona con sus vecinos)
  3. No hay invarianza a la traslación (un gato en la esquina ≠ gato en el centro para el MLP)

Solución: convolución — compartir pesos espacialmente.
```

## La operación de convolución

```
Kernel (filtro): matriz pequeña K de tamaño k×k (e.g., 3×3, 5×5)
Aplicarla en cada posición de la imagen → mapa de características (feature map).

Para cada posición (i,j):
  output[i,j] = Σₘ Σₙ K[m,n] · input[i+m, j+n]  + bias

El kernel detecta un patrón específico (borde horizontal, vertical, esquina...)
Al apilar muchos kernels: la red aprende qué patrones son útiles.

Parámetros de la capa Conv2D:
  in_channels:  canales de entrada (3 para RGB, más en capas profundas)
  out_channels: número de kernels (= número de feature maps de salida)
  kernel_size:  tamaño del filtro (3×3 es el más común)
  stride:       salto del filtro (1 = deslizar 1 pixel a la vez)
  padding:      relleno con ceros para mantener el tamaño espacial
                same padding: padding = (kernel_size-1)/2

Tamaño de salida:
  H_out = (H_in + 2·padding - kernel_size) / stride + 1
```

```python
import torch.nn as nn

# Bloque convolucional estándar
class ConvBlock(nn.Module):
    def __init__(self, in_ch, out_ch, kernel=3, stride=1):
        super().__init__()
        self.block = nn.Sequential(
            nn.Conv2d(in_ch, out_ch, kernel, stride=stride, padding=kernel//2, bias=False),
            nn.BatchNorm2d(out_ch),
            nn.ReLU(inplace=True)
        )
    def forward(self, x):
        return self.block(x)
```

## Pooling

Reduce las dimensiones espaciales preservando la información importante.

```
Max Pooling 2×2, stride 2:
  Toma el máximo en cada ventana 2×2 → reduce H y W a la mitad.
  Introduce invarianza a pequeñas traslaciones.

Average Pooling:
  Promedia la ventana en lugar de tomar el máximo.

Global Average Pooling (GAP):
  Promedia TODA la feature map a un escalar por canal.
  Reemplaza la capa flatten + dense al final de la red.
  Reduce drásticamente los parámetros de la cabeza de clasificación.
```

## LeNet-5 — la primera CNN exitosa

```python
class LeNet5(nn.Module):
    def __init__(self, num_classes=10):
        super().__init__()
        self.features = nn.Sequential(
            nn.Conv2d(1, 6, kernel_size=5, padding=2),  # 28×28 → 28×28
            nn.Tanh(),
            nn.AvgPool2d(2, 2),                          # → 14×14
            nn.Conv2d(6, 16, kernel_size=5),             # → 10×10
            nn.Tanh(),
            nn.AvgPool2d(2, 2),                          # → 5×5
        )
        self.classifier = nn.Sequential(
            nn.Flatten(),
            nn.Linear(16*5*5, 120), nn.Tanh(),
            nn.Linear(120, 84),     nn.Tanh(),
            nn.Linear(84, num_classes)
        )
    def forward(self, x):
        return self.classifier(self.features(x))
```

## ResNet — Redes Residuales

El avance más importante en arquitecturas CNN. Permite entrenar redes de cientos de capas.

```
Problema: redes muy profundas degeneran (no solo overfit, sino que train accuracy baja)
Causa: vanishing gradient — el gradiente se desvanece en las capas más profundas.

Solución: Residual connections (He et al., 2015)
  En lugar de aprender H(x), aprender F(x) = H(x) - x (el residuo)
  
  output = F(x, {Wᵢ}) + x
  
  Si la capa óptima es la identidad: F(x)=0 es más fácil de aprender que la identidad.
  El gradiente puede fluir directamente por la skip connection.
  
  Gradiente de la suma: ∂L/∂x = ∂L/∂output · (∂F/∂x + 1)
  Siempre hay un +1 → el gradiente nunca puede ser completamente 0.
```

```python
class ResidualBlock(nn.Module):
    def __init__(self, channels, stride=1):
        super().__init__()
        self.conv = nn.Sequential(
            nn.Conv2d(channels, channels, 3, stride=stride, padding=1, bias=False),
            nn.BatchNorm2d(channels),
            nn.ReLU(inplace=True),
            nn.Conv2d(channels, channels, 3, padding=1, bias=False),
            nn.BatchNorm2d(channels),
        )
        self.shortcut = nn.Identity()
        if stride != 1:
            self.shortcut = nn.Sequential(
                nn.Conv2d(channels, channels, 1, stride=stride, bias=False),
                nn.BatchNorm2d(channels)
            )
        self.relu = nn.ReLU(inplace=True)

    def forward(self, x):
        return self.relu(self.conv(x) + self.shortcut(x))
```

## Usar ResNet preentrenado con torchvision

```python
import torchvision.models as models
import torch.nn as nn

# Cargar ResNet50 preentrenado en ImageNet
backbone = models.resnet50(weights='IMAGENET1K_V2')

# Fine-tune: congelar todas las capas excepto la última
for param in backbone.parameters():
    param.requires_grad = False

# Reemplazar la cabeza de clasificación
num_classes = 10
backbone.fc = nn.Linear(backbone.fc.in_features, num_classes)

# Solo fc.parameters() tiene requires_grad=True → solo se actualiza la cabeza
optimizer = torch.optim.Adam(backbone.fc.parameters(), lr=1e-3)
```

## Arquitecturas modernas

```
VGG (2014): apila muchos 3×3 en lugar de filtros grandes
EfficientNet (2019): escala ancho, profundidad y resolución conjuntamente
ConvNeXt (2022): moderniza ResNet con ideas de los Transformers

Vision Transformer (ViT, 2020):
  Divide la imagen en patches 16×16
  Cada patch es un "token" → se aplica Transformer estándar
  Supera a CNNs en ImageNet con suficientes datos

Hybrid (EfficientViT, Swin Transformer):
  Combina convolución local + atención global
  Mejor tradeoff velocidad/precisión
```

## Detección de objetos

```
YOLO (You Only Look Once):
  Divide la imagen en una cuadrícula S×S
  Cada celda predice B bounding boxes + confianza + clases
  Una sola pasada forward → tiempo real (>30 FPS)

pip install ultralytics
```

```python
from ultralytics import YOLO

# Cargar modelo pre-entrenado
model = YOLO('yolov8n.pt')   # nano version (más rápida)

# Inferencia
results = model('imagen.jpg')
results[0].show()  # visualizar bounding boxes

# Fine-tune en tu dataset
model.train(data='mi_dataset.yaml', epochs=50, imgsz=640)
```

## Transformaciones y augmentation para imágenes

```python
from torchvision import transforms

train_transform = transforms.Compose([
    transforms.RandomResizedCrop(224),
    transforms.RandomHorizontalFlip(),
    transforms.ColorJitter(brightness=0.2, contrast=0.2, saturation=0.2),
    transforms.RandomRotation(15),
    transforms.ToTensor(),
    transforms.Normalize(mean=[0.485, 0.456, 0.406],   # stats de ImageNet
                         std=[0.229, 0.224, 0.225])
])

val_transform = transforms.Compose([
    transforms.Resize(256),
    transforms.CenterCrop(224),
    transforms.ToTensor(),
    transforms.Normalize(mean=[0.485, 0.456, 0.406],
                         std=[0.229, 0.224, 0.225])
])
```
