---
title: "Autenticación con Microsoft Entra ID"
description: "App Registrations, flujos OAuth 2.0 (Authorization Code + PKCE y Client Credentials), integración con ASP.NET Core mediante Microsoft.Identity.Web, App Roles, Managed Identity y comparativa con JWT propio."
topic: "DevOps y Seguridad"
tags: ["entra-id", "azure-ad", "oauth2", "oidc", "jwt", "msal", "microsoft-identity-web", "managed-identity", "app-roles", "aspnet-core"]
date: 2026-06-20
order: 10
---

## Qué es Microsoft Entra ID

Entra ID (antes Azure Active Directory) es el servicio de identidad de Microsoft. En lugar de construir y mantener tu propio sistema de autenticación, delegas la identidad a Entra ID.

```
Con JWT propio:            Con Entra ID:
  Tu app gestiona:           Entra ID gestiona:
  - Registro/login           - Registro/login (con SSO, MFA, passwordless)
  - Hash de contraseñas      - Hash de contraseñas (gestionado por Microsoft)
  - Emisión de tokens        - Emisión de tokens (OAuth 2.0 / OIDC estándar)
  - Revocación               - Revocación y políticas de Acceso Condicional
  - MFA                      - MFA integrado
  - Auditoría                - Logs de auditoría en el portal

Tu app solo necesita validar los tokens que Entra ID emite.
```

---

## Conceptos clave

```
Tenant         → tu organización en Entra ID (tiene un tenant ID / GUID único)
App Registration → registro de tu aplicación — le dice a Entra ID que tu app existe
Client ID      → ID público de la App Registration (como un username)
Client Secret  → contraseña de la App Registration (NUNCA en código fuente)
Service Principal → instancia de la App Registration en el tenant
Redirect URI   → URL a la que Entra ID devuelve el código de autorización
Scope          → qué puede hacer el token: "openid profile email api://clientId/Acceso"
App Roles      → roles que defines en tu app y asignas a usuarios/grupos
```

---

## Flujos OAuth 2.0

### ¿Cuál flujo usar?

```
¿Quién se autentica?

Un usuario humano en una app web/SPA/móvil
└─ Authorization Code + PKCE
   (Entra ID muestra la pantalla de login y devuelve tokens a tu app)

Un servicio sin usuario (daemon, microservicio, job)
└─ Client Credentials
   (el servicio se autentica con su propio Client ID + Secret/Certificado)

Tu API llamando a otra API en nombre del usuario
└─ On-Behalf-Of (OBO)
   (el token del usuario se intercambia por un token para la API downstream)

Una app en Azure (VM, Function, Container App) llamando a otra API de Azure
└─ Managed Identity
   (sin credenciales — Azure gestiona la identidad automáticamente)
```

---

## App Registration — configuración en el portal

### Pasos para una API (backend)

```bash
# Con Azure CLI

# 1. Crear la App Registration para la API
az ad app create \
  --display-name "MiAPI" \
  --sign-in-audience "AzureADTenantOnly"

# 2. Crear el Service Principal
az ad sp create --id <appId>

# 3. Exponer un scope (permiso que otros pueden pedir)
az ad app update --id <appId> \
  --identifier-uris "api://<appId>"

# Añadir scope en el portal:
# App Registration → Expose an API → Add a scope
# Scope name: "Acceso"  → "api://<clientId>/Acceso"

# 4. Definir App Roles (en el manifiesto de la app)
az ad app update --id <appId> --set appRoles='[
  {
    "id": "00000000-0000-0000-0000-000000000001",
    "allowedMemberTypes": ["User"],
    "displayName": "Admin",
    "description": "Acceso de administrador",
    "value": "admin",
    "isEnabled": true
  },
  {
    "id": "00000000-0000-0000-0000-000000000002",
    "allowedMemberTypes": ["User"],
    "displayName": "Usuario",
    "description": "Acceso de usuario estándar",
    "value": "user",
    "isEnabled": true
  }
]'
```

### Pasos para un cliente (frontend/SPA)

```bash
# App Registration para el frontend SPA
az ad app create \
  --display-name "MiApp-Frontend" \
  --sign-in-audience "AzureADTenantOnly" \
  --spa-redirect-uris "https://miapp.com/auth/callback" "http://localhost:3000/auth/callback"
  # Para SPA: sin client secret, usar PKCE
```

---

## Flujo 1: Authorization Code + PKCE — usuarios humanos

Este es el flujo estándar para apps web y SPAs. El usuario ve la pantalla de login de Microsoft.

