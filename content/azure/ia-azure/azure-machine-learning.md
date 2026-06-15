---
title: "Azure Machine Learning"
description: "Workspaces, compute clusters, pipelines de entrenamiento, registro de modelos y endpoints de inferencia. MLOps en Azure."
topic: "IA y ML en Azure"
tags: ["azure-ml", "mlops", "mlflow", "pipelines", "endpoints", "compute", "entrenamiento", "azure"]
date: 2026-06-12
order: 2
---

## Arquitectura de Azure ML

```
Azure ML Workspace
  ├── Compute
  │     ├── Compute Clusters   (entrenamiento en batch, escalado automático)
  │     ├── Compute Instances  (notebooks interactivos, un nodo)
  │     └── Inference Clusters (AKS para serving de alto volumen)
  ├── Data
  │     ├── Datastores         (conexiones a Storage, SQL, etc.)
  │     └── Data Assets        (datasets versionados)
  ├── Jobs
  │     ├── Command Jobs       (entrenamiento de un solo paso)
  │     └── Pipeline Jobs      (flujos de múltiples pasos)
  ├── Models
  │     └── Model Registry     (versiones de modelos + metadata + métricas)
  └── Endpoints
        ├── Online Endpoints   (inferencia en tiempo real — REST API)
        └── Batch Endpoints    (inferencia en batch sobre grandes volúmenes)
```

## Crear el workspace

```bash
# Instalar extensión de Azure ML CLI
az extension add --name ml

# Crear workspace (crea automáticamente: Storage, Key Vault, ACR, App Insights)
az ml workspace create \
  --name ml-workspace-demo \
  --resource-group rg-demo \
  --location eastus

# Establecer defaults
az configure --defaults workspace=ml-workspace-demo group=rg-demo

# Crear compute cluster para entrenamiento
az ml compute create \
  --name gpu-cluster \
  --type AmlCompute \
  --min-instances 0 \       # escala a cero cuando no se usa
  --max-instances 4 \
  --size Standard_NC4as_T4_v3 \
  --idle-time-before-scale-down 120   # segundos de inactividad antes de escalar abajo

# Compute instance para desarrollo interactivo
az ml compute create \
  --name dev-instance \
  --type ComputeInstance \
  --size Standard_DS3_v2
```

## SDK v2 de Python

```python
from azure.ai.ml import MLClient, command, Input, Output
from azure.ai.ml.constants import AssetTypes
from azure.ai.ml.entities import (
    AmlCompute, ComputeInstance, Data, Environment,
    ManagedOnlineEndpoint, ManagedOnlineDeployment, CodeConfiguration
)
from azure.identity import DefaultAzureCredential

ml_client = MLClient(
    credential=DefaultAzureCredential(),
    subscription_id=SUBSCRIPTION_ID,
    resource_group_name="rg-demo",
    workspace_name="ml-workspace-demo"
)

# Listar compute disponible
for compute in ml_client.compute.list():
    print(f"  {compute.name} ({compute.type}) — {compute.provisioning_state}")
```

## Data Assets — versionado de datos

```python
from azure.ai.ml.entities import Data
from azure.ai.ml.constants import AssetTypes

# Registrar un dataset local como Data Asset
data_asset = Data(
    path="./data/train.csv",    # local o URL de Blob Storage
    type=AssetTypes.URI_FILE,
    description="Dataset de entrenamiento del clasificador de crédito",
    name="credit-train",
    version="1.0",
    tags={"env": "prod", "format": "csv"}
)
data_asset = ml_client.data.create_or_update(data_asset)
print(f"Registrado: {data_asset.name}:{data_asset.version}")

# Referencia a un blob directamente
data_asset_blob = Data(
    path="azureml://datastores/workspaceblobstore/paths/datasets/images/",
    type=AssetTypes.URI_FOLDER,
    name="image-dataset",
    version="2.0"
)
ml_client.data.create_or_update(data_asset_blob)

# Usar el asset en un job
data_input = Input(
    type=AssetTypes.URI_FILE,
    path="azureml:credit-train:1.0"
)
```

## Environments — reproducibilidad

```python
from azure.ai.ml.entities import Environment

# Definir entorno con conda/pip
env = Environment(
    name="sklearn-env",
    version="2",
    description="Entorno para modelos scikit-learn",
    conda_file="conda.yaml",     # archivo conda con dependencias
    image="mcr.microsoft.com/azureml/openmpi4.1.0-ubuntu20.04"
)
ml_client.environments.create_or_update(env)

# Entornos curados (preinstalados por Azure, sin build necesario)
# AzureML-sklearn-1.0-ubuntu20.04-py38-cpu
# AzureML-pytorch-2.0-ubuntu20.04-py38-cuda11-gpu
# AzureML-tensorflow-2.13-cuda11-py310-ubuntu22.04
```

