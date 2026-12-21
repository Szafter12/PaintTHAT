using Microsoft.Extensions.Diagnostics.HealthChecks;
using WebApi.Data;

namespace WebApi.HealthChecks;

public class SqliteHealthCheck : IHealthCheck
{
    private readonly AppDbContext _context;

    public SqliteHealthCheck(AppDbContext context)
    {
        _context = context;
    }

    public async Task<HealthCheckResult> CheckHealthAsync(
        HealthCheckContext context,
        CancellationToken cancellationToken = default)
    {
        try
        {
            var canConnect = await _context.Database.CanConnectAsync(cancellationToken);
            return canConnect
                ? HealthCheckResult.Healthy("Połączenie z SQLite działa.")
                : HealthCheckResult.Unhealthy("Brak połączenia z SQLite.");
        }
        catch (Exception ex)
        {
            return HealthCheckResult.Unhealthy("Błąd podczas sprawdzania SQLite.", ex);
        }
    }
}