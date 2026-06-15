---
title: "Redes Generativas (GANs y Diffusion)"
description: "Cómo las máquinas aprenden a crear: GANs, VAEs y modelos de difusión desde la matemática hasta Stable Diffusion."
topic: "Redes Neuronales"
tags: ["gan", "diffusion", "generativo", "vae", "stable-diffusion", "ddpm", "pytorch", "imagen"]
date: 2026-06-12
order: 5
---

## El problema de la generación

Los modelos discriminativos aprenden `P(y|x)` — dada una entrada, predecir una etiqueta. Los modelos generativos aprenden `P(x)` — la distribución de los datos mismos — y pueden muestrear nuevos ejemplos de esa distribución.

```
Discriminativo:  P(gato | imagen)  → "es un gato con 94% de probabilidad"
Generativo:      P(imagen)         → generar una imagen nueva que parezca real

Aplicaciones:
  Síntesis de imágenes/audio/video (DALL-E, Stable Diffusion, Sora)
  Aumento de datos para entrenamiento
  Super-resolución y restauración de imágenes
  Diseño de moléculas y proteínas (AlphaFold, RFDiffusion)
  Generación de texto, código, música
  Deepfakes (detección y generación)
```

## Autoencoder Variacional (VAE)

Kingma & Welling (2013). El punto de partida conceptual de los modelos modernos.

```
Idea: comprimir los datos a un espacio latente Z de baja dimensión,
y aprender a reconstruirlos desde ese espacio.

Autoencoder estándar (determinista):
  Encoder:  z = E_φ(x)          → vector latente
  Decoder:  x̂ = D_θ(z)         → reconstrucción

Problema: el espacio latente no tiene estructura → no puedes samplear nuevos x̂.

VAE (estocástico):
  Encoder:  (μ, σ) = E_φ(x)     → predice una distribución, no un punto
  Muestreo: z = μ + σ·ε,  ε~N(0,I)   (reparameterization trick)
  Decoder:  x̂ = D_θ(z)

El espacio latente se regulariza para parecerse a N(0,I):
  → Puedes samplear z~N(0,I) y decodificar para generar imágenes nuevas

Función de pérdida (ELBO — Evidence Lower Bound):
  L = E[log P(x|z)] - KL(q(z|x) || P(z))
    = Reconstrucción   - Regularización KL

  Reconstrucción: el decoder debe reproducir x fielmente (BCE o MSE)
  KL divergence:  forzar q(z|x)=N(μ,σ²) a estar cerca de N(0,I)
```

```python
import torch
import torch.nn as nn
import torch.nn.functional as F

class VAE(nn.Module):
    def __init__(self, input_dim=784, hidden_dim=512, latent_dim=32):
        super().__init__()
        # Encoder
        self.enc_fc1  = nn.Linear(input_dim, hidden_dim)
        self.enc_mu   = nn.Linear(hidden_dim, latent_dim)
        self.enc_logv = nn.Linear(hidden_dim, latent_dim)
        # Decoder
        self.dec_fc1  = nn.Linear(latent_dim, hidden_dim)
        self.dec_out  = nn.Linear(hidden_dim, input_dim)

    def encode(self, x):
        h = F.relu(self.enc_fc1(x))
        return self.enc_mu(h), self.enc_logv(h)

    def reparameterize(self, mu, logvar):
        std = torch.exp(0.5 * logvar)
        eps = torch.randn_like(std)
        return mu + eps * std         # reparameterization trick

    def decode(self, z):
        h = F.relu(self.dec_fc1(z))
        return torch.sigmoid(self.dec_out(h))

    def forward(self, x):
        mu, logvar = self.encode(x)
        z = self.reparameterize(mu, logvar)
        x_hat = self.decode(z)
        return x_hat, mu, logvar

def vae_loss(x, x_hat, mu, logvar, beta=1.0):
    recon = F.binary_cross_entropy(x_hat, x, reduction='sum')
    kl    = -0.5 * torch.sum(1 + logvar - mu.pow(2) - logvar.exp())
    return recon + beta * kl   # beta-VAE: beta>1 aumenta la separación en el espacio latente

# Generación desde cero
model.eval()
with torch.no_grad():
    z = torch.randn(16, 32)          # muestrear del prior N(0,I)
    generated = model.decode(z)      # decodificar → imágenes nuevas
```

## GAN — Generative Adversarial Network

Goodfellow et al. (2014). El framework más influyente antes de los modelos de difusión.

