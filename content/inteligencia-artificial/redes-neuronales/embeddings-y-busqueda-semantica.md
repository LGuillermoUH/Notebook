---
title: "Embeddings y Búsqueda Semántica"
description: "Representaciones vectoriales de texto e imágenes, similitud semántica, bases de datos vectoriales y construcción de un buscador semántico."
topic: "Redes Neuronales"
tags: ["embeddings", "busqueda-semantica", "word2vec", "sbert", "faiss", "vectordb", "rag", "clip"]
date: 2026-06-12
order: 6
---

## Qué es un embedding

Un embedding es una función que mapea objetos discretos (palabras, frases, imágenes, usuarios) a vectores densos de números reales en un espacio de baja dimensión, donde la **distancia geométrica refleja similaridad semántica**.

```
Mundo discreto                  Espacio vectorial ℝᵈ
─────────────────               ─────────────────────
"perro"          ──────────→    [0.21, -0.83, 0.14, ...]
"gato"           ──────────→    [0.19, -0.79, 0.11, ...]   ← cerca de "perro"
"automóvil"      ──────────→    [0.72,  0.44, -0.61, ...]  ← lejos de "perro"

Propiedades deseables:
  - Palabras con significado similar → vectores cercanos
  - Relaciones semánticas → operaciones geométricas
    "rey" - "hombre" + "mujer" ≈ "reina"  (el famoso ejemplo de Word2Vec)
  - Generalización: conceptos no vistos se representan por sus vecinos
```

## Word2Vec — el origen

Mikolov et al. (2013). El primer método que demostró embeddings de palabras útiles y escalables.

```
Hipótesis distribucional (Firth, 1957):
  "Una palabra se conoce por la compañía que frecuenta"
  Si "perro" y "gato" aparecen en contextos similares → deben tener representaciones similares.

Dos arquitecturas:

  CBOW (Continuous Bag of Words):
    Contexto → palabra central
    Input:  palabras alrededor (ventana de tamaño k)
    Target: predecir la palabra central

  Skip-gram:
    Palabra central → contexto
    Input:  palabra central
    Target: predecir las palabras alrededor

  En la práctica: Skip-gram con negative sampling (SGNS)
  → Entrenar más rápido, mejor para palabras raras

Dimensión típica: d = 100–300
Tamaño del vocabulario: 50k–1M palabras
```

```python
from gensim.models import Word2Vec
import gensim.downloader as api

# Cargar modelo preentrenado (Google News, 3M palabras, d=300)
model = api.load('word2vec-google-news-300')

# Similitud entre palabras
print(model.similarity('king', 'queen'))    # ~0.65
print(model.similarity('king', 'banana'))   # ~0.08

# Vecinos más cercanos
model.most_similar('programacion', topn=5)

# Analogía semántica: rey - hombre + mujer ≈ ?
result = model.most_similar(
    positive=['king', 'woman'],
    negative=['man'],
    topn=1
)
print(result)  # [('queen', 0.71)]

# Cargar embeddings preentrenados en PyTorch
import torch.nn as nn
import numpy as np

weights = torch.FloatTensor(model.vectors)
embedding = nn.Embedding.from_pretrained(weights, freeze=False)
```

## GloVe y FastText

```
GloVe (Pennington et al., 2014 — Stanford):
  Word2Vec aprende de ventanas de contexto locales.
  GloVe usa co-occurrence global de toda la matriz del corpus.
  
  Objetivo: wᵢᵀwⱼ + bᵢ + bⱼ = log Xᵢⱼ
  Xᵢⱼ = número de veces que j aparece en el contexto de i.
  
  Ventaja: combina estadísticas globales y locales.

FastText (Bojanowski et al., 2017 — Meta):
  Extiende Word2Vec usando subpalabras (n-gramas de caracteres).
  
  Embedding de "playing" = avg([<pl, pla, lay, ..., ing, ng>])
  
  Ventaja clave: maneja palabras fuera del vocabulario (OOV)
  "programando" → construir desde subpalabras conocidas
  Mejor para idiomas morfológicamente ricos (español, alemán, turco)
```

## Sentence Embeddings — SBERT

Word2Vec produce un vector por palabra. Para comparar oraciones completas necesitamos embeddings de sentencias.

