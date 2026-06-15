---
title: "Azure DevOps y GitHub Actions"
description: "Pipelines YAML para CI/CD: build, test y despliegue automático a App Service, Container Apps y AKS."
topic: "DevOps y Seguridad en Azure"
tags: ["azure-devops", "github-actions", "ci-cd", "pipelines", "yaml", "docker", "aks", "app-service"]
date: 2026-06-12
order: 1
---

## Azure DevOps

Plataforma de DevOps de Microsoft con repos Git, pipelines CI/CD, tableros Scrum y gestión de artefactos.

```
Servicios:
  Azure Repos:      repositorios Git privados ilimitados
  Azure Pipelines:  CI/CD multi-plataforma (Linux, Windows, macOS)
  Azure Boards:     Kanban, Sprints, backlog — integrado con GitHub
  Azure Artifacts:  registro de paquetes (npm, pip, NuGet, Maven)
  Azure Test Plans: gestión de pruebas manuales y automatizadas

Precios (2025):
  Gratis: 1 usuario, 1800 min/mes de CI gratis en cloud
  Parallel jobs: $40/mes por job paralelo adicional
  Self-hosted agents: gratis (tu infraestructura)
```

## Pipeline CI básico en Azure DevOps

```yaml
# azure-pipelines.yml en la raíz del repositorio

trigger:
  branches:
    include: [main, develop]
  paths:
    exclude: ['*.md', 'docs/**']

pr:
  branches:
    include: [main]

pool:
  vmImage: ubuntu-latest

variables:
  PYTHON_VERSION: '3.11'
  PIP_CACHE_DIR: $(Pipeline.Workspace)/.pip

stages:
  - stage: CI
    displayName: 'Build y Test'
    jobs:
      - job: Test
        steps:
          - task: UsePythonVersion@0
            inputs:
              versionSpec: $(PYTHON_VERSION)

          - task: Cache@2
            inputs:
              key: 'pip | "$(Agent.OS)" | requirements.txt'
              restoreKeys: 'pip | "$(Agent.OS)"'
              path: $(PIP_CACHE_DIR)

          - script: |
              python -m pip install --upgrade pip
              pip install -r requirements.txt
              pip install pytest pytest-cov ruff mypy
            displayName: 'Instalar dependencias'

          - script: |
              ruff check .
              mypy src/ --ignore-missing-imports
            displayName: 'Linting y type checking'

          - script: |
              pytest tests/ \
                --cov=src \
                --cov-report=xml:coverage.xml \
                --cov-report=html:htmlcov \
                --junit-xml=test-results.xml \
                -v
            displayName: 'Ejecutar tests'

          - task: PublishTestResults@2
            inputs:
              testResultsFiles: 'test-results.xml'
              testRunTitle: 'Python Tests'
            condition: always()

          - task: PublishCodeCoverageResults@1
            inputs:
              codeCoverageTool: Cobertura
              summaryFileLocation: coverage.xml
            condition: always()

  - stage: Build
    displayName: 'Build Docker'
    dependsOn: CI
    condition: and(succeeded(), eq(variables['Build.SourceBranch'], 'refs/heads/main'))
    jobs:
      - job: Docker
        steps:
          - task: Docker@2
            displayName: 'Build y push a ACR'
            inputs:
              containerRegistry: 'acr-service-connection'
              repository: 'mi-app'
              command: buildAndPush
              Dockerfile: Dockerfile
              tags: |
                $(Build.BuildId)
                latest
```

## Pipeline CD — despliegue a App Service

```yaml
  - stage: DeployStaging
    displayName: 'Deploy Staging'
    dependsOn: Build
    variables:
      APP_NAME: 'mi-api-backend'
      SLOT: 'staging'
    jobs:
      - deployment: DeployToStaging
        environment: 'staging'           # requiere aprobación manual si se configura
        strategy:
          runOnce:
            deploy:
              steps:
                - task: AzureWebApp@1
                  displayName: 'Deploy a slot staging'
                  inputs:
                    azureSubscription: 'azure-service-connection'
                    appName: $(APP_NAME)
                    slotName: $(SLOT)
                    package: '$(Pipeline.Workspace)/**/*.zip'
                    runtimeStack: 'PYTHON|3.11'

                - script: |
                    curl -f https://$(APP_NAME)-$(SLOT).azurewebsites.net/health || exit 1
                  displayName: 'Smoke test staging'

  - stage: DeployProd
    displayName: 'Swap a Producción'
    dependsOn: DeployStaging
    jobs:
      - deployment: SwapToProd
        environment: 'production'        # requiere aprobación del lead
        strategy:
          runOnce:
            deploy:
              steps:
                - task: AzureAppServiceManage@0
                  inputs:
                    azureSubscription: 'azure-service-connection'
                    Action: 'Swap Slots'
                    WebAppName: 'mi-api-backend'
                    SourceSlot: 'staging'
```

## Pipeline CD — despliegue a AKS

```yaml
  - stage: DeployAKS
    jobs:
      - deployment: DeployToAKS
        environment: 'production.backend'   # namespace 'backend' en el cluster
        strategy:
          runOnce:
            deploy:
              steps:
                - task: KubernetesManifest@1
                  displayName: 'Actualizar imagen en K8s'
                  inputs:
                    action: deploy
                    connectionType: azureResourceManager
                    azureSubscriptionConnection: 'azure-service-connection'
                    azureResourceGroup: rg-demo
                    kubernetesCluster: aks-backend
                    namespace: backend
                    manifests: k8s/deployment.yaml
                    containers: |
                      miregistryunico.azurecr.io/mi-app:$(Build.BuildId)

                - task: Kubernetes@1
                  displayName: 'Esperar rollout'
                  inputs:
                    command: rollout
                    arguments: 'status deployment/api-backend -n backend --timeout=5m'
```

