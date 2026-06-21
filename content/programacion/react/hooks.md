---
title: "Hooks en React"
description: "useState, useEffect, useRef, useMemo, useCallback, useReducer, useContext, custom hooks y los hooks de React 18 — cuándo y cómo usar cada uno."
topic: "React"
tags: ["react", "hooks", "usestate", "useeffect", "useref", "usememo", "usecallback", "usereducer", "custom-hooks"]
date: 2026-06-20
order: 1
---

## Las reglas de los hooks

Antes de ver cada hook, las dos reglas que nunca se pueden romper:

```
1. Solo llamar hooks en el nivel superior del componente.
   ❌ Dentro de un if, un loop o una función anidada.
   ✅ Siempre en el mismo orden, siempre en el nivel superior.

2. Solo llamar hooks desde componentes funcionales o custom hooks.
   ❌ Desde funciones utilitarias normales.
   ✅ Desde componentes o desde hooks que empiecen con "use".

El motivo: React identifica cada hook por su posición en el array interno
de hooks del componente. Si el orden cambia entre renders, React pierde
la asociación entre el valor guardado y el hook que lo pidió.
```

---

## useState — estado local simple

```tsx
const [valor, setValor] = useState<T>(valorInicial)
```

### El updater funcional — la trampa más común

```tsx
// ❌ Problema: si se llama múltiples veces seguidas,
// React agrupa los updates y todos leen el mismo valor "viejo"
const incrementar = () => {
  setContador(contador + 1)  // lee el valor actual del closure
  setContador(contador + 1)  // lee el MISMO valor, no el incrementado
  // resultado: +1, no +2
}

// ✅ Updater funcional: React garantiza que recibe el estado más reciente
const incrementar = () => {
  setContador(prev => prev + 1)
  setContador(prev => prev + 1)  // recibe el resultado del anterior
  // resultado: +2
}

// Usar updater funcional siempre que el nuevo estado dependa del anterior
```

### Estado inicial costoso — lazy initialization

```tsx
// ❌ La función se ejecuta en cada render aunque sea ignorada tras el primero
const [lista, setLista] = useState(calcularListaInicial())  // llamada en cada render

// ✅ Lazy init: React solo llama la función en el primer render
const [lista, setLista] = useState(() => calcularListaInicial())
```

### Estado con objetos — no mutar, siempre crear nuevo

```tsx
const [usuario, setUsuario] = useState({ nombre: 'Ana', edad: 28 })

// ❌ Mutación directa — React no detecta el cambio (misma referencia)
usuario.edad = 29
setUsuario(usuario)

// ✅ Crear nuevo objeto
setUsuario(prev => ({ ...prev, edad: 29 }))
```

---

## useEffect — sincronizar con el mundo exterior

`useEffect` no es un "ciclo de vida". Es una forma de sincronizar el componente con algo externo: una API, un event listener, un timer, un WebSocket.

```tsx
useEffect(() => {
  // setup: código que sincroniza
  return () => {
    // cleanup: deshace lo que hizo setup
  }
}, [dependencias])
```

### El array de dependencias

```tsx
useEffect(() => { ... })           // sin array → corre después de CADA render (raro usarlo)
useEffect(() => { ... }, [])       // array vacío → solo en mount y unmount
useEffect(() => { ... }, [id])     // corre cuando `id` cambia
useEffect(() => { ... }, [a, b])   // corre cuando `a` O `b` cambian
```

### Patrones comunes con cleanup

