---
title: "Estado, Contexto y Redux"
description: "Cuándo usar useState, useReducer, Context API, Redux Toolkit o Zustand. Guía de decisión y patrones de gestión de estado en React."
topic: "React"
tags: ["react", "estado", "context", "redux", "redux-toolkit", "zustand", "state-management"]
date: 2026-06-20
order: 2
---

## El espectro de gestión de estado

No todo el estado necesita la misma solución. Elegir la herramienta incorrecta genera exceso de complejidad o re-renders innecesarios.

```
Alcance del estado → herramienta apropiada

Estado local de un componente        → useState / useReducer
Estado compartido entre pocos hijos  → prop drilling o lifting state up
Estado de UI de un árbol de componentes → Context API
Estado global de la aplicación       → Redux Toolkit / Zustand
Estado del servidor (caché de API)   → TanStack Query / SWR
```

---

## useState — el punto de partida

Para estado que vive en un solo componente y no necesita compartirse:

```tsx
// ✅ Correcto: estado local de un formulario
function FormularioPerfil() {
  const [nombre, setNombre] = useState('')
  const [bio, setBio] = useState('')
  const [enviando, setEnviando] = useState(false)

  const submit = async () => {
    setEnviando(true)
    await api.guardarPerfil({ nombre, bio })
    setEnviando(false)
  }

  return (/* ... */)
}
```

---

## Lifting State Up — compartir entre hermanos

Cuando dos componentes necesitan el mismo estado, sube el estado al ancestro común más cercano:

```tsx
// ❌ Dos componentes con estado propio que necesitan sincronizarse
function Filtro() {
  const [query, setQuery] = useState('')  // no accesible desde ListaResultados
}

// ✅ El padre posee el estado y lo pasa por props
function BuscadorPage() {
  const [query, setQuery] = useState('')  // vive aquí

  return (
    <>
      <Filtro query={query} onCambio={setQuery} />
      <ListaResultados query={query} />
    </>
  )
}
```

---

## Context API — estado compartido en un árbol

Context evita pasar props a través de múltiples niveles intermedios (prop drilling). No es un gestor de estado global — es un mecanismo de transporte.

### Implementación correcta con un custom hook

```tsx
// contexts/UsuarioContext.tsx
type Usuario = { id: string; nombre: string; rol: 'admin' | 'user' }

type UsuarioContextType = {
  usuario: Usuario | null
  login:  (credenciales: { email: string; password: string }) => Promise<void>
  logout: () => void
}

const UsuarioContext = createContext<UsuarioContextType | null>(null)

// Provider — encapsula la lógica
export function UsuarioProvider({ children }: { children: React.ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null)

  const login = useCallback(async (credenciales: { email: string; password: string }) => {
    const data = await api.login(credenciales)
    setUsuario(data.usuario)
    localStorage.setItem('token', data.token)
  }, [])

  const logout = useCallback(() => {
    setUsuario(null)
    localStorage.removeItem('token')
  }, [])

  return (
    <UsuarioContext.Provider value={{ usuario, login, logout }}>
      {children}
    </UsuarioContext.Provider>
  )
}

// Custom hook — no exponer el contexto directamente
export function useUsuario() {
  const ctx = useContext(UsuarioContext)
  if (!ctx) throw new Error('useUsuario debe usarse dentro de <UsuarioProvider>')
  return ctx
}

// En cualquier componente:
function NavBar() {
  const { usuario, logout } = useUsuario()
  return <nav>{usuario ? <button onClick={logout}>Salir</button> : <LoginBtn />}</nav>
}
```

### El problema de rendimiento del contexto

**Cada vez que el value del Provider cambia, todos los consumidores re-renderizan**, incluso si solo usaron una parte del valor.

```tsx
// ❌ Un solo contexto con datos que cambian a distinto ritmo
// Si el tema cambia, todos los consumidores de este contexto re-renderizan,
// incluso los que solo usan el usuario
const AppContext = createContext({ usuario, tema, configuracion })

// ✅ Separar por frecuencia de cambio
const UsuarioContext  = createContext(usuario)     // cambia: al login/logout
const TemaContext     = createContext(tema)         // cambia: cuando el usuario cambia el tema
const ConfigContext   = createContext(configuracion) // cambia: raramente

// Consumir solo lo que el componente necesita
function Boton() {
  const tema = useContext(TemaContext)  // solo re-renderiza si el tema cambia
  return <button className={tema}>...</button>
}
```

