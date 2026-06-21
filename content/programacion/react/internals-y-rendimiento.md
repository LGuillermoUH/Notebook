---
title: "React Internals y Rendimiento"
description: "Virtual DOM, el reconciliador Fiber, cómo y cuándo React re-renderiza, React.memo, la prop key, Concurrent Mode, Suspense y code splitting."
topic: "React"
tags: ["react", "virtual-dom", "fiber", "reconciliation", "memo", "concurrent-mode", "suspense", "rendimiento"]
date: 2026-06-20
order: 3
---

## El Virtual DOM

El Virtual DOM no es magia — es una representación en memoria del árbol de componentes usando objetos JavaScript ordinarios. React lo usa para saber qué cambió antes de tocar el DOM real (que es caro).

```
Render de un componente:
  JSX  →  React.createElement()  →  objeto VDOM  →  comparación con VDOM anterior
                                                              ↓
                                                      solo las diferencias
                                                      se aplican al DOM real
```

```tsx
// El JSX que escribes:
const elemento = <div className="card"><h1>{titulo}</h1></div>

// Es azúcar sintáctico de:
const elemento = React.createElement('div', { className: 'card' },
  React.createElement('h1', null, titulo)
)

// Que produce un objeto VDOM:
{
  type: 'div',
  props: { className: 'card', children: { type: 'h1', props: { children: titulo } } },
  key: null,
  ref: null
}
```

---

## React Fiber — el reconciliador moderno

**Fiber** (introducido en React 16) es la reimplementación del algoritmo de reconciliación. El problema con el algoritmo original era que trabajaba de forma sincrónica y no podía interrumpirse — si había mucho que renderizar, el navegador no podía responder.

```
Algoritmo antiguo (Stack reconciler):
  Renderizar árbol completo de una sola vez
  → bloqueaba el hilo principal
  → UI sin respuesta durante renders pesados

Fiber reconciler:
  Divide el trabajo en unidades pequeñas ("fibers")
  → puede pausar, reanudar, priorizar o descartar trabajo
  → el navegador puede interrumpir para manejar input del usuario
```

### La estructura de un Fiber

Cada componente tiene asociado un "fiber node" — una estructura que React usa para rastrear el trabajo pendiente:

```
Fiber {
  type:      typeof componente (función, clase, 'div', etc.)
  key:       la prop key
  stateNode: la instancia del componente (para clases) o el DOM node (para elementos)
  child:     primer hijo
  sibling:   hermano siguiente
  return:    padre
  
  pendingProps:   props nuevas de este render
  memoizedProps:  props del render anterior
  memoizedState:  estado del render anterior (linked list de hooks)
  
  flags:     qué operaciones necesita (Placement, Update, Deletion)
  lanes:     prioridad de este work
}
```

### Las dos fases del trabajo de Fiber

```
FASE 1 — Render (puede interrumpirse):
  Atraviesa el árbol construyendo el "work in progress" tree
  Ejecuta las funciones de los componentes
  Calcula los efectos (qué cambió)
  → Esta fase puede ser pausada, reiniciada o descartada

FASE 2 — Commit (sincrónica, no puede interrumpirse):
  Aplica todos los cambios calculados al DOM real
  Ejecuta los useLayoutEffect
  Luego ejecuta los useEffect
  → Esta fase es corta y nunca se interrumpe
```

---

## Reconciliación — cuándo y por qué React re-renderiza

React re-renderiza un componente cuando:

```
1. Su propio estado cambia (setState / dispatch)
2. El contexto del que depende cambia
3. Su componente padre re-renderiza
   → por defecto, TODOS los hijos re-renderizan si el padre lo hace
   → aunque las props del hijo no hayan cambiado
```

```tsx
function Padre() {
  const [count, setCount] = useState(0)
  // Cada vez que count cambia, Padre y TODOS sus hijos re-renderizan
  return (
    <>
      <button onClick={() => setCount(c => c + 1)}>{count}</button>
      <HijoA />    {/* re-renderiza aunque no recibe props de count */}
      <HijoB />    {/* ídem */}
    </>
  )
}
```

### El algoritmo de diffing

React compara el árbol anterior con el nuevo aplicando dos heurísticas:

**1. Elementos de distinto tipo → destruir y recrear**

```tsx
// Si el tipo cambia, React destruye el subárbol y crea uno nuevo desde cero
// Antes:
<div><Contador /></div>

// Después:  
<span><Contador /></span>
// → div se destruye, Contador se desmonta, span se crea, Contador se monta de nuevo
// → el estado de Contador se pierde
```

**2. La prop `key` para listas — identidad de elementos**

```tsx
// ❌ Sin key o con key como índice — React no puede rastrear qué elemento es qué
{items.map((item, i) => <Item key={i} data={item} />)}
// Si se elimina el primer item, React cree que el elemento 0 cambió de datos,
// no que fue eliminado → re-renderiza todos

// ✅ Key estable y única — React sabe exactamente qué item es cuál
{items.map(item => <Item key={item.id} data={item} />)}
// Si se elimina el item con id="abc", React desmonta solo ese componente
// Los demás no se tocan

// ⚠️ El key también puede forzar un re-mount completo (para resetear estado)
// Cambiar el key de un componente lo desmonta y monta de nuevo
<FormularioEdicion key={articuloId} articulo={articulo} />
// Si articuloId cambia, el formulario se desmonta y monta fresh → estado limpio
```

---

## React.memo — evitar re-renders innecesarios

`React.memo` es un Higher Order Component que memoriza el resultado del render. Si las props no cambiaron (comparación superficial), React reutiliza el resultado anterior.

