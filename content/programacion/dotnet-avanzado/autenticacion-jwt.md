---
title: "Autenticación y Autorización con JWT en .NET"
description: "Implementación completa de JWT en ASP.NET Core: generación segura, refresh tokens con rotación, revocación, autorización por roles y políticas, y todos los protocolos de seguridad."
topic: "Producción y Alta Carga"
tags: ["jwt", "autenticacion", "autorizacion", "refresh-token", "revocacion", "seguridad", "aspnet-core", "dotnet"]
date: 2026-06-20
order: 13
---

## Anatomía de un JWT

Un JWT (JSON Web Token) son tres segmentos codificados en Base64URL separados por puntos:

```
eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9   ← Header
.eyJzdWIiOiJ1c2VyXzEyMyIsInJvbGUiOiJhZG1pbiIsImV4cCI6MTc1MDAwMDAwMH0
                                          ← Payload (claims)
.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c
                                          ← Signature
```

```json
// Header decodificado
{ "alg": "HS256", "typ": "JWT" }

// Payload decodificado (nunca guardar datos sensibles — solo está codificado, no cifrado)
{
  "sub": "user_123",       // subject — ID único del usuario
  "email": "ana@ejemplo.com",
  "role": "admin",
  "iat": 1750000000,       // issued at — cuándo se emitió
  "exp": 1750003600,       // expiry — cuándo expira (Unix timestamp)
  "jti": "uuid-del-token"  // JWT ID — identificador único del token
}

// Signature — HMAC-SHA256(base64url(header) + "." + base64url(payload), secreto)
// Garantiza integridad: si alguien modifica el payload, la firma no coincide
```

### Algoritmos de firma — cuál usar

```
HS256 (HMAC-SHA256)   → clave simétrica — el mismo secreto firma y verifica
                         ✅ Simple (un solo servicio)
                         ❌ Todos los servicios que verifican conocen el secreto
                            → si uno se compromete, todos están en riesgo

RS256 (RSA-SHA256)    → clave asimétrica — clave privada firma, clave pública verifica
                         ✅ Los consumidores solo necesitan la clave pública
                         ✅ Estándar de la industria para sistemas distribuidos
                         ❌ Más lento que HS256

ES256 (ECDSA-SHA256)  → clave asimétrica con curvas elípticas
                         ✅ Más rápido que RS256 con el mismo nivel de seguridad
                         ✅ Claves más cortas

Recomendación: RS256 o ES256 para producción. HS256 solo para apps de un solo servicio.
```

---

## Setup en ASP.NET Core

### Paquetes NuGet

```xml
<PackageReference Include="Microsoft.AspNetCore.Authentication.JwtBearer" Version="9.*" />
<PackageReference Include="System.IdentityModel.Tokens.Jwt" Version="8.*" />
<PackageReference Include="BCrypt.Net-Next" Version="4.*" />        <!-- hash de contraseñas -->
<PackageReference Include="StackExchange.Redis" Version="2.*" />    <!-- revocación con Redis -->
```

### Configuración en appsettings.json

```json
{
  "Jwt": {
    "Issuer": "https://api.miapp.com",
    "Audience": "https://miapp.com",
    "AccessTokenExpiryMinutes": 15,
    "RefreshTokenExpiryDays": 7,
    "SigningKey": ""
  }
}
```

La clave de firma **no va en appsettings.json** en producción — va en Azure Key Vault o variables de entorno. En appsettings.json se deja vacía como documentación de que existe.

### Registrar la autenticación

