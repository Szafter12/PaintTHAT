using System.Net.Sockets;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Diagnostics.HealthChecks;

namespace WebApi.Monitoring;

public sealed class SqliteHealthCheck(IConfiguration configuration) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(
        HealthCheckContext context,
        CancellationToken cancellationToken = default)
    {
        var connectionString = configuration.GetConnectionString("DefaultConnection")
                               ?? "Data Source=paintthat.db";
        try
        {
            await using var connection = new SqliteConnection(connectionString);
            await connection.OpenAsync(cancellationToken);

            await using var command = connection.CreateCommand();
            command.CommandText = "SELECT 1;";
            command.CommandTimeout = 3;
            await command.ExecuteScalarAsync(cancellationToken);

            return HealthCheckResult.Healthy("SQLite odpowiada.");
        }
        catch (Exception ex)
        {
            return HealthCheckResult.Unhealthy("Błąd połączenia z SQLite.", ex);
        }
    }
}

public sealed class GameServerHealthCheck(
    IHttpClientFactory httpClientFactory,
    IConfiguration configuration) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(
        HealthCheckContext context,
        CancellationToken cancellationToken = default)
    {
        var healthUrl = configuration["Monitoring:GameServerHealthUrl"];
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        cts.CancelAfter(TimeSpan.FromSeconds(2));

        try
        {
            if (!string.IsNullOrWhiteSpace(healthUrl))
            {
                var client = httpClientFactory.CreateClient("HealthProbe");
                var response = await client.GetAsync(healthUrl, cts.Token);
                return response.IsSuccessStatusCode
                    ? HealthCheckResult.Healthy("GameServer HTTP /health OK.")
                    : HealthCheckResult.Degraded($"GameServer zwrócił status {(int)response.StatusCode}.");
            }

            var host = configuration["Monitoring:GameServerHost"] ?? "gameserver";
            var port = configuration.GetValue("Monitoring:GameServerPort", 18080);

            using var tcpClient = new TcpClient();
            await tcpClient.ConnectAsync(host, port, cts.Token);
            return HealthCheckResult.Healthy($"GameServer TCP {host}:{port} osiągalny.");
        }
        catch (Exception ex)
        {
            return HealthCheckResult.Degraded("GameServer chwilowo nieosiągalny.", ex);
        }
    }
}