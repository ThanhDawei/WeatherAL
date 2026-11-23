using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using WeatherAL.Application.Common.DTOs;
using WeatherAL.Application.Features.Telemetry.Commands;
using Xunit;

namespace WeatherAL.IntegrationTests;

public class WeatherApiIntegrationTests : IClassFixture<WeatherApiFactory>
{
    private readonly HttpClient _client;

    public WeatherApiIntegrationTests(WeatherApiFactory factory)
    {
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task HealthAndSeededStations_ShouldReturnOk()
    {
        var health = await _client.GetAsync("/health");
        Assert.Equal(HttpStatusCode.OK, health.StatusCode);

        var stations = await _client.GetFromJsonAsync<List<StationDto>>("/api/stations");
        Assert.NotNull(stations);
        Assert.Equal(8, stations!.Count);
        Assert.Contains(stations, s => s.StationCode == "STN-HN-01");
    }

    [Fact]
    public async Task IngestTelemetry_ShouldPersistViaDapper_AndTriggerAlert()
    {
        var stations = await _client.GetFromJsonAsync<List<StationDto>>("/api/stations");
        var danang = stations!.First(s => s.StationCode == "STN-DN-05");

        var ingestPayload = new
        {
            stationCode = danang.StationCode,
            timestamp = DateTime.UtcNow,
            temperatureCelsius = 24.5,
            humidityPercent = 96.0,
            rainfallMmPerHour = 72.0,
            waterLevelMeters = 4.1,
            windSpeedKmh = 68.0,
            pressureHpa = 991.0,
            soilMoisturePercent = 92.0,
            source = "IntegrationTest"
        };

        var postResp = await _client.PostAsJsonAsync("/api/telemetry/ingest", ingestPayload);
        Assert.Equal(HttpStatusCode.OK, postResp.StatusCode);

        var result = await postResp.Content.ReadFromJsonAsync<IngestSensorReadingResult>();
        Assert.NotNull(result);
        Assert.Equal("Critical", result!.Station.Status);
        Assert.NotNull(result.TriggeredAlert);

        // Verify Dapper time-series read
        var telemetry = await _client.GetFromJsonAsync<List<SensorReadingDto>>($"/api/stations/{danang.Id}/telemetry?hoursBack=1&limit=20");
        Assert.NotNull(telemetry);
        Assert.Contains(telemetry!, r => r.Source == "IntegrationTest" && r.WaterLevelMeters == 4.1);
    }

    [Fact]
    public async Task AuthAndRbac_ShouldProtectSimulationAndAlertAcknowledge()
    {
        // Unauthenticated PUT simulation should return 401
        var unauthResp = await _client.PutAsJsonAsync("/api/simulation", new { scenario = "FlashFlood" });
        Assert.Equal(HttpStatusCode.Unauthorized, unauthResp.StatusCode);

        // Login as Operator
        var loginResp = await _client.PostAsJsonAsync("/api/auth/login", new { username = "operator", password = "Operator@123" });
        Assert.Equal(HttpStatusCode.OK, loginResp.StatusCode);
        var loginData = await loginResp.Content.ReadFromJsonAsync<LoginResultDto>();
        Assert.NotNull(loginData);

        _client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", loginData!.Token);
        var authResp = await _client.PutAsJsonAsync("/api/simulation", new { scenario = "HeavyRain", targetStationCode = "STN-HN-01" });
        Assert.Equal(HttpStatusCode.OK, authResp.StatusCode);
    }
}

public class WeatherApiFactory : WebApplicationFactory<Program>, IDisposable
{
    private readonly string _dbPath = Path.Combine(Path.GetTempPath(), $"weatheral_test_{Guid.NewGuid():N}.db");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.ConfigureAppConfiguration((_, config) =>
        {
            config.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["DatabaseProvider"] = "Sqlite",
                ["ConnectionStrings:SqliteConnection"] = $"Data Source={_dbPath}",
                ["MlService:BaseUrl"] = "http://127.0.0.1:59999" // Force fallback path deterministically
            });
        });
    }

    public new void Dispose()
    {
        base.Dispose();
        try
        {
            if (File.Exists(_dbPath))
                File.Delete(_dbPath);
        }
        catch
        {
            // Ignore Windows file lock cleanup race
        }
    }
}
