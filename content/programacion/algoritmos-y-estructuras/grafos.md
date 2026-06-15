---
title: "Grafos"
description: "BFS, DFS, Dijkstra, Bellman-Ford, Floyd-Warshall, topological sort y spanning trees: implementación completa en C#."
topic: "Algoritmos"
tags: ["grafo", "bfs", "dfs", "dijkstra", "topological-sort", "spanning-tree"]
date: 2026-06-12
order: 5
---

## Qué es un grafo

Un grafo G = (V, E) es un conjunto de **vértices** (nodos) V conectados por **aristas** (edges) E.

```
Terminología:
  Dirigido (directed): las aristas tienen dirección (A → B ≠ B → A)
  No dirigido: la arista (A,B) es la misma que (B,A)
  Ponderado (weighted): cada arista tiene un costo/peso
  Acíclico: no hay ciclos
  Conexo: hay camino entre cualquier par de nodos
  DAG: Directed Acyclic Graph — grafo dirigido sin ciclos

Aplicaciones:
  Redes sociales, mapas, dependencias de compilación, rutas de red,
  scheduling de tareas, análisis de código (call graphs)
```

## Representaciones

### Lista de adyacencia (la más usada)

```csharp
// O(V + E) en espacio — eficiente cuando el grafo es disperso (pocas aristas)
public class Grafo
{
    private readonly Dictionary<int, List<(int destino, int peso)>> _adj = new();
    public int NumVertices { get; }

    public Grafo(int n)
    {
        NumVertices = n;
        for (int i = 0; i < n; i++) _adj[i] = [];
    }

    // Agregar arista dirigida
    public void AgregarArista(int origen, int destino, int peso = 1)
        => _adj[origen].Add((destino, peso));

    // Para grafo no dirigido, agregar en ambas direcciones
    public void AgregarAristaNoDirigida(int u, int v, int peso = 1)
    {
        _adj[u].Add((v, peso));
        _adj[v].Add((u, peso));
    }

    public IEnumerable<(int destino, int peso)> Vecinos(int v) => _adj[v];
}
```

### Matriz de adyacencia

```csharp
// O(V²) en espacio — eficiente para grafos densos y para verificar si existe una arista
int[,] adj = new int[n, n]; // adj[i,j] = peso de i→j, 0 si no hay arista

// Ventaja: verificar si existe arista (u,v) es O(1)
bool HayArista(int u, int v) => adj[u, v] != 0;

// Desventaja: V=1000 → 1.000.000 celdas aunque solo haya 1000 aristas
```

## BFS — Breadth-First Search

Explora nivel a nivel, usando una Queue. Encuentra el **camino más corto** en grafos no ponderados (mínimo número de aristas).

```csharp
// O(V + E)
int[] BFS(Grafo g, int inicio)
{
    var visitado = new bool[g.NumVertices];
    var distancia = new int[g.NumVertices];
    Array.Fill(distancia, -1);

    var queue = new Queue<int>();
    queue.Enqueue(inicio);
    visitado[inicio] = true;
    distancia[inicio] = 0;

    while (queue.Count > 0)
    {
        int u = queue.Dequeue();
        foreach (var (v, _) in g.Vecinos(u))
        {
            if (!visitado[v])
            {
                visitado[v] = true;
                distancia[v] = distancia[u] + 1;
                queue.Enqueue(v);
            }
        }
    }
    return distancia; // distancia[i] = distancia mínima desde inicio a i, -1 si no alcanzable
}

// BFS con reconstrucción de camino
List<int> CaminoBFS(Grafo g, int inicio, int fin)
{
    var padre = new int[g.NumVertices];
    Array.Fill(padre, -1);
    var visitado = new bool[g.NumVertices];

    var queue = new Queue<int>();
    queue.Enqueue(inicio);
    visitado[inicio] = true;

    while (queue.Count > 0)
    {
        int u = queue.Dequeue();
        if (u == fin) break;
        foreach (var (v, _) in g.Vecinos(u))
        {
            if (!visitado[v])
            {
                visitado[v] = true;
                padre[v] = u;
                queue.Enqueue(v);
            }
        }
    }

    // Reconstruir camino desde fin hasta inicio
    if (!visitado[fin]) return []; // sin camino
    var camino = new List<int>();
    for (int nodo = fin; nodo != -1; nodo = padre[nodo])
        camino.Add(nodo);
    camino.Reverse();
    return camino;
}
```

### Aplicaciones de BFS

