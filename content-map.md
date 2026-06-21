# Mapa de Contenido — Study Book

> Última actualización: 2026-06-20. Referencia rápida de todas las categorías, temas y artículos.

---

## Programación `/programacion`

### Algoritmos y Estructuras de Datos
- Complejidad Algorítmica (Big O, análisis de espacio y tiempo, notaciones Θ y Ω)
- Estructuras de Datos Lineales (arrays, listas enlazadas, pilas, colas, deques)
- Árboles (BST, AVL, B-Tree, heaps, trie)
- Tablas Hash (funciones de hash, colisiones, open addressing, chaining)
- Grafos (representaciones, BFS, DFS, Dijkstra, Bellman-Ford, Floyd-Warshall, MST)
- Algoritmos de Ordenamiento (bubble, merge, quick, heap, radix — análisis comparativo)
- Búsqueda (lineal, binaria, interpolación, exponencial)
- Programación Dinámica (memoización, tabulación, problemas clásicos: knapsack, LCS, LIS)
- Greedy y Dividir y Conquistar (actividad de selección, Huffman, merge sort, binary search)

### .NET — Fundamentos
- Ecosistema .NET (SDK, runtime, CLR, RyuJIT, plataformas: web, desktop, mobile, WASM)
- C# — Tipos y flujo de control (value types, reference types, nullable, pattern matching)
- OOP en C# (herencia, polimorfismo, interfaces, abstract classes, sealed)
- Generics y colecciones (List, Dictionary, HashSet, IEnumerable, constraints)
- LINQ (query syntax, method syntax, deferred execution, lazy vs eager, IQueryable vs IEnumerable)
- Async / Await (Task, ValueTask, ConfigureAwait, async void pitfalls, CancellationToken)
- Dependency Injection en .NET (IServiceCollection, Singleton/Scoped/Transient, lifetimes, pitfalls)
- Entity Framework Core (migrations, DbContext, relaciones, configuraciones Fluent API)

### .NET Avanzado y Arquitectura de APIs

**Runtime e internals:**
- CLR Internals (layout de objetos en memoria, GC generacional, LOH, finalización, pinning, WeakReference)
- Threading y Channels (ThreadPool, Task Parallel Library, PLINQ, System.Threading.Channels, Interlocked, SemaphoreSlim)
- Source Generators y Reflection (Roslyn incremental generators, AOT compatibility, generación en compilación, análisis de tipos)
- Performance Engineering (BenchmarkDotNet, Span\<T\>, Memory\<T\>, ArrayPool, stackalloc, SIMD, PGO, zero-allocation patterns)

**Arquitectura de aplicaciones:**
- Clean Architecture (regla de dependencia, 4 capas, domain events, casos de uso, DIP con interfaces)
- CQRS + MediatR (commands, queries, pipeline behaviors, notificaciones, validación con FluentValidation)
- ASP.NET Core Pipeline (middleware, routing, minimal APIs, filters, output caching, rate limiting integrado)
- Diseño de APIs REST (versionado por URL/header, Problem Details RFC 7807, FluentValidation, OpenAPI/Swagger, health checks)
- Delegates, Eventos y Programación Funcional (Func/Action/Predicate, multicast delegates, closures, composición funcional)

**Producción y alta carga:**
- Caché en .NET (IMemoryCache con eviction policies, IDistributedCache/Redis con serialización JSON, cache-aside pattern, cache stampede con SemaphoreSlim, Output Cache con tags, estrategias de invalidación)
- APIs bajo Alta Carga y Resiliencia (rate limiting: fixed/sliding/token bucket/concurrency, Polly: retry+jitter+circuit breaker+fallback, backpressure con System.Threading.Channels, health checks /health y /health/ready, graceful shutdown)
- Diagnóstico y Troubleshooting (dotnet-trace para CPU flame graphs, dotnet-dump + dumpheap para memory leaks, EventCounters personalizados, OpenTelemetry con OTLP y Prometheus, Serilog con structured logging y CorrelationId)
- Autenticación y Autorización con JWT (anatomía JWT header/payload/signature, HS256 vs RS256 vs ES256, generación con jti único, refresh tokens rotativos guardados como hash SHA-256, revocación con Redis denylist + TTL + versión de sesión, logout-all, refresh token en cookie HttpOnly+Secure+SameSite, BCrypt workFactor 12 / Argon2id, protección contra user enumeration, autorización por roles / políticas / resource-based, SelfOrAdminRequirement, checklist de seguridad completo)