```
Problema de BERT para similitud semántica:
  BERT requiere pasar dos textos juntos: BERT(texto_A + [SEP] + texto_B)
  Para buscar en 1M documentos → 1M inferencias de BERT → minutos u horas.

SBERT (Reimers & Gurevych, 2019):
  Fine-tune BERT con una arquitectura siamesa para producir embeddings de sentencias.
  
  Input A  → BERT → mean pooling → embedding A
  Input B  → BERT → mean pooling → embedding B
  
  Similitud = cosine(embedding_A, embedding_B)
  
  → Una vez calculados los embeddings, comparar es un dot-product: microsegundos.
  → 1M documentos: calcular embeddings una vez, buscar en milisegundos.
```

```python
from sentence_transformers import SentenceTransformer, util
import torch

# Modelo multilingüe (funciona en español)
model = SentenceTransformer('sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2')

sentences = [
    "El aprendizaje automático es una rama de la inteligencia artificial.",
    "Machine learning es un subcampo de la IA.",
    "Me gusta comer pizza los viernes.",
    "La red neuronal aprende patrones de los datos.",
]

embeddings = model.encode(sentences, normalize_embeddings=True)
print(f"Shape: {embeddings.shape}")   # (4, 384)

# Similitud coseno entre todas las combinaciones
cos_sim = util.cos_sim(embeddings, embeddings)
print(cos_sim)

# Encontrar el par más similar
pairs = util.paraphrase_mining(model, sentences, top_k=3)
for score, i, j in pairs:
    print(f"Score: {score:.4f}  |  {sentences[i]}  ↔  {sentences[j]}")
```

## Modelos de embedding modernos

```
Familia E5 (Microsoft, 2024):
  text-embedding-3-small / text-embedding-3-large (OpenAI)
  e5-large-v2, e5-mistral-7b-instruct
  Entrenados con pares (query, passage) de alta calidad.
  Soportan instrucciones: "Represent this sentence for searching relevant passages: ..."

BGE (BAAI, 2024):
  BAAI/bge-m3 — multilingüe, multi-granularidad (palabras, frases, documentos)
  Sparse + dense + multi-vector en un solo modelo.

Nomic Embed:
  nomic-ai/nomic-embed-text-v1.5 — open source, 768 dims
  Contexto largo (8192 tokens)

CLIP (Contrastive Language-Image Pretraining, OpenAI):
  Embeddings conjuntos de texto e imagen en el MISMO espacio vectorial.
  Imagen de un gato ↔ "a photo of a cat" → vectores cercanos
  Permite: búsqueda de imágenes por texto, clasificación zero-shot.

Comparación de modelos de texto:
  Modelo                        Dims   Contexto  MTEB Score
  ─────────────────────────────────────────────────────────
  all-MiniLM-L6-v2              384    128       58.8 (rápido, ligero)
  all-mpnet-base-v2             768    384       69.6
  e5-large-v2                   1024   512       73.2
  text-embedding-3-large (API)  3072   8191      76.7
  nomic-embed-text-v1.5         768    8192      70.1 (open, contexto largo)
```

## Métricas de similitud

```
Similitud coseno:
  cos(a, b) = (a · b) / (||a|| · ||b||)  ∈ [-1, 1]
  
  1   = idénticos en dirección
  0   = ortogonales (sin relación)
  -1  = opuestos
  
  No depende de la magnitud del vector — solo de la dirección.
  Estándar para embeddings de texto.

Producto punto (dot product):
  a · b = Σᵢ aᵢbᵢ
  
  Si los vectores están normalizados (||a||=||b||=1):
    dot product = cosine similarity
  
  Más eficiente de calcular (sin divisiones).
  Preferido en bases de datos vectoriales cuando se normalizan los embeddings.

Distancia euclidiana:
  d(a,b) = ||a - b|| = √Σᵢ(aᵢ-bᵢ)²
  
  Útil cuando la magnitud del vector es informativa.
  Menos común para NLP; más en visión y recomendación.

L2 vs coseno:
  Si los vectores están en la hiperesfera unitaria (normalizados):
    ||a - b||² = 2 - 2(a·b)   → L2 y coseno dan el mismo ranking
  → Normalizar y usar dot product: máxima eficiencia, mismo resultado.
```

## FAISS — búsqueda vectorial eficiente

Facebook AI Similarity Search. Biblioteca para buscar en millones de vectores en milisegundos.

