using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Google.Apis.Auth;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using WebApi.Data;
using WebApi.DTOs;
using WebApi.Exceptions;
using WebApi.Models;
using WebApi.Monitoring;

namespace WebApi.Services;

public interface IAuthService
{
    Task<bool> RegisterAsync(RegisterHostRequestDto dto);
    Task<string> LoginAsync(LoginHostRequestDto dto);
    Task<string> LoginWithGoogleAsync(GoogleLoginRequestDto dto);
}

public class AuthService : IAuthService
{
    private readonly AppDbContext _context;
    private readonly IConfiguration _configuration;

    public AuthService(AppDbContext context, IConfiguration configuration)
    {
        _context = context;
        _configuration = configuration;
    }

    public async Task<bool> RegisterAsync(RegisterHostRequestDto dto)
    {
        var normalizedEmail = dto.Email?.Trim().ToLowerInvariant() ?? string.Empty;
        if (string.IsNullOrWhiteSpace(normalizedEmail) || string.IsNullOrWhiteSpace(dto.Password))
        {
            GameMetrics.AuthAttemptsTotal.WithLabels("register", "failure").Inc();
            throw new BadRequestException("Email i hasło są wymagane.");
        }

        if (dto.Password.Length < 6)
        {
            GameMetrics.AuthAttemptsTotal.WithLabels("register", "failure").Inc();
            throw new BadRequestException("Hasło musi mieć co najmniej 6 znaków.");
        }

        var emailExists = await _context.HostUsers.AnyAsync(u => u.Email == normalizedEmail);
        if (emailExists)
        {
            GameMetrics.AuthAttemptsTotal.WithLabels("register", "failure").Inc();
            throw new ConflictException("Konto z podanym adresem email już istnieje.");
        }

        var newUser = new HostUser
        {
            Email = normalizedEmail,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(dto.Password),
            AuthProvider = "Local"
        };

        _context.HostUsers.Add(newUser);
        await _context.SaveChangesAsync();

        GameMetrics.AuthAttemptsTotal.WithLabels("register", "success").Inc();
        return true;
    }

    public async Task<string> LoginAsync(LoginHostRequestDto dto)
    {
        var normalizedEmail = dto.Email?.Trim().ToLowerInvariant() ?? string.Empty;
        var user = await _context.HostUsers.FirstOrDefaultAsync(u => u.Email == normalizedEmail);
        if (user == null || !user.IsActive)
        {
            GameMetrics.AuthAttemptsTotal.WithLabels("login", "failure").Inc();
            throw new UnauthorizedException("Nieprawidłowy email lub hasło.");
        }

        if (string.IsNullOrEmpty(user.PasswordHash))
        {
            GameMetrics.AuthAttemptsTotal.WithLabels("login", "failure").Inc();
            throw new UnauthorizedException("To konto korzysta z logowania przez Google. Użyj przycisku Google.");
        }

        if (!BCrypt.Net.BCrypt.Verify(dto.Password, user.PasswordHash))
        {
            GameMetrics.AuthAttemptsTotal.WithLabels("login", "failure").Inc();
            throw new UnauthorizedException("Nieprawidłowy email lub hasło.");
        }

        GameMetrics.AuthAttemptsTotal.WithLabels("login", "success").Inc();
        return GenerateJwtToken(user, dto.RememberMe);
    }

    public async Task<string> LoginWithGoogleAsync(GoogleLoginRequestDto dto)
    {
        var googleClientId = _configuration["GoogleAuth:ClientId"];
        if (string.IsNullOrWhiteSpace(googleClientId))
        {
            throw new InvalidOperationException("Brak konfiguracji GoogleAuth:ClientId na serwerze.");
        }

        GoogleJsonWebSignature.Payload payload;
        try
        {
            var settings = new GoogleJsonWebSignature.ValidationSettings
            {
                Audience = [googleClientId]
            };
            payload = await GoogleJsonWebSignature.ValidateAsync(dto.IdToken, settings);
        }
        catch (InvalidJwtException)
        {
            GameMetrics.AuthAttemptsTotal.WithLabels("google", "failure").Inc();
            throw new UnauthorizedException("Nieprawidłowy lub wygasły token Google.");
        }

        if (!payload.EmailVerified || string.IsNullOrWhiteSpace(payload.Email))
        {
            GameMetrics.AuthAttemptsTotal.WithLabels("google", "failure").Inc();
            throw new UnauthorizedException("Konto Google musi mieć zweryfikowany adres email.");
        }

        var normalizedEmail = payload.Email.Trim().ToLowerInvariant();

        // 1. Szukamy po stałym identyfikatorze Google
        var user = await _context.HostUsers
            .FirstOrDefaultAsync(u => u.GoogleSubjectId == payload.Subject);

        // 2. Jeśli brak, szukamy po emailu i łączymy konto z Google
        if (user == null)
        {
            user = await _context.HostUsers
                .FirstOrDefaultAsync(u => u.Email == normalizedEmail);

            if (user != null)
            {
                user.GoogleSubjectId = payload.Subject;
                await _context.SaveChangesAsync();
            }
            else
            {
                // 3. Nowy użytkownik — automatyczna rejestracja
                user = new HostUser
                {
                    Email = normalizedEmail,
                    PasswordHash = null,
                    GoogleSubjectId = payload.Subject,
                    AuthProvider = "Google",
                    IsActive = true
                };
                _context.HostUsers.Add(user);
                await _context.SaveChangesAsync();
            }
        }

        if (!user.IsActive)
        {
            GameMetrics.AuthAttemptsTotal.WithLabels("google", "failure").Inc();
            throw new UnauthorizedException("To konto jest nieaktywne.");
        }

        GameMetrics.AuthAttemptsTotal.WithLabels("google", "success").Inc();
        return GenerateJwtToken(user, dto.RememberMe);
    }

    private string GenerateJwtToken(HostUser user, bool rememberMe)
    {
        var claims = new[]
        {
            new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new Claim(ClaimTypes.Email, user.Email),
            new Claim(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new Claim(JwtRegisteredClaimNames.Email, user.Email),
            new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString())
        };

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

        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}