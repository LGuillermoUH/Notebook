---
title: "Redes en Azure"
description: "VNets, subnets, peering, Load Balancer, Application Gateway, Front Door, WAF, API Management, Firewall, VPN Gateway y ExpressRoute."
topic: "Azure"
tags: ["azure", "networking", "vnet", "load-balancer", "application-gateway", "firewall", "vpn", "front-door"]
date: 2026-06-12
order: 6
---

## El modelo de red en Azure

Azure implementa redes definidas por software (SDN). Cada recurso de red es un objeto gestionado con su ciclo de vida, sin acceso a hardware físico.

```
Capas de red en Azure:
  ┌──────────────────────────────────────────────────────┐
  │  Front Door / Traffic Manager  (global, DNS/anycast)  │
  ├──────────────────────────────────────────────────────┤
  │  Application Gateway / Load Balancer  (regional)      │
  ├──────────────────────────────────────────────────────┤
  │  Azure Firewall / NVA             (filtrado L3-L7)    │
  ├──────────────────────────────────────────────────────┤
  │  Virtual Network + Subnets        (red privada)       │
  ├──────────────────────────────────────────────────────┤
  │  VPN Gateway / ExpressRoute       (híbrido on-prem)   │
  └──────────────────────────────────────────────────────┘
```

## Mapa de la serie

| # | Artículo | Contenido |
|---|---|---|
| 1 | **Virtual Networks** | VNet, subnets, peering, NSG, service/private endpoints, Bastion |
| 2 | **Balanceo y tráfico** | Load Balancer L4, Application Gateway L7, Front Door, Traffic Manager |
| 3 | **Conectividad y Firewall** | VPN Gateway, ExpressRoute, Azure Firewall, DNS privado |

## Resumen de servicios de red

```
Servicio                  Capa  Ámbito    Uso principal
────────────────────────────────────────────────────────────
Virtual Network           L2-L3 Regional  Red privada base
Network Security Group    L3-L4 Subnet/NIC Filtrado de tráfico
Azure Load Balancer       L4    Regional  Balanceo TCP/UDP interno/público
Application Gateway       L7    Regional  WAF, SSL termination, routing por URL
Azure Front Door          L7    Global    CDN, WAF global, failover multi-región
Traffic Manager           DNS   Global    Routing por latencia/peso/geografía
Azure Firewall            L3-L7 Regional  Filtrado centralizado saliente/entrante
VPN Gateway               L3    Regional  Túnel cifrado a on-premise (IPsec)
ExpressRoute              L2-L3 Global    Conexión privada dedicada a Azure
Azure Bastion             L7    Regional  SSH/RDP sin IP pública en las VMs
Azure DNS                 DNS   Global    Zonas DNS públicas y privadas
Private DNS Zone          DNS   VNet      Resolución de nombres dentro de VNets
```

## Topologías comunes

```
Hub-and-Spoke (recomendada para empresas):

  ┌─────────────────────────────────┐
  │          VNet Hub (10.0.0.0/16) │
  │  • Azure Firewall               │
  │  • VPN Gateway / ExpressRoute   │
  │  • Azure Bastion                │
  │  • DNS privado                  │
  └────────────┬────────────────────┘
               │ VNet Peering
       ┌───────┴──────┐
       ↓              ↓
  VNet Spoke 1   VNet Spoke 2
  (10.1.0.0/16)  (10.2.0.0/16)
  Aplicación A   Aplicación B

Ventajas:
  → Servicios compartidos centralizados (firewall, VPN, Bastion)
  → Segmentación por aplicación/entorno
  → Tráfico spoke-spoke pasa por el hub (inspeccionado por firewall)

Landing Zone (Microsoft Cloud Adoption Framework):
  Extensión del hub-and-spoke con Management Groups, Policy y conectividad híbrida
  automatizada desde el primer día.
```
