---
title: "S — Single Responsibility Principle"
description: "Una clase debe tener una sola razón para cambiar. Si hace demasiadas cosas, cualquier cambio la puede romper."
topic: "SOLID"
tags: ["solid", "srp", "responsabilidad", "cohesión"]
date: 2026-06-12
order: 1
---

## La idea central

> *Una clase debe tener una sola razón para cambiar.*

Si una clase maneja la lógica de negocio, el acceso a la base de datos y el formateo de respuestas HTTP al mismo tiempo, tiene **tres razones para cambiar**. Eso significa tres fuentes de bugs cada vez que se toca.

SRP no dice que una clase deba tener un solo método. Dice que todo lo que hace debe apuntar a **una única responsabilidad coherente**.

## Ejemplo: clase que viola SRP

```javascript
class Usuario {
  constructor(nombre, email) {
    this.nombre = nombre;
    this.email  = email;
  }

  // Responsabilidad 1: lógica de negocio
  validarEmail() {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.email);
  }

  // Responsabilidad 2: persistencia
  guardarEnDB() {
    db.query(`INSERT INTO usuarios VALUES ('${this.nombre}', '${this.email}')`);
  }

  // Responsabilidad 3: presentación / notificaciones
  enviarEmailBienvenida() {
    mailer.send({
      to:      this.email,
      subject: 'Bienvenido',
      body:    `Hola ${this.nombre}, gracias por registrarte.`,
    });
  }

  // Responsabilidad 4: formato de salida
  toJSON() {
    return JSON.stringify({ nombre: this.nombre, email: this.email });
  }
}
```

Si el equipo de diseño cambia la plantilla del email, hay que tocar `Usuario`. Si el DBA cambia el esquema, hay que tocar `Usuario`. Si el frontend pide otro formato JSON, hay que tocar `Usuario`. Un solo cambio puede romper cosas aparentemente no relacionadas.

## Ejemplo: aplicando SRP

```javascript
// Responsabilidad 1: solo modela al usuario
class Usuario {
  constructor(nombre, email) {
    this.nombre = nombre;
    this.email  = email;
  }

  esEmailValido() {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.email);
  }
}

// Responsabilidad 2: solo persiste usuarios
class UsuarioRepositorio {
  guardar(usuario) {
    db.query(
      'INSERT INTO usuarios (nombre, email) VALUES (?, ?)',
      [usuario.nombre, usuario.email]
    );
  }

  buscarPorEmail(email) {
    return db.query('SELECT * FROM usuarios WHERE email = ?', [email]);
  }
}

// Responsabilidad 3: solo envía notificaciones
class UsuarioMailer {
  enviarBienvenida(usuario) {
    mailer.send({
      to:      usuario.email,
      subject: 'Bienvenido',
      body:    `Hola ${usuario.nombre}, gracias por registrarte.`,
    });
  }
}

// Orquestación en un servicio o caso de uso
class RegistrarUsuario {
  constructor(repositorio, mailer) {
    this.repositorio = repositorio;
    this.mailer      = mailer;
  }

  ejecutar(nombre, email) {
    const usuario = new Usuario(nombre, email);
    if (!usuario.esEmailValido()) throw new Error('Email inválido');
    this.repositorio.guardar(usuario);
    this.mailer.enviarBienvenida(usuario);
    return usuario;
  }
}
```

Ahora cada clase cambia por **una sola razón**: `Usuario` cambia si la lógica de dominio cambia, `UsuarioRepositorio` si cambia la DB, `UsuarioMailer` si cambia la plantilla.

## Señales de que estás violando SRP

- El nombre de la clase usa "y" o "o": `GestorDeUsuariosYEmails`.
- La clase tiene imports de capas muy distintas: ORM, librerías de email, formateadores HTTP.
- Cambiar el formato de salida obliga a tocar lógica de negocio.
- Los tests de la clase requieren mockear cosas sin relación entre sí.

## Beneficios concretos

- **Testabilidad**: cada clase se puede probar de forma aislada con mocks mínimos.
- **Reutilización**: `UsuarioMailer` puede usarse también para enviar otras notificaciones.
- **Legibilidad**: abrir un archivo ya te dice exactamente qué hace.
- **Cambios localizados**: modificar la capa de DB no toca la lógica de negocio.
