using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using WebApi.Monitoring;

namespace WebApi.Controllers;

public sealed class ClientLogDto
{
    [Required]
    [MaxLength(16)]
    public string Level { get; set; } = "error";

    [Required]
    [MaxLength(1000)]
    public string Message { get; set; } = string.Empty;

    [MaxLength(4000)]
    public string? Stack { get; set; }

    [MaxLength(120)]
    public string? Component { get; set; }

    [MaxLength(300)]
    public string? Url { get; set; }

    [MaxLength(64)]
    public string? SessionId { get; set; }

    [MaxLength(64)]
    public string? CorrelationId { get; set; }

    [MaxLength(15)]
    public List<string>? Breadcrumbs { get; set; }
}

[ApiController]
[Route("api/client-logs")]
public sealed class ClientLogsController(
    ILogger<ClientLogsController> logger,
    IAlertService alertService) : ControllerBase
{
    [HttpPost]
    [EnableRateLimiting("client-logs")]
    [RequestSizeLimit(32_768)]
    public async Task<IActionResult> Ingest([FromBody] ClientLogDto dto, CancellationToken cancellationToken)
    {
        var normalizedLevel = dto.Level.Trim().ToLowerInvariant();
        if (normalizedLevel is not ("debug" or "info" or "warn" or "error" or "fatal"))
            normalizedLevel = "error";

        GameMetrics.ClientErrorsTotal.WithLabels(normalizedLevel).Inc();

        var sanitizedBreadcrumbs = dto.Breadcrumbs?
            .Take(15)
            .Select(b => b.Length > 250 ? b[..250] : b)
            .ToList();

        var logLevel = normalizedLevel switch
        {
            "fatal" => LogLevel.Critical,
            "error" => LogLevel.Error,
            "warn" => LogLevel.Warning,
            "info" => LogLevel.Information,
            _ => LogLevel.Debug
        };

        logger.Log(
            logLevel,
            "FrontendLog [{SessionId}] {Component} {Url}: {ClientMessage} | Stack: {Stack} | Breadcrumbs: {@Breadcrumbs}",
            dto.SessionId ?? "-",
            dto.Component ?? "-",
            dto.Url ?? "-",
            dto.Message,
            dto.Stack ?? "-",
            sanitizedBreadcrumbs ?? []);

        if (normalizedLevel == "fatal")
        {
            await alertService.SendAlertAsync(
                key: $"frontend:fatal:{dto.Component}:{dto.Message[..Math.Min(60, dto.Message.Length)]}",
                severity: "critical",
                message: $"Crash na froncie (`{dto.Url}` / `{dto.Component}`)\n" +
                         $"Sesja: `{dto.SessionId}` | CorrelationId: `{dto.CorrelationId}`\n" +
                         $"Błąd: `{dto.Message}`",
                cancellationToken);
        }

        return Accepted();
    }
}