### Patrones de Diseño (GoF)
- Patrones Creacionales (Factory Method, Abstract Factory, Builder, Singleton, Prototype)
- Patrones Estructurales (Adapter, Decorator, Facade, Proxy, Composite, Bridge, Flyweight)
- Patrones de Comportamiento (Strategy, Observer, Command, Iterator, State, Template Method, Chain of Responsibility, Mediator)

### SOLID
- S — Single Responsibility Principle (razones para cambiar, cohesión)
- O — Open/Closed Principle (extensión sin modificación, abstracciones)
- L — Liskov Substitution Principle (contratos, invariantes, covarianza)
- I — Interface Segregation Principle (interfaces pequeñas y específicas)
- D — Dependency Inversion Principle (depender de abstracciones, IoC containers)

### Arquitecturas de Software

**Arquitecturas de aplicación (cómo estructurar el código):**
- Clean Architecture (regla de dependencia, capas concéntricas, inversión de dependencias, comparativa vs N-Tier)
- Arquitectura Hexagonal / Ports & Adapters (puertos primarios y secundarios, adaptadores driving vs driven, testabilidad con fakes)
- Vertical Slice Architecture (feature folders, MediatR por slice, auto-registro con reflexión, cuándo usar vs Clean Architecture)
- Monolito Modular (bounded modules con fachadas, esquemas de DB separados por módulo, comunicación por integration events, camino de extracción a microservices)

**Sistemas distribuidos (cómo estructurar los servicios):**
- Teorema CAP y Modelos de Consistencia (CAP, PACELC, consistencia eventual, niveles de aislamiento distribuido)
- Microservices (descomposición por bounded context, comunicación sync/async, service mesh, resiliencia, observabilidad)
- Event-Driven Architecture (event sourcing, CQRS a escala, outbox pattern, Saga coreografía vs orquestación, Kafka)

### Bases de Datos — Teoría
- ACID y Transacciones (atomicidad, consistencia, aislamiento, durabilidad, niveles de aislamiento, anomalías)
- Índices (B-Tree, Hash, compuestos, cubrientes, índices parciales, cuándo indexar y cuándo no)
- Normalización (1NF, 2NF, 3NF, BCNF, formas normales superiores, desnormalización controlada)
- Optimización y Problemas Comunes (N+1 con EF Core eager loading, SELECT \* vs proyección, EXPLAIN ANALYZE / SET STATISTICS IO ON, paginación OFFSET vs keyset/cursor, bulk ops con ExecuteUpdateAsync, AsNoTracking para lectura)
- Bloqueos, Deadlocks y Concurrencia (Shared/Exclusive/Update/Intent locks, deadlock prevention, detección en SQL Server y PostgreSQL, concurrencia optimista con RowVersion/\[Timestamp\], concurrencia pesimista con UPDLOCK, retry pattern para deadlocks)

### React

**Hooks y ciclo de render:**
- Hooks en React (useState: updater funcional y lazy init; useEffect: cleanup, dependencias, cuándo NO usarlo; useRef: DOM refs y valores mutables sin re-render; useMemo y useCallback: trío con React.memo; useReducer para estado complejo; useContext; useTransition y useDeferredValue React 18; useId para SSR; custom hooks: useLocalStorage, useFetch, useDebounce)

**Estado y gestión de datos:**
- Estado, Contexto y Redux (lifting state up, Context API: separar contextos por frecuencia de cambio, patrón estado+dispatch separados; Redux Toolkit: slices, createAsyncThunk, createSelector, RTK Query con tags e invalidación; Zustand con devtools y persist middleware; guía de decisión: local → lifting → Context → RTK Query → Redux/Zustand)

**Internals y rendimiento:**
- React Internals y Rendimiento (Virtual DOM como árbol de objetos JS, Fiber reconciler: fases render interrumpible y commit sincrónica, cuándo re-renderiza React, algoritmo de diffing: tipo de elemento y prop key como identidad, React.memo + useMemo + useCallback en tándem, Concurrent Mode, automatic batching React 18, Suspense declarativo, code splitting con lazy() por ruta, checklist de rendimiento)

### Node.js y JavaScript Avanzado