```csharp
// Program.cs
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;

var builder = WebApplication.CreateBuilder(args);

// Leer configuración
var jwtConfig = builder.Configuration.GetSection("Jwt");
var signingKey = new SymmetricSecurityKey(
    Encoding.UTF8.GetBytes(
        builder.Configuration["Jwt:SigningKey"]
        ?? throw new InvalidOperationException("JWT signing key no configurada")
    )
);

builder.Services
    .AddAuthentication(options => {
        options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
        options.DefaultChallengeScheme    = JwtBearerDefaults.AuthenticationScheme;
    })
    .AddJwtBearer(options => {
        options.TokenValidationParameters = new TokenValidationParameters {
            // Qué validar
            ValidateIssuer           = true,
            ValidateAudience         = true,
            ValidateLifetime         = true,      // verifica exp
            ValidateIssuerSigningKey = true,

            // Valores esperados
            ValidIssuer      = jwtConfig["Issuer"],
            ValidAudience    = jwtConfig["Audience"],
            IssuerSigningKey = signingKey,

            // Reloj
            ClockSkew = TimeSpan.FromSeconds(30),  // tolerancia de 30s para relojes desincronizados
                                                    // por defecto es 5 minutos — demasiado generoso

            // Mapear el claim "sub" a ClaimTypes.NameIdentifier automáticamente
            NameClaimType = "sub",
            RoleClaimType = "role"
        };

        // Para SignalR o endpoints que usan query string para el token
        options.Events = new JwtBearerEvents {
            OnMessageReceived = context => {
                var token = context.Request.Query["access_token"];
                var path  = context.HttpContext.Request.Path;
                if (!string.IsNullOrEmpty(token) && path.StartsWithSegments("/hubs")) {
                    context.Token = token;
                }
                return Task.CompletedTask;
            },

            // Validar que el token no esté revocado (hook al pipeline de validación)
            OnTokenValidated = async context => {
                var revokeService = context.HttpContext.RequestServices
                    .GetRequiredService<ITokenRevocationService>();
                var jti = context.Principal?.FindFirstValue("jti");
                if (jti is not null && await revokeService.IsRevokedAsync(jti)) {
                    context.Fail("Token revocado");
                }
            }
        };
    });

builder.Services.AddAuthorization(options => {
    // Política por defecto: el usuario debe estar autenticado
    options.FallbackPolicy = new AuthorizationPolicyBuilder()
        .RequireAuthenticatedUser()
        .Build();

    // Políticas personalizadas
    options.AddPolicy("AdminOnly",   p => p.RequireRole("admin"));
    options.AddPolicy("PremiumUser", p => p.RequireClaim("plan", "premium", "enterprise"));
    options.AddPolicy("SelfOrAdmin", p => p.AddRequirements(new SelfOrAdminRequirement()));
});

// Servicios propios
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<ITokenService, TokenService>();
builder.Services.AddScoped<ITokenRevocationService, RedisTokenRevocationService>();
builder.Services.AddSingleton<IConnectionMultiplexer>(
    ConnectionMultiplexer.Connect(builder.Configuration.GetConnectionString("Redis")!));

var app = builder.Build();

// El orden importa
app.UseAuthentication();  // identifica quién es
app.UseAuthorization();   // decide qué puede hacer
```

---

## Generación de tokens

```csharp
// Services/TokenService.cs
public interface ITokenService {
    string GenerateAccessToken(Usuario usuario);
    (string token, DateTime expiry) GenerateRefreshToken();
}

public class TokenService : ITokenService {
    private readonly IConfiguration _config;
    private readonly SymmetricSecurityKey _signingKey;

    public TokenService(IConfiguration config) {
        _config     = config;
        _signingKey = new SymmetricSecurityKey(
            Encoding.UTF8.GetBytes(config["Jwt:SigningKey"]!));
    }

    public string GenerateAccessToken(Usuario usuario) {
        // Claims — lo que el token asevera sobre el usuario
        var claims = new List<Claim> {
            new(JwtRegisteredClaimNames.Sub,   usuario.Id.ToString()),
            new(JwtRegisteredClaimNames.Email, usuario.Email),
            new(JwtRegisteredClaimNames.Jti,   Guid.NewGuid().ToString()),  // ID único del token
            new(JwtRegisteredClaimNames.Iat,
                DateTimeOffset.UtcNow.ToUnixTimeSeconds().ToString(),
                ClaimValueTypes.Integer64),
            new("nombre", usuario.NombreCompleto),
        };

        // Añadir roles como múltiples claims del mismo tipo
        foreach (var rol in usuario.Roles) {
            claims.Add(new Claim("role", rol));
        }

        // Añadir permisos granulares si los hay
        foreach (var permiso in usuario.Permisos) {
            claims.Add(new Claim("permission", permiso));
        }

        var expiry = DateTime.UtcNow.AddMinutes(
            _config.GetValue<int>("Jwt:AccessTokenExpiryMinutes"));

        var tokenDescriptor = new SecurityTokenDescriptor {
            Subject            = new ClaimsIdentity(claims),
            Expires            = expiry,
            Issuer             = _config["Jwt:Issuer"],
            Audience           = _config["Jwt:Audience"],
            SigningCredentials = new SigningCredentials(_signingKey, SecurityAlgorithms.HmacSha256)
        };

        var handler = new JwtSecurityTokenHandler();
        var token   = handler.CreateToken(tokenDescriptor);
        return handler.WriteToken(token);
    }

    public (string token, DateTime expiry) GenerateRefreshToken() {
        // El refresh token es un valor aleatorio opaco — NO un JWT
        // Guardamos el hash en la DB, enviamos el valor en texto plano
        var randomBytes = new byte[64];
        using var rng   = RandomNumberGenerator.Create();
        rng.GetBytes(randomBytes);

        var token  = Convert.ToBase64String(randomBytes);
        var expiry = DateTime.UtcNow.AddDays(
            _config.GetValue<int>("Jwt:RefreshTokenExpiryDays"));

        return (token, expiry);
    }
}
```