```tsx
// Fetch con cancelación (AbortController)
useEffect(() => {
  const controller = new AbortController()

  fetch(`/api/usuarios/${id}`, { signal: controller.signal })
    .then(r => r.json())
    .then(data => setUsuario(data))
    .catch(err => {
      if (err.name !== 'AbortError') setError(err)
    })

  return () => controller.abort()  // cancela si el id cambia o el componente se desmonta
}, [id])

// Event listener con cleanup
useEffect(() => {
  const handler = (e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose()
  }
  window.addEventListener('keydown', handler)
  return () => window.removeEventListener('keydown', handler)
}, [onClose])

// Intervalo con cleanup
useEffect(() => {
  const id = setInterval(() => setTick(t => t + 1), 1000)
  return () => clearInterval(id)
}, [])

// WebSocket
useEffect(() => {
  const ws = new WebSocket(`wss://api.ejemplo.com/stream/${roomId}`)
  ws.onmessage = e => setMensajes(prev => [...prev, JSON.parse(e.data)])
  ws.onerror   = e => setError('Conexión perdida')
  return () => ws.close()
}, [roomId])
```

### useEffect NO es para derivar estado

```tsx
// ❌ useEffect para calcular un valor derivado — anti-patrón
const [items, setItems] = useState([...])
const [filtrados, setFiltrados] = useState([])
useEffect(() => {
  setFiltrados(items.filter(i => i.activo))  // render extra innecesario
}, [items])

// ✅ Calcular inline durante el render — sin efecto, sin estado extra
const filtrados = items.filter(i => i.activo)  // se recalcula si `items` cambia
```

---

## useRef — referencias sin re-render

`useRef` devuelve un objeto `{ current: valor }` que persiste entre renders. Cambiar `current` **no causa un re-render**.

```tsx
const ref = useRef<T>(valorInicial)
ref.current  // leer
ref.current = nuevoValor  // escribir — no re-renderiza
```

### Dos usos distintos

**1. Referenciar un nodo DOM:**

```tsx
function CampoAutoFocus() {
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  return <input ref={inputRef} />
}
```

**2. Guardar un valor mutable que no necesita re-render:**

```tsx
// Timer ID — no necesito re-renderizar cuando cambia
const timerId = useRef<ReturnType<typeof setTimeout> | null>(null)

const iniciarTimer = () => {
  timerId.current = setTimeout(() => console.log('tick'), 1000)
}
const cancelarTimer = () => {
  if (timerId.current) clearTimeout(timerId.current)
}

// Valor anterior de una prop (para comparar)
function Componente({ valor }: { valor: number }) {
  const valorAnterior = useRef(valor)
  useEffect(() => { valorAnterior.current = valor })

  return <div>Antes: {valorAnterior.current} | Ahora: {valor}</div>
}

// Flag para saber si es el primer render
const esPrimerRender = useRef(true)
useEffect(() => {
  if (esPrimerRender.current) {
    esPrimerRender.current = false
    return  // no ejecutar en el primer render
  }
  console.log('valor cambió:', valor)
}, [valor])
```

---

## useMemo — memorizar valores costosos

```tsx
const valorMemoizado = useMemo(() => calcularAlgoCostoso(a, b), [a, b])
```

Solo recalcula cuando cambia alguna dependencia. Para todo lo demás, devuelve el valor cacheado.

```tsx
// ❌ Calcular en cada render — costoso si `datos` es grande
function Tabla({ datos, filtro }: Props) {
  const datosFiltrados = datos.filter(d => d.nombre.includes(filtro))
  // si el padre re-renderiza por cualquier razón, esto se ejecuta siempre
}

// ✅ Solo recalcular cuando cambian datos o filtro
function Tabla({ datos, filtro }: Props) {
  const datosFiltrados = useMemo(
    () => datos.filter(d => d.nombre.includes(filtro)),
    [datos, filtro]
  )
}
```

### Cuándo useMemo vale la pena

```tsx
// ✅ Cálculos genuinamente costosos (>1ms según el profiler)
const resultado = useMemo(() => calcularFFT(señal), [señal])

// ✅ Referencia estable para un objeto/array que se pasa a un componente memo'd
const config = useMemo(() => ({ theme: 'dark', lang: 'es' }), [])
// sin useMemo: nuevo objeto en cada render → el hijo siempre se re-renderiza

// ❌ No vale la pena — el overhead de useMemo es mayor que el cálculo
const texto = useMemo(() => nombre.toUpperCase(), [nombre])  // trivial, no memoizar
```

---

## useCallback — memorizar funciones

```tsx
const fnMemoizada = useCallback(() => { ... }, [dependencias])
```

Retorna la misma referencia de función entre renders, siempre que las dependencias no cambien.

```tsx
// Sin useCallback: nueva función en cada render del padre
// → hijo con React.memo se re-renderiza de todas formas (nueva referencia)

