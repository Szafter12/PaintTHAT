using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.Sqlite;
using WebApi.Exceptions;
using WebApi.Monitoring;

namespace WebApi.Middleware;

public sealed class GlobalExceptionHandler(
    ILogger<GlobalExceptionHandler> logger,
    IAlertService alertService) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(
        HttpContext context,
        Exception exception,
        CancellationToken cancellationToken)
    {
        var (status, title, detail) = exception switch
        {
            BadRequestException ex => (StatusCodes.Status400BadRequest, "Nieprawidłowe żądanie", ex.Message),
            UnauthorizedException ex => (StatusCodes.Status401Unauthorized, "Brak autoryzacji", ex.Message),
            KeyNotFoundException ex => (StatusCodes.Status404NotFound, "Nie znaleziono zasobu", ex.Message),
            ConflictException ex => (StatusCodes.Status409Conflict, "Konflikt danych", ex.Message),
            SqliteException { SqliteErrorCode: 5 or 6 } => (
                StatusCodes.Status503ServiceUnavailable,
                "Baza chwilowo zajęta",
                "Serwer jest chwilowo przeciążony. Spróbuj ponownie za chwilę."
            ),
            OperationCanceledException when context.RequestAborted.IsCancellationRequested => (
                499,
                "Żądanie przerwane",
                "Klient zamknął połączenie przed ukończeniem żądania."
            ),
            _ => (
                StatusCodes.Status500InternalServerError,
                "Wewnętrzny błąd serwera",
                "Wystąpił nieoczekiwany błąd. Jeśli problem będzie się powtarzał, przekaż identyfikator błędu."
            )
        };

        GameMetrics.UnhandledExceptionsTotal.WithLabels(status.ToString()).Inc();

        if (status >= 500)
        {
            logger.LogError(
                exception,
                "Nieobsłużony wyjątek ({Status}) {Method} {Path} [CorrelationId: {CorrelationId}]",
                status,
                context.Request.Method,
                context.Request.Path,
                context.TraceIdentifier);

            await alertService.SendAlertAsync(
                key: $"api:{status}:{context.Request.Path}:{exception.GetType().Name}",
                severity: status == 503 ? "warning" : "critical",
                message: $"Ścieżka: `{context.Request.Method} {context.Request.Path}`\n" +
                         $"Status: `{status}` | CorrelationId: `{context.TraceIdentifier}`\n" +
                         $"Wyjątek: `{exception.GetType().Name}: {exception.Message}`",
                cancellationToken);
        }
        else if (status != 499)
        {
            logger.LogWarning(
                "Błąd żądania ({Status}) {Method} {Path}: {Message}",
                status,
                context.Request.Method,
                context.Request.Path,
                exception.Message);
        }

        if (context.Response.HasStarted)
            return false;

        context.Response.StatusCode = status;
        await context.Response.WriteAsJsonAsync(new ProblemDetails
        {
            Status = status,
            Title = title,
            Detail = detail,
            Instance = context.Request.Path,
            Extensions =
            {
                ["correlationId"] = context.TraceIdentifier
            }
        }, cancellationToken);

        return true;
    }
}