```
Dos redes en competencia:

  Generador G(z):
    Entrada: z ~ N(0,I) (ruido aleatorio)
    Salida:  imagen falsa que intenta engañar al discriminador

  Discriminador D(x):
    Entrada: imagen real o falsa
    Salida:  probabilidad de ser real (escalar en [0,1])

Juego minimax (two-player zero-sum):
  min_G max_D E_{x~p_data}[log D(x)] + E_{z~p_z}[log(1 - D(G(z)))]

  D quiere:  D(x_real)=1, D(G(z))=0
  G quiere:  D(G(z))=1  (engañar a D)

En equilibrio de Nash:
  G aprende la distribución real p_data
  D no puede distinguir real de falso: D(x) = 0.5 para todo x

En la práctica G usa: max E[log D(G(z))]  (non-saturating loss)
  Evita gradientes cero al inicio cuando G es muy malo.
```

```python
import torch
import torch.nn as nn

# DCGAN (Deep Convolutional GAN)
class Generator(nn.Module):
    def __init__(self, latent_dim=100, img_channels=3, features=64):
        super().__init__()
        self.net = nn.Sequential(
            # Input: (latent_dim, 1, 1)
            nn.ConvTranspose2d(latent_dim, features*8, 4, 1, 0, bias=False),
            nn.BatchNorm2d(features*8), nn.ReLU(True),      # 4×4
            nn.ConvTranspose2d(features*8, features*4, 4, 2, 1, bias=False),
            nn.BatchNorm2d(features*4), nn.ReLU(True),      # 8×8
            nn.ConvTranspose2d(features*4, features*2, 4, 2, 1, bias=False),
            nn.BatchNorm2d(features*2), nn.ReLU(True),      # 16×16
            nn.ConvTranspose2d(features*2, features,   4, 2, 1, bias=False),
            nn.BatchNorm2d(features),   nn.ReLU(True),      # 32×32
            nn.ConvTranspose2d(features, img_channels, 4, 2, 1, bias=False),
            nn.Tanh()                                        # 64×64, rango [-1,1]
        )

    def forward(self, z):
        return self.net(z)

class Discriminator(nn.Module):
    def __init__(self, img_channels=3, features=64):
        super().__init__()
        self.net = nn.Sequential(
            nn.Conv2d(img_channels, features,   4, 2, 1, bias=False),
            nn.LeakyReLU(0.2, True),                        # 32×32
            nn.Conv2d(features,   features*2, 4, 2, 1, bias=False),
            nn.BatchNorm2d(features*2), nn.LeakyReLU(0.2, True),  # 16×16
            nn.Conv2d(features*2, features*4, 4, 2, 1, bias=False),
            nn.BatchNorm2d(features*4), nn.LeakyReLU(0.2, True),  # 8×8
            nn.Conv2d(features*4, features*8, 4, 2, 1, bias=False),
            nn.BatchNorm2d(features*8), nn.LeakyReLU(0.2, True),  # 4×4
            nn.Conv2d(features*8, 1, 4, 1, 0, bias=False),
            nn.Sigmoid()                                     # escalar
        )

    def forward(self, x):
        return self.net(x).view(-1)

latent_dim = 100
G = Generator(latent_dim).to(device)
D = Discriminator().to(device)

# Inicialización de pesos (importante en GANs)
def weights_init(m):
    if isinstance(m, (nn.Conv2d, nn.ConvTranspose2d)):
        nn.init.normal_(m.weight, 0.0, 0.02)
    elif isinstance(m, nn.BatchNorm2d):
        nn.init.normal_(m.weight, 1.0, 0.02)
        nn.init.zeros_(m.bias)

G.apply(weights_init)
D.apply(weights_init)

opt_G = torch.optim.Adam(G.parameters(), lr=2e-4, betas=(0.5, 0.999))
opt_D = torch.optim.Adam(D.parameters(), lr=2e-4, betas=(0.5, 0.999))
criterion = nn.BCELoss()

def train_step_gan(real_imgs):
    batch_size = real_imgs.size(0)
    real_labels = torch.ones(batch_size, device=device)
    fake_labels = torch.zeros(batch_size, device=device)

    # --- Entrenar Discriminador ---
    z = torch.randn(batch_size, latent_dim, 1, 1, device=device)
    fake_imgs = G(z).detach()   # detach: no propagar gradientes al G

    loss_D = (
        criterion(D(real_imgs), real_labels) +
        criterion(D(fake_imgs), fake_labels)
    )
    opt_D.zero_grad(); loss_D.backward(); opt_D.step()

    # --- Entrenar Generador ---
    z = torch.randn(batch_size, latent_dim, 1, 1, device=device)
    fake_imgs = G(z)
    loss_G = criterion(D(fake_imgs), real_labels)  # G quiere engañar a D
    opt_G.zero_grad(); loss_G.backward(); opt_G.step()

    return loss_D.item(), loss_G.item()
```

