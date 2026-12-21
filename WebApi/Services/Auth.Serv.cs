using Microsoft.EntityFrameworkCore;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.IdentityModel.Tokens;
using WebApi.Data;
using WebApi.DTOs;
using Google.Apis.Auth;
using WebApi.Models;


namespace WebApi.Services;

public interface IAuthService
{
    Task<string> LoginWithGoogleAsync(GoogleLoginRequestDto dto);
    Task<bool> RegisterAsync(RegisterHostRequestDto dto);
    Task<string> LoginAsync(LoginHostRequestDto dto);
}

public class AuthService : IAuthService
{
    private readonly AppDbContext _context;
    private readonly IConfiguration _configuration;
    private readonly ILogger<AuthService> _logger;
    public async Task<string> LoginWithGoogleAsync(GoogleLoginRequestDto dto)
    {
<<<<<<< HEAD
        var clientId = _configuration["GoogleAuth:ClientId"];
        if (string.IsNullOrWhiteSpace(clientId))
        {
            _logger.LogError("Brak konfiguracji GoogleAuth:ClientId.");
            throw new InvalidOperationException("Logowanie Google nie jest skonfigurowane po stronie serwera.");
        }

        GoogleJsonWebSignature.Payload payload;
        try
=======
        _context = context;
        _configuration = configuration;
    }

    public async Task<bool> RegisterAsync(RegisterHostRequestDto dto)
    {
        var normalizedEmail = dto.Email.Trim().ToLowerInvariant();
        if (string.IsNullOrWhiteSpace(normalizedEmail) || string.IsNullOrWhiteSpace(dto.Password))
            throw new Exception("Email i hasło są wymagane.");

        if (dto.Password.Length < 6)
            throw new Exception("Hasło musi mieć co najmniej 6 znaków.");

        var emailExists = await _context.HostUsers.AnyAsync(u => u.Email == normalizedEmail);
        if (emailExists)
            throw new Exception("Konto z podanym adresem email już istnieje.");

        var newUser = new HostUser
        {
            Email = normalizedEmail,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(dto.Password)
        };

        _context.HostUsers.Add(newUser);
        await _context.SaveChangesAsync();
        return true;
    }

    public async Task<string> LoginAsync(LoginHostRequestDto dto)
    {
        var normalizedEmail = dto.Email.Trim().ToLowerInvariant();
        var user = await _context.HostUsers.FirstOrDefaultAsync(u => u.Email == normalizedEmail);
        if (user == null || !user.IsActive)
        {
            throw new Exception("Nieprawidłowy email lub hasło.");
        }

        if (!BCrypt.Net.BCrypt.Verify(dto.Password, user.PasswordHash))
>>>>>>> 9d48978bb05ba5ef40830612fe5ffdb3ef29be37
        {
            var settings = new GoogleJsonWebSignature.ValidationSettings
            {
                Audience = new[] { clientId }
            };
            payload = await GoogleJsonWebSignature.ValidateAsync(dto.IdToken, settings);
        }
        catch (InvalidJwtException ex)
        {
            _logger.LogWarning(ex, "Odrzucono nieprawidłowy token Google ID Token.");
            throw new Exception("Nieprawidłowy lub wygasły token Google.");
        }

<<<<<<< HEAD
        if (string.IsNullOrWhiteSpace(payload.Email) || !payload.EmailVerified)
        {
            _logger.LogWarning("Próba logowania Google z niezweryfikowanym mailem: {Email}", payload.Email);
            throw new Exception("Adres email w koncie Google nie jest zweryfikowany.");
        }

        var user = await _context.HostUsers.FirstOrDefaultAsync(u => u.Email == payload.Email);
        if (user == null)
        {
            user = new HostUser
            {
                Email = payload.Email,
                // Losowe hasło, żeby nikt nie wszedł logowaniem bez znania hasła
                PasswordHash = BCrypt.Net.BCrypt.HashPassword(Guid.NewGuid().ToString("N"))
            };

            _context.HostUsers.Add(user);
            await _context.SaveChangesAsync();
            _logger.LogInformation("Utworzono nowego hosta {UserId} ({Email}) przez Google OAuth.", user.Id, user.Email);
        }
        else if (!user.IsActive)
        {
            _logger.LogWarning("Próba logowania Google na nieaktywne konto {UserId} ({Email}).", user.Id, user.Email);
            throw new Exception("Konto jest nieaktywne.");
        }

        var (token, expires) = GenerateJwtToken(user, dto.RememberMe);
        _logger.LogInformation("Zalogowano hosta {UserId} przez Google OAuth (RememberMe={RememberMe}, Expires={Expires:u})", user.Id, dto.RememberMe, expires);
        return token;
    }