```tsx
// Sin memo: se re-renderiza cada vez que el padre lo hace
function ItemLista({ item }: { item: Item }) {
  return <li>{item.nombre}</li>
}

// Con memo: solo se re-renderiza si item cambia
const ItemListaMemo = React.memo(({ item }: { item: Item }) => {
  return <li>{item.nombre}</li>
})

// Comparación personalizada para casos con igualdad profunda
const ItemListaMemo = React.memo(
  ({ item }: { item: Item }) => <li>{item.nombre}</li>,
  (prevProps, nextProps) => prevProps.item.id === nextProps.item.id
  // retorna true → NO re-renderizar (son "iguales")
  // retorna false → re-renderizar
)
```

### El trío para eliminar re-renders: memo + useMemo + useCallback

```tsx
// Para que memo funcione, todas las props deben mantener su referencia
// Los objetos y funciones creados inline siempre son nuevas referencias

function Padre() {
  const [query, setQuery] = useState('')
  const [items, setItems] = useState<Item[]>([])

  // ❌ Nueva referencia en cada render del padre → memo del hijo no sirve
  const opciones = { limite: 50 }
  const handleEliminar = (id: string) => setItems(prev => prev.filter(i => i.id !== id))

  // ✅ Referencias estables
  const opciones     = useMemo(() => ({ limite: 50 }), [])
  const handleEliminar = useCallback(
    (id: string) => setItems(prev => prev.filter(i => i.id !== id)),
    []
  )

  return <ListaMemo items={items} opciones={opciones} onEliminar={handleEliminar} />
}

const ListaMemo = React.memo(({ items, opciones, onEliminar }: Props) => {
  // Solo re-renderiza si alguna de las tres props cambia de referencia
  return (...)
})
```

---

## Concurrent Mode y React 18

React 18 introdujo el renderizado concurrente: React puede interrumpir un render en curso si llega trabajo de mayor prioridad (como responder a un input del usuario).

### Automatic Batching

```tsx
// React 17: solo agrupa updates dentro de event handlers de React
// React 18: agrupa updates en CUALQUIER contexto (fetch callbacks, setTimeout, etc.)

// Antes (React 17): dos renders
setTimeout(() => {
  setCount(c => c + 1)   // render 1
  setFlag(f => !f)        // render 2
}, 1000)

// Ahora (React 18): un solo render (batching automático)
setTimeout(() => {
  setCount(c => c + 1)   // )
  setFlag(f => !f)        // } → un solo render
}, 1000)                  // )

// Optar fuera del batching (raro):
import { flushSync } from 'react-dom'
flushSync(() => setCount(c => c + 1))   // render inmediato
flushSync(() => setFlag(f => !f))        // otro render inmediato
```

### Suspense — carga declarativa

```tsx
// Suspense muestra un fallback mientras un componente hijo está "suspendido"
// Los componentes se suspenden lanzando una Promise (implementado por la librería de datos)

function PaginaArticulo({ id }: { id: string }) {
  return (
    <Suspense fallback={<EsqueletoArticulo />}>
      <Articulo id={id} />
    </Suspense>
  )
}

// Con React Query / SWR tienen soporte para Suspense:
function Articulo({ id }: { id: string }) {
  const { data } = useSuspenseQuery({   // lanza Promise si data no está lista
    queryKey: ['articulo', id],
    queryFn: () => api.getArticulo(id)
  })
  return <div>{data.titulo}</div>   // data siempre está disponible aquí
}

// Suspense anidado con error boundary
function App() {
  return (
    <ErrorBoundary fallback={<ErrorPage />}>
      <Suspense fallback={<SplashScreen />}>
        <Router>
          <Suspense fallback={<NavbarSkeleton />}>
            <Navbar />
          </Suspense>
          <Suspense fallback={<ContenidoSkeleton />}>
            <Contenido />
          </Suspense>
        </Router>
      </Suspense>
    </ErrorBoundary>
  )
}
```

### Code Splitting con lazy

```tsx
import { lazy, Suspense } from 'react'

// El componente se carga solo cuando se necesita (split de bundle)
const EditorRico = lazy(() => import('./EditorRico'))
const GraficoDatos = lazy(() => import('./GraficoDatos'))

function App() {
  const [mostrarEditor, setMostrarEditor] = useState(false)

  return (
    <div>
      <button onClick={() => setMostrarEditor(true)}>Abrir editor</button>

      {mostrarEditor && (
        <Suspense fallback={<div>Cargando editor...</div>}>
          <EditorRico />
        </Suspense>
      )}
    </div>
  )
}

// Con React Router — code splitting por ruta (el patrón más común)
const routes = [
  { path: '/',        Component: lazy(() => import('./pages/Home')) },
  { path: '/perfil',  Component: lazy(() => import('./pages/Perfil')) },
  { path: '/admin',   Component: lazy(() => import('./pages/Admin')) },
]
```

---

## Checklist de rendimiento

```
Antes de optimizar: medir con React DevTools Profiler

1. ¿Hay componentes que re-renderizan demasiado?
   → React.memo en componentes puros
   → useCallback para funciones que se pasan como props
   → useMemo para objetos/arrays que se pasan como props

2. ¿Hay cálculos costosos en el render?
   → useMemo para memorizar el resultado

3. ¿Hay listas largas?
   → Virtualización: react-window o @tanstack/virtual

4. ¿El bundle es grande?
   → Code splitting con lazy() + Suspense por ruta
   → Analizar con source-map-explorer o bundlephobia

5. ¿Los fetches son lentos o se repiten?
   → TanStack Query o RTK Query para caché y deduplicación

6. ¿Hay renders iniciales lentos?
   → useTransition para marcar updates no urgentes
   → useDeferredValue para versiones diferidas de valores

Regla de oro: no optimizar prematuramente. Medir primero, optimizar segundo.
```
