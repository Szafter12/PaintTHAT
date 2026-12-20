using System.Text.RegularExpressions;
using Serilog.Context;

namespace WebApi.Middleware;

public sealed partial class CorrelationIdMiddleware(RequestDelegate next)
{
    public const string HeaderName = "X-Correlation-Id";

    [GeneratedRegex("^[a-zA-Z0-9_-]{4,64}$")]
    private static partial Regex ValidIdRegex();

    public async Task InvokeAsync(HttpContext context)
    {
        var incoming = context.Request.Headers[HeaderName].FirstOrDefault();
        var correlationId = !string.IsNullOrWhiteSpace(incoming) && ValidIdRegex().IsMatch(incoming)
            ? incoming
            : Guid.NewGuid().ToString("N")[..16];

        context.TraceIdentifier = correlationId;
        context.Response.Headers[HeaderName] = correlationId;

        using (LogContext.PushProperty("CorrelationId", correlationId))
        {
            await next(context);
        }
    }
}