**Runtime y motor:**
- El Event Loop (call stack, macrotask queue: setTimeout/setInterval/setImmediate/I/O, microtask queue: Promises/queueMicrotask; orden exacto de ejecución con ejemplos; process.nextTick antes que Promises; fases de libuv: timers→pending→poll→check→close; setImmediate vs setTimeout dentro y fuera de I/O; cómo bloquear el event loop y cómo evitarlo con Worker Threads o setImmediate; Promise.all/allSettled/race/any)
- Internals de JavaScript (V8: parsing→AST→Ignition bytecode→TurboFan JIT, hidden classes y por qué el orden de propiedades importa, deoptimización; closures y scope chain; bug clásico de var en loops; module pattern con IIFE; prototype chain y [[Prototype]]; class como azúcar sintáctico; propiedades propias vs heredadas; generators síncronos e iteradores con Symbol.iterator; async generators para streams de datos; WeakMap para metadatos sin memory leaks; WeakRef y FinalizationRegistry; hoisting y Temporal Dead Zone)

**Node.js en producción:**
- Node.js Avanzado (Streams: Readable con objectMode, Transform con CSV parser personalizado, pipeline vs pipe, backpressure manual y automático; Buffer: alloc/from/read/write/conversiones; Cluster: multi-proceso con reinicio automático en exit; Worker Threads: worker pool reutilizable, SharedArrayBuffer con Atomics para sincronización; ESM vs CommonJS: carga asíncrona vs síncrona, tree shaking, top-level await, interop, `import.meta.url` reemplazando `__dirname`)

### Entrevistas Backend — .NET y Azure

**C# y .NET:**
- C# y .NET (struct vs class vs record, boxing/unboxing y performance, IDisposable y Dispose pattern, GC generacional y LOH, Span\<T\> y ArrayPool, Task vs ValueTask, ConfigureAwait, deadlock async clásico, async void, CancellationToken, lifetimes DI y Captive Dependency, pipeline de middleware y orden correcto, EF Core tracking vs AsNoTracking, N+1 y soluciones, transacciones explícitas, IMemoryCache vs Redis, cache stampede con SemaphoreSlim, tabla de preguntas rápidas)
- .NET Avanzado y ASP.NET Core (lock vs Monitor vs Mutex vs SemaphoreSlim; volatile vs Interlocked; deadlock async clásico en SynchronizationContext; Channel\<T\> vs ConcurrentQueue para producer-consumer con backpressure; IEnumerable\<T\> vs IQueryable\<T\>; Expression Trees y cómo EF Core los traduce a SQL; Select vs SelectMany; Middleware vs Filters — diferencias, orden y cuándo usar cada uno; Minimal APIs vs Controllers; BackgroundService con DbContext Scoped correctamente; Output Cache vs Response Cache; gRPC vs REST vs GraphQL; SignalR internals y escalado con Redis/Azure SignalR; health checks liveness vs readiness; versión de APIs con Asp.Versioning.Mvc; tabla de preguntas rápidas)

**Azure y Arquitectura:**
- Azure y Arquitectura (App Service vs Container Apps vs AKS vs Functions — cuándo usar cada uno; Service Bus vs Event Hub; Managed Identity vs client secret; Front Door; Private Endpoints; Key Vault; rate limiting distribuido con Redis y Token Bucket; monolito modular vs microservices; Outbox Pattern; CQRS cuándo y cuándo no; optimización de queries lentas proceso sistemático; índices clustered vs non-clustered y covering; teorema CAP y PACELC; OWASP API Top 10; flujo completo JWT con refresh tokens; tabla de preguntas rápidas)
- Azure Avanzado (Durable Functions — 4 patrones: chaining, fan-out/fan-in, human interaction con WaitForExternalEvent, monitor con polling; AKS node pools para GPU y Spot VMs; KEDA con ScaledObject y TriggerAuthentication; CI/CD sin credenciales con OIDC/Workload Identity Federation; Bicep vs Terraform — cuándo cada uno; blue/green con deployment slots y revision weights; Application Insights vs Azure Monitor; KQL queries para latencia percentiles, errores frecuentes, correlación por operation_Id; Azure Monitor alerts — metric y log alerts; Zero Trust en Azure: verify explicitly, least privilege, assume breach; PIM para acceso JIT; Azure Policy con efectos deny/modify/deployIfNotExists; diagnóstico sistemático de Container App caído; optimización de costes: right-sizing, reservas, Spot VMs, escala a cero, lifecycle policies, auto-shutdown dev; tabla de preguntas rápidas)