```
1. Tu app genera code_verifier (aleatorio) y code_challenge (SHA256 de code_verifier)

2. Redirige al usuario a Entra ID:
   GET https://login.microsoftonline.com/{tenantId}/oauth2/v2.0/authorize
     ?client_id={clientId}
     &response_type=code
     &redirect_uri=https://miapp.com/auth/callback
     &scope=openid profile email api://{apiClientId}/Acceso
     &code_challenge={code_challenge}
     &code_challenge_method=S256
     &state={aleatorio para CSRF}

3. El usuario inicia sesión en Microsoft

4. Entra ID redirige de vuelta con un código:
   GET https://miapp.com/auth/callback?code={codigo}&state={estado}

5. Tu app intercambia el código por tokens:
   POST https://login.microsoftonline.com/{tenantId}/oauth2/v2.0/token
     client_id={clientId}
     grant_type=authorization_code
     code={codigo}
     redirect_uri=https://miapp.com/auth/callback
     code_verifier={code_verifier}  ← PKCE: prueba que eres quien pidió el código

6. Entra ID devuelve:
   {
     "access_token":  "eyJ...",    // para llamar a tu API
     "id_token":      "eyJ...",    // información del usuario (OIDC)
     "refresh_token": "0.ATc...",  // para renovar el access token
     "expires_in":    3600
   }
```

### Integración en ASP.NET Core MVC/Razor Pages

```xml
<PackageReference Include="Microsoft.Identity.Web" Version="3.*" />
<PackageReference Include="Microsoft.Identity.Web.UI" Version="3.*" />
```

```json
// appsettings.json
{
  "AzureAd": {
    "Instance":     "https://login.microsoftonline.com/",
    "TenantId":     "<tenantId>",
    "ClientId":     "<clientId>",
    "ClientSecret": "",            // solo en desarrollo local — en producción: Key Vault
    "CallbackPath":  "/signin-oidc"
  }
}
```

```csharp
// Program.cs — MVC con sesión para el usuario
builder.Services
    .AddAuthentication(OpenIdConnectDefaults.AuthenticationScheme)
    .AddMicrosoftIdentityWebApp(builder.Configuration.GetSection("AzureAd"))
    .EnableTokenAcquisitionToCallDownstreamApi(["api://{apiClientId}/Acceso"])
    .AddInMemoryTokenCaches();  // caché de tokens en memoria

builder.Services.AddAuthorization(options => {
    // Requerir que el usuario esté en un App Role
    options.AddPolicy("AdminOnly", p =>
        p.RequireRole("admin"));  // claim "roles" del access token
});

// En un controlador — llamar a la API downstream con el token del usuario
[Authorize]
public class PedidosController : Controller {
    private readonly ITokenAcquisition _tokenAcquisition;
    private readonly HttpClient _httpClient;

    public async Task<IActionResult> Index() {
        // Obtener el token para la API (Entra ID lo renueva si expiró)
        var token = await _tokenAcquisition.GetAccessTokenForUserAsync(
            ["api://{apiClientId}/Acceso"]);

        _httpClient.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", token);

        var pedidos = await _httpClient.GetFromJsonAsync<List<Pedido>>("/api/pedidos");
        return View(pedidos);
    }
}
```

---

## Flujo 2: Client Credentials — servicio a servicio

Para jobs, microservicios, daemons. No hay usuario — el servicio se autentica con sus propias credenciales.

```
POST https://login.microsoftonline.com/{tenantId}/oauth2/v2.0/token
  client_id={clientId}
  client_secret={clientSecret}
  grant_type=client_credentials
  scope=api://{apiClientId}/.default

Respuesta:
{
  "access_token": "eyJ...",
  "expires_in": 3599,
  "token_type": "Bearer"
}

No hay refresh token — client credentials puede obtener tokens nuevos cuando expiren.
```

### Con Microsoft.Identity.Web en ASP.NET Core

```json
// appsettings.json del servicio que llama
{
  "AzureAd": {
    "Instance":    "https://login.microsoftonline.com/",
    "TenantId":    "<tenantId>",
    "ClientId":    "<clientIdDelServicio>",
    "ClientSecret": ""   // en producción: usar certificado (más seguro que secret)
  }
}
```