```
Búsqueda exacta (brute force):
  Para cada query, calcular distancia a TODOS los vectores.
  O(n·d) — lento para n > 100k.

FAISS: búsqueda aproximada del vecino más cercano (ANN):
  Sacrifica un poco de exactitud por órdenes de magnitud de velocidad.

Índices principales:

  IndexFlatL2 / IndexFlatIP:
    Búsqueda exacta, sin compresión.
    Referencia: lenta pero 100% exacta.

  IndexIVFFlat (Inverted File):
    Dividir el espacio en K clusters (Voronoi cells).
    Para buscar: ir solo a los nprobe clusters más cercanos al query.
    O(K + nprobe·(n/K)·d)  mucho más rápido.
    nprobe=10: ~10× más rápido, ~95% de los vecinos exactos.

  IndexHNSW (Hierarchical Navigable Small World):
    Grafo de proximidad multicapa.
    Muy rápida en memoria, buena calidad, sin entrenamiento.
    El más popular para casos de uso en producción de tamaño medio.

  IndexIVFPQ (Product Quantization):
    Comprimir cada vector dividiendo en subvectores y cuantizando.
    32× menos memoria que los vectores originales.
    Útil cuando el índice no cabe en RAM.
```

```python
import faiss
import numpy as np
from sentence_transformers import SentenceTransformer

model = SentenceTransformer('BAAI/bge-small-en-v1.5')

# Corpus de ejemplo
corpus = [
    "Python is a high-level programming language.",
    "Machine learning uses algorithms to learn from data.",
    "Neural networks are inspired by the brain.",
    "Databases store and retrieve structured data.",
    "React is a JavaScript library for building UIs.",
    "Gradient descent optimizes neural network weights.",
    "SQL is used for querying relational databases.",
    "Backpropagation computes gradients in neural nets.",
]

# Calcular embeddings y normalizar
corpus_emb = model.encode(corpus, normalize_embeddings=True, show_progress_bar=True)
corpus_emb = corpus_emb.astype(np.float32)
dim = corpus_emb.shape[1]

# Índice exacto (Inner Product = cosine con vectores normalizados)
index_flat = faiss.IndexFlatIP(dim)
index_flat.add(corpus_emb)
print(f"Documentos en el índice: {index_flat.ntotal}")

# HNSW para millones de vectores
index_hnsw = faiss.IndexHNSWFlat(dim, 32)  # 32 = M (conexiones por nodo)
index_hnsw.hnsw.efConstruction = 200        # mayor = mejor calidad, más lento al construir
index_hnsw.hnsw.efSearch = 50              # mayor = mejor recall al buscar
index_hnsw.add(corpus_emb)

def search(query: str, index, k: int = 3):
    q_emb = model.encode([query], normalize_embeddings=True).astype(np.float32)
    scores, indices = index.search(q_emb, k)
    return [(corpus[i], float(s)) for i, s in zip(indices[0], scores[0])]

results = search("How do neural networks learn?", index_flat, k=3)
for text, score in results:
    print(f"  [{score:.4f}] {text}")

# Guardar y cargar el índice
faiss.write_index(index_hnsw, "corpus.index")
index_loaded = faiss.read_index("corpus.index")
```

## Sistema de búsqueda semántica completo

