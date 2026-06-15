---
title: "Azure OpenAI Service"
description: "Deployments de GPT-4o, embeddings, DALL-E y Whisper con seguridad empresarial. RAG con AI Search."
topic: "IA y ML en Azure"
tags: ["azure-openai", "gpt-4o", "embeddings", "dall-e", "whisper", "rag", "ai-search", "azure"]
date: 2026-06-12
order: 1
---

## Qué es Azure OpenAI Service

Acceso a los modelos de OpenAI (GPT-4o, DALL-E 3, Whisper, text-embedding-ada-002, etc.) pero alojados dentro de la infraestructura de Microsoft Azure.

```
Diferencias clave con la API de OpenAI directa:
  ✓ Datos no salen de tu tenant/región de Azure
  ✓ Compliance: HIPAA, SOC 2 Type II, ISO 27001, FedRAMP
  ✓ Integración con VNet privada (Private Endpoint)
  ✓ Content filtering configurable por organización
  ✓ Facturación en la misma suscripción Azure
  ✓ SLA empresarial y soporte de Microsoft
  ✗ Requiere solicitar acceso (no inmediato)
  ✗ Cuotas de tokens por minuto más limitadas que OpenAI directo

Modelos disponibles (2025):
  Chat:       GPT-4o, GPT-4o mini, GPT-4 Turbo, o1, o1-mini
  Embedding:  text-embedding-3-large, text-embedding-3-small, text-embedding-ada-002
  Imagen:     DALL-E 3
  Audio:      Whisper (transcripción y traducción)
  Visión:     GPT-4o con imágenes
```

## Crear y configurar el recurso

```bash
# Crear el recurso de Azure OpenAI
az cognitiveservices account create \
  --name aoai-demo \
  --resource-group rg-demo \
  --kind OpenAI \
  --sku S0 \
  --location eastus \
  --custom-domain aoai-demo    # subdominio personalizado

# Crear deployment de un modelo (deployar = provisionar capacidad)
az cognitiveservices account deployment create \
  --name aoai-demo \
  --resource-group rg-demo \
  --deployment-name gpt-4o \
  --model-name gpt-4o \
  --model-version "2024-11-20" \
  --model-format OpenAI \
  --sku-capacity 30 \           # 30K tokens por minuto (TPM)
  --sku-name Standard

az cognitiveservices account deployment create \
  --name aoai-demo \
  --resource-group rg-demo \
  --deployment-name text-embedding-3-large \
  --model-name text-embedding-3-large \
  --model-version "1" \
  --model-format OpenAI \
  --sku-capacity 120 \
  --sku-name Standard

# Ver deployments disponibles
az cognitiveservices account deployment list \
  --name aoai-demo \
  --resource-group rg-demo \
  --output table
```

## Autenticación y cliente Python

```python
import os
from openai import AzureOpenAI
from azure.identity import DefaultAzureCredential, get_bearer_token_provider

AZURE_ENDPOINT = "https://aoai-demo.openai.azure.com/"

# Opción 1: API Key (simples, pero rotar regularmente)
client = AzureOpenAI(
    api_key=os.environ["AZURE_OPENAI_API_KEY"],
    api_version="2024-12-01-preview",
    azure_endpoint=AZURE_ENDPOINT
)

# Opción 2: Managed Identity / Entra ID (recomendado en producción)
token_provider = get_bearer_token_provider(
    DefaultAzureCredential(),
    "https://cognitiveservices.azure.com/.default"
)
client = AzureOpenAI(
    azure_ad_token_provider=token_provider,
    api_version="2024-12-01-preview",
    azure_endpoint=AZURE_ENDPOINT
)
```

## Chat Completions