```yaml
# conda.yaml
name: sklearn-env
channels:
  - defaults
  - conda-forge
dependencies:
  - python=3.11
  - pip:
    - scikit-learn==1.4.0
    - pandas==2.2.0
    - numpy==1.26.0
    - mlflow==2.13.0
    - azureml-mlflow==1.57.0
    - joblib==1.3.0
```

## Command Job — entrenar un modelo

```python
# train.py — script de entrenamiento
import argparse
import mlflow
import mlflow.sklearn
import pandas as pd
from sklearn.ensemble import GradientBoostingClassifier
from sklearn.metrics import roc_auc_score, f1_score
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--data",         type=str)
    parser.add_argument("--n-estimators", type=int,   default=200)
    parser.add_argument("--learning-rate",type=float, default=0.05)
    parser.add_argument("--max-depth",    type=int,   default=5)
    parser.add_argument("--model-output", type=str)
    args = parser.parse_args()

    mlflow.autolog()   # registra automáticamente hiperparámetros, métricas, modelo

    df = pd.read_csv(args.data)
    X, y = df.drop("target", axis=1), df["target"]
    X_train, X_val, y_train, y_val = train_test_split(X, y, test_size=0.2, random_state=42)

    scaler = StandardScaler()
    X_train = scaler.fit_transform(X_train)
    X_val   = scaler.transform(X_val)

    model = GradientBoostingClassifier(
        n_estimators=args.n_estimators,
        learning_rate=args.learning_rate,
        max_depth=args.max_depth,
        random_state=42
    )
    model.fit(X_train, y_train)

    probs = model.predict_proba(X_val)[:, 1]
    preds = model.predict(X_val)
    auc = roc_auc_score(y_val, probs)
    f1  = f1_score(y_val, preds)

    mlflow.log_metrics({"val_auc": auc, "val_f1": f1})
    print(f"AUC: {auc:.4f}  F1: {f1:.4f}")

    mlflow.sklearn.save_model(model, args.model_output)

if __name__ == "__main__":
    main()
```

```python
# Lanzar el job desde el SDK
from azure.ai.ml import command, Input, Output
from azure.ai.ml.constants import AssetTypes

job = command(
    code="./src",                    # directorio con train.py
    command=(
        "python train.py "
        "--data ${{inputs.data}} "
        "--n-estimators ${{inputs.n_estimators}} "
        "--learning-rate ${{inputs.learning_rate}} "
        "--model-output ${{outputs.model}}"
    ),
    inputs={
        "data":          Input(type=AssetTypes.URI_FILE, path="azureml:credit-train:1.0"),
        "n_estimators":  Input(type="integer", default=200),
        "learning_rate": Input(type="number",  default=0.05)
    },
    outputs={
        "model": Output(type=AssetTypes.MLFLOW_MODEL)
    },
    environment="sklearn-env:2",
    compute="gpu-cluster",
    display_name="credit-classifier-v1",
    experiment_name="credit-classification",
    tags={"algorithm": "GBM", "dataset": "credit-train:1.0"}
)

returned_job = ml_client.jobs.create_or_update(job)
print(f"Job creado: {returned_job.name}")
print(f"Studio URL: {returned_job.studio_url}")

# Esperar a que termine
ml_client.jobs.stream(returned_job.name)
```

## Sweep Job — búsqueda de hiperparámetros

```python
from azure.ai.ml.sweep import Choice, Uniform, BanditPolicy

sweep_job = job.sweep(
    sampling_algorithm="random",
    primary_metric="val_auc",
    goal="maximize",
    compute="gpu-cluster"
)

sweep_job.set_limits(max_total_trials=20, max_concurrent_trials=4, timeout=3600)

sweep_job.early_termination = BanditPolicy(
    slack_factor=0.1,      # cancelar si la métrica está >10% peor que la mejor
    evaluation_interval=1
)

sweep_job.search_space = {
    "n_estimators":  Choice([100, 200, 300, 500]),
    "learning_rate": Uniform(0.01, 0.2),
    "max_depth":     Choice([3, 5, 7])
}

returned_sweep = ml_client.jobs.create_or_update(sweep_job)
ml_client.jobs.stream(returned_sweep.name)

# Obtener el mejor trial
best_child = ml_client.jobs.get(returned_sweep.name + "_best_child")
```

## Model Registry — versionar y gestionar modelos

