---
title: "Agente con LLM"
description: "Chatbot con memoria, herramientas y RAG usando la API de Anthropic. Desde cero hasta producción."
topic: "Construcción de Sistemas de IA"
tags: ["llm", "agente", "anthropic", "claude", "rag", "herramientas", "memoria", "api"]
date: 2026-06-12
order: 3
---

## Qué es un agente LLM

Un LLM (Large Language Model) aislado solo puede generar texto. Un **agente** combina el LLM con:
- **Memoria**: recordar el historial de la conversación y hechos del usuario
- **Herramientas**: ejecutar código, buscar en la web, consultar bases de datos
- **RAG**: Retrieval Augmented Generation — enriquecer el prompt con contexto relevante

## Instalación

```bash
pip install anthropic          # API de Claude
pip install openai             # alternativa: GPT-4
pip install faiss-cpu          # búsqueda vectorial para RAG
pip install sentence-transformers  # embeddings de texto
pip install fastapi uvicorn    # servir la API
```

## 1. Cliente básico de la API

```python
import anthropic

client = anthropic.Anthropic(api_key="sk-ant-...")  # o ANTHROPIC_API_KEY en env

# Llamada simple
message = client.messages.create(
    model="claude-sonnet-4-6",
    max_tokens=1024,
    messages=[
        {"role": "user", "content": "¿Cuál es la capital de Japón?"}
    ]
)
print(message.content[0].text)

# Con system prompt
message = client.messages.create(
    model="claude-sonnet-4-6",
    max_tokens=2048,
    system="Eres un asistente de análisis financiero. Responde en español con datos precisos.",
    messages=[
        {"role": "user", "content": "Explica el ratio P/E de una acción."}
    ]
)
```

## 2. Chatbot con memoria de conversación

```python
from anthropic import Anthropic
from typing import Optional

class ChatBot:
    def __init__(
        self,
        model: str = "claude-sonnet-4-6",
        system: str = "Eres un asistente útil y conciso.",
        max_history: int = 20,
        max_tokens: int = 2048
    ):
        self.client = Anthropic()
        self.model = model
        self.system = system
        self.max_tokens = max_tokens
        self.history: list[dict] = []
        self.max_history = max_history

    def chat(self, user_message: str) -> str:
        self.history.append({"role": "user", "content": user_message})
        
        # Limitar el historial para no exceder el contexto
        messages = self.history[-self.max_history:]
        
        response = self.client.messages.create(
            model=self.model,
            max_tokens=self.max_tokens,
            system=self.system,
            messages=messages
        )
        
        assistant_message = response.content[0].text
        self.history.append({"role": "assistant", "content": assistant_message})
        return assistant_message

    def clear_history(self):
        self.history.clear()

# Uso
bot = ChatBot(system="Eres un tutor de programación experto en Python.")
print(bot.chat("¿Qué son los decoradores en Python?"))
print(bot.chat("¿Puedes mostrarme un ejemplo práctico?"))
```

## 3. Herramientas (Tool Use)

Claude puede llamar funciones definidas por el desarrollador y usar sus resultados.