```python
import numpy as np
import faiss
import json
from pathlib import Path
from sentence_transformers import SentenceTransformer
from dataclasses import dataclass, field
from typing import Any

@dataclass
class Document:
    id: str
    text: str
    metadata: dict = field(default_factory=dict)

@dataclass
class SearchResult:
    document: Document
    score: float

class SemanticSearch:
    def __init__(
        self,
        model_name: str = "BAAI/bge-small-en-v1.5",
        index_type: str = "hnsw"   # "flat" | "hnsw" | "ivf"
    ):
        self.model = SentenceTransformer(model_name)
        self.dim = self.model.get_sentence_embedding_dimension()
        self.index_type = index_type
        self.documents: list[Document] = []
        self.index = self._build_index()

    def _build_index(self):
        if self.index_type == "flat":
            return faiss.IndexFlatIP(self.dim)
        elif self.index_type == "hnsw":
            idx = faiss.IndexHNSWFlat(self.dim, 32)
            idx.hnsw.efConstruction = 200
            idx.hnsw.efSearch = 50
            return idx
        elif self.index_type == "ivf":
            quantizer = faiss.IndexFlatIP(self.dim)
            idx = faiss.IndexIVFFlat(quantizer, self.dim, 100)
            return idx

    def add(self, documents: list[Document], batch_size: int = 512):
        texts = [doc.text for doc in documents]
        embeddings = self.model.encode(
            texts,
            normalize_embeddings=True,
            batch_size=batch_size,
            show_progress_bar=len(texts) > 1000
        ).astype(np.float32)

        if self.index_type == "ivf" and not self.index.is_trained:
            self.index.train(embeddings)

        self.index.add(embeddings)
        self.documents.extend(documents)
        return self

    def search(self, query: str, k: int = 5, min_score: float = 0.0) -> list[SearchResult]:
        q_emb = self.model.encode(
            [query], normalize_embeddings=True
        ).astype(np.float32)

        k_actual = min(k, self.index.ntotal)
        scores, indices = self.index.search(q_emb, k_actual)

        return [
            SearchResult(document=self.documents[i], score=float(s))
            for i, s in zip(indices[0], scores[0])
            if i >= 0 and float(s) >= min_score
        ]

    def save(self, directory: str):
        path = Path(directory)
        path.mkdir(exist_ok=True)
        faiss.write_index(self.index, str(path / "index.faiss"))
        docs_data = [
            {"id": d.id, "text": d.text, "metadata": d.metadata}
            for d in self.documents
        ]
        (path / "documents.json").write_text(json.dumps(docs_data, ensure_ascii=False, indent=2))

    @classmethod
    def load(cls, directory: str, model_name: str):
        path = Path(directory)
        instance = cls.__new__(cls)
        instance.model = SentenceTransformer(model_name)
        instance.dim = instance.model.get_sentence_embedding_dimension()
        instance.index = faiss.read_index(str(path / "index.faiss"))
        docs_data = json.loads((path / "documents.json").read_text())
        instance.documents = [Document(**d) for d in docs_data]
        return instance


# Uso
searcher = SemanticSearch(model_name="BAAI/bge-small-en-v1.5", index_type="hnsw")

docs = [
    Document("1", "Python decorators wrap functions to add behavior.", {"lang": "python"}),
    Document("2", "Gradient descent minimizes the loss function.", {"topic": "ml"}),
    Document("3", "SQL JOIN combines rows from two or more tables.", {"topic": "db"}),
    Document("4", "Backpropagation computes gradients via the chain rule.", {"topic": "ml"}),
    Document("5", "React hooks let you use state in functional components.", {"lang": "js"}),
]

searcher.add(docs)
results = searcher.search("how do neural networks train?", k=3)
for r in results:
    print(f"[{r.score:.4f}] {r.document.text}")

searcher.save("./my_index")
```

## Bases de datos vectoriales en producción

```
FAISS: librería, no base de datos
  Sin persistencia automática, sin filtrado por metadata, sin actualizaciones incrementales.
  Ideal para: prototipos, uso embebido, corpus estático.

Chroma (open source, embebido):
  pip install chromadb
  Persiste en disco, soporte de metadata + filtros.
  Perfecto para proyectos pequeños/medianos, desarrollo local.

Qdrant (open source, servidor):
  pip install qdrant-client
  Payload filtering: buscar solo en documentos con metadata={lang: "python"}
  Sharding, réplicas, actualizaciones en tiempo real.
  Muy buen rendimiento, bien documentado.

Weaviate (open source, servidor):
  GraphQL API, módulos de vectorización integrados.
  Soporte nativo de multimodalidad.

Pinecone / Zilliz / Weaviate Cloud:
  SaaS — sin infraestructura que gestionar.
  Pinecone: el más popular en producción comercial.
  Zilliz: basado en Milvus, open source compatible.
```

```python
# Chroma — la opción más simple para empezar
import chromadb
from chromadb.utils import embedding_functions

client = chromadb.PersistentClient(path="./chroma_db")

ef = embedding_functions.SentenceTransformerEmbeddingFunction(
    model_name="BAAI/bge-small-en-v1.5"
)

collection = client.get_or_create_collection(
    name="knowledge_base",
    embedding_function=ef,
    metadata={"hnsw:space": "cosine"}
)

# Añadir documentos (los embeddings se calculan automáticamente)
collection.add(
    ids=["doc1", "doc2", "doc3"],
    documents=[
        "Machine learning learns from data automatically.",
        "Deep learning uses many layers of neurons.",
        "SQL queries retrieve data from relational databases.",
    ],
    metadatas=[
        {"topic": "ml",   "lang": "en"},
        {"topic": "dl",   "lang": "en"},
        {"topic": "db",   "lang": "en"},
    ]
)

# Búsqueda con filtro de metadata
results = collection.query(
    query_texts=["how do machines learn?"],
    n_results=2,
    where={"topic": {"$in": ["ml", "dl"]}}   # solo buscar en ML y DL
)

for doc, distance in zip(results["documents"][0], results["distances"][0]):
    print(f"[{1 - distance:.4f}] {doc}")


# Qdrant — para producción con volumen alto
from qdrant_client import QdrantClient
from qdrant_client.models import Distance, VectorParams, PointStruct

qclient = QdrantClient(":memory:")   # o QdrantClient(url="http://localhost:6333")

qclient.create_collection(
    collection_name="docs",
    vectors_config=VectorParams(size=384, distance=Distance.COSINE)
)

# Upsert vectores
qclient.upsert(
    collection_name="docs",
    points=[
        PointStruct(id=1, vector=emb.tolist(), payload={"text": "...", "source": "wiki"}),
    ]
)

# Búsqueda con filtro
from qdrant_client.models import Filter, FieldCondition, MatchValue

hits = qclient.search(
    collection_name="docs",
    query_vector=query_emb.tolist(),
    query_filter=Filter(must=[FieldCondition(key="source", match=MatchValue(value="wiki"))]),
    limit=5
)
```