```csharp
// Program.cs del servicio que llama
builder.Services
    .AddAuthentication()
    .AddMicrosoftIdentityWebApi(builder.Configuration.GetSection("AzureAd"))
    .EnableTokenAcquisitionToCallDownstreamApi()
    .AddInMemoryTokenCaches();

builder.Services.AddHttpClient<IInventarioClient, InventarioClient>();

// Cliente HTTP
public class InventarioClient : IInventarioClient {
    private readonly HttpClient _http;
    private readonly ITokenAcquisition _tokens;

    public InventarioClient(HttpClient http, ITokenAcquisition tokens) {
        _http   = http;
        _tokens = tokens;
    }

    public async Task<List<Producto>> GetProductosAsync() {
        var token = await _tokens.GetAccessTokenForAppAsync(
            "api://{apiClientIdDeInventario}/.default");

        _http.DefaultRequestHeaders.Authorization =
            new AuthenticationHeaderValue("Bearer", token);

        return await _http.GetFromJsonAsync<List<Producto>>("/api/productos") ?? [];
    }
}
```

---

## API que acepta tokens de Entra ID

```csharp
// Program.cs de la API (la que recibe los tokens)
builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddMicrosoftIdentityWebApi(builder.Configuration.GetSection("AzureAd"));

builder.Services.AddAuthorization(options => {
    // Requerir el scope específico
    options.AddPolicy("RequiereAcceso", p =>
        p.RequireClaim("scp", "Acceso")        // tokens de usuario
         .Or(q => q.RequireClaim("roles", "admin"))  // tokens de servicio con App Role
    );
});
```

```json
// appsettings.json de la API
{
  "AzureAd": {
    "Instance": "https://login.microsoftonline.com/",
    "TenantId": "<tenantId>",
    "ClientId": "<clientIdDeLaAPI>"
  }
}
```

```csharp
// Controlador
[ApiController]
[Route("api/pedidos")]
[Authorize]
public class PedidosController : ControllerBase {

    [HttpGet]
    [RequiredScope("Acceso")]   // el token debe tener este scope
    public async Task<IActionResult> Get() {
        // Leer claims del token
        var userId = User.GetObjectId();          // extension method de Microsoft.Identity.Web
        var nombre = User.GetDisplayName();
        var roles  = User.FindAll("roles").Select(c => c.Value).ToList();

        return Ok(await _repo.GetByUserAsync(userId));
    }

    [HttpDelete("{id}")]
    [Authorize(Roles = "admin")]  // solo App Role "admin"
    public async Task<IActionResult> Delete(int id) { ... }
}
```

---

## App Roles — autorización en Entra ID

Los App Roles son el equivalente a los roles de tu JWT propio, pero gestionados en Entra ID.

```
Flujo:
1. Defines los roles en la App Registration (manifiesto)
2. Un admin asigna roles a usuarios/grupos en Enterprise Applications
3. Entra ID incluye el claim "roles" en el access token
4. Tu API lee el claim "roles" normalmente

Ventaja: los roles se asignan desde el portal de Azure, no desde tu app.
Un admin puede añadir/quitar roles a un usuario sin tocar código.
```

```csharp
// El token de Entra ID con App Roles se ve así:
{
  "sub":   "user-guid",
  "oid":   "object-id-del-usuario",    // ID estable del usuario en Entra
  "tid":   "tenant-id",
  "roles": ["admin", "user"],           // App Roles asignados
  "scp":   "Acceso",                    // scopes (para tokens de usuario)
  "aud":   "api://clientId",
  "iss":   "https://login.microsoftonline.com/{tenantId}/v2.0",
  "exp":   1750003600
}

// Microsoft.Identity.Web mapea "roles" a ClaimTypes.Role automáticamente
// Así que User.IsInRole("admin") funciona directamente
```

---

## Managed Identity — zero credenciales

Managed Identity permite que un recurso de Azure (VM, Container App, Function, App Service) se autentique con Entra ID **sin gestionar credenciales**. Azure rota las credenciales automáticamente.

```
Sin Managed Identity:
  Tu app → necesita client_id + client_secret → llama a Key Vault / SQL / Service Bus
  Tienes que rotar el secret cada X meses

Con Managed Identity:
  Tu app → tiene una identidad gestionada por Azure → llama a Key Vault / SQL / Service Bus
  No hay secrets que rotar — Azure lo hace todo
```

### Habilitar y usar en ASP.NET Core

```bash
# Habilitar en Azure Container App
az containerapp identity assign \
  --name miapi \
  --resource-group mi-rg \
  --system-assigned

# Dar permisos a la identidad para leer Key Vault
az keyvault set-policy \
  --name mi-keyvault \
  --object-id <principalId de la managed identity> \
  --secret-permissions get list
```