---

## Servicio de autenticación

```csharp
// Services/AuthService.cs
public interface IAuthService {
    Task<AuthResultDto> LoginAsync(LoginDto dto);
    Task<AuthResultDto> RefreshAsync(string refreshToken);
    Task LogoutAsync(string userId, string accessTokenJti, string refreshToken);
}

public class AuthService : IAuthService {
    private readonly IUsuarioRepository _usuarios;
    private readonly IRefreshTokenRepository _refreshTokens;
    private readonly ITokenService _tokenService;
    private readonly ITokenRevocationService _revocation;

    public AuthService(
        IUsuarioRepository usuarios,
        IRefreshTokenRepository refreshTokens,
        ITokenService tokenService,
        ITokenRevocationService revocation)
    {
        _usuarios      = usuarios;
        _refreshTokens = refreshTokens;
        _tokenService  = tokenService;
        _revocation    = revocation;
    }

    public async Task<AuthResultDto> LoginAsync(LoginDto dto) {
        // 1. Buscar usuario
        var usuario = await _usuarios.FindByEmailAsync(dto.Email)
            ?? throw new UnauthorizedException("Credenciales inválidas");

        // 2. Verificar contraseña con BCrypt — tiempo constante para evitar timing attacks
        if (!BCrypt.Net.BCrypt.Verify(dto.Password, usuario.PasswordHash))
            throw new UnauthorizedException("Credenciales inválidas");
        // ⚠️ El mensaje es idéntico si el usuario no existe o la contraseña es incorrecta
        //    Esto evita enumerar usuarios válidos (user enumeration attack)

        // 3. Verificar estado de la cuenta
        if (!usuario.EmailConfirmado)
            throw new UnauthorizedException("Email no verificado");
        if (usuario.Bloqueado)
            throw new UnauthorizedException("Cuenta bloqueada");

        // 4. Generar tokens
        return await EmitirTokensAsync(usuario);
    }

    public async Task<AuthResultDto> RefreshAsync(string refreshToken) {
        // 1. Buscar el refresh token en DB
        var tokenHash    = ComputeHash(refreshToken);
        var storedToken  = await _refreshTokens.FindByHashAsync(tokenHash)
            ?? throw new UnauthorizedException("Refresh token inválido");

        // 2. Validar que no esté expirado ni revocado
        if (storedToken.ExpiresAt < DateTime.UtcNow)
            throw new UnauthorizedException("Refresh token expirado");
        if (storedToken.Revocado)
            throw new UnauthorizedException("Refresh token revocado");

        // 3. Obtener el usuario
        var usuario = await _usuarios.FindByIdAsync(storedToken.UsuarioId)
            ?? throw new UnauthorizedException("Usuario no encontrado");

        // 4. Revocar el refresh token actual (rotación — un solo uso)
        await _refreshTokens.RevocarAsync(storedToken.Id);

        // 5. Emitir nuevos tokens
        return await EmitirTokensAsync(usuario);
    }

    public async Task LogoutAsync(string userId, string accessTokenJti, string refreshToken) {
        // Revocar el access token por su jti
        var accessTokenExpiry = DateTime.UtcNow.AddMinutes(15); // debe coincidir con la config
        await _revocation.RevokeAsync(accessTokenJti, accessTokenExpiry);

        // Revocar el refresh token
        var tokenHash = ComputeHash(refreshToken);
        var stored    = await _refreshTokens.FindByHashAsync(tokenHash);
        if (stored is not null) await _refreshTokens.RevocarAsync(stored.Id);
    }

    private async Task<AuthResultDto> EmitirTokensAsync(Usuario usuario) {
        var accessToken             = _tokenService.GenerateAccessToken(usuario);
        var (refreshToken, expiry)  = _tokenService.GenerateRefreshToken();

        // Guardar solo el HASH del refresh token — nunca el valor en texto plano
        await _refreshTokens.GuardarAsync(new RefreshToken {
            UsuarioId  = usuario.Id,
            TokenHash  = ComputeHash(refreshToken),
            ExpiresAt  = expiry,
            CreadoEn   = DateTime.UtcNow,
            Revocado   = false
        });

        return new AuthResultDto(accessToken, refreshToken, expiry);
    }

    private static string ComputeHash(string token) {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(token));
        return Convert.ToBase64String(bytes);
    }
}
```