```tsx
// ✅ Separar el estado del dispatch (patrón para contextos con useReducer)
// El dispatch nunca cambia → los componentes que solo dispatchan no re-renderizan
const EstadoContext  = createContext<Estado>(estadoInicial)
const DispatchContext = createContext<React.Dispatch<Accion>>(() => {})

function Provider({ children }: { children: React.ReactNode }) {
  const [estado, dispatch] = useReducer(reducer, estadoInicial)
  return (
    <EstadoContext.Provider value={estado}>
      <DispatchContext.Provider value={dispatch}>
        {children}
      </DispatchContext.Provider>
    </EstadoContext.Provider>
  )
}

// Componente que solo actúa — no re-renderiza cuando cambia el estado
function BotonEliminar({ id }: { id: string }) {
  const dispatch = useContext(DispatchContext)  // dispatch es estable
  return <button onClick={() => dispatch({ type: 'ELIMINAR', id })}>✕</button>
}
```

### Cuándo Context es suficiente (y cuándo no)

```
✅ Context es suficiente cuando:
   - El estado cambia con poca frecuencia (usuario autenticado, tema, idioma)
   - El árbol de componentes que lo consume es limitado
   - No necesitas debuggear el historial de cambios de estado
   - No hay lógica asíncrona compleja

❌ Context no escala bien cuando:
   - El estado cambia frecuentemente (cada keystroke, cada scroll event)
   - Muchos componentes en partes distintas del árbol consumen el mismo estado
   - Necesitas middlewares, time-travel debugging, o redux-devtools
   - Tienes lógica asíncrona compleja (thunks, sagas)
```

---

## Redux Toolkit — estado global predecible

Redux Toolkit (RTK) es la forma moderna de Redux: elimina el boilerplate y añade Immer para mutaciones inmutables.

### Conceptos clave

```
Store     → la única fuente de verdad — un objeto JavaScript
Slice     → sección del store con su estado y reducers
Action    → { type: string, payload?: any } — describe qué ocurrió
Reducer   → función pura: (estado, accion) → nuevo estado
Dispatch  → función para enviar una acción al store
Selector  → función para leer una parte del store
```

### Crear un slice

```tsx
// store/pedidosSlice.ts
import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit'

type Pedido = { id: string; total: number; estado: string }
type Estado = { items: Pedido[]; cargando: boolean; error: string | null }

// Thunk asíncrono — para operaciones con API
export const cargarPedidos = createAsyncThunk(
  'pedidos/cargar',
  async (usuarioId: string, { rejectWithValue }) => {
    try {
      const data = await api.getPedidos(usuarioId)
      return data
    } catch (err: any) {
      return rejectWithValue(err.message)
    }
  }
)

const pedidosSlice = createSlice({
  name: 'pedidos',
  initialState: { items: [], cargando: false, error: null } as Estado,
  reducers: {
    // RTK usa Immer: puedes "mutar" el draft directamente
    eliminarPedido(state, action: PayloadAction<string>) {
      state.items = state.items.filter(p => p.id !== action.payload)
    },
    limpiarError(state) {
      state.error = null
    }
  },
  extraReducers: builder => {
    builder
      .addCase(cargarPedidos.pending,   state => { state.cargando = true })
      .addCase(cargarPedidos.fulfilled, (state, action) => {
        state.cargando = false
        state.items    = action.payload
      })
      .addCase(cargarPedidos.rejected,  (state, action) => {
        state.cargando = false
        state.error    = action.payload as string
      })
  }
})

export const { eliminarPedido, limpiarError } = pedidosSlice.actions
export default pedidosSlice.reducer
```

### Configurar el store

```tsx
// store/index.ts
import { configureStore } from '@reduxjs/toolkit'

export const store = configureStore({
  reducer: {
    pedidos:  pedidosSlice.reducer,
    usuario:  usuarioSlice.reducer,
    ui:       uiSlice.reducer,
  },
  middleware: getDefaultMiddleware =>
    getDefaultMiddleware().concat(apiMiddleware)
})

export type RootState    = ReturnType<typeof store.getState>
export type AppDispatch  = typeof store.dispatch

// Hooks tipados (mejor que useSelector/useDispatch directamente)
export const useAppSelector = useSelector.withTypes<RootState>()
export const useAppDispatch = useDispatch.withTypes<AppDispatch>()
```

