# STUDY BOOK — Guía del proyecto

## Stack

- **Astro 5.18** — generador de sitio estático
- **Tailwind CSS v4** + `@tailwindcss/vite`
- **Fuse.js 7** — búsqueda fuzzy del lado del cliente
- **pnpm** — gestor de paquetes

## Estructura del proyecto

```
content/
  {categoria}/
    {articulo}.md      ← los artículos viven aquí
src/
  content/config.ts    ← esquema del frontmatter (Zod)
  pages/
    index.astro        ← grid de categorías
    [category]/
      index.astro      ← lista de artículos de la categoría
      [...slug].astro  ← artículo con TOC, breadcrumbs, prev/next
    search-index.json.ts  ← endpoint estático para Fuse.js
  components/
    Search.astro       ← modal de búsqueda (Ctrl+K)
  utils/
    colors.ts          ← paleta de colores determinista por categoría
```

## URLs

| Ruta | Descripción |
|---|---|
| `/` | Grid de categorías |
| `/{categoria}` | Lista de artículos (agrupada por `topic` si hay varios) |
| `/{categoria}/{slug}` | Artículo individual con TOC lateral y nav prev/next |

La búsqueda se sirve desde `/search-index.json` como endpoint estático.

---

## Características de los archivos `.md` de contenido

### Ubicación obligatoria

Cada archivo debe vivir en `content/{categoria}/{articulo}.md`.  
- La **carpeta** define la categoría que aparece en la URL y en el grid.
- Los archivos directamente en `content/` (sin subcarpeta) son ignorados por el router.

### Nombre de archivo

Usa **kebab-case** en minúsculas:

```
javascript-fundamentos.md   → /programacion/javascript-fundamentos
algebra-lineal.md           → /matematicas/algebra-lineal
```

### Frontmatter

```yaml
---
title: "Título del artículo"          # REQUERIDO
description: "Resumen de una línea"   # opcional — aparece en listas y search
topic: "Subtema"                      # opcional — agrupa artículos dentro de la categoría
tags: ["etiqueta1", "etiqueta2"]      # opcional — mejora la búsqueda fuzzy
date: 2026-06-12                      # opcional — fecha ISO (coerce: acepta string)
order: 1                              # opcional — orden en la lista (menor = primero)
draft: false                          # opcional — si true, el artículo no se publica
---
```

**Reglas:**
- `title` es el único campo obligatorio.
- `tags` por defecto es `[]`; `draft` por defecto es `false`.
- `date` acepta formato ISO `YYYY-MM-DD`.
- `order` controla la posición relativa dentro de la categoría/topic.

### Cuerpo del artículo

- Usa encabezados desde `##` en adelante (`#` es el título de página, ya provisto por el layout).
- Incluye bloques de código con el lenguaje especificado (`` ```js ``, `` ```python ``, etc.) para el resaltado de sintaxis.
- Las tablas Markdown son soportadas y se estilizan automáticamente.
- El TOC lateral se genera de forma automática a partir de los `##` y `###` del archivo.

### Ejemplo mínimo

```yaml
---
title: "Closures en JavaScript"
description: "Qué son y cómo usarlos correctamente"
topic: "JavaScript"
tags: ["js", "funciones", "scope"]
date: 2026-06-12
order: 3
---

## Concepto

...
```

---

## Comandos frecuentes

```bash
pnpm dev       # servidor de desarrollo
pnpm build     # build de producción
pnpm preview   # previsualizar el build
```