---

## Revocación de tokens con Redis

Los JWTs son stateless — una vez emitidos, son válidos hasta que expiren. Para revocarlos antes (logout, cambio de contraseña, cuenta comprometida) necesitamos un denylist.

```csharp
// Services/RedisTokenRevocationService.cs
public interface ITokenRevocationService {
    Task RevokeAsync(string jti, DateTime expiry);
    Task<bool> IsRevokedAsync(string jti);
    Task RevokeAllUserTokensAsync(string userId);  // "cerrar todas las sesiones"
}

public class RedisTokenRevocationService : ITokenRevocationService {
    private readonly IDatabase _redis;
    private const string Prefix = "revoked_token:";

    public RedisTokenRevocationService(IConnectionMultiplexer mux) {
        _redis = mux.GetDatabase();
    }

    public async Task RevokeAsync(string jti, DateTime expiry) {
        var ttl = expiry - DateTime.UtcNow;
        if (ttl > TimeSpan.Zero) {
            // Guardar en Redis con TTL igual al tiempo restante del token
            // Cuando el token expire naturalmente, Redis también eliminará la entrada
            await _redis.StringSetAsync(
                key:     $"{Prefix}{jti}",
                value:   "1",
                expiry:  ttl
            );
        }
    }

    public async Task<bool> IsRevokedAsync(string jti) {
        return await _redis.KeyExistsAsync($"{Prefix}{jti}");
    }

    public async Task RevokeAllUserTokensAsync(string userId) {
        // Para revocar TODOS los tokens de un usuario, guardar un "versión de sesión"
        // Todos los tokens emitidos antes de esta versión son inválidos
        var versionKey = $"session_version:{userId}";
        await _redis.StringIncrementAsync(versionKey);
        await _redis.KeyExpireAsync(versionKey, TimeSpan.FromDays(30));
    }
}
```

### Patrón de versión de sesión para revocar todo

```csharp
// Añadir al generar el access token:
claims.Add(new Claim("session_version",
    (await _redis.StringGetAsync($"session_version:{usuario.Id}")).ToString() ?? "0"));

// En OnTokenValidated:
options.Events = new JwtBearerEvents {
    OnTokenValidated = async context => {
        var redis       = context.HttpContext.RequestServices.GetRequiredService<IConnectionMultiplexer>();
        var db          = redis.GetDatabase();
        var userId      = context.Principal?.FindFirstValue("sub");
        var tokenVersion = context.Principal?.FindFirstValue("session_version");

        if (userId is null || tokenVersion is null) {
            context.Fail("Token inválido");
            return;
        }

        var currentVersion = (await db.StringGetAsync($"session_version:{userId}")).ToString();
        if (tokenVersion != (currentVersion ?? "0")) {
            context.Fail("Sesión revocada — inicie sesión de nuevo");
        }
    }
};
```

---

## Endpoints del controlador