- Encontrar el camino más corto en laberintos y mapas con casillas
- Descubrir todos los nodos a distancia k de la raíz
- Verificar si un grafo es bipartito
- Web crawling (explorar enlaces nivel por nivel)
- Sincronización de peers en P2P

## DFS — Depth-First Search

Explora tan profundo como sea posible antes de retroceder. Usa recursión (o un Stack explícito).

```csharp
// O(V + E)
void DFS(Grafo g, int inicio)
{
    var visitado = new bool[g.NumVertices];
    DFSRecursivo(g, inicio, visitado);
}

void DFSRecursivo(Grafo g, int u, bool[] visitado)
{
    visitado[u] = true;
    Console.Write($"{u} ");

    foreach (var (v, _) in g.Vecinos(u))
        if (!visitado[v])
            DFSRecursivo(g, v, visitado);
}

// DFS iterativo — evita stack overflow en grafos muy profundos
void DFSIterativo(Grafo g, int inicio)
{
    var visitado = new bool[g.NumVertices];
    var stack = new Stack<int>();
    stack.Push(inicio);

    while (stack.Count > 0)
    {
        int u = stack.Pop();
        if (visitado[u]) continue;
        visitado[u] = true;
        Console.Write($"{u} ");

        foreach (var (v, _) in g.Vecinos(u))
            if (!visitado[v])
                stack.Push(v);
    }
}

// DFS con timestamps — útil para detectar aristas de árbol/retroceso/avance/cruce
void DFSConTiempos(Grafo g, int u, bool[] visitado, int[] inicio, int[] fin, ref int tiempo)
{
    visitado[u] = true;
    inicio[u] = ++tiempo;

    foreach (var (v, _) in g.Vecinos(u))
        if (!visitado[v])
            DFSConTiempos(g, v, visitado, inicio, fin, ref tiempo);

    fin[u] = ++tiempo;
}
```

### Detección de ciclos

```csharp
// En grafo dirigido: buscar aristas de retroceso (back edges)
bool TieneCicloDirigido(Grafo g)
{
    var color = new int[g.NumVertices]; // 0=blanco, 1=gris(en stack), 2=negro(terminado)

    bool DFS(int u)
    {
        color[u] = 1; // gris — en la ruta actual
        foreach (var (v, _) in g.Vecinos(u))
        {
            if (color[v] == 1) return true; // arista de retroceso → ciclo
            if (color[v] == 0 && DFS(v)) return true;
        }
        color[u] = 2; // negro — completado
        return false;
    }

    for (int i = 0; i < g.NumVertices; i++)
        if (color[i] == 0 && DFS(i)) return true;
    return false;
}

// En grafo no dirigido: si DFS visita un nodo ya visitado que no es el padre
bool TieneCicloNoDirigido(Grafo g)
{
    var visitado = new bool[g.NumVertices];

    bool DFS(int u, int padre)
    {
        visitado[u] = true;
        foreach (var (v, _) in g.Vecinos(u))
        {
            if (!visitado[v]) { if (DFS(v, u)) return true; }
            else if (v != padre) return true; // back edge
        }
        return false;
    }

    for (int i = 0; i < g.NumVertices; i++)
        if (!visitado[i] && DFS(i, -1)) return true;
    return false;
}
```

## Topological Sort (Ordenamiento topológico)

Solo aplica a DAGs. El resultado es un orden lineal de los vértices tal que si hay arista u→v, u aparece antes que v. Útil para scheduling de tareas con dependencias.

```csharp
// Algoritmo de Kahn — basado en BFS
List<int> OrdenamientoTopologicoKahn(Grafo g)
{
    var inGrado = new int[g.NumVertices];
    for (int u = 0; u < g.NumVertices; u++)
        foreach (var (v, _) in g.Vecinos(u))
            inGrado[v]++;

    var queue = new Queue<int>();
    for (int i = 0; i < g.NumVertices; i++)
        if (inGrado[i] == 0) queue.Enqueue(i); // nodos sin dependencias

    var orden = new List<int>();
    while (queue.Count > 0)
    {
        int u = queue.Dequeue();
        orden.Add(u);
        foreach (var (v, _) in g.Vecinos(u))
        {
            inGrado[v]--;
            if (inGrado[v] == 0) queue.Enqueue(v);
        }
    }

    if (orden.Count != g.NumVertices)
        throw new InvalidOperationException("El grafo tiene ciclos");
    return orden;
}

// Algoritmo DFS — usando tiempos de finalización
List<int> OrdenamientoTopologicoDFS(Grafo g)
{
    var visitado = new bool[g.NumVertices];
    var resultado = new Stack<int>();

    void DFS(int u)
    {
        visitado[u] = true;
        foreach (var (v, _) in g.Vecinos(u))
            if (!visitado[v]) DFS(v);
        resultado.Push(u); // apilar DESPUÉS de explorar todos los vecinos
    }

    for (int i = 0; i < g.NumVertices; i++)
        if (!visitado[i]) DFS(i);

    return resultado.ToList(); // en orden topológico
}
```