## Problemas clásicos de las GANs

```
Mode collapse:
  G aprende a generar siempre el mismo tipo de imagen (la que engaña mejor a D).
  D nunca ve la diversidad real.
  Solución: minibatch discrimination, spectral normalization.

Training instability:
  Si D es demasiado bueno: los gradientes hacia G se vuelven 0.
  Si G es demasiado bueno: D colapsa.
  El equilibrio de Nash es difícil de alcanzar con SGD.

Vanishing gradients:
  La BCE de D puede saturar → gradientes ≈ 0 cuando D discrimina perfectamente.

Soluciones modernas:
  Wasserstein GAN (WGAN): usa la distancia de Wasserstein, gradientes más estables.
  Spectral Normalization: normaliza los pesos de D para limitar la función de Lipschitz.
  Progressive Growing (ProGAN → StyleGAN): entrenar en resoluciones crecientes.
```

## StyleGAN — síntesis de caras fotorrealistas

```
Karras et al. (NVIDIA, 2019-2021). La cúspide de las GANs para imágenes.

Innovaciones clave:

  1. Mapping Network:
     z → w  (8 capas MLP)
     Transforma el espacio latente esférico en un espacio de estilo W
     más linearmente separable.

  2. Adaptive Instance Normalization (AdaIN):
     En lugar de pasar z a la entrada del generador,
     inyectar el estilo w en cada capa de la síntesis:
       AdaIN(x, y) = y_s · (x - μ(x))/σ(x) + y_b
     y_s, y_b = transformación lineal de w
     Control separado del estilo por escala espacial.

  3. Stochastic Variation:
     Ruido independiente en cada capa → variación estocástica (cabellos, poros)
     sin afectar el estilo global.

  4. Path Length Regularization (StyleGAN2):
     Penaliza cambios drásticos en la imagen al moverse suavemente en W.
     Espacio W más suave → interpolaciones más naturales.

Aplicaciones:
  thispersondoesnotexist.com — caras sintéticas perfectas
  Transfer de estilo: "foto de X al estilo de Y"
  Edición semántica: envejecer, cambiar expresión, girar la cara
```

## Modelos de Difusión (Diffusion Models)

Ho et al. (2020) — DDPM: Denoising Diffusion Probabilistic Models. Han superado a las GANs en calidad y diversidad.

```
Idea: destruir la imagen gradualmente añadiendo ruido gaussiano (forward process),
luego entrenar una red que aprenda a revertir ese proceso (reverse process).

Forward process (fijo, sin parámetros):
  q(xₜ|xₜ₋₁) = N(xₜ; √(1-βₜ) xₜ₋₁, βₜ I)

  En t pasos, la imagen x₀ se convierte en ruido gaussiano xₜ~N(0,I).
  
  Truco: se puede ir directamente a cualquier t:
  q(xₜ|x₀) = N(xₜ; √ᾱₜ x₀, (1-ᾱₜ)I)
  donde ᾱₜ = Π_{s=1}^t (1 - βₛ)
  
  → xₜ = √ᾱₜ x₀ + √(1-ᾱₜ) ε,  ε~N(0,I)

Reverse process (aprendido):
  p_θ(xₜ₋₁|xₜ) = N(xₜ₋₁; μ_θ(xₜ,t), Σ_θ(xₜ,t))

  Una U-Net con embedding de tiempo t predice el ruido ε añadido:
  ε_θ(xₜ, t) ≈ ε   (el ruido que llevó x₀ a xₜ)

Función de pérdida simplificada:
  L = E_{t, x₀, ε} [||ε - ε_θ(xₜ, t)||²]

  Simplemente predecir el ruido gaussiano en cada paso.

Generación (sampling):
  Empezar con xₜ ~ N(0,I)
  Para t = T, T-1, ..., 1:
    xₜ₋₁ = (1/√αₜ)(xₜ - (1-αₜ)/√(1-ᾱₜ) · ε_θ(xₜ, t)) + σₜ z,  z~N(0,I)
```

