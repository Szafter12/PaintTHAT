using Microsoft.AspNetCore.Mvc.Testing;
using NBomber.CSharp;
using NBomber.Http.CSharp;
using Xunit;

namespace WebApi.Tests.Performance;

public class ApiLoadTests : IClassFixture<WebApplicationFactory<Program>>
{
    private readonly WebApplicationFactory<Program> _factory;

    public ApiLoadTests(WebApplicationFactory<Program> factory)
    {
        _factory = factory;
    }

    [Fact]
    public void HealthEndpoint_ShouldHandle50ConcurrentUsersWithoutErrors()
    {
        using var httpClient = _factory.CreateClient();

        var scenario = Scenario.Create("paintthat_api_load", async context =>
        {
            var request = Http.CreateRequest("GET", "/api/health");
            var response = await Http.Send(httpClient, request);
            return response;
        })
        .WithoutWarmUp()
        .WithLoadSimulations(
            Simulation.KeepConstant(copies: 50, during: TimeSpan.FromSeconds(10))
        );

        var stats = NBomberRunner
            .RegisterScenarios(scenario)
            .Run();

        var scnStats = stats.ScenarioStats[0];
        Assert.Equal(0, scnStats.Fail.Request.Count);
        Assert.True(scnStats.Ok.Latency.Percent95 < 200, $"Zbyt wysokie opóźnienie p95: {scnStats.Ok.Latency.Percent95} ms");
    }
}