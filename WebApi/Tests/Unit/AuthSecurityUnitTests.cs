using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Identity;
using Microsoft.IdentityModel.Tokens;
using Xunit;

namespace WebApiTests.Unit;

public class AuthSecurityUnitTests
{
    [Fact]
    public void PasswordHasher_ShouldHashAndVerifyCorrectPassword()
    {
        var hasher = new PasswordHasher<string>();
        var rawPassword = "SuperTajneHaslo123!";

        var hash = hasher.HashPassword("host@agh.edu.pl", rawPassword);

        Assert.NotEqual(rawPassword, hash);
        Assert.Equal(PasswordVerificationResult.Success, hasher.VerifyHashedPassword("host@agh.edu.pl", hash, rawPassword));
        Assert.Equal(PasswordVerificationResult.Failed, hasher.VerifyHashedPassword("host@agh.edu.pl", hash, "ZleHaslo"));
    }

    [Fact]
    public void JwtGenerator_ShouldCreateValidTokenWithEmailClaim()
    {
        var secret = "BardzoDlugiKluczTestowyMinimum32Znaki!!";
        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret));
        var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

        var token = new JwtSecurityToken(
            issuer: "PaintTHAT",
            audience: "PaintTHATClient",
            claims: new[] { new Claim(ClaimTypes.Email, "host@agh.edu.pl") },
            expires: DateTime.UtcNow.AddHours(1),
            signingCredentials: creds
        );

        var tokenString = new JwtSecurityTokenHandler().WriteToken(token);
        var parsed = new JwtSecurityTokenHandler().ReadJwtToken(tokenString);

        Assert.Contains(parsed.Claims, c => c.Type == ClaimTypes.Email && c.Value == "host@agh.edu.pl");
        Assert.True(parsed.ValidTo > DateTime.UtcNow);
    }
}