```csharp
[ApiController]
[Route("api/auth")]
[AllowAnonymous]  // estos endpoints no requieren autenticación previa
public class AuthController : ControllerBase {
    private readonly IAuthService _auth;

    public AuthController(IAuthService auth) => _auth = auth;

    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginDto dto) {
        // Validar con FluentValidation (middleware global)
        var result = await _auth.LoginAsync(dto);

        // Opción A: refresh token en HttpOnly cookie (más seguro ante XSS)
        Response.Cookies.Append("refresh_token", result.RefreshToken, new CookieOptions {
            HttpOnly  = true,    // no accesible por JS
            Secure    = true,    // solo HTTPS
            SameSite  = SameSiteMode.Strict,
            Expires   = result.RefreshTokenExpiry,
            Path      = "/api/auth/refresh"  // solo se envía a este endpoint
        });

        // El access token va en el cuerpo (el cliente lo guarda en memoria, no localStorage)
        return Ok(new { accessToken = result.AccessToken });
    }

    [HttpPost("refresh")]
    public async Task<IActionResult> Refresh() {
        // Leer el refresh token de la cookie HttpOnly
        if (!Request.Cookies.TryGetValue("refresh_token", out var refreshToken))
            return Unauthorized("No hay refresh token");

        var result = await _auth.RefreshAsync(refreshToken);

        Response.Cookies.Append("refresh_token", result.RefreshToken, new CookieOptions {
            HttpOnly = true, Secure = true,
            SameSite = SameSiteMode.Strict,
            Expires  = result.RefreshTokenExpiry,
            Path     = "/api/auth/refresh"
        });

        return Ok(new { accessToken = result.AccessToken });
    }

    [HttpPost("logout")]
    [Authorize]
    public async Task<IActionResult> Logout() {
        var userId = User.FindFirstValue(JwtRegisteredClaimNames.Sub)!;
        var jti    = User.FindFirstValue(JwtRegisteredClaimNames.Jti)!;

        Request.Cookies.TryGetValue("refresh_token", out var refreshToken);

        await _auth.LogoutAsync(userId, jti, refreshToken ?? "");

        Response.Cookies.Delete("refresh_token");
        return NoContent();
    }

    [HttpPost("logout-all")]
    [Authorize]
    public async Task<IActionResult> LogoutAll() {
        var userId = User.FindFirstValue(JwtRegisteredClaimNames.Sub)!;
        await _revocation.RevokeAllUserTokensAsync(userId);
        return NoContent();
    }
}
```

---

## Autorización — roles, claims y políticas

### Decoradores de autorización

```csharp
// Solo autenticado
[Authorize]

// Solo con rol específico
[Authorize(Roles = "admin")]
[Authorize(Roles = "admin,moderador")]  // admin OR moderador

// Por política
[Authorize(Policy = "AdminOnly")]
[Authorize(Policy = "PremiumUser")]

// Permitir sin autenticación en un endpoint dentro de un controlador [Authorize]
[AllowAnonymous]
```

### Requisito personalizado — SelfOrAdmin

```csharp
// Solo puede acceder a sus propios recursos, o un admin puede acceder a todos
public class SelfOrAdminRequirement : IAuthorizationRequirement { }

public class SelfOrAdminHandler : AuthorizationHandler<SelfOrAdminRequirement> {
    protected override Task HandleRequirementAsync(
        AuthorizationHandlerContext context,
        SelfOrAdminRequirement requirement)
    {
        // Admins siempre pueden
        if (context.User.IsInRole("admin")) {
            context.Succeed(requirement);
            return Task.CompletedTask;
        }

        // El usuario solo puede acceder a sus propios recursos
        var userId = context.User.FindFirstValue(ClaimTypes.NameIdentifier);
        var resource = context.Resource as HttpContext;
        var targetId = resource?.GetRouteValue("userId")?.ToString();

        if (userId is not null && userId == targetId) {
            context.Succeed(requirement);
        }

        return Task.CompletedTask;
    }
}

// Registrar el handler
builder.Services.AddSingleton<IAuthorizationHandler, SelfOrAdminHandler>();

// Uso en el controlador
[HttpGet("{userId}/perfil")]
[Authorize(Policy = "SelfOrAdmin")]
public async Task<IActionResult> GetPerfil(string userId) { ... }
```

### Resource-based authorization

```csharp
// Para autorización que depende del recurso concreto (no solo de claims)
[HttpPut("articulos/{id}")]
[Authorize]
public async Task<IActionResult> ActualizarArticulo(int id, [FromBody] ArticuloDto dto)
{
    var articulo = await _repo.GetAsync(id);
    if (articulo is null) return NotFound();

    // Verificar si este usuario puede editar ESTE artículo específico
    var authResult = await _authorizationService
        .AuthorizeAsync(User, articulo, "EditarArticulo");

    if (!authResult.Succeeded) return Forbid();

    await _repo.UpdateAsync(articulo, dto);
    return Ok();
}

// El handler tiene acceso al recurso concreto
public class ArticuloAuthorizationHandler
    : AuthorizationHandler<OperationAuthorizationRequirement, Articulo>
{
    protected override Task HandleRequirementAsync(
        AuthorizationHandlerContext context,
        OperationAuthorizationRequirement requirement,
        Articulo resource)
    {
        var userId = context.User.FindFirstValue(ClaimTypes.NameIdentifier);

        if (requirement.Name == "EditarArticulo") {
            if (resource.AutorId.ToString() == userId || context.User.IsInRole("admin")) {
                context.Succeed(requirement);
            }
        }

        return Task.CompletedTask;
    }
}
```

