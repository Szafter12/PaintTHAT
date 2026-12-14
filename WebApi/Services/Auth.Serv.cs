using Microsoft.EntityFrameworkCore;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.IdentityModel.Tokens;
using WebApi.Data;
using WebApi.DTOs;
using WebApi.Models;

namespace WebApi.Services;

public interface IAuthService
{
    Task<bool> RegisterAsync(RegisterHostRequestDto dto);
    Task<string> LoginAsync(LoginHostRequestDto dto);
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
        {
            throw new Exception("Nieprawidłowy email lub hasło.");
        }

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

        var expires = dto.RememberMe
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