```python
import anthropic
import json
import math
from datetime import datetime

client = anthropic.Anthropic()

# Definir herramientas
tools = [
    {
        "name": "calculator",
        "description": "Realiza operaciones matemáticas: suma, resta, multiplicación, división, potencia, raíz.",
        "input_schema": {
            "type": "object",
            "properties": {
                "operation": {
                    "type": "string",
                    "enum": ["add", "subtract", "multiply", "divide", "power", "sqrt"],
                    "description": "La operación a realizar"
                },
                "a": {"type": "number", "description": "Primer operando"},
                "b": {"type": "number", "description": "Segundo operando (no requerido para sqrt)"}
            },
            "required": ["operation", "a"]
        }
    },
    {
        "name": "get_datetime",
        "description": "Obtiene la fecha y hora actual.",
        "input_schema": {
            "type": "object",
            "properties": {
                "format": {
                    "type": "string",
                    "description": "Formato de la fecha (opcional). Ejemplo: '%Y-%m-%d'"
                }
            }
        }
    }
]

def execute_tool(name: str, inputs: dict) -> str:
    if name == "calculator":
        op, a = inputs["operation"], inputs["a"]
        b = inputs.get("b", 0)
        if op == "add":       result = a + b
        elif op == "subtract": result = a - b
        elif op == "multiply": result = a * b
        elif op == "divide":   result = a / b if b != 0 else "Error: división por cero"
        elif op == "power":    result = a ** b
        elif op == "sqrt":     result = math.sqrt(a)
        return str(result)
    
    elif name == "get_datetime":
        fmt = inputs.get("format", "%Y-%m-%d %H:%M:%S")
        return datetime.now().strftime(fmt)
    
    return f"Herramienta '{name}' no encontrada"

def agent_loop(user_message: str, system: str = "") -> str:
    messages = [{"role": "user", "content": user_message}]
    
    while True:
        response = client.messages.create(
            model="claude-sonnet-4-6",
            max_tokens=1024,
            system=system,
            tools=tools,
            messages=messages
        )
        
        if response.stop_reason == "end_turn":
            # Respuesta final: extraer solo los bloques de texto
            return " ".join(
                block.text for block in response.content
                if hasattr(block, "text")
            )
        
        if response.stop_reason == "tool_use":
            # Procesar llamadas a herramientas
            messages.append({"role": "assistant", "content": response.content})
            tool_results = []
            
            for block in response.content:
                if block.type == "tool_use":
                    result = execute_tool(block.name, block.input)
                    tool_results.append({
                        "type": "tool_result",
                        "tool_use_id": block.id,
                        "content": result
                    })
            
            messages.append({"role": "user", "content": tool_results})

# Prueba
print(agent_loop("¿Cuánto es la raíz cuadrada de 144 multiplicado por 7?"))
print(agent_loop("¿Qué día es hoy?"))
```

## 4. RAG — Retrieval Augmented Generation

Enriquecer al modelo con conocimiento específico del dominio sin necesidad de fine-tuning.

```python
from sentence_transformers import SentenceTransformer
import faiss
import numpy as np
from anthropic import Anthropic

class RAGSystem:
    def __init__(self, model_name: str = "all-MiniLM-L6-v2"):
        self.embedder = SentenceTransformer(model_name)
        self.client = Anthropic()
        self.documents: list[str] = []
        self.index = None

    def add_documents(self, documents: list[str]):
        self.documents.extend(documents)
        embeddings = self.embedder.encode(documents, normalize_embeddings=True)
        
        if self.index is None:
            dim = embeddings.shape[1]
            self.index = faiss.IndexFlatIP(dim)  # Inner Product = cosine similarity (con normalización)
        
        self.index.add(embeddings.astype(np.float32))
        print(f"Añadidos {len(documents)} documentos. Total: {len(self.documents)}")

    def retrieve(self, query: str, top_k: int = 3) -> list[str]:
        query_emb = self.embedder.encode([query], normalize_embeddings=True).astype(np.float32)
        scores, indices = self.index.search(query_emb, top_k)
        return [self.documents[i] for i in indices[0] if i < len(self.documents)]

    def ask(self, question: str, top_k: int = 3) -> str:
        relevant_docs = self.retrieve(question, top_k)
        
        context = "\n\n".join([
            f"[Documento {i+1}]\n{doc}"
            for i, doc in enumerate(relevant_docs)
        ])
        
        prompt = f"""Usando el siguiente contexto, responde la pregunta del usuario.
Si la respuesta no está en el contexto, dilo explícitamente.

Contexto:
{context}

Pregunta: {question}"""
        
        response = self.client.messages.create(
            model="claude-sonnet-4-6",
            max_tokens=1024,
            messages=[{"role": "user", "content": prompt}]
        )
        return response.content[0].text

# Ejemplo: base de conocimiento de una empresa
rag = RAGSystem()
rag.add_documents([
    "El producto X tiene una garantía de 2 años para defectos de fabricación.",
    "Las devoluciones se procesan en un plazo de 5-7 días hábiles tras la recepción.",
    "El soporte técnico está disponible de lunes a viernes de 9:00 a 18:00 horas.",
    "Los pedidos superiores a 50€ tienen envío gratuito en España peninsular.",
    "La empresa fue fundada en 2010 y tiene sede en Madrid.",
])

print(rag.ask("¿Cuánto tiempo tarda una devolución?"))
print(rag.ask("¿El envío es gratuito para un pedido de 30€?"))
```

## 5. Agente completo con memoria + herramientas + RAG