function Padre() {
  const [count, setCount] = useState(0)

  // ❌ Nueva función cada vez que Padre re-renderiza
  const handleClick = () => console.log('click')

  // ✅ Misma referencia si las dependencias no cambian
  const handleClick = useCallback(() => {
    console.log('click')
    setCount(c => c + 1)
  }, [])  // sin dependencias — nunca cambia

  return <HijoMemo onClic={handleClick} />
}

const HijoMemo = React.memo(({ onClic }: { onClic: () => void }) => {
  console.log('Hijo renderizado')
  return <button onClick={onClic}>Click</button>
})
// Sin useCallback: Hijo se re-renderiza cada vez que Padre lo hace
// Con useCallback: Hijo solo se re-renderiza si onClic cambia (nunca en este caso)
```

### useMemo vs useCallback

```tsx
// Son equivalentes — useCallback es azúcar sintáctico de useMemo para funciones
useCallback(fn, deps)
// es igual a:
useMemo(() => fn, deps)
```

---

## useReducer — estado complejo con lógica centralizada

Cuando el estado tiene múltiples subvalores relacionados o la lógica de actualización es compleja, `useReducer` es más claro que múltiples `useState`.

```tsx
type Estado = {
  items: Item[]
  cargando: boolean
  error: string | null
}

type Accion =
  | { type: 'CARGAR_INICIO' }
  | { type: 'CARGAR_EXITO'; payload: Item[] }
  | { type: 'CARGAR_ERROR'; payload: string }
  | { type: 'ELIMINAR'; id: string }

function reducer(estado: Estado, accion: Accion): Estado {
  switch (accion.type) {
    case 'CARGAR_INICIO':
      return { ...estado, cargando: true, error: null }
    case 'CARGAR_EXITO':
      return { ...estado, cargando: false, items: accion.payload }
    case 'CARGAR_ERROR':
      return { ...estado, cargando: false, error: accion.payload }
    case 'ELIMINAR':
      return { ...estado, items: estado.items.filter(i => i.id !== accion.id) }
    default:
      return estado
  }
}

function ListaItems() {
  const [estado, dispatch] = useReducer(reducer, {
    items: [],
    cargando: false,
    error: null
  })

  useEffect(() => {
    dispatch({ type: 'CARGAR_INICIO' })
    fetch('/api/items')
      .then(r => r.json())
      .then(data => dispatch({ type: 'CARGAR_EXITO', payload: data }))
      .catch(err => dispatch({ type: 'CARGAR_ERROR', payload: err.message }))
  }, [])

  if (estado.cargando) return <Spinner />
  if (estado.error)    return <Error msg={estado.error} />
  return (
    <ul>
      {estado.items.map(item => (
        <li key={item.id}>
          {item.nombre}
          <button onClick={() => dispatch({ type: 'ELIMINAR', id: item.id })}>✕</button>
        </li>
      ))}
    </ul>
  )
}
```

---

## useContext — consumir contexto

```tsx
const valor = useContext(MiContexto)
```

Permite leer el valor del contexto más cercano sin prop drilling. Se combina con un Provider que envuelve el árbol.

```tsx
// Crear el contexto con tipo
const TemaContexto = createContext<'claro' | 'oscuro'>('claro')

// Provider en el nivel superior
function App() {
  const [tema, setTema] = useState<'claro' | 'oscuro'>('claro')
  return (
    <TemaContexto.Provider value={tema}>
      <Layout />
    </TemaContexto.Provider>
  )
}

// Consumir en cualquier componente del árbol — sin pasar props
function Boton() {
  const tema = useContext(TemaContexto)
  return <button className={`btn-${tema}`}>Click</button>
}
```

---

## Hooks de React 18

### useTransition — marcar updates como no urgentes

```tsx
const [isPending, startTransition] = useTransition()

// La búsqueda actualiza la UI de forma urgente (input),
// pero el filtrado de resultados (costoso) es no urgente
const [query, setQuery] = useState('')
const [resultados, setResultados] = useState(listaCompleta)