```python
import torch
import torch.nn as nn
import torch.nn.functional as F

class SinusoidalPositionEmbedding(nn.Module):
    def __init__(self, dim):
        super().__init__()
        self.dim = dim

    def forward(self, t):
        half = self.dim // 2
        freqs = torch.exp(
            -math.log(10000) * torch.arange(half, device=t.device) / (half - 1)
        )
        args = t[:, None].float() * freqs[None]
        return torch.cat([args.sin(), args.cos()], dim=-1)

class ResidualBlock(nn.Module):
    def __init__(self, in_ch, out_ch, time_dim):
        super().__init__()
        self.conv1 = nn.Sequential(
            nn.GroupNorm(8, in_ch), nn.SiLU(),
            nn.Conv2d(in_ch, out_ch, 3, padding=1)
        )
        self.time_proj = nn.Sequential(nn.SiLU(), nn.Linear(time_dim, out_ch))
        self.conv2 = nn.Sequential(
            nn.GroupNorm(8, out_ch), nn.SiLU(),
            nn.Conv2d(out_ch, out_ch, 3, padding=1)
        )
        self.shortcut = nn.Conv2d(in_ch, out_ch, 1) if in_ch != out_ch else nn.Identity()

    def forward(self, x, t_emb):
        h = self.conv1(x)
        h = h + self.time_proj(t_emb)[:, :, None, None]
        h = self.conv2(h)
        return h + self.shortcut(x)

# Proceso de ruido forward
class GaussianDiffusion:
    def __init__(self, T=1000, beta_start=1e-4, beta_end=0.02):
        self.T = T
        betas = torch.linspace(beta_start, beta_end, T)
        alphas = 1.0 - betas
        alpha_bar = torch.cumprod(alphas, dim=0)

        self.register = lambda name, val: setattr(self, name, val)
        self.betas     = betas
        self.alphas    = alphas
        self.alpha_bar = alpha_bar
        self.sqrt_ab   = alpha_bar.sqrt()
        self.sqrt_1mab = (1 - alpha_bar).sqrt()

    def q_sample(self, x0, t, noise=None):
        if noise is None:
            noise = torch.randn_like(x0)
        sqrt_ab_t  = self.sqrt_ab[t][:, None, None, None]
        sqrt_1mab_t = self.sqrt_1mab[t][:, None, None, None]
        return sqrt_ab_t * x0 + sqrt_1mab_t * noise, noise

    def loss(self, model, x0):
        B = x0.shape[0]
        t = torch.randint(0, self.T, (B,), device=x0.device)
        xt, noise = self.q_sample(x0, t)
        pred_noise = model(xt, t)
        return F.mse_loss(pred_noise, noise)
```

## DDIM — Sampling acelerado

```
Problema de DDPM: necesita 1000 pasos de denoising → muy lento.

DDIM (Song et al., 2020):
  Redefinir el proceso de reverse como determinístico (sin z aleatorio).
  Permite saltar pasos → 50 o 10 pasos dan buena calidad.
  
  xₜ₋₁ = √ᾱₜ₋₁ · (xₜ - √(1-ᾱₜ)·ε_θ(xₜ,t)) / √ᾱₜ
          + √(1-ᾱₜ₋₁) · ε_θ(xₜ, t)

  50 pasos vs 1000 → ×20 más rápido, calidad similar.

Otros samplers rápidos:
  DPM-Solver++ → 20 pasos con alta fidelidad
  LCM (Latent Consistency Model) → 4-8 pasos
  SDXL-Turbo → 1-4 pasos, tiempo real
```

## Stable Diffusion — difusión en espacio latente

Rombach et al. (2022). La clave que hace los modelos de difusión escalables.

```
Problema: difusión directamente en el espacio de píxeles es muy costosa.
  Una imagen 512×512×3 tiene 786 432 dimensiones.

Solución: Latent Diffusion Models (LDM)
  1. Entrenar un autoencoder (VAE) que comprima imágenes a un espacio latente pequeño:
     Imagen 512×512×3 → latente 64×64×4  (factor de compresión ×48)
  
  2. Entrenar el modelo de difusión en el espacio latente:
     Mucho más barato — el latente tiene 16 384 dimensiones en lugar de 786 432.
  
  3. Para generar:
     a. Samplear ruido en el espacio latente z_T
     b. Denoising con el UNet condicionado en el prompt de texto
     c. Decodificar z₀ → imagen con el VAE decoder

Condicionamiento en texto (Classifier-Free Guidance):
  Durante entrenamiento: con probabilidad 10%, omitir el texto → modelo aprende también sin condición.
  
  Durante inferencia (CFG):
    ε_guided = ε_uncond + w · (ε_cond - ε_uncond)
    w = guidance scale (7.5 es el default)
    Mayor w → más fiel al prompt, menos diversidad.
```