---

## Entidad y migración de la base de datos

```csharp
// Models/RefreshToken.cs
public class RefreshToken {
    public int      Id         { get; set; }
    public int      UsuarioId  { get; set; }
    public string   TokenHash  { get; set; } = default!;  // SHA-256 del token, no el token mismo
    public DateTime ExpiresAt  { get; set; }
    public DateTime CreadoEn   { get; set; }
    public bool     Revocado   { get; set; }
    public string?  DeviceInfo { get; set; }  // opcional: "Chrome / Windows 11"
    public string?  IpAddress  { get; set; }  // opcional: para auditoría

    public Usuario Usuario { get; set; } = default!;
}

// Migración — índice en TokenHash para búsquedas rápidas
protected override void OnModelCreating(ModelBuilder b) {
    b.Entity<RefreshToken>(e => {
        e.HasIndex(t => t.TokenHash).IsUnique();
        e.HasIndex(t => new { t.UsuarioId, t.Revocado });  // listar sesiones activas del usuario
        e.Property(t => t.TokenHash).HasMaxLength(64);
    });
}
```

---

## Hash de contraseñas — BCrypt correctamente

```csharp
// ❌ NUNCA guardar contraseñas en texto plano, ni con MD5/SHA1/SHA256
// Estos son rápidos — un atacante puede hacer millones de intentos por segundo

// ✅ BCrypt — diseñado para ser lento deliberadamente
public static string HashPassword(string password) {
    // workFactor 12 → ~250ms en hardware moderno. Ajustar según CPU.
    // Mayor factor = más seguro pero más lento para el usuario
    return BCrypt.Net.BCrypt.HashPassword(password, workFactor: 12);
}

public static bool VerifyPassword(string password, string hash) {
    return BCrypt.Net.BCrypt.Verify(password, hash);
    // Comparación en tiempo constante — no vulnerable a timing attacks
}

// Argon2 es la alternativa moderna (ganador de Password Hashing Competition 2015)
// NuGet: Konscious.Security.Cryptography.Argon2
public static byte[] HashWithArgon2(string password, byte[] salt) {
    using var hasher = new Argon2id(Encoding.UTF8.GetBytes(password)) {
        Salt          = salt,
        DegreeOfParallelism = 8,    // threads
        Iterations    = 4,
        MemorySize    = 65536       // 64 MB
    };
    return hasher.GetBytes(32);
}
```

---

## Checklist de seguridad JWT

```
TOKENS
✅ Access token con expiración corta (15 minutos máximo)
✅ Refresh token de un solo uso con rotación (invalidar al usar)
✅ Refresh token guardado como hash SHA-256 en DB
✅ jti (JWT ID) en cada access token para revocación individual
✅ ClockSkew ≤ 30 segundos (por defecto 5 minutos es demasiado)
✅ Algoritmo RS256 o ES256 (no HS256 en sistemas distribuidos)
✅ No incluir datos sensibles en el payload (emails internos, contraseñas, PII excesiva)

TRANSPORTE
✅ Siempre HTTPS (TLS 1.2+ mínimo)
✅ Access token en memoria del cliente (no localStorage — vulnerable a XSS)
✅ Refresh token en HttpOnly + Secure + SameSite=Strict cookie
✅ Cookie de refresh token con Path restringido al endpoint /refresh

CONTRASEÑAS
✅ BCrypt con workFactor 12 o Argon2id
✅ Mensajes de error idénticos para "usuario no existe" y "contraseña incorrecta"
✅ Rate limiting en el endpoint de login (ver artículo Alta Carga y Resiliencia)
✅ Account lockout tras N intentos fallidos

AUTORIZACIÓN
✅ Verificar permisos a nivel de recurso, no solo de endpoint
✅ Principio de mínimo privilegio en los claims
✅ Revocar todos los tokens al cambiar contraseña
✅ Revocar todos los tokens al detectar actividad sospechosa

REVOCACIÓN
✅ Denylist en Redis con TTL = tiempo restante del token
✅ Verificar denylist en cada request (OnTokenValidated)
✅ Versión de sesión para revocar todos los tokens de un usuario
```
