using System.ComponentModel.DataAnnotations;

namespace WebApi.Models;

public class HostUser
{
    [Key]
    public Guid Id { get; set; } = Guid.NewGuid();

    [Required]
    [EmailAddress]
    [MaxLength(100)]
    public string Email { get; set; } = string.Empty;

    public string? PasswordHash { get; set; }

    [MaxLength(100)]
    public string? GoogleSubjectId { get; set; }

    [MaxLength(20)]
    public string AuthProvider { get; set; } = "Local"; // "Local" | "Google"

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public bool IsActive { get; set; } = true;
}
