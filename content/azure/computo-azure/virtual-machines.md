---
title: "Virtual Machines en Azure"
description: "SKUs, discos, networking, SSH, Scale Sets, Spot VMs y automatización con cloud-init."
topic: "Cómputo en Azure"
tags: ["azure", "virtual-machines", "vm", "scale-sets", "spot", "cloud-init", "linux", "disk"]
date: 2026-06-12
order: 1
---

## Familias de VM (SKUs)

```
Nomenclatura:  [Familia][Subfamilia][Versión]_[nºvCPUs][Constricción]
Ejemplo:       Standard_D4s_v5  →  Familia D, 4 vCPUs, premium storage

Familias principales:
  B  (Burstable):
     Acumulan créditos de CPU cuando están ociosas y los consumen en picos.
     Ideales para cargas intermitentes: CI runners, dev boxes, servidores pequeños.
     Ejemplo: Standard_B2s (2 vCPU, 4 GB RAM) — ~$35/mes

  D  (General Purpose):
     Balance CPU/RAM 1:4. La familia más versátil.
     Standard_D4s_v5: 4 vCPU, 16 GB RAM, hasta 3200 IOPS premium.
     Para: aplicaciones web, APIs, bases de datos medianas.

  E  (Memory Optimized):
     Ratio CPU/RAM 1:8 o superior.
     Para: bases de datos en memoria (Redis, SAP), análisis con grandes datasets.
     Standard_E8s_v5: 8 vCPU, 64 GB RAM.

  F  (Compute Optimized):
     Ratio CPU/RAM 1:2. Alto rendimiento de CPU puro.
     Para: servidores de juegos, simulaciones, transcodificación de vídeo.

  N  (GPU):
     NC: NVIDIA para ML/AI training (A100, H100)
     NV: NVIDIA para visualización y renderizado
     ND: NVIDIA para inferencia y entrenamiento distribuido
     Standard_NC4as_T4_v3: 4 vCPU, 28 GB RAM, 1× Tesla T4 — ~$0.53/hora

  L  (Storage Optimized):
     NVMe local de alta velocidad para bases de datos (Cassandra, MongoDB).

  HB/HC (High Performance Compute):
     AMD EPYC / Intel Xeon optimizados para simulaciones científicas, MPI.
     InfiniBand de 200 Gbps entre nodos.
```

## Crear una VM desde la CLI

```bash
# VM Linux básica (Ubuntu 22.04)
az vm create \
  --resource-group rg-demo \
  --name vm-backend \
  --image Ubuntu2204 \
  --size Standard_B2s \
  --admin-username azureuser \
  --generate-ssh-keys \
  --public-ip-sku Standard \
  --nsg-rule SSH \
  --tags env=dev owner=equipo-backend

# VM con disco de datos adicional y zona de disponibilidad
az vm create \
  --resource-group rg-demo \
  --name vm-db \
  --image Ubuntu2204 \
  --size Standard_E4s_v5 \
  --admin-username azureuser \
  --generate-ssh-keys \
  --zone 1 \
  --data-disk-sizes-gb 256 \
  --storage-sku Premium_LRS \
  --public-ip-address ""    # sin IP pública (acceso solo por VNet)

# VM Windows Server
az vm create \
  --resource-group rg-demo \
  --name vm-windows \
  --image Win2022Datacenter \
  --size Standard_D4s_v5 \
  --admin-username adminuser \
  --admin-password "P@ssw0rd1234!"

# Conectar por SSH
PUBLIC_IP=$(az vm show -g rg-demo -n vm-backend --show-details --query publicIps -o tsv)
ssh azureuser@$PUBLIC_IP

# Conectar usando Azure Bastion (sin IP pública expuesta)
az network bastion ssh \
  --name bastion-hub \
  --resource-group rg-hub \
  --target-resource-id $(az vm show -g rg-demo -n vm-backend --query id -o tsv) \
  --auth-type ssh-key \
  --username azureuser \
  --ssh-key ~/.ssh/id_rsa
```

## Tipos de disco

```
SO (OS Disk):
  Todo OS necesita uno. Se crea automáticamente con la VM.
  
Discos de datos (Data Disks):
  Se adjuntan para datos adicionales. Hasta 32 por VM (depende del SKU).

Tipos de almacenamiento:
  Standard HDD (Standard_LRS):   HDDs magéticos. Para backups, archivos fríos.
                                  Precio: ~$0.04/GB/mes
  Standard SSD (StandardSSD_LRS): SSDs estándar. Dev/test, apps que no son IO-bound.
                                   Precio: ~$0.10/GB/mes
  Premium SSD (Premium_LRS):      SSDs NVMe de alto rendimiento.
                                   Para: bases de datos, apps de producción.
                                   SLA de IOPS garantizado. Precio: ~$0.17/GB/mes
  Premium SSD v2:                  IOPS y throughput configurables independientemente.
                                   Precio dinámico según IOPS provisionados.
  Ultra Disk:                      Máximo rendimiento: hasta 160 000 IOPS.
                                   Para: bases de datos muy exigentes, SAP HANA.

Managed Disks (siempre usar):
  Azure gestiona la cuenta de storage subyacente.
  Respaldo automático con snapshots.
  Replicación configurable: LRS, ZRS, GRS.
```

