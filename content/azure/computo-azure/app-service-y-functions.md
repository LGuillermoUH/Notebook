---
title: "App Service y Azure Functions"
description: "Desplegar aplicaciones web y APIs con App Service, y lógica serverless con Azure Functions. Slots, triggers y bindings."
topic: "Cómputo en Azure"
tags: ["azure", "app-service", "azure-functions", "serverless", "deployment-slots", "python", "ci-cd"]
date: 2026-06-12
order: 2
---

## Azure App Service

PaaS para alojar aplicaciones web, APIs REST y backends móviles sin gestionar la infraestructura del SO.

```
Runtimes soportados: .NET, Node.js, Python, Java, PHP, Ruby, contenedores Docker.
SO: Windows o Linux.

Planes de App Service:
  Free/Shared (F1/D1):  sin SLA, sin dominio personalizado — solo dev
  Basic (B1–B3):         sin autoescalado, SSL personalizado
  Standard (S1–S3):      autoescalado, deployment slots (5), backups diarios
  Premium v3 (P1v3–P3v3): mayor rendimiento, zonas de disponibilidad, 30 slots
  Isolated v2 (I1v2–I6v2): red dedicada (ASE), máximo aislamiento y rendimiento

Escala:
  Vertical (scale up): cambiar al plan superior → más CPU y RAM
  Horizontal (scale out): añadir instancias → autoescalado según métricas
```

### Crear y desplegar una app Python

```bash
# 1. Crear el plan y la web app
az appservice plan create \
  --name plan-backend \
  --resource-group rg-demo \
  --sku P1v3 \
  --is-linux

az webapp create \
  --name mi-api-backend \
  --resource-group rg-demo \
  --plan plan-backend \
  --runtime "PYTHON:3.11"

# 2. Variables de entorno de la aplicación
az webapp config appsettings set \
  --name mi-api-backend \
  --resource-group rg-demo \
  --settings \
    DATABASE_URL="@Microsoft.KeyVault(SecretUri=https://kv-demo.vault.azure.net/secrets/db-url/)" \
    ENVIRONMENT="production" \
    LOG_LEVEL="WARNING"

# 3. Despliegue desde Git local (Kudu)
az webapp deployment source config-local-git \
  --name mi-api-backend \
  --resource-group rg-demo

# Añadir remote y push
git remote add azure $(az webapp deployment source show -n mi-api-backend -g rg-demo --query url -o tsv)
git push azure main:master

# 4. Despliegue de ZIP (CI/CD simple)
zip -r app.zip . -x "*.git*" -x "__pycache__/*" -x ".venv/*"
az webapp deploy \
  --name mi-api-backend \
  --resource-group rg-demo \
  --src-path app.zip \
  --type zip

# 5. Ver logs en tiempo real
az webapp log tail --name mi-api-backend --resource-group rg-demo

# 6. SSH a la instancia del App Service (solo Linux)
az webapp ssh --name mi-api-backend --resource-group rg-demo
```

### Deployment Slots — zero-downtime deployments

```bash
# Crear un slot de staging
az webapp deployment slot create \
  --name mi-api-backend \
  --resource-group rg-demo \
  --slot staging \
  --configuration-source mi-api-backend   # copiar config del slot de producción

# Desplegar al slot de staging (sin afectar producción)
az webapp deploy \
  --name mi-api-backend \
  --resource-group rg-demo \
  --slot staging \
  --src-path app.zip \
  --type zip

# Verificar en staging: https://mi-api-backend-staging.azurewebsites.net

# Swap staging → producción (instantáneo, sin downtime)
az webapp deployment slot swap \
  --name mi-api-backend \
  --resource-group rg-demo \
  --slot staging \
  --target-slot production

# Si algo va mal: swap de vuelta (rollback instantáneo)
az webapp deployment slot swap \
  --name mi-api-backend \
  --resource-group rg-demo \
  --slot staging \
  --target-slot production

# Auto-swap: swap automático al hacer push al slot staging
az webapp deployment slot auto-swap \
  --name mi-api-backend \
  --resource-group rg-demo \
  --slot staging
```

### startup.sh para FastAPI

```bash
# startup.sh (en el repositorio)
#!/bin/bash
pip install -r requirements.txt
gunicorn --bind=0.0.0.0:8000 --timeout 600 --workers 4 main:app
```

```bash
# Configurar el comando de arranque
az webapp config set \
  --name mi-api-backend \
  --resource-group rg-demo \
  --startup-file "startup.sh"
```

## Azure Functions — Serverless

Ejecutar pequeños fragmentos de código en respuesta a eventos. Solo pagas por ejecución.

```
Planes:
  Consumption:     escala a 0, paga por ejecución (1M gratis/mes), cold start
  Premium:         instancias pre-calentadas (sin cold start), VNet, más memoria
  Dedicated:       correr en un App Service Plan existente (precio fijo)
  Container Apps:  correr Functions en contenedores en Container Apps

Límites en Consumption:
  Timeout máximo: 5 minutos (Consumption), 60 min (Premium), sin límite (Dedicated)
  Memoria máxima: 1.5 GB
  Tamaño de payload: 100 MB
```

