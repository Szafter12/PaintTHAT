using Prometheus;

namespace WebApi.Monitoring;

public static class GameMetrics
{
    public static readonly Counter RoomsCreatedTotal = Metrics.CreateCounter(
        "paintthat_rooms_created_total",
        "Łączna liczba utworzonych pokojów.");

    public static readonly Counter RoomsClosedTotal = Metrics.CreateCounter(
        "paintthat_rooms_closed_total",
        "Łączna liczba zamkniętych pokojów.");

    public static readonly Counter DrawingsSavedTotal = Metrics.CreateCounter(
        "paintthat_drawings_saved_total",
        "Łączna liczba zapisanych rysunków rund.");

    public static readonly Counter AuthAttemptsTotal = Metrics.CreateCounter(
        "paintthat_auth_attempts_total",
        "Próby logowania i rejestracji.",
        new CounterConfiguration { LabelNames = ["action", "result"] });

    public static readonly Counter ClientErrorsTotal = Metrics.CreateCounter(
        "paintthat_client_errors_total",
        "Błędy zgłoszone przez frontend.",
        new CounterConfiguration { LabelNames = ["level"] });

    public static readonly Counter UnhandledExceptionsTotal = Metrics.CreateCounter(
        "paintthat_unhandled_exceptions_total",
        "Wyjątki przechwycone przez GlobalExceptionHandler.",
        new CounterConfiguration { LabelNames = ["status"] });
}