```python
# Inferencia con Stable Diffusion usando diffusers (HuggingFace)
from diffusers import StableDiffusionPipeline, DPMSolverMultistepScheduler
import torch

pipe = StableDiffusionPipeline.from_pretrained(
    "runwayml/stable-diffusion-v1-5",
    torch_dtype=torch.float16,
    safety_checker=None
).to("cuda")

# Scheduler rápido (20 pasos en lugar de 50)
pipe.scheduler = DPMSolverMultistepScheduler.from_config(pipe.scheduler.config)

# Generar imagen
image = pipe(
    prompt="A photorealistic cat sitting on a laptop, cinematic lighting, 4k",
    negative_prompt="blurry, low quality, cartoon, painting",
    num_inference_steps=20,
    guidance_scale=7.5,
    width=512, height=512,
    generator=torch.Generator("cuda").manual_seed(42)
).images[0]

image.save("generated_cat.png")

# Img2Img: transformar una imagen existente
from diffusers import StableDiffusionImg2ImgPipeline
from PIL import Image

img2img = StableDiffusionImg2ImgPipeline.from_pretrained(
    "runwayml/stable-diffusion-v1-5", torch_dtype=torch.float16
).to("cuda")

init_image = Image.open("foto.jpg").resize((512, 512))
result = img2img(
    prompt="same scene but in anime style",
    image=init_image,
    strength=0.75,          # cuánto ruido añadir (0=igual, 1=ignorar imagen original)
    guidance_scale=7.5,
    num_inference_steps=20
).images[0]
```

## ControlNet — generación condicionada

```
Zhang & Agrawala (2023). Añadir control espacial preciso al generador.

Tipos de condicionamiento:
  Canny edges:  generar imagen que siga la estructura de bordes
  Depth map:    respetar la profundidad de la escena
  Human pose:   seguir la pose de un cuerpo humano (OpenPose)
  Scribble:     a partir de un boceto simple
  Normal map:   dirección de las normales de la superficie

Arquitectura:
  Copiar el encoder del UNet de Stable Diffusion.
  Condición (borde, profundidad...) → Zero Convolutions → añadir a las activaciones del UNet.
  Zero Conv: inicialización en cero → sin efecto al inicio, se activa gradualmente.
```

```python
from diffusers import StableDiffusionControlNetPipeline, ControlNetModel
from diffusers.utils import load_image
import cv2
import numpy as np
from PIL import Image

# Cargar ControlNet para bordes Canny
controlnet = ControlNetModel.from_pretrained(
    "lllyasviel/sd-controlnet-canny",
    torch_dtype=torch.float16
)
pipe = StableDiffusionControlNetPipeline.from_pretrained(
    "runwayml/stable-diffusion-v1-5",
    controlnet=controlnet,
    torch_dtype=torch.float16
).to("cuda")

# Extraer bordes Canny como condición
image_np = np.array(Image.open("referencia.jpg"))
canny = cv2.Canny(image_np, 100, 200)
canny_image = Image.fromarray(np.stack([canny]*3, axis=-1))

result = pipe(
    prompt="a beautiful landscape painting",
    image=canny_image,
    num_inference_steps=20,
    guidance_scale=7.5
).images[0]
```

## Comparación GANs vs Diffusion

| Aspecto | GANs | Diffusion |
|---|---|---|
| Calidad de imagen | Alta (StyleGAN3) | Muy alta (SDXL, DALL-E 3) |
| Diversidad | Baja (mode collapse) | Alta |
| Velocidad de generación | Muy rápida (una pasada) | Lenta (N pasos), mejorando |
| Estabilidad de entrenamiento | Difícil | Estable (pérdida simple) |
| Control del output | Moderado | Alto (CFG, ControlNet, LoRA) |
| Condicionamiento en texto | Difícil de integrar | Natural (cross-attention) |
| Edición de imágenes | Complicado | SDEdit, InstructPix2Pix |
| Estado del arte (2025) | Nicho (video, tiempo real) | Dominante en imágenes |

## Otros modelos generativos notables

```
Flow Matching (Lipman et al., 2022):
  Aprende un campo vectorial que transforma N(0,I) en p_data directamente.
  Más simple que la difusión, entrenamiento más estable.
  Usado en: Stable Diffusion 3, FLUX (Black Forest Labs).

Rectified Flow (Liu et al., 2022):
  Caso especial de Flow Matching con trayectorias lineales.
  Menos pasos de inferencia que difusión estándar.
  Base de FLUX.1 — el modelo abierto de mayor calidad en 2024-2025.

Autoregressive Image Generation (LlamaGen, AR-VAE):
  Tokenizar imágenes en patches discretos → predecir token a token como un LLM.
  GPT-4o y Gemini usan este enfoque para generación nativa de imágenes.

Video Diffusion:
  Sora (OpenAI, 2024): Transformer 3D de difusión en espacio latente de video.
  CogVideoX, Wan 2.1: alternativas open-source.
  Reto clave: consistencia temporal + escala computacional.
```
