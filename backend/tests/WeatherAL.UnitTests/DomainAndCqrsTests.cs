using WeatherAL.Application.Common.DTOs;
using WeatherAL.Application.Common.Interfaces;
using WeatherAL.Application.Features.Telemetry.Commands;
using WeatherAL.Domain.Entities;
using WeatherAL.Domain.Enums;
using Xunit;

namespace WeatherAL.UnitTests;

public class DomainAndCqrsTests
{
    [Fact]
    public void EvaluateTelemetry_ShouldReturnSafe_WhenAllMetricsNormal()
    {
        var station = new MonitoringStation
        {
            StationCode = "TEST-01",
            WarningWaterLevelMeters = 3.0,
            DangerWaterLevelMeters = 4.5,
            WarningRainfallMmPerHour = 25,
            DangerRainfallMmPerHour = 50
        };

        var result = station.EvaluateTelemetry(rainfallMmPerHour: 8.0, waterLevelMeters: 1.5, windSpeedKmh: 15, mlFloodProbability: 0.12);

        Assert.Equal(StationStatus.Safe, result.Status);
        Assert.Null(result.AlertSeverity);
    }

    [Fact]
    public void EvaluateTelemetry_ShouldReturnEmergency_WhenWaterExceedsDangerAndMlHigh()
    {
        var station = new MonitoringStation
        {
            StationCode = "TEST-02",
            WarningWaterLevelMeters = 3.0,
            DangerWaterLevelMeters = 4.5,
            WarningRainfallMmPerHour = 25,
            DangerRainfallMmPerHour = 50
        };

        var result = station.EvaluateTelemetry(rainfallMmPerHour: 62.0, waterLevelMeters: 4.9, windSpeedKmh: 40, mlFloodProbability: 0.91);

        Assert.Equal(StationStatus.Critical, result.Status);
        Assert.Equal(AlertSeverity.Emergency, result.AlertSeverity);
        Assert.Equal("WaterLevelMeters", result.TriggeredMetric);
    }

    [Fact]
    public void EvaluateTelemetry_ShouldTriggerMlWarning_WhenMlExceeds55Percent()
    {
        var station = new MonitoringStation
        {
            StationCode = "TEST-03",
            WarningWaterLevelMeters = 3.0,
            DangerWaterLevelMeters = 4.5,
            WarningRainfallMmPerHour = 25,
            DangerRainfallMmPerHour = 50
        };

        var result = station.EvaluateTelemetry(rainfallMmPerHour: 12.0, waterLevelMeters: 2.1, windSpeedKmh: 20, mlFloodProbability: 0.67);

        Assert.Equal(StationStatus.Warning, result.Status);
        Assert.Equal(AlertSeverity.Warning, result.AlertSeverity);
        Assert.Equal("MlEarlyWarning", result.AlertType);
    }

    [Fact]
    public void DisasterAlert_AcknowledgeAfterResolve_ShouldThrow()
    {
        var alert = new DisasterAlert { Title = "Test Alert" };
        alert.Resolve("Resolved manually");

        Assert.Throws<InvalidOperationException>(() => alert.Acknowledge(Guid.NewGuid()));
    }

    [Fact]
    public void IngestValidator_RejectsInvalidHumidity()
    {
        var validator = new IngestSensorReadingValidator();
        var cmd = new IngestSensorReadingCommand("STN-HN-01", null, 28, 130, 10, 2, 10, 1010, 45);

        var validation = validator.Validate(cmd);

        Assert.False(validation.IsValid);
        Assert.Contains(validation.Errors, e => e.PropertyName == "HumidityPercent");
    }

    [Fact]
    public async Task IngestHandler_InsertsViaDapperAndGeneratesAlert()
    {
        var station = new MonitoringStation
        {
            Id = Guid.NewGuid(),
            StationCode = "STN-HU-04",
            Name = "Trạm Kim Long",
            WarningWaterLevelMeters = 2.0,
            DangerWaterLevelMeters = 3.5,
            WarningRainfallMmPerHour = 30,
            DangerRainfallMmPerHour = 55
        };

        var fakeStationRepo = new FakeStationRepo(station);
        var fakeReadingRepo = new FakeReadingRepo();
        var fakeAlertRepo = new FakeAlertRepo();
        var fakeMl = new FakeMlClient(0.89);
        var fakeNotifier = new FakeNotifier();
        var fakeSim = new FakeSimService();

        var handler = new IngestSensorReadingHandler(
            fakeStationRepo, fakeReadingRepo, fakeAlertRepo, fakeMl, fakeNotifier, fakeSim);

        var cmd = new IngestSensorReadingCommand(
            "STN-HU-04", DateTime.UtcNow, 25.0, 96.0, 65.0, 3.8, 55.0, 992.0, 90.0);

        var res = await handler.Handle(cmd, CancellationToken.None);

        Assert.Equal("Critical", res.Station.Status);
        Assert.NotNull(res.TriggeredAlert);
        Assert.Single(fakeReadingRepo.Inserted);
        Assert.Single(fakeAlertRepo.AddedAlerts);
        Assert.Equal(1, fakeNotifier.BroadcastCount);
    }