```python
# Chat básico
response = client.chat.completions.create(
    model="gpt-4o",                  # nombre del deployment, no del modelo
    messages=[
        {"role": "system", "content": "Eres un asistente técnico de Azure. Responde en español, con precisión y brevedad."},
        {"role": "user",   "content": "¿Cuál es la diferencia entre LRS y ZRS en Azure Storage?"}
    ],
    max_tokens=1024,
    temperature=0.2,         # 0=determinista, 2=muy creativo
    top_p=0.95,
    frequency_penalty=0.0,
    presence_penalty=0.0
)
print(response.choices[0].message.content)
print(f"Tokens usados: {response.usage.total_tokens}")

# Streaming
stream = client.chat.completions.create(
    model="gpt-4o",
    messages=[{"role": "user", "content": "Explica Kubernetes en 3 párrafos"}],
    stream=True
)
for chunk in stream:
    delta = chunk.choices[0].delta
    if delta.content:
        print(delta.content, end="", flush=True)

# Structured Output — respuesta en JSON garantizado
from pydantic import BaseModel

class AzureServiceInfo(BaseModel):
    name: str
    category: str
    sla: str
    price_model: str
    use_cases: list[str]

response = client.beta.chat.completions.parse(
    model="gpt-4o",
    messages=[{"role": "user", "content": "Describe Azure Blob Storage en formato estructurado"}],
    response_format=AzureServiceInfo
)
info = response.choices[0].message.parsed
print(f"{info.name} — SLA: {info.sla}")

# Vision — analizar imágenes
import base64
from pathlib import Path

image_data = base64.b64encode(Path("architecture.png").read_bytes()).decode()
response = client.chat.completions.create(
    model="gpt-4o",
    messages=[{
        "role": "user",
        "content": [
            {"type": "text",      "text": "Analiza este diagrama de arquitectura Azure y describe los componentes"},
            {"type": "image_url", "image_url": {"url": f"data:image/png;base64,{image_data}"}}
        ]
    }]
)
```

## Embeddings

```python
import numpy as np

def get_embedding(text: str, model: str = "text-embedding-3-large") -> list[float]:
    response = client.embeddings.create(input=text, model=model)
    return response.data[0].embedding

def cosine_similarity(a: list[float], b: list[float]) -> float:
    a, b = np.array(a), np.array(b)
    return float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b)))

# Embeddings por lote (más eficiente)
texts = ["Azure Blob Storage", "Amazon S3", "Google Cloud Storage", "PostgreSQL"]
response = client.embeddings.create(input=texts, model="text-embedding-3-large")
embeddings = [item.embedding for item in response.data]

for i, text_i in enumerate(texts):
    for j, text_j in enumerate(texts):
        if i < j:
            sim = cosine_similarity(embeddings[i], embeddings[j])
            print(f"{text_i} ↔ {text_j}: {sim:.4f}")

# Dimensiones reducidas (más barato en almacenamiento)
response = client.embeddings.create(
    input="texto de ejemplo",
    model="text-embedding-3-large",
    dimensions=256   # reducir de 3072 a 256 dims con poca pérdida de calidad
)
```

## Generación de imágenes con DALL-E 3

```python
from pathlib import Path
import requests

# Generar imagen
response = client.images.generate(
    model="dall-e-3",
    prompt="Un diagrama de arquitectura Azure mostrando App Service, SQL Database y Key Vault conectados por VNet, estilo técnico minimalista con colores azul y blanco",
    n=1,
    size="1792x1024",          # 1024x1024 | 1024x1792 | 1792x1024
    quality="hd",              # standard | hd
    style="natural"            # vivid | natural
)

image_url = response.data[0].url
revised_prompt = response.data[0].revised_prompt
print(f"Prompt revisado: {revised_prompt}")

# Descargar y guardar
image_data = requests.get(image_url).content
Path("arquitectura.png").write_bytes(image_data)
```

## Transcripción de audio con Whisper

```python
# Transcribir audio
with open("meeting.mp3", "rb") as audio_file:
    transcript = client.audio.transcriptions.create(
        model="whisper",
        file=audio_file,
        language="es",              # opcional: detecta automáticamente
        response_format="verbose_json",  # incluye timestamps
        timestamp_granularities=["word"]
    )
print(transcript.text)
for word in transcript.words:
    print(f"[{word.start:.2f}s] {word.word}")

# Traducir al inglés
with open("reunion-es.mp3", "rb") as audio_file:
    translation = client.audio.translations.create(
        model="whisper",
        file=audio_file
    )
print(translation.text)
```

## RAG con Azure AI Search

Azure AI Search (antes Cognitive Search) proporciona indexación, búsqueda vectorial y full-text sobre tus documentos.

```bash
# Crear servicio AI Search
az search service create \
  --name search-demo-unique \
  --resource-group rg-demo \
  --sku standard \
  --partition-count 1 \
  --replica-count 1

# SKUs: free (50MB), basic, standard (S1/S2/S3), storage-optimized (L1/L2)
```