**Bases de Datos:**
- Bases de Datos (INNER/LEFT/RIGHT/FULL/CROSS/SELF JOIN; WHERE vs HAVING; Window Functions: ROW_NUMBER/RANK/DENSE_RANK/LAG/LEAD/SUM acumulado/NTILE; CTE vs subconsulta vs tabla temporal; EXISTS vs IN — trampa con NULLs en NOT IN; parameter sniffing y soluciones: RECOMPILE, OPTIMIZE FOR, sp_recompile; orden de columnas en índice compuesto: igualdad→rango→cobertura INCLUDE; fragmentación de índices: REORGANIZE vs REBUILD; índices filtrados para subconjuntos y columnas NULL; niveles de aislamiento: Read Uncommitted/Read Committed/Repeatable Read/Serializable/Snapshot con tabla de anomalías; concurrencia optimista con RowVersion/\[Timestamp\] vs pesimista con UPDLOCK; 1NF/2NF/3NF con ejemplos; desnormalización intencional para contadores y totales; SQL vs NoSQL: cuándo cada uno; partition key en Cosmos DB: cardinalidad, distribución, locality, partition key sintética; tipos de datos Redis: String/Hash/List/Set/Sorted Set/Bitmap/HyperLogLog/Stream con casos de uso y código; Compiled Queries en EF Core; Value Converters para enums/VOs/JSON; migraciones de datos en 3 pasos nullable→rellenar→NOT NULL; tabla de preguntas rápidas: deadlock, DELETE vs TRUNCATE, MVCC, columnas calculadas, fill factor, NOLOCK, sharding, OLTP vs OLAP)

**Diseño de Sistemas:**
- Diseño de Sistemas (marco de respuesta: clarificar/estimar/diseñar/profundizar/trade-offs; rate limiter distribuido con Redis y Lua atómico — Token Bucket vs Sliding Window; URL shortener — base62, estimaciones, cache-aside, 301 vs 302; sistema de notificaciones multi-canal — Service Bus + workers idempotentes + DLQ; caché distribuida — Cache-Aside vs Write-Through vs Write-Behind, invalidación por TTL/evento/versionado; escalado de DB — read replicas → caché → particionado → sharding → migración; tabla de diseños rápidos: feed, Dropbox, búsqueda, pagos, chat real-time)

### Artículos sueltos
- Fundamentos de JavaScript (closures, prototype chain, event loop básico, ES modules vs CommonJS)
- Decoradores en Python (functools.wraps, decoradores con argumentos, class decorators, stacking)

---

## Inteligencia Artificial `/inteligencia-artificial`

### Fundamentos de Machine Learning
- Tipos de Aprendizaje (supervisado, no supervisado, semi-supervisado, por refuerzo, self-supervised)
- Regresión y Clasificación (regresión lineal/logística, SVM, KNN, Naive Bayes)
- Árboles y Ensambles (Decision Tree, Random Forest, Gradient Boosting, XGBoost, LightGBM)
- Evaluación y Métricas (accuracy, precision, recall, F1, ROC-AUC, PR curve, cross-validation, overfitting vs underfitting)

### Redes Neuronales
- Perceptrón y Backpropagation (neurona artificial, funciones de activación, gradiente descendiente, chain rule)
- Redes Convolucionales — CNN (convolución, pooling, batch norm, arquitecturas: ResNet, EfficientNet, VGG)
- Redes Recurrentes — RNN / LSTM (secuencias temporales, vanishing gradient, LSTM gates, GRU)
- Transformers y Atención (self-attention, multi-head attention, positional encoding, BERT, GPT, arquitectura encoder-decoder)
- Embeddings y Búsqueda Semántica (word2vec, fastText, sentence embeddings, similitud coseno, vector databases: Pinecone, Qdrant)
- Redes Generativas — GANs y Diffusion (GAN loss, mode collapse, DCGAN, Stable Diffusion, DDPM, DDIM)

### Aprendizaje Profundo Avanzado
- Transfer Learning y Fine-Tuning (feature extraction, full fine-tuning, LoRA, QLoRA, PEFT)
- Regularización y Optimización (dropout, batch norm, layer norm, Adam, AdamW, LR schedulers, weight decay)
- Aprendizaje por Refuerzo (MDP, Q-learning, DQN, PPO, RLHF para LLMs)

### Construcción de Sistemas de IA
- Clasificador con scikit-learn (pipeline, ColumnTransformer, GridSearchCV, joblib para exportar)
- Red Neuronal con PyTorch (Dataset, DataLoader, nn.Module, training loop, checkpoint, TensorBoard)
- Agente con LLM (tool calling, ReAct loop, memoria con vectorstore, LangChain/LangGraph, function calling OpenAI)

