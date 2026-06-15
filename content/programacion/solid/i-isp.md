---
title: "I — Interface Segregation Principle"
description: "Ningún cliente debe ser forzado a depender de métodos que no usa. Muchas interfaces específicas son mejores que una interfaz general."
topic: "SOLID"
tags: ["solid", "isp", "interfaces", "cohesión", "acoplamiento"]
date: 2026-06-12
order: 4
---

## La idea central

> *Ningún cliente debe ser forzado a depender de métodos que no usa.*

Cuando una interfaz o clase base tiene demasiados métodos, las clases que la implementan se ven obligadas a implementar cosas que no necesitan. Esto crea **acoplamiento innecesario**: un cambio en un método que nunca usas puede romper tu clase.

La solución es dividir las interfaces grandes en interfaces pequeñas y específicas. Cada cliente depende solo de lo que realmente necesita.

## Ejemplo: interfaz "gorda" que viola ISP

```javascript
// Interfaz gorda: intenta representar todos los tipos de trabajador
class Trabajador {
  trabajar()         { throw new Error('No implementado'); }
  comer()            { throw new Error('No implementado'); }
  dormir()           { throw new Error('No implementado'); }
  recargarBateria()  { throw new Error('No implementado'); }
}

// Un humano puede hacer todo
class TrabajadorHumano extends Trabajador {
  trabajar()        { console.log('El humano trabaja'); }
  comer()           { console.log('El humano come'); }
  dormir()          { console.log('El humano duerme'); }
  recargarBateria() { throw new Error('Los humanos no se recargan'); } // ← violación LSP también
}

// Un robot no come ni duerme
class TrabajadorRobot extends Trabajador {
  trabajar()        { console.log('El robot trabaja'); }
  comer()           { throw new Error('Los robots no comen'); }        // ← forzado a implementar algo sin sentido
  dormir()          { throw new Error('Los robots no duermen'); }
  recargarBateria() { console.log('El robot se recarga'); }
}
```

`TrabajadorRobot` está **forzado a implementar** `comer()` y `dormir()` aunque nunca los use, solo porque la interfaz base los requiere.

## Ejemplo: aplicando ISP

```javascript
// Interfaces pequeñas y específicas
class Trabajable {
  trabajar() { throw new Error('No implementado'); }
}

class Comible {
  comer() { throw new Error('No implementado'); }
}

class Dormible {
  dormir() { throw new Error('No implementado'); }
}

class Recargable {
  recargarBateria() { throw new Error('No implementado'); }
}

// Cada clase "compone" solo las interfaces que necesita
class TrabajadorHumano {
  trabajar() { console.log('El humano trabaja'); }
  comer()    { console.log('El humano come'); }
  dormir()   { console.log('El humano duerme'); }
}

class TrabajadorRobot {
  trabajar()        { console.log('El robot trabaja'); }
  recargarBateria() { console.log('El robot se recarga'); }
}
```

JavaScript no tiene interfaces formales (TypeScript sí), pero el principio se aplica igual: **no obligues a implementar lo que no se va a usar**.

## Ejemplo con TypeScript: diferencia con y sin ISP

```typescript
// ❌ Sin ISP: interfaz gorda
interface Impresora {
  imprimir(doc: string): void;
  escanear(doc: string): string;
  enviarFax(doc: string, numero: string): void;
  fotocopiar(doc: string, copias: number): void;
}

// Una impresora básica no puede escanear ni enviar fax
class ImpresoraBasica implements Impresora {
  imprimir(doc: string) { console.log(`Imprimiendo: ${doc}`); }
  escanear()            { throw new Error('Esta impresora no escanea'); }
  enviarFax()           { throw new Error('Esta impresora no envía fax'); }
  fotocopiar()          { throw new Error('Esta impresora no fotocopiadora'); }
}

// ✅ Con ISP: interfaces segregadas
interface Imprimible {
  imprimir(doc: string): void;
}

interface Escaneable {
  escanear(doc: string): string;
}

interface Faxeable {
  enviarFax(doc: string, numero: string): void;
}

// Impresora básica: solo implementa lo que puede hacer
class ImpresoraBasica implements Imprimible {
  imprimir(doc: string) { console.log(`Imprimiendo: ${doc}`); }
}

// Impresora multifuncional: implementa todo lo que puede
class ImpresoraMultifuncional implements Imprimible, Escaneable, Faxeable {
  imprimir(doc: string)  { console.log(`Imprimiendo: ${doc}`); }
  escanear(doc: string)  { console.log(`Escaneando: ${doc}`); return doc; }
  enviarFax(doc: string, numero: string) {
    console.log(`Enviando fax a ${numero}: ${doc}`);
  }
}
```

## Ejemplo real: sistema de notificaciones

```javascript
// ❌ Interface gorda obliga a implementar canales que no se usan
class Notificador {
  enviarEmail(mensaje)     { throw new Error('No implementado'); }
  enviarSMS(mensaje)       { throw new Error('No implementado'); }
  enviarPush(mensaje)      { throw new Error('No implementado'); }
  enviarSlack(mensaje)     { throw new Error('No implementado'); }
  enviarWhatsApp(mensaje)  { throw new Error('No implementado'); }
}

// ✅ Interfaces pequeñas — cada clase implementa solo lo que ofrece
class NotificadorEmail {
  enviarEmail(mensaje) {
    mailer.send({ body: mensaje });
  }
}

class NotificadorSMS {
  enviarSMS(mensaje) {
    smsGateway.send(mensaje);
  }
}

class NotificadorSlack {
  enviarSlack(mensaje) {
    slack.postMessage({ text: mensaje });
  }
}

// Agregador: combina los notificadores que necesita
class SistemaAlertas {
  constructor(notificadores) {
    this.notificadores = notificadores; // array de lo que tenga disponible
  }

  alertar(mensaje) {
    for (const n of this.notificadores) {
      if (typeof n.enviarEmail === 'function')  n.enviarEmail(mensaje);
      if (typeof n.enviarSMS === 'function')    n.enviarSMS(mensaje);
      if (typeof n.enviarSlack === 'function')  n.enviarSlack(mensaje);
    }
  }
}

const alertas = new SistemaAlertas([
  new NotificadorEmail(),
  new NotificadorSlack(),
  // SMS no disponible en este contexto — no pasa nada
]);
```

## Señales de que estás violando ISP

- Una clase tiene métodos que lanzan `throw new Error('No implementado')` o `throw new Error('No soportado')`.
- Para añadir una nueva implementación hay que definir varios métodos vacíos que no aplican.
- Un cambio en un método que nunca usas rompe tu clase.
- Importas una dependencia pesada solo para cumplir una parte de su interfaz.

## Relación con otros principios SOLID

ISP trabaja de la mano con **LSP**: si una subclase no puede cumplir el contrato completo de la clase base (tiene que lanzar excepciones en métodos heredados), es señal de que la interfaz base es demasiado grande. Segregarla resuelve ambos problemas a la vez.

## Beneficios concretos

- **Bajo acoplamiento**: cambios en una parte de la interfaz no afectan a clases que no la usan.
- **Código más limpio**: sin métodos vacíos ni excepciones falsas.
- **Facilita el testing**: interfaces pequeñas son más fáciles de mockear con exactamente lo necesario.
