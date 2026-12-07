using Microsoft.EntityFrameworkCore;
using WebApi.Models;

namespace WebApi.Data;

public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

    public DbSet<GameSession> Games => Set<GameSession>();
    public DbSet<RoundRecord> Rounds => Set<RoundRecord>();
<<<<<<< HEAD
    public DbSet<Room> Rooms { get; set; }
    public DbSet<HostUser> HostUsers => Set<HostUser>();
    public DbSet<Word> Words { get; set; }
=======
    public DbSet<Word> Words { get; set; }

>>>>>>> origin/master
    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<GameSession>()
            .HasMany(g => g.Rounds)
            .WithOne(r => r.GameSession)
            .HasForeignKey(r => r.GameSessionId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}