## GitHub Actions para Azure

Alternativa más popular para proyectos en GitHub.

```yaml
# .github/workflows/ci-cd.yml
name: CI/CD Pipeline

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

env:
  ACR_NAME:     miregistryunico
  IMAGE_NAME:   mi-app
  AKS_CLUSTER:  aks-backend
  AKS_RG:       rg-demo
  NAMESPACE:    backend

jobs:
  test:
    name: Tests
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Set up Python
        uses: actions/setup-python@v5
        with:
          python-version: '3.11'
          cache: 'pip'

      - name: Install dependencies
        run: |
          pip install -r requirements.txt
          pip install pytest pytest-cov ruff

      - name: Lint
        run: ruff check .

      - name: Test
        run: pytest tests/ --cov=src --cov-report=xml

      - name: Upload coverage
        uses: codecov/codecov-action@v4
        with:
          file: coverage.xml

  build-push:
    name: Build & Push
    runs-on: ubuntu-latest
    needs: test
    if: github.ref == 'refs/heads/main'
    permissions:
      id-token: write    # para OIDC con Azure
      contents: read

    steps:
      - uses: actions/checkout@v4

      # Autenticación sin secretos de larga vida — OIDC
      - name: Azure Login (OIDC)
        uses: azure/login@v2
        with:
          client-id:       ${{ secrets.AZURE_CLIENT_ID }}
          tenant-id:       ${{ secrets.AZURE_TENANT_ID }}
          subscription-id: ${{ secrets.AZURE_SUBSCRIPTION_ID }}

      - name: Build y push a ACR
        run: |
          az acr build \
            --registry $ACR_NAME \
            --image $IMAGE_NAME:${{ github.sha }} \
            --image $IMAGE_NAME:latest \
            .

  deploy:
    name: Deploy a AKS
    runs-on: ubuntu-latest
    needs: build-push
    environment: production    # requiere aprobación en GitHub

    steps:
      - uses: actions/checkout@v4

      - uses: azure/login@v2
        with:
          client-id:       ${{ secrets.AZURE_CLIENT_ID }}
          tenant-id:       ${{ secrets.AZURE_TENANT_ID }}
          subscription-id: ${{ secrets.AZURE_SUBSCRIPTION_ID }}

      - name: Obtener credenciales AKS
        run: |
          az aks get-credentials \
            --resource-group $AKS_RG \
            --name $AKS_CLUSTER \
            --overwrite-existing

      - name: Deploy
        run: |
          kubectl set image deployment/api-backend \
            api=$ACR_NAME.azurecr.io/$IMAGE_NAME:${{ github.sha }} \
            -n $NAMESPACE

          kubectl rollout status deployment/api-backend \
            -n $NAMESPACE \
            --timeout=5m

      - name: Smoke test
        run: |
          ENDPOINT=$(kubectl get svc api-backend-svc -n $NAMESPACE -o jsonpath='{.status.loadBalancer.ingress[0].ip}')
          curl -f http://$ENDPOINT/health
```

### Configurar OIDC (sin secretos de larga vida)

```bash
# Crear App Registration para GitHub Actions
APP_ID=$(az ad app create --display-name "github-actions-mi-repo" --query appId -o tsv)
az ad sp create --id $APP_ID

# Configurar federated identity para OIDC
az ad app federated-credential create \
  --id $APP_ID \
  --parameters '{
    "name": "github-main",
    "issuer": "https://token.actions.githubusercontent.com",
    "subject": "repo:mi-org/mi-repo:ref:refs/heads/main",
    "audiences": ["api://AzureADTokenExchange"]
  }'

# Dar permisos al SP sobre la suscripción
SP_OBJECT_ID=$(az ad sp show --id $APP_ID --query id -o tsv)
az role assignment create \
  --assignee-object-id $SP_OBJECT_ID \
  --role Contributor \
  --scope /subscriptions/$SUBSCRIPTION_ID

# Secrets en GitHub (solo estos 3, sin ninguna contraseña/clave):
# AZURE_CLIENT_ID      → $APP_ID
# AZURE_TENANT_ID      → $(az account show --query tenantId -o tsv)
# AZURE_SUBSCRIPTION_ID → $SUBSCRIPTION_ID
```

## Monitoreo con Application Insights

```python
# En la aplicación Python — instrumentar con OpenTelemetry
from azure.monitor.opentelemetry import configure_azure_monitor
from opentelemetry import trace
import logging

# Configuración única al inicio de la aplicación
configure_azure_monitor(
    connection_string="InstrumentationKey=...",
    # O leer de variables de entorno: APPLICATIONINSIGHTS_CONNECTION_STRING
)

tracer = trace.get_tracer(__name__)
logger = logging.getLogger(__name__)

def process_order(order_id: str):
    with tracer.start_as_current_span("process_order") as span:
        span.set_attribute("order.id", order_id)
        try:
            # lógica de negocio
            result = do_something(order_id)
            span.set_attribute("order.status", "completed")
            logger.info("Orden procesada", extra={"order_id": order_id})
            return result
        except Exception as e:
            span.record_exception(e)
            logger.exception("Error procesando orden", extra={"order_id": order_id})
            raise
```

```bash
# Alertas en Azure Monitor
az monitor metrics alert create \
  --name "Alta tasa de errores HTTP 5xx" \
  --resource-group rg-demo \
  --scopes $(az webapp show -g rg-demo -n mi-api-backend --query id -o tsv) \
  --condition "avg Http5xx > 10" \
  --window-size 5m \
  --evaluation-frequency 1m \
  --severity 1 \
  --action $(az monitor action-group show -g rg-demo -n on-call-team --query id -o tsv)
```