## Embeddings multimodales con CLIP

```python
import torch
from PIL import Image
import open_clip

model, _, preprocess = open_clip.create_model_and_transforms(
    'ViT-B-32', pretrained='openai'
)
tokenizer = open_clip.get_tokenizer('ViT-B-32')
model.eval()

# Embed texto
texts = ["a dog playing fetch", "a cat sleeping", "a car on the highway"]
text_tokens = tokenizer(texts)
with torch.no_grad():
    text_emb = model.encode_text(text_tokens)
    text_emb = text_emb / text_emb.norm(dim=-1, keepdim=True)  # normalizar

# Embed imagen
image = preprocess(Image.open("dog.jpg")).unsqueeze(0)
with torch.no_grad():
    image_emb = model.encode_image(image)
    image_emb = image_emb / image_emb.norm(dim=-1, keepdim=True)

# Similitud imagen ↔ textos (zero-shot classification)
similarity = (image_emb @ text_emb.T).squeeze()
probs = similarity.softmax(dim=-1)
for text, prob in zip(texts, probs):
    print(f"  {text}: {prob:.3f}")

# Búsqueda de imágenes por texto
# Si tienes un índice FAISS con embeddings de imágenes:
# query_emb = text_emb["a sunset over the ocean"]
# → devuelve las imágenes más similares al texto
```

## Fine-tuning de embeddings para un dominio

Los modelos genéricos no siempre capturan la semántica específica de un dominio (legal, médico, código).

```python
from sentence_transformers import SentenceTransformer, InputExample, losses
from torch.utils.data import DataLoader

# Dataset de pares: (texto_a, texto_b, label)
# label=1 → son similares, label=0 → no son similares
# Para búsqueda: pares (query, documento_relevante)
train_examples = [
    InputExample(texts=["calcular derivada", "cómo se deriva una función"], label=1.0),
    InputExample(texts=["calcular derivada", "receta de paella valenciana"], label=0.0),
    InputExample(texts=["neural network", "red neuronal artificial"], label=0.9),
    # ... miles más
]

model = SentenceTransformer("BAAI/bge-small-en-v1.5")
train_loader = DataLoader(train_examples, shuffle=True, batch_size=64)

# Pérdida contrastiva: maximizar similitud en pares positivos, minimizar en negativos
loss = losses.CosineSimilarityLoss(model)

# Para retrieval: MultipleNegativesRankingLoss (solo pares positivos, usa el batch como negatives)
# loss = losses.MultipleNegativesRankingLoss(model)

model.fit(
    train_objectives=[(train_loader, loss)],
    epochs=3,
    warmup_steps=100,
    output_path="./fine_tuned_embeddings"
)
```

## Evaluación de embeddings

```python
from sentence_transformers.evaluation import (
    EmbeddingSimilarityEvaluator,
    InformationRetrievalEvaluator
)

# Evaluación en STS (Semantic Textual Similarity)
# Mide correlación entre similitud coseno y etiquetas humanas [0-5]
sts_evaluator = EmbeddingSimilarityEvaluator(
    sentences1, sentences2, scores,    # scores normalizados a [0,1]
    main_similarity=SimilarityFunction.COSINE
)
pearson, spearman = sts_evaluator(model, output_path=None)
print(f"Spearman: {spearman:.4f}")

# Evaluación de retrieval: MRR@10, NDCG@10, MAP
# Necesitas: queries, corpus, qrels (relevance judgments)
ir_evaluator = InformationRetrievalEvaluator(
    queries={"q1": "how to sort a list in python"},
    corpus={"d1": "list.sort() sorts in place", "d2": "unrelated text"},
    relevant_docs={"q1": {"d1"}},
    score_functions={"cos_sim": cos_sim}
)
results = ir_evaluator(model)

# MTEB (Massive Text Embedding Benchmark):
# El benchmark estándar del sector para comparar modelos de embeddings.
# 56 tareas en 112 idiomas — retrieval, clustering, STS, classification.
# pip install mteb
```