```csharp
// DefaultAzureCredential prueba múltiples métodos en orden:
// 1. EnvironmentCredential (variables de entorno — CI/CD)
// 2. WorkloadIdentityCredential (AKS con workload identity)
// 3. ManagedIdentityCredential (Azure: VM, Function, Container App)
// 4. VisualStudioCredential (local: VS autenticado)
// 5. AzureCliCredential (local: az login)
// → funciona en desarrollo local Y en producción sin cambiar código

using Azure.Identity;
using Azure.Security.KeyVault.Secrets;
using Azure.Messaging.ServiceBus;

// Key Vault — sin connection string con contraseña
var secretClient = new SecretClient(
    new Uri("https://mi-keyvault.vault.azure.net/"),
    new DefaultAzureCredential()
);
var secret = await secretClient.GetSecretAsync("jwt-signing-key");

// Service Bus — sin connection string
var sbClient = new ServiceBusClient(
    "mi-namespace.servicebus.windows.net",
    new DefaultAzureCredential()
);

// Azure SQL — sin contraseña en la connection string
// connection string: "Server=...;Database=...;Authentication=Active Directory Default"
builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseSqlServer(
        builder.Configuration.GetConnectionString("SqlServer"),
        sql => sql.UseAzureServiceTokenProvider()  // Managed Identity
    )
);

// Azure Blob Storage
var blobClient = new BlobServiceClient(
    new Uri("https://mistorage.blob.core.windows.net"),
    new DefaultAzureCredential()
);
```

---

## Comparativa: JWT propio vs Entra ID

| | JWT propio | Entra ID |
|---|---|---|
| **Gestión de usuarios** | Tú | Microsoft |
| **Contraseñas** | Hash con BCrypt/Argon2 propio | Microsoft gestiona |
| **MFA** | Implementar tú | Incluido (configurable) |
| **SSO con Microsoft/Office 365** | No | Sí |
| **Social login (Google, GitHub)** | Implementar (IdentityServer, Auth0) | Externo (B2C) |
| **Token revocación** | Redis denylist propio | Acceso Condicional + revocación de Entra |
| **Auditoría** | Log propio | Portal de Entra (sign-in logs) |
| **Servicio a servicio** | Client Credentials propio | Client Credentials nativo |
| **App Roles** | Claims en tu DB | Gestionados en el portal |
| **Coste** | Infraestructura propia | Gratis hasta 50.000 MAU; P1 €6/user/mes |
| **Vendor lock-in** | No | Sí (Azure) |
| **Cuándo elegir** | Control total, sin Microsoft | Apps empresariales, B2E, integración Office 365 |

---

## Hybrid: JWT propio + Entra ID como proveedor de identidad

El patrón más común en empresas: Entra ID autentica al usuario, tu backend emite sus propios JWTs con los claims de negocio que necesitas.

```
Usuario → [Login con Microsoft] → Entra ID emite token OIDC
         → Tu backend valida el token de Entra ID
         → Tu backend busca/crea el usuario en tu DB
         → Tu backend emite su propio JWT con claims de negocio
         → El cliente usa el JWT de tu backend para todas las llamadas

Ventajas:
- El SSO y la autenticación son de Microsoft
- Tus tokens tienen los claims exactos que necesitas (plan, permisos de negocio, etc.)
- No dependes de que Entra ID esté disponible para CADA request (solo en el login)
- Puedes añadir lógica de autorización propia
```

```csharp
// Endpoint de callback después del login con Entra ID
[HttpPost("auth/entra-callback")]
[AllowAnonymous]
public async Task<IActionResult> EntraCallback([FromBody] EntraCallbackDto dto)
{
    // 1. Validar el token de Entra ID
    var tokenHandler = new JwtSecurityTokenHandler();
    var validationParams = new TokenValidationParameters {
        ValidateIssuer           = true,
        ValidIssuer              = $"https://login.microsoftonline.com/{tenantId}/v2.0",
        ValidateAudience         = true,
        ValidAudience            = clientId,
        ValidateLifetime         = true,
        IssuerSigningKeys        = await GetEntraSigningKeys(),  // JWKS de Entra ID
        ValidateIssuerSigningKey = true
    };

    var principal = tokenHandler.ValidateToken(dto.IdToken, validationParams, out _);

    // 2. Extraer la identidad de Entra
    var entraObjectId = principal.FindFirstValue("oid")!;
    var email         = principal.FindFirstValue("email")
                        ?? principal.FindFirstValue("preferred_username")!;
    var nombre        = principal.FindFirstValue("name");

    // 3. Buscar o crear el usuario en tu DB
    var usuario = await _usuarios.FindByEntraOidAsync(entraObjectId)
        ?? await _usuarios.CrearDesdeEntraAsync(new CrearUsuarioDto {
            EntraOid = entraObjectId,
            Email    = email,
            Nombre   = nombre
        });

    // 4. Emitir tu propio JWT con tus claims de negocio
    return Ok(await _auth.EmitirTokensAsync(usuario));
}
```
