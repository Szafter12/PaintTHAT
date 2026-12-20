using System.Collections.Concurrent;
using System.Net.Http.Json;

namespace WebApi.Monitoring;

public interface IAlertService
{
    Task SendAlertAsync(string key, string severity, string message, CancellationToken cancellationToken = default);
}

public sealed class WebhookAlertService(
    IHttpClientFactory httpClientFactory,
    IConfiguration configuration,
    ILogger<WebhookAlertService> logger) : IAlertService
{
    private static readonly TimeSpan Cooldown = TimeSpan.FromMinutes(5);
    private readonly ConcurrentDictionary<string, DateTimeOffset> _lastSent = new();

    public async Task SendAlertAsync(
        string key,
        string severity,
        string message,
        CancellationToken cancellationToken = default)
    {
        var webhookUrl = configuration["Alerting:WebhookUrl"];
        if (string.IsNullOrWhiteSpace(webhookUrl))
            return;

        var now = DateTimeOffset.UtcNow;
        if (_lastSent.TryGetValue(key, out var previous) && now - previous < Cooldown)
            return;

        if (_lastSent.Count > 500)
        {
            foreach (var entry in _lastSent)
            {
                if (now - entry.Value >= Cooldown)
                    _lastSent.TryRemove(entry.Key, out _);
            }
        }

        _lastSent[key] = now;

        var formatted = $"**[{severity.ToUpperInvariant()}] PaintThat**\n{message}";
        if (formatted.Length > 1900)
            formatted = formatted[..1900] + "...";

        try
        {
            using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            cts.CancelAfter(TimeSpan.FromSeconds(3));

            var client = httpClientFactory.CreateClient("AlertWebhook");
            var response = await client.PostAsJsonAsync(webhookUrl, new { content = formatted }, cts.Token);
            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning("Webhook alertowy zwrócił status {StatusCode}", response.StatusCode);
            }
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Nie udało się wysłać alertu webhook ({AlertKey})", key);
        }
    }
}