## Pipeline RAG completo con embeddings

```python
from anthropic import Anthropic

class RAGPipeline:
    def __init__(self, embedding_model: str, llm_model: str = "claude-sonnet-4-6"):
        self.searcher = SemanticSearch(embedding_model)
        self.client = Anthropic()
        self.llm_model = llm_model

    def index_documents(self, documents: list[Document]):
        self.searcher.add(documents)
        return self

    def ask(self, question: str, k: int = 4, min_score: float = 0.3) -> dict:
        # 1. Recuperar contexto relevante
        results = self.searcher.search(question, k=k, min_score=min_score)

        if not results:
            context = "No se encontró contexto relevante."
        else:
            context = "\n\n".join([
                f"[Fuente {i+1} | relevancia: {r.score:.2f}]\n{r.document.text}"
                for i, r in enumerate(results)
            ])

        # 2. Generar respuesta condicionada al contexto
        system = (
            "Eres un asistente experto. Responde SOLO con la información "
            "del contexto proporcionado. Si la respuesta no está en el contexto, "
            "dilo explícitamente. Cita la fuente cuando sea posible."
        )
        prompt = f"Contexto:\n{context}\n\nPregunta: {question}"

        response = self.client.messages.create(
            model=self.llm_model,
            max_tokens=1024,
            system=system,
            messages=[{"role": "user", "content": prompt}]
        )

        return {
            "answer": response.content[0].text,
            "sources": [r.document for r in results],
            "scores": [r.score for r in results]
        }


# Uso
rag = RAGPipeline(embedding_model="BAAI/bge-small-en-v1.5")
rag.index_documents([
    Document("1", "El modelo Transformer usa atención multi-cabeza.", {"topic": "dl"}),
    Document("2", "BERT se preentrena con Masked Language Modeling.", {"topic": "nlp"}),
    Document("3", "Los embeddings representan textos como vectores densos.", {"topic": "nlp"}),
])

result = rag.ask("¿Cómo funciona el mecanismo de atención?")
print(result["answer"])
for doc, score in zip(result["sources"], result["scores"]):
    print(f"  [{score:.3f}] {doc.text[:60]}...")
```

## Patrones avanzados

```
HyDE (Hypothetical Document Embeddings):
  En lugar de embeddear la query directamente (que es corta),
  pedir al LLM que genere un documento hipotético que respondería la query,
  y embeddear ese documento.
  → Mejor recall para queries muy cortas o ambiguas.

  query = "¿Cuándo nació Einstein?"
  hypothetical = LLM("Escribe un párrafo sobre la fecha de nacimiento de Einstein")
  # → "Albert Einstein nació el 14 de marzo de 1879 en Ulm, Alemania..."
  search(hypothetical)  # → recupera documentos más relevantes

Re-ranking:
  Paso 1 (Bi-encoder): recuperar top-100 con embeddings (rápido)
  Paso 2 (Cross-encoder): re-rankear top-100 con un modelo más preciso (lento pero solo 100)
  Modelos: cross-encoder/ms-marco-MiniLM-L-12-v2, Cohere Rerank

  from sentence_transformers import CrossEncoder
  reranker = CrossEncoder('cross-encoder/ms-marco-MiniLM-L-12-v2')
  pairs = [(query, doc.text) for doc in candidates]
  scores = reranker.predict(pairs)
  reranked = sorted(zip(candidates, scores), key=lambda x: x[1], reverse=True)

Chunking strategies:
  La unidad de embedding importa tanto como el modelo.
  
  Fixed size: dividir en chunks de 512 tokens con solapamiento de 50
  Sentence-level: un embedding por oración — máxima granularidad
  Recursive: dividir por párrafos, luego por oraciones si el chunk sigue grande
  Semantic: agrupar oraciones similares en el mismo chunk (mejor coherencia)
  
  Regla práctica: chunk_size=256-512 tokens, overlap=50-100 tokens
```