```python
class SmartAgent:
    def __init__(self, knowledge_base: list[str]):
        self.client = Anthropic()
        self.rag = RAGSystem()
        self.rag.add_documents(knowledge_base)
        self.history: list[dict] = []
        
        self.tools = [
            {
                "name": "search_knowledge_base",
                "description": "Busca información en la base de conocimiento de la empresa.",
                "input_schema": {
                    "type": "object",
                    "properties": {
                        "query": {"type": "string", "description": "La consulta de búsqueda"}
                    },
                    "required": ["query"]
                }
            }
        ]
        
        self.system = """Eres un asistente de atención al cliente experto.
Usa la herramienta search_knowledge_base cuando necesites información sobre productos, 
políticas o servicios de la empresa. Sé amable, conciso y preciso."""

    def _execute_tool(self, name: str, inputs: dict) -> str:
        if name == "search_knowledge_base":
            results = self.rag.retrieve(inputs["query"], top_k=2)
            return "\n---\n".join(results) if results else "No encontré información relevante."
        return "Herramienta no disponible."

    def chat(self, user_message: str) -> str:
        self.history.append({"role": "user", "content": user_message})
        messages = self.history[-20:]  # limitar contexto
        
        while True:
            response = self.client.messages.create(
                model="claude-sonnet-4-6",
                max_tokens=1024,
                system=self.system,
                tools=self.tools,
                messages=messages
            )
            
            if response.stop_reason == "end_turn":
                answer = " ".join(
                    b.text for b in response.content if hasattr(b, "text")
                )
                self.history.append({"role": "assistant", "content": answer})
                return answer
            
            if response.stop_reason == "tool_use":
                messages.append({"role": "assistant", "content": response.content})
                tool_results = []
                for block in response.content:
                    if block.type == "tool_use":
                        result = self._execute_tool(block.name, block.input)
                        tool_results.append({
                            "type": "tool_result",
                            "tool_use_id": block.id,
                            "content": result
                        })
                messages.append({"role": "user", "content": tool_results})

# Uso
agent = SmartAgent(knowledge_base=[
    "El producto X tiene garantía de 2 años.",
    "Devoluciones en 5-7 días hábiles.",
    "Envío gratuito en pedidos > 50€.",
    "Soporte: lunes-viernes 9-18h en soporte@empresa.com",
])

print(agent.chat("Hola, ¿cuál es la política de devoluciones?"))
print(agent.chat("Y el envío, ¿es gratuito?"))
print(agent.chat("Mi pedido fue de 45€, ¿cuánto me cobran por el envío?"))
```

## 6. Servir el agente como API

```python
# app.py
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
import uuid

app = FastAPI(title="Smart Agent API")

# Una instancia por sesión (en producción: Redis o base de datos)
sessions: dict[str, SmartAgent] = {}

KNOWLEDGE_BASE = [
    "Garantía: 2 años para defectos de fabricación.",
    "Devoluciones: 5-7 días hábiles.",
    "Envío gratuito en pedidos > 50€.",
]

class Message(BaseModel):
    session_id: str | None = None
    message: str

class Response(BaseModel):
    session_id: str
    reply: str

@app.post("/chat", response_model=Response)
async def chat(req: Message):
    sid = req.session_id or str(uuid.uuid4())
    
    if sid not in sessions:
        sessions[sid] = SmartAgent(knowledge_base=KNOWLEDGE_BASE)
    
    agent = sessions[sid]
    reply = agent.chat(req.message)
    return Response(session_id=sid, reply=reply)

@app.delete("/session/{session_id}")
async def delete_session(session_id: str):
    sessions.pop(session_id, None)
    return {"deleted": session_id}

# uvicorn app:app --reload --port 8000
```

## Patrones avanzados

```
Structured outputs:
  Pedir a Claude que responda en JSON con un esquema específico.
  Usar pydantic para validar y parsear la respuesta.

  prompt = "Extrae la información y devuelve JSON: {'nombre': ..., 'edad': ..., 'email': ...}"

Multi-agent:
  Varios agentes especializados coordinados por un agente orquestador.
  Útil para flujos complejos: investigación → análisis → redacción → revisión.

Streaming:
  with client.messages.stream(model=..., ...) as stream:
    for text in stream.text_stream:
      print(text, end="", flush=True)

Caching de prompts:
  Marcar partes del contexto como cacheables (system prompt, documentos RAG grandes).
  Reduce latencia y coste cuando el contexto se repite entre llamadas.
  
  {"type": "text", "text": "...", "cache_control": {"type": "ephemeral"}}

Guardrails:
  Validar outputs del modelo antes de devolverlos al usuario.
  Filtrar PII, contenido inapropiado, alucinaciones factuales.
  Usar un segundo modelo como juez: "¿Esta respuesta es factualmente correcta?"
```