## Dijkstra — camino más corto con pesos positivos

```
Precondición: todos los pesos deben ser ≥ 0.
Complejidad: O((V + E) log V) con priority queue.
```

```csharp
// Camino más corto desde 'inicio' a todos los demás vértices
int[] Dijkstra(Grafo g, int inicio)
{
    var dist = new int[g.NumVertices];
    Array.Fill(dist, int.MaxValue);
    dist[inicio] = 0;

    // (distancia, nodo) — min-heap por distancia
    var pq = new PriorityQueue<int, int>();
    pq.Enqueue(inicio, 0);

    while (pq.Count > 0)
    {
        pq.TryDequeue(out int u, out int distU);

        // Si ya encontramos un camino más corto, ignorar esta entrada obsoleta
        if (distU > dist[u]) continue;

        foreach (var (v, peso) in g.Vecinos(u))
        {
            int nuevaDist = dist[u] + peso;
            if (nuevaDist < dist[v])
            {
                dist[v] = nuevaDist;
                pq.Enqueue(v, nuevaDist); // pueden quedar entradas obsoletas — el check de arriba las filtra
            }
        }
    }
    return dist;
}

// Con reconstrucción de camino
(int[] dist, int[] padre) DijkstraConCamino(Grafo g, int inicio)
{
    var dist  = new int[g.NumVertices];
    var padre = new int[g.NumVertices];
    Array.Fill(dist,  int.MaxValue);
    Array.Fill(padre, -1);
    dist[inicio] = 0;

    var pq = new PriorityQueue<int, int>();
    pq.Enqueue(inicio, 0);

    while (pq.Count > 0)
    {
        pq.TryDequeue(out int u, out int distU);
        if (distU > dist[u]) continue;

        foreach (var (v, peso) in g.Vecinos(u))
        {
            if (dist[u] + peso < dist[v])
            {
                dist[v]  = dist[u] + peso;
                padre[v] = u;
                pq.Enqueue(v, dist[v]);
            }
        }
    }
    return (dist, padre);
}

List<int> ReconstruirCamino(int[] padre, int inicio, int fin)
{
    var camino = new List<int>();
    for (int n = fin; n != -1; n = padre[n]) camino.Add(n);
    camino.Reverse();
    return camino[0] == inicio ? camino : [];
}
```

## Bellman-Ford — pesos negativos

```
Puede manejar aristas con peso negativo.
Detecta ciclos negativos (suma de pesos del ciclo < 0).
Complejidad: O(V × E) — más lento que Dijkstra.
```

```csharp
(int[] dist, bool tieneCicloNegativo) BellmanFord(Grafo g, int inicio)
{
    var dist = new int[g.NumVertices];
    Array.Fill(dist, int.MaxValue);
    dist[inicio] = 0;

    // Relajar todas las aristas V-1 veces
    // El camino más corto sin ciclos tiene a lo sumo V-1 aristas
    for (int iteracion = 0; iteracion < g.NumVertices - 1; iteracion++)
    {
        for (int u = 0; u < g.NumVertices; u++)
        {
            if (dist[u] == int.MaxValue) continue;
            foreach (var (v, peso) in g.Vecinos(u))
            {
                if (dist[u] + peso < dist[v])
                    dist[v] = dist[u] + peso;
            }
        }
    }

    // Si en la V-ésima iteración aún se relaja una arista → ciclo negativo
    for (int u = 0; u < g.NumVertices; u++)
    {
        if (dist[u] == int.MaxValue) continue;
        foreach (var (v, peso) in g.Vecinos(u))
        {
            if (dist[u] + peso < dist[v])
                return (dist, tieneCicloNegativo: true);
        }
    }

    return (dist, tieneCicloNegativo: false);
}
```

## Floyd-Warshall — todos los pares

```
Encuentra el camino más corto entre TODOS los pares de vértices.
Complejidad: O(V³) en tiempo, O(V²) en espacio.
Funciona con pesos negativos (pero no con ciclos negativos).
```