    private sealed class FakeStationRepo : IStationRepository
    {
        private readonly MonitoringStation _station;
        public FakeStationRepo(MonitoringStation s) => _station = s;
        public Task<List<MonitoringStation>> GetAllAsync(CancellationToken ct = default) => Task.FromResult(new List<MonitoringStation> { _station });
        public Task<MonitoringStation?> GetByIdAsync(Guid id, CancellationToken ct = default) => Task.FromResult(id == _station.Id ? _station : null);
        public Task<MonitoringStation?> GetByCodeAsync(string code, CancellationToken ct = default) => Task.FromResult(code == _station.StationCode ? _station : null);
        public Task AddAsync(MonitoringStation station, CancellationToken ct = default) => Task.CompletedTask;
        public Task SaveChangesAsync(CancellationToken ct = default) => Task.CompletedTask;
    }

    private sealed class FakeReadingRepo : ISensorReadingRepository
    {
        public List<SensorReading> Inserted { get; } = new();
        public Task<long> InsertAsync(SensorReading reading, CancellationToken ct = default)
        {
            Inserted.Add(reading);
            return Task.FromResult((long)Inserted.Count);
        }
        public Task<int> InsertBatchAsync(IEnumerable<SensorReading> readings, CancellationToken ct = default) => Task.FromResult(0);
        public Task<List<SensorReading>> GetByStationAsync(Guid stationId, int hoursBack, int limit, CancellationToken ct = default) => Task.FromResult(new List<SensorReading>());
        public Task<double> GetRecentCumulativeRainfallAsync(Guid stationId, int hoursBack, CancellationToken ct = default) => Task.FromResult(25.0);
        public Task<(int, double, double, double)> GetTelemetryStats24hAsync(CancellationToken ct = default) => Task.FromResult((0, 0.0, 0.0, 0.0));
    }

    private sealed class FakeAlertRepo : IAlertRepository
    {
        public List<DisasterAlert> AddedAlerts { get; } = new();
        public Task<List<DisasterAlert>> GetAlertsAsync(AlertStatus? status, AlertSeverity? severity, Guid? stationId, int limit, CancellationToken ct = default) => Task.FromResult(AddedAlerts);
        public Task<DisasterAlert?> GetByIdAsync(Guid id, CancellationToken ct = default) => Task.FromResult<DisasterAlert?>(null);
        public Task<bool> HasRecentActiveAlertAsync(Guid stationId, string alertType, TimeSpan cooldownWindow, CancellationToken ct = default) => Task.FromResult(false);
        public Task<int> CountActiveAlertsAsync(CancellationToken ct = default) => Task.FromResult(AddedAlerts.Count);
        public Task<List<AlertRule>> GetRulesAsync(CancellationToken ct = default) => Task.FromResult(new List<AlertRule>());
        public Task<AlertRule?> GetRuleByIdAsync(Guid id, CancellationToken ct = default) => Task.FromResult<AlertRule?>(null);
        public Task AddAlertAsync(DisasterAlert alert, CancellationToken ct = default) { AddedAlerts.Add(alert); return Task.CompletedTask; }
        public Task AddRuleAsync(AlertRule rule, CancellationToken ct = default) => Task.CompletedTask;
        public Task SaveChangesAsync(CancellationToken ct = default) => Task.CompletedTask;
    }

    private sealed class FakeMlClient : IMlPredictionClient
    {
        private readonly double _prob;
        public FakeMlClient(double prob) => _prob = prob;
        public Task<MlFloodPredictionResponse> PredictFloodRiskAsync(MlFloodPredictionRequest request, CancellationToken ct = default)
            => Task.FromResult(new MlFloodPredictionResponse(_prob, "Severe", true, "fake", new()));
    }

    private sealed class FakeNotifier : IRealtimeNotifier
    {
        public int BroadcastCount { get; private set; }
        public Task BroadcastTelemetryAsync(StationDto station, SensorReadingDto reading, AlertDto? newAlert, CancellationToken ct = default)
        {
            BroadcastCount++;
            return Task.CompletedTask;
        }
    }

    private sealed class FakeSimService : ISimulationControlService
    {
        public SimulationConfigDto GetConfig() => new("Normal", null, 3, DateTime.UtcNow, 0);
        public SimulationConfigDto UpdateScenario(SimulationScenario scenario, string? targetStationCode, int? intervalSeconds) => GetConfig();
        public void RecordIngestion(int count = 1) { }
    }
}