```python
from azure.ai.ml.entities import Model
from azure.ai.ml.constants import AssetTypes

# Registrar el modelo del mejor job
model = ml_client.models.create_or_update(
    Model(
        path=f"azureml://jobs/{returned_job.name}/outputs/model",
        name="credit-classifier",
        version="1",
        description="Clasificador de riesgo crediticio — GBM con feature engineering v1",
        type=AssetTypes.MLFLOW_MODEL,
        tags={"framework": "sklearn", "algorithm": "GBM", "dataset_version": "1.0"}
    )
)
print(f"Modelo registrado: {model.name}:{model.version}")

# Listar versiones del modelo
for version in ml_client.models.list("credit-classifier"):
    print(f"  v{version.version} — {version.description}")
```

## Online Endpoints — serving en tiempo real

```python
from azure.ai.ml.entities import (
    ManagedOnlineEndpoint, ManagedOnlineDeployment, Model
)

# 1. Crear el endpoint (la URL REST)
endpoint = ManagedOnlineEndpoint(
    name="credit-endpoint",
    description="API de inferencia de riesgo crediticio",
    auth_mode="key",             # key | aml_token
    tags={"env": "prod"}
)
ml_client.online_endpoints.begin_create_or_update(endpoint).result()

# 2. Crear el deployment (el modelo corriendo detrás del endpoint)
deployment = ManagedOnlineDeployment(
    name="blue",                 # nombre del deployment (para blue/green)
    endpoint_name="credit-endpoint",
    model="azureml:credit-classifier:1",
    instance_type="Standard_DS3_v2",
    instance_count=2,
    environment_variables={"THRESHOLD": "0.5"}
)
ml_client.online_deployments.begin_create_or_update(deployment).result()

# 3. Redirigir el 100% del tráfico al deployment blue
endpoint.traffic = {"blue": 100}
ml_client.online_endpoints.begin_create_or_update(endpoint).result()

# 4. Invocar el endpoint
import json

response = ml_client.online_endpoints.invoke(
    endpoint_name="credit-endpoint",
    request_file="./sample_request.json"
)
print(json.loads(response))

# O con requests directamente
import requests
from azure.ai.ml.entities import OnlineEndpoint

endpoint_detail = ml_client.online_endpoints.get("credit-endpoint")
scoring_uri  = endpoint_detail.scoring_uri
api_key = ml_client.online_endpoints.get_keys("credit-endpoint").primary_key

headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
payload = {"data": [[0.5, 1.2, -0.3, 0.8, ...]]}    # features normalizadas

r = requests.post(scoring_uri, headers=headers, json=payload)
print(r.json())   # {"predictions": [0], "probabilities": [[0.82, 0.18]]}
```

## Blue/Green Deployment — sin downtime

```python
# Desplegar nueva versión en "green" con 0% de tráfico
new_deployment = ManagedOnlineDeployment(
    name="green",
    endpoint_name="credit-endpoint",
    model="azureml:credit-classifier:2",
    instance_type="Standard_DS3_v2",
    instance_count=2
)
ml_client.online_deployments.begin_create_or_update(new_deployment).result()

# Redirigir el 10% al green (canary testing)
endpoint.traffic = {"blue": 90, "green": 10}
ml_client.online_endpoints.begin_create_or_update(endpoint).result()

# Tras validar → 100% a green
endpoint.traffic = {"blue": 0, "green": 100}
ml_client.online_endpoints.begin_create_or_update(endpoint).result()

# Borrar blue cuando ya no se necesita
ml_client.online_deployments.begin_delete("blue", "credit-endpoint").result()
```

## Batch Endpoints — inferencia en volumen

```python
from azure.ai.ml.entities import BatchEndpoint, BatchDeployment

batch_endpoint = BatchEndpoint(name="credit-batch-endpoint")
ml_client.batch_endpoints.begin_create_or_update(batch_endpoint).result()

batch_deployment = BatchDeployment(
    name="default",
    endpoint_name="credit-batch-endpoint",
    model="azureml:credit-classifier:1",
    compute="gpu-cluster",
    instance_count=4,
    mini_batch_size=10,
    output_action="append_row",
    output_file_name="predictions.csv"
)
ml_client.batch_deployments.begin_create_or_update(batch_deployment).result()

# Lanzar job de batch sobre un dataset grande
from azure.ai.ml import Input

job = ml_client.batch_endpoints.invoke(
    endpoint_name="credit-batch-endpoint",
    input=Input(
        type=AssetTypes.URI_FOLDER,
        path="azureml://datastores/workspaceblobstore/paths/data/batch-2026/"
    )
)
ml_client.jobs.stream(job.name)
```