```bash
# Añadir un disco Premium de 512 GB a una VM existente
az vm disk attach \
  --resource-group rg-demo \
  --vm-name vm-backend \
  --name disk-data-512 \
  --size-gb 512 \
  --sku Premium_LRS \
  --new

# En la VM, formatear y montar el disco (Linux)
# lsblk → identificar el nuevo disco (e.g., /dev/sdc)
sudo parted /dev/sdc --script mklabel gpt mkpart primary 0% 100%
sudo mkfs.ext4 /dev/sdc1
sudo mkdir /data
sudo mount /dev/sdc1 /data
echo '/dev/sdc1 /data ext4 defaults 0 2' | sudo tee -a /etc/fstab

# Snapshot de un disco
az snapshot create \
  --resource-group rg-demo \
  --source $(az vm show -g rg-demo -n vm-backend --query storageProfile.osDisk.managedDisk.id -o tsv) \
  --name snapshot-$(date +%Y%m%d)
```

## Cloud-init — aprovisionamiento automático

```bash
# Crear VM con cloud-init (instalar software al arrancar)
az vm create \
  --resource-group rg-demo \
  --name vm-webserver \
  --image Ubuntu2204 \
  --size Standard_B2s \
  --admin-username azureuser \
  --generate-ssh-keys \
  --custom-data cloud-init.yaml
```

```yaml
# cloud-init.yaml
#cloud-config
package_update: true
package_upgrade: true

packages:
  - nginx
  - git
  - python3-pip
  - python3-venv

runcmd:
  - systemctl enable nginx
  - systemctl start nginx
  - git clone https://github.com/mi-org/mi-app.git /opt/app
  - cd /opt/app && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
  - cp /opt/app/mi-app.service /etc/systemd/system/
  - systemctl daemon-reload
  - systemctl enable mi-app
  - systemctl start mi-app

write_files:
  - path: /etc/nginx/sites-available/mi-app
    content: |
      server {
        listen 80;
        location / {
          proxy_pass http://127.0.0.1:8000;
        }
      }
```

## Virtual Machine Scale Sets (VMSS)

Escalar automáticamente el número de VMs según la carga.

```bash
# Crear un Scale Set con autoescalado
az vmss create \
  --resource-group rg-demo \
  --name vmss-backend \
  --image Ubuntu2204 \
  --vm-sku Standard_B2s \
  --admin-username azureuser \
  --generate-ssh-keys \
  --instance-count 2 \
  --custom-data cloud-init.yaml \
  --load-balancer vmss-lb \
  --upgrade-policy-mode automatic

# Configurar autoescalado
az monitor autoscale create \
  --resource-group rg-demo \
  --resource vmss-backend \
  --resource-type Microsoft.Compute/virtualMachineScaleSets \
  --name autoscale-backend \
  --min-count 2 \
  --max-count 10 \
  --count 2

# Regla: escalar hacia arriba si CPU > 70% por 5 minutos
az monitor autoscale rule create \
  --resource-group rg-demo \
  --autoscale-name autoscale-backend \
  --scale out 2 \
  --condition "Percentage CPU > 70 avg 5m"

# Regla: escalar hacia abajo si CPU < 30%
az monitor autoscale rule create \
  --resource-group rg-demo \
  --autoscale-name autoscale-backend \
  --scale in 1 \
  --condition "Percentage CPU < 30 avg 10m"
```

## Spot VMs — hasta 90% de ahorro

```bash
# Crear Spot VM con precio máximo por hora
az vm create \
  --resource-group rg-demo \
  --name vm-training-spot \
  --image Ubuntu2204 \
  --size Standard_NC4as_T4_v3 \
  --admin-username azureuser \
  --generate-ssh-keys \
  --priority Spot \
  --max-price 0.15 \            # precio máximo en $/hora
  --eviction-policy Deallocate  # al evictar, no borrar el disco

# Políticas de evicción:
#   Deallocate: VM se detiene, disco persiste → puedes reiniciarla cuando haya capacidad
#   Delete:     VM y disco se borran → más barato si no necesitas persistencia

# Escenarios ideales para Spot:
# - Entrenamiento de ML que puede checkpointing
# - Renderizado en batch
# - Pruebas de carga intermitentes
# - CI/CD runners
```

## Gestión de VMs con Python SDK

```python
from azure.identity import DefaultAzureCredential
from azure.mgmt.compute import ComputeManagementClient
from azure.mgmt.compute.models import (
    VirtualMachine, HardwareProfile, StorageProfile,
    OSDisk, ImageReference, OSProfile, LinuxConfiguration,
    SshConfiguration, SshPublicKey, NetworkProfile, NetworkInterfaceReference
)

credential = DefaultAzureCredential()
compute_client = ComputeManagementClient(credential, SUBSCRIPTION_ID)

# Listar VMs en un grupo de recursos
for vm in compute_client.virtual_machines.list(RESOURCE_GROUP):
    print(f"  {vm.name} - {vm.location}")

# Obtener estado de una VM
instance_view = compute_client.virtual_machines.instance_view(RESOURCE_GROUP, "vm-backend")
for status in instance_view.statuses:
    print(f"  {status.code}")   # PowerState/running, ProvisioningState/succeeded

# Iniciar, detener, reiniciar
compute_client.virtual_machines.begin_start(RESOURCE_GROUP, "vm-backend").wait()
compute_client.virtual_machines.begin_power_off(RESOURCE_GROUP, "vm-backend").wait()
compute_client.virtual_machines.begin_restart(RESOURCE_GROUP, "vm-backend").wait()

# Ejecutar un comando en la VM (sin SSH)
result = compute_client.virtual_machines.begin_run_command(
    RESOURCE_GROUP, "vm-backend",
    {"command_id": "RunShellScript", "script": ["df -h", "free -m"]}
).result()
print(result.value[0].message)
```