---

## Azure `/azure`

### Fundamentos de Azure
- Recursos, Grupos y RBAC (Resource Groups, Management Groups, tags, locks, roles built-in, asignaciones de scope)
- CLI, SDK y Primeros Recursos (az CLI, azure-identity, DefaultAzureCredential, primer deploy de app)

### Cómputo en Azure
- Virtual Machines (SKUs B/D/E/F, discos managed, NSG, SSH keys, Scale Sets, Spot VMs, cloud-init, extensions)
- App Service y Azure Functions (planes: Free/Shared/Basic/Standard/Premium/Isolated; deployment slots; triggers: HTTP/Timer/ServiceBus/EventHub; bindings; Durable Functions: orquestador/actividad/entidad)
- Contenedores y AKS (ACR con geo-replication, Container Apps con KEDA y Dapr, AKS básico con node pools, manifests, Helm charts)
- Hosting de APIs — Guía de Decisión (App Service vs Container Apps vs AKS vs Functions: escala a cero, cold start, gestión de infra, coste; KEDA scalers; Dapr sidecars; tabla de decisión con flowchart)

### Redes en Azure
- Virtual Networks, Subnets y Peering (CIDR, NSG con reglas, Service Endpoints, Private Endpoints, DNS privado)
- Balanceo de Carga y Gestión de Tráfico (Load Balancer L4 con SKUs, Application Gateway L7 con WAF, Traffic Manager con perfiles DNS y métodos de enrutamiento)
- Conectividad Híbrida y Azure Firewall (VPN Gateway S2S/P2S, ExpressRoute con Global Reach, Azure Firewall con DNAT/SNAT/red rules, DNS privado con resolvers)
- Azure Front Door (anycast global con PoPs, Standard vs Premium SKU, origin groups con health probes, routing rules, Rule Sets: headers de seguridad y geo-redirect, WAF con OWASP DRS 2.1 y rate limit, caché de borde, dominios personalizados con ManagedCertificate)
- Azure API Management (gateway + developer portal + admin; productos y suscripciones; políticas XML: rate-limit, validate-jwt con Entra ID, cache-lookup/store, rewrite-uri, set-header, set-body con transformación C#, mock-response, retry con fallback; Named Values planos y Key Vault; versionado con version sets; integración con Front Door validando FDID)

### Almacenamiento y Bases de Datos en Azure
- Azure Blob Storage (tiers hot/cool/cold/archive, SAS tokens delegados, lifecycle policies, CDN integration, SDK Python con DefaultAzureCredential)
- Bases de Datos en Azure (Azure SQL: elastic pools, Always Encrypted; Cosmos DB: APIs, particionado, modelos de consistencia; Azure Cache for Redis: tiers, clustering, geo-replication)

### DevOps y Seguridad en Azure
- Azure DevOps y GitHub Actions (pipelines YAML multi-stage, CI/CD a App Service y AKS, OpenID Connect sin secrets, environments con approvals)
- Seguridad e Identidad (Key Vault: secrets/keys/certificates con rotación; Entra ID: tenants y app registrations; Managed Identities system/user-assigned; RBAC con custom roles; Private Endpoints para eliminar exposición pública)
- Autenticación con Microsoft Entra ID (conceptos: tenant/App Registration/Service Principal/scope/App Roles; flujos OAuth 2.0: Authorization Code+PKCE paso a paso para usuarios, Client Credentials para servicios; Microsoft.Identity.Web en ASP.NET Core; ITokenAcquisition para llamadas downstream; App Roles en manifiesto y asignación a usuarios; Managed Identity con DefaultAzureCredential para Key Vault/SQL/Service Bus/Blob sin secrets; patrón híbrido Entra ID + JWT propio de negocio; comparativa JWT propio vs Entra ID en 12 dimensiones)

### IA y ML en Azure
- Azure OpenAI Service (deployments GPT-4o/o1, embeddings ada-002, DALL-E 3, Whisper, RAG con AI Search y cognitive skills)
- Azure Machine Learning (workspaces, compute clusters e instancias, pipelines de entrenamiento, registro de modelos con versiones, endpoints managed online, MLOps con GitHub Actions)

### Mensajería y Sistemas Distribuidos en Azure
- Cuándo Usar Qué Servicio — Guía de Decisión (Storage Queue vs Service Bus vs Event Hub vs Event Grid: tabla comparativa de 10+ dimensiones, código de cada servicio, matriz de decisión por pregunta, patrón híbrido Event Hub→Stream Analytics→Service Bus)
- Azure Service Bus (Queues vs Topics/Subscriptions con diagrama, Standard vs Premium; ServiceBusClient con DefaultAzureCredential; sender: single/batch/scheduled/cancel-scheduled; processor: MaxConcurrentCalls, AutoCompleteMessages=false, Complete/DeadLetter/Abandon; Session processor con estado; DLQ reading y reprocessing; filtros SQL en suscripciones; idempotencia con MessageId en DB)
- Event Hub y Event Grid (Event Hub: namespace/hub/partición/consumer group/offset/checkpoint; tiers; producer con PartitionKey; EventProcessorClient con checkpoint a Blob; API Kafka; Capture a ADLS2; Event Grid: system topics, custom topics CLI, CloudEvents con EventGridPublisherClient, Function trigger EventGridTrigger, webhook validation, filtros de suscripción, retry y DLQ; tabla comparativa Event Hub vs Event Grid)

---

## Contenedores `/contenedores`

### Docker
- Fundamentos de Docker (imágenes y layers, Dockerfile instrucciones, contenedores vs VMs, volúmenes bind/named, redes bridge/host/overlay)
- Docker Compose (services, depends_on con healthcheck, environment variables, profiles, networks entre servicios)
- Optimización y Seguridad (multi-stage builds, imagen distroless, usuario non-root, secrets management, Trivy para scan de vulnerabilidades)

### Kubernetes
- Arquitectura de Kubernetes y Pods (control plane: apiserver/etcd/scheduler/controller-manager; worker nodes: kubelet/kube-proxy; Pods, ReplicaSets, Deployments con rolling update)
- Networking e Ingress (Services: ClusterIP/NodePort/LoadBalancer/ExternalName, Ingress controllers: NGINX/Traefik, Network Policies con selectors)
- Configuración y Almacenamiento (ConfigMaps, Secrets con base64, PersistentVolumes y PVCs con accessModes, StorageClasses con provisioners)
- Kubernetes en Producción (HPA con métricas custom, VPA, KEDA con event-driven scaling, Helm charts con values, Kustomize con overlays, ArgoCD para GitOps, observabilidad con Prometheus y Grafana)

---

## Matemáticas `/matematicas`

### Matemáticas Discretas
- Lógica Proposicional y de Predicados (tablas de verdad, equivalencias, cuantificadores, inferencia, forma normal)
- Conjuntos, Relaciones y Funciones (operaciones, producto cartesiano, propiedades de relaciones, funciones inyectivas/sobreyectivas/biyectivas)
- Combinatoria (principio de la suma y el producto, permutaciones, combinaciones, principio de inclusión-exclusión, coeficiente binomial)
- Inducción Matemática y Recurrencias (inducción simple y fuerte, relaciones de recurrencia lineales, Master Theorem)
- Teoría de Números (divisibilidad, algoritmo de Euclides, MCD, MCM, aritmética modular, criba de Eratóstenes, pequeño teorema de Fermat)

---

## Computación Teórica `/computacion-teorica`

### Autómatas y Lenguajes Formales
- Lenguajes Regulares (expresiones regulares, operaciones de lenguajes, jerarquía de Chomsky, lema de bombeo para regulares)
- Autómatas Finitos (DFA: definición formal y ejemplos; NFA: equivalencia con DFA, construcción de subconjuntos; minimización de DFA)
- Gramáticas Libres de Contexto (CFG, árbol de derivación, ambigüedad, forma normal de Chomsky, lema de bombeo para CFL)
- Máquinas de Turing y Computabilidad (MT determinista e indeterminista, variantes, tesis de Church-Turing, problema de la parada, reducción)

### Complejidad Computacional
- Clases de Complejidad (P, NP, coNP, PSPACE, EXP, relaciones y jerarquías, problemas abiertos)
- NP-Completitud (reducciones polinomiales, teorema de Cook-Levin, problemas NP-completos clásicos: SAT/3-SAT/Clique/VC/TSP)

---

## Escritura Creativa `/escritura-creativa`

- Escritura de Guiones para Videos Reseña (estructura narrativa, gancho en los primeros 10 segundos, ritmo de corte, CTA efectivo)
- Metodologías de Escritura para Guiones Creativos (storytelling en tres actos, el viaje del héroe, técnicas de guionismo cinematográfico)