```csharp
int[,] FloydWarshall(int[,] adj, int v)
{
    var dist = (int[,])adj.Clone();

    // Si no hay arista entre i y j, la distancia es ∞
    // La diagonal es 0 (distancia de un nodo a sí mismo)
    for (int i = 0; i < v; i++)
        for (int j = 0; j < v; j++)
            if (i != j && dist[i, j] == 0) dist[i, j] = int.MaxValue / 2; // evitar overflow

    // Probar cada nodo k como nodo intermedio
    for (int k = 0; k < v; k++)
        for (int i = 0; i < v; i++)
            for (int j = 0; j < v; j++)
                if (dist[i, k] + dist[k, j] < dist[i, j])
                    dist[i, j] = dist[i, k] + dist[k, j];

    return dist;
}
// El invariante: después de la iteración k, dist[i,j] contiene la distancia mínima
// usando solo los nodos 0..k como intermedios
```

## Minimum Spanning Tree (MST)

Un MST es el subgrafo que conecta todos los nodos con el mínimo peso total y sin ciclos.

### Algoritmo de Prim

```csharp
// O((V + E) log V) con priority queue
// Crece el árbol agregando la arista de menor peso que conecta un nodo nuevo
int[] Prim(Grafo g)
{
    var inMST = new bool[g.NumVertices];
    var clave  = new int[g.NumVertices]; // peso mínimo para incluir el nodo
    var padre  = new int[g.NumVertices];
    Array.Fill(clave, int.MaxValue);
    Array.Fill(padre, -1);
    clave[0] = 0;

    var pq = new PriorityQueue<int, int>();
    pq.Enqueue(0, 0);

    while (pq.Count > 0)
    {
        pq.TryDequeue(out int u, out _);
        if (inMST[u]) continue;
        inMST[u] = true;

        foreach (var (v, peso) in g.Vecinos(u))
        {
            if (!inMST[v] && peso < clave[v])
            {
                clave[v]  = peso;
                padre[v]  = u;
                pq.Enqueue(v, peso);
            }
        }
    }
    return padre; // padre[i] = nodo padre de i en el MST
}
```

### Algoritmo de Kruskal (con Union-Find)

```csharp
// O(E log E) — ordena las aristas por peso y las añade si no forman ciclo
// Union-Find detecta ciclos en O(α(n)) ≈ O(1) amortizado

public class UnionFind
{
    private readonly int[] _padre, _rango;

    public UnionFind(int n)
    {
        _padre = Enumerable.Range(0, n).ToArray();
        _rango = new int[n];
    }

    public int Find(int x)
    {
        if (_padre[x] != x) _padre[x] = Find(_padre[x]); // path compression
        return _padre[x];
    }

    public bool Union(int x, int y)
    {
        int rx = Find(x), ry = Find(y);
        if (rx == ry) return false; // ya conectados → ciclo

        // Union by rank: el árbol más bajo se une al más alto
        if (_rango[rx] < _rango[ry]) (rx, ry) = (ry, rx);
        _padre[ry] = rx;
        if (_rango[rx] == _rango[ry]) _rango[rx]++;
        return true;
    }
}

List<(int u, int v, int peso)> Kruskal(int vertices, List<(int u, int v, int peso)> aristas)
{
    aristas.Sort((a, b) => a.peso.CompareTo(b.peso)); // ordenar por peso

    var uf  = new UnionFind(vertices);
    var mst = new List<(int, int, int)>();

    foreach (var (u, v, peso) in aristas)
    {
        if (uf.Union(u, v)) // si no forma ciclo
        {
            mst.Add((u, v, peso));
            if (mst.Count == vertices - 1) break; // MST tiene V-1 aristas
        }
    }
    return mst;
}
```

## Tabla de comparación de algoritmos

| Algoritmo | Tipo de grafo | Complejidad | Uso |
|---|---|---|---|
| BFS | Sin pesos | O(V+E) | Camino más corto (# aristas) |
| DFS | Cualquiera | O(V+E) | Detección ciclos, topological sort |
| Dijkstra | Pesos ≥ 0 | O((V+E) log V) | Camino más corto ponderado |
| Bellman-Ford | Pesos negativos | O(V·E) | Detección ciclos negativos |
| Floyd-Warshall | Todos los pares | O(V³) | Distancias entre todos los pares |
| Kahn / DFS | DAG | O(V+E) | Ordenamiento topológico |
| Prim / Kruskal | No dirigido | O(E log V) | Minimum Spanning Tree |