```python
from azure.search.documents import SearchClient
from azure.search.documents.indexes import SearchIndexClient
from azure.search.documents.indexes.models import (
    SearchIndex, SearchField, SearchFieldDataType,
    SimpleField, SearchableField, VectorSearch,
    HnswAlgorithmConfiguration, VectorSearchProfile,
    SemanticConfiguration, SemanticSearch, SemanticPrioritizedFields, SemanticField
)
from azure.core.credentials import AzureKeyCredential

SEARCH_ENDPOINT = "https://search-demo-unique.search.windows.net"
SEARCH_KEY      = os.environ["AZURE_SEARCH_KEY"]

index_client = SearchIndexClient(
    endpoint=SEARCH_ENDPOINT,
    credential=AzureKeyCredential(SEARCH_KEY)
)

# Crear índice vectorial + full-text
fields = [
    SimpleField(name="id", type=SearchFieldDataType.String, key=True),
    SearchableField(name="content", type=SearchFieldDataType.String),
    SearchableField(name="title", type=SearchFieldDataType.String),
    SimpleField(name="source", type=SearchFieldDataType.String, filterable=True),
    SearchField(
        name="embedding",
        type=SearchFieldDataType.Collection(SearchFieldDataType.Single),
        searchable=True,
        vector_search_dimensions=3072,    # text-embedding-3-large
        vector_search_profile_name="hnsw-profile"
    )
]

vector_search = VectorSearch(
    algorithms=[HnswAlgorithmConfiguration(name="hnsw-config")],
    profiles=[VectorSearchProfile(name="hnsw-profile", algorithm_configuration_name="hnsw-config")]
)

semantic_config = SemanticConfiguration(
    name="semantic-config",
    prioritized_fields=SemanticPrioritizedFields(
        content_fields=[SemanticField(field_name="content")]
    )
)

index = SearchIndex(
    name="knowledge-base",
    fields=fields,
    vector_search=vector_search,
    semantic_search=SemanticSearch(configurations=[semantic_config])
)
index_client.create_or_update_index(index)

# Indexar documentos con embeddings
search_client = SearchClient(SEARCH_ENDPOINT, "knowledge-base", AzureKeyCredential(SEARCH_KEY))

documents = [
    {
        "id": "doc-001",
        "title": "Azure Blob Storage overview",
        "content": "Azure Blob Storage is Microsoft's object storage solution...",
        "source": "documentation",
        "embedding": get_embedding("Azure Blob Storage is Microsoft's object storage solution...")
    }
]
search_client.upload_documents(documents)

# Búsqueda híbrida: vectorial + full-text (el mejor resultado)
from azure.search.documents.models import VectorizedQuery

query = "cómo almacenar archivos en Azure"
query_embedding = get_embedding(query)

results = search_client.search(
    search_text=query,                        # full-text
    vector_queries=[VectorizedQuery(
        vector=query_embedding,
        k_nearest_neighbors=5,
        fields="embedding"
    )],
    query_type="semantic",
    semantic_configuration_name="semantic-config",
    select=["id", "title", "content", "source"],
    top=5
)

for result in results:
    print(f"[{result['@search.score']:.4f}] {result['title']}")
    print(f"  {result['content'][:150]}...")
```

### RAG pipeline completo

```python
def rag_answer(question: str, k: int = 3) -> str:
    # 1. Buscar documentos relevantes
    q_emb = get_embedding(question)
    results = search_client.search(
        search_text=question,
        vector_queries=[VectorizedQuery(vector=q_emb, k_nearest_neighbors=k, fields="embedding")],
        query_type="semantic",
        semantic_configuration_name="semantic-config",
        select=["title", "content"],
        top=k
    )
    context = "\n\n".join([
        f"[{r['title']}]\n{r['content']}"
        for r in results
    ])

    # 2. Generar respuesta con GPT-4o
    response = client.chat.completions.create(
        model="gpt-4o",
        messages=[
            {"role": "system", "content":
                "Responde basándote SOLO en el contexto proporcionado. "
                "Si no está en el contexto, di que no tienes esa información. Responde en español."},
            {"role": "user", "content": f"Contexto:\n{context}\n\nPregunta: {question}"}
        ],
        max_tokens=1024,
        temperature=0.1
    )
    return response.choices[0].message.content

print(rag_answer("¿Cuál es el tier de almacenamiento más barato en Azure?"))
```