    private (string Token, DateTime Expires) GenerateJwtToken(HostUser user, bool rememberMe)
    {
        var claims = new[]
        {
        new Claim(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
        new Claim(JwtRegisteredClaimNames.Email, user.Email),
        new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString())
    };
=======
        var claims = new[]
        {
            new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new Claim(ClaimTypes.Email, user.Email),
            new Claim(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new Claim(JwtRegisteredClaimNames.Email, user.Email),
            new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString())
        };
>>>>>>> 9d48978bb05ba5ef40830612fe5ffdb3ef29be37

        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_configuration["JwtSettings:Secret"]!));
        var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

        var expiryMinutes = double.TryParse(_configuration["JwtSettings:ExpiryMinutes"], out var parsedMinutes)
            ? parsedMinutes
            : 60;

        var expires = rememberMe
            ? DateTime.UtcNow.AddDays(30)
            : DateTime.UtcNow.AddMinutes(expiryMinutes);

        var token = new JwtSecurityToken(
            issuer: _configuration["JwtSettings:Issuer"],
            audience: _configuration["JwtSettings:Audience"],
            claims: claims,
            expires: expires,
            signingCredentials: creds
        );

        return (new JwtSecurityTokenHandler().WriteToken(token), expires);
    }
    public AuthService(
        AppDbContext context,
        IConfiguration configuration,
        ILogger<AuthService>? logger = null)
    {
        _context = context;
        _configuration = configuration;
        _logger = logger ?? Microsoft.Extensions.Logging.Abstractions.NullLogger<AuthService>.Instance;
    }

    public async Task<bool> RegisterAsync(RegisterHostRequestDto dto)
    {
        var emailExists = await _context.HostUsers.AnyAsync(u => u.Email == dto.Email);
        if (emailExists)
        {
            _logger.LogWarning("Próba rejestracji na istniejący email: {Email}", dto.Email);
            throw new Exception("Konto z podanym adresem email już istnieje.");
        }

        var newUser = new HostUser
        {
            Email = dto.Email,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(dto.Password)
        };

        _context.HostUsers.Add(newUser);
        await _context.SaveChangesAsync();

        _logger.LogInformation("Zarejestrowano nowego hosta {UserId} ({Email})", newUser.Id, newUser.Email);
        return true;
    }

    public async Task<string> LoginAsync(LoginHostRequestDto dto)
    {
        // Szukamy gościa w bazie
        var user = await _context.HostUsers.FirstOrDefaultAsync(u => u.Email == dto.Email);
        if (user == null || !user.IsActive)
        {
            _logger.LogWarning("Nieudane logowanie (brak konta lub nieaktywne): {Email}", dto.Email);
            throw new Exception("Nieprawidłowy email lub hasło.");
        }

        // Weryfikujemy hash
        if (!BCrypt.Net.BCrypt.Verify(dto.Password, user.PasswordHash))
        {
            _logger.LogWarning("Nieudane logowanie (błędne hasło) dla hosta {UserId} ({Email})", user.Id, user.Email);
            throw new Exception("Nieprawidłowy email lub hasło.");
        }
        var (token, expires) = GenerateJwtToken(user, dto.RememberMe);
        _logger.LogInformation("Zalogowano hosta {UserId} (RememberMe={RememberMe}, Expires={Expires:u})", user.Id, dto.RememberMe, expires);
        return token;
    }
}