### Crear un proyecto de Functions en Python

```bash
# Instalar Azure Functions Core Tools
npm install -g azure-functions-core-tools@4 --unsafe-perm true

# Crear proyecto
func init mi-funciones --python

cd mi-funciones

# Crear una función HTTP trigger
func new --name HttpTrigger --template "HTTP trigger" --authlevel anonymous

# Estructura:
# mi-funciones/
#   host.json
#   requirements.txt
#   HttpTrigger/
#     __init__.py
#     function.json

# Ejecutar localmente
func start

# Desplegar a Azure
az functionapp create \
  --name mi-functions-app \
  --resource-group rg-demo \
  --storage-account stdemounique123 \
  --consumption-plan-location eastus \
  --runtime python \
  --runtime-version 3.11 \
  --functions-version 4

func azure functionapp publish mi-functions-app
```

### Triggers y bindings más usados

```python
# HttpTrigger/__init__.py — HTTP API serverless
import azure.functions as func
import json
import logging

def main(req: func.HttpRequest) -> func.HttpResponse:
    logging.info("HTTP trigger procesado")

    name = req.params.get("name") or (
        req.get_json().get("name") if req.get_body() else None
    )
    if not name:
        return func.HttpResponse("Parámetro 'name' requerido", status_code=400)

    return func.HttpResponse(
        json.dumps({"message": f"Hola, {name}!"}),
        mimetype="application/json"
    )
```

```json
// TimerTrigger/function.json — ejecutar en un schedule (CRON)
{
  "bindings": [
    {
      "name": "myTimer",
      "type": "timerTrigger",
      "direction": "in",
      "schedule": "0 */5 * * * *"
    }
  ]
}
```

```python
# TimerTrigger/__init__.py — tarea periódica cada 5 minutos
import azure.functions as func
import logging
from datetime import datetime

def main(myTimer: func.TimerRequest) -> None:
    if myTimer.past_due:
        logging.warning("Timer llegó tarde")
    logging.info(f"Tarea ejecutada: {datetime.utcnow()}")
    # limpiar logs viejos, enviar resúmenes, sincronizar datos...
```

```python
# BlobTrigger/__init__.py — procesar archivos al subirse a Blob Storage
import azure.functions as func
import logging

def main(myblob: func.InputStream) -> None:
    logging.info(f"Procesando blob: {myblob.name}, tamaño: {myblob.length} bytes")
    content = myblob.read()
    # procesar el contenido: convertir formato, extraer datos, etc.
```

```json
// BlobTrigger/function.json
{
  "bindings": [
    {
      "name": "myblob",
      "type": "blobTrigger",
      "direction": "in",
      "path": "uploads/{name}",
      "connection": "AzureWebJobsStorage"
    }
  ]
}
```

```python
# QueueTrigger/__init__.py — procesar mensajes de una cola
import azure.functions as func
import json
import logging

def main(msg: func.QueueMessage) -> None:
    body = json.loads(msg.get_body().decode("utf-8"))
    logging.info(f"Procesando mensaje: {body}")

    # Output binding: escribir resultado en otra cola
    # (configurado en function.json con direction: out)
```

### Durable Functions — orquestación stateful

```python
# Para flujos de varios pasos que pueden durar horas o días
import azure.durable_functions as df

# Orquestador
def orchestrator_function(context: df.DurableOrchestrationContext):
    # Ejecutar actividades en secuencia o en paralelo
    result1 = yield context.call_activity("ExtractData", {"source": "db"})
    result2 = yield context.call_activity("TransformData", result1)

    # Paralelo: ejecutar varias actividades a la vez
    tasks = [
        context.call_activity("SendEmail", {"to": email})
        for email in result2["recipients"]
    ]
    yield context.task_all(tasks)   # esperar a que todas terminen

    return "Completado"

main = df.Orchestrator.create(orchestrator_function)
```

## Autoescalado de App Service

```bash
# Crear perfil de autoescalado basado en CPU
az monitor autoscale create \
  --resource-group rg-demo \
  --resource mi-api-backend \
  --resource-type Microsoft.Web/sites \
  --name autoscale-api \
  --min-count 1 \
  --max-count 10 \
  --count 2

# Escalar a 5 instancias si requests/s > 1000
az monitor autoscale rule create \
  --resource-group rg-demo \
  --autoscale-name autoscale-api \
  --scale to 5 \
  --condition "Http5xx > 10 avg 5m"

# Autoescalado programado (horario de negocio)
az monitor autoscale profile create \
  --resource-group rg-demo \
  --autoscale-name autoscale-api \
  --name "horario-laboral" \
  --min-count 3 \
  --max-count 10 \
  --count 3 \
  --start "2026-01-01T09:00:00Z" \
  --end "2026-12-31T18:00:00Z" \
  --recurrence week mon tue wed thu fri
```