const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
  setQuery(e.target.value)  // urgente: actualizar el input inmediatamente

  startTransition(() => {
    setResultados(listaCompleta.filter(i => i.nombre.includes(e.target.value)))
    // no urgente: React puede interrumpirlo si llega otro input
  })
}

return (
  <>
    <input value={query} onChange={handleChange} />
    {isPending && <Spinner />}
    <Lista items={resultados} />
  </>
)
```

### useDeferredValue — versión "retrasada" de un valor

```tsx
// Alternativa a useTransition cuando no controlas el setter del estado
const [query, setQuery] = useState('')
const queryDiferida = useDeferredValue(query)
// queryDiferida se actualiza con menor prioridad que query
// → el input responde inmediatamente, los resultados filtrados van detrás

const resultados = useMemo(
  () => lista.filter(i => i.nombre.includes(queryDiferida)),
  [queryDiferida]
)
```

### useId — IDs únicos y estables entre servidor y cliente

```tsx
// Para accesibilidad: asociar labels con inputs de forma segura en SSR
function CampoFormulario({ label }: { label: string }) {
  const id = useId()
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <input id={id} />
    </>
  )
}
// React garantiza que el id es el mismo en server-side y client-side (evita hydration mismatch)
```

---

## Custom Hooks — extraer lógica reutilizable

Un custom hook es una función que empieza con `use` y puede llamar otros hooks. No es magia — es composición.

```tsx
// useLocalStorage — sincroniza estado con localStorage
function useLocalStorage<T>(clave: string, valorInicial: T) {
  const [valor, setValor] = useState<T>(() => {
    try {
      const item = window.localStorage.getItem(clave)
      return item ? JSON.parse(item) : valorInicial
    } catch {
      return valorInicial
    }
  })

  const guardar = useCallback((nuevoValor: T | ((prev: T) => T)) => {
    setValor(prev => {
      const valor = nuevoValor instanceof Function ? nuevoValor(prev) : nuevoValor
      window.localStorage.setItem(clave, JSON.stringify(valor))
      return valor
    })
  }, [clave])

  return [valor, guardar] as const
}

// useFetch — fetch con estados de carga y error
function useFetch<T>(url: string) {
  const [estado, dispatch] = useReducer(
    (s: { data: T | null; cargando: boolean; error: string | null }, a: any) => ({ ...s, ...a }),
    { data: null, cargando: true, error: null }
  )

  useEffect(() => {
    const controller = new AbortController()
    dispatch({ cargando: true, error: null })

    fetch(url, { signal: controller.signal })
      .then(r => r.json())
      .then(data => dispatch({ data, cargando: false }))
      .catch(err => {
        if (err.name !== 'AbortError')
          dispatch({ error: err.message, cargando: false })
      })

    return () => controller.abort()
  }, [url])

  return estado
}

// useDebounce — retrasar un valor (útil para búsqueda)
function useDebounce<T>(valor: T, delay: number): T {
  const [valorDebounced, setValorDebounced] = useState(valor)

  useEffect(() => {
    const timer = setTimeout(() => setValorDebounced(valor), delay)
    return () => clearTimeout(timer)
  }, [valor, delay])

  return valorDebounced
}

// Uso:
function Buscador() {
  const [query, setQuery] = useState('')
  const queryDebounced = useDebounce(query, 300)  // solo busca 300ms después del último teclazo
  const { data, cargando } = useFetch(`/api/buscar?q=${queryDebounced}`)
  ...
}
```

---

## Tabla de referencia rápida

| Hook | Para qué | Re-renderiza al cambiar |
|---|---|---|
| `useState` | Estado local simple | Sí |
| `useReducer` | Estado complejo / múltiples acciones | Sí |
| `useEffect` | Sincronizar con exterior (fetch, events, timers) | No |
| `useRef` | DOM refs / valores mutables sin re-render | No |
| `useMemo` | Memorizar cálculo costoso | No |
| `useCallback` | Memorizar función para hijos memo'd | No |
| `useContext` | Leer valor del contexto | Sí (cuando el contexto cambia) |
| `useTransition` | Marcar update como no urgente (React 18) | No |
| `useDeferredValue` | Versión retrasada de un valor (React 18) | No |
| `useId` | IDs únicos seguros en SSR | No |