### Selectors — leer del store con memoización

```tsx
// store/pedidosSelectors.ts
import { createSelector } from '@reduxjs/toolkit'

// Selector simple
export const selectPedidos = (state: RootState) => state.pedidos.items

// Selector memoizado — solo recalcula si los inputs cambian
export const selectPedidosPendientes = createSelector(
  [selectPedidos],
  pedidos => pedidos.filter(p => p.estado === 'pendiente')
)

export const selectTotalPendiente = createSelector(
  [selectPedidosPendientes],
  pedidos => pedidos.reduce((sum, p) => sum + p.total, 0)
)

// En el componente
function ResumenPendientes() {
  const total    = useAppSelector(selectTotalPendiente)
  const cantidad = useAppSelector(selectPedidosPendientes).length
  const dispatch = useAppDispatch()

  useEffect(() => {
    dispatch(cargarPedidos(usuarioId))
  }, [dispatch])

  return <div>{cantidad} pedidos por {total}€</div>
}
```

### RTK Query — caché de datos del servidor integrado

```tsx
// services/pedidosApi.ts
import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react'

export const pedidosApi = createApi({
  reducerPath: 'pedidosApi',
  baseQuery: fetchBaseQuery({ baseUrl: '/api' }),
  tagTypes: ['Pedido'],
  endpoints: builder => ({
    getPedidos: builder.query<Pedido[], void>({
      query: () => '/pedidos',
      providesTags: ['Pedido']
    }),
    crearPedido: builder.mutation<Pedido, Partial<Pedido>>({
      query: body => ({ url: '/pedidos', method: 'POST', body }),
      invalidatesTags: ['Pedido']  // invalida el caché de getPedidos al crear
    })
  })
})

export const { useGetPedidosQuery, useCrearPedidoMutation } = pedidosApi

// Uso en componente — fetch automático, caché, loading state
function ListaPedidos() {
  const { data, isLoading, error } = useGetPedidosQuery()
  const [crear, { isLoading: creando }] = useCrearPedidoMutation()

  if (isLoading) return <Spinner />
  if (error)     return <Error />
  return (
    <>
      {data?.map(p => <PedidoCard key={p.id} pedido={p} />)}
      <button onClick={() => crear({ total: 0 })} disabled={creando}>Nuevo</button>
    </>
  )
}
```

---

## Zustand — alternativa minimalista

Zustand es más simple que Redux. Sin actions, sin reducers, sin Provider. Ideal para apps medianas que no necesitan devtools de Redux.

```tsx
// store/useContadorStore.ts
import { create } from 'zustand'
import { devtools, persist } from 'zustand/middleware'

type ContadorStore = {
  count: number
  incrementar: () => void
  decrementar: () => void
  resetear:    () => void
}

export const useContadorStore = create<ContadorStore>()(
  devtools(       // integración con Redux DevTools
    persist(      // persistir en localStorage
      (set, get) => ({
        count: 0,
        incrementar: () => set(state => ({ count: state.count + 1 }), false, 'incrementar'),
        decrementar: () => set(state => ({ count: state.count - 1 }), false, 'decrementar'),
        resetear:    () => set({ count: 0 }, false, 'resetear'),
      }),
      { name: 'contador-storage' }
    )
  )
)

// Uso — sin Provider, directamente en cualquier componente
function Contador() {
  const { count, incrementar, decrementar } = useContadorStore()
  // ✅ Solo se suscribe a count — no re-renderiza si otras partes del store cambian
  return (
    <div>
      <button onClick={decrementar}>-</button>
      <span>{count}</span>
      <button onClick={incrementar}>+</button>
    </div>
  )
}

// Selector — para rendimiento
const count = useContadorStore(state => state.count)  // solo re-renderiza si count cambia
```

---

## Guía de decisión

```
¿El estado es local a un componente?
└─ useState / useReducer

¿El estado lo necesitan pocos componentes cercanos?
└─ Lifting state up (subirlo al padre común)

¿El estado cambia poco frecuentemente (tema, idioma, usuario)?
└─ Context API con separación de contextos

¿El estado es principalmente datos del servidor (API)?
└─ TanStack Query o RTK Query (caché, refetch, invalidación)

¿El estado es global, cambia frecuentemente, o necesitas devtools?
└─ Redux Toolkit (equipos grandes, apps complejas)
└─ Zustand (equipos pequeños, preferencia por simplicidad)
```
