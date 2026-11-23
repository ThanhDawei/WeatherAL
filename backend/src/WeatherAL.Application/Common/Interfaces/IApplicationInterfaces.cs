using WeatherAL.Application.Common.DTOs;
using WeatherAL.Domain.Entities;
using WeatherAL.Domain.Enums;

namespace WeatherAL.Application.Common.Interfaces;

/// <summary>
/// Entity Framework Core repository for relational entities (Stations, Users, Alerts, Rules, Assessments).
/// </summary>
public interface IStationRepository
{
    Task<List<MonitoringStation>> GetAllAsync(CancellationToken ct = default);
    Task<MonitoringStation?> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<MonitoringStation?> GetByCodeAsync(string stationCode, CancellationToken ct = default);
    Task AddAsync(MonitoringStation station, CancellationToken ct = default);
    Task SaveChangesAsync(CancellationToken ct = default);
}

public interface IAlertRepository
{
    Task<List<DisasterAlert>> GetAlertsAsync(AlertStatus? status, AlertSeverity? severity, Guid? stationId, int limit, CancellationToken ct = default);
    Task<DisasterAlert?> GetByIdAsync(Guid id, CancellationToken ct = default);
    Task<bool> HasRecentActiveAlertAsync(Guid stationId, string alertType, TimeSpan cooldownWindow, CancellationToken ct = default);
    Task<int> CountActiveAlertsAsync(CancellationToken ct = default);
    Task<List<AlertRule>> GetRulesAsync(CancellationToken ct = default);
    Task<AlertRule?> GetRuleByIdAsync(Guid id, CancellationToken ct = default);
    Task AddAlertAsync(DisasterAlert alert, CancellationToken ct = default);
    Task AddRuleAsync(AlertRule rule, CancellationToken ct = default);
    Task SaveChangesAsync(CancellationToken ct = default);
}

public interface IUserRepository
{
    Task<User?> GetByUsernameWithRoleAsync(string username, CancellationToken ct = default);
    Task<User?> GetByIdWithRoleAsync(Guid id, CancellationToken ct = default);
    Task SaveChangesAsync(CancellationToken ct = default);
}

public interface ISatelliteAssessmentRepository
{
    Task<List<SatelliteDamageAssessment>> GetAllAsync(int limit = 50, CancellationToken ct = default);
    Task AddAsync(SatelliteDamageAssessment assessment, CancellationToken ct = default);
    Task SaveChangesAsync(CancellationToken ct = default);
}

/// <summary>
/// High-throughput Dapper repository dedicated to continuous IoT sensor telemetry inserts & fast time-series queries.
/// </summary>
public interface ISensorReadingRepository
{
    Task<long> InsertAsync(SensorReading reading, CancellationToken ct = default);
    Task<int> InsertBatchAsync(IEnumerable<SensorReading> readings, CancellationToken ct = default);
    Task<List<SensorReading>> GetByStationAsync(Guid stationId, int hoursBack, int limit, CancellationToken ct = default);
    Task<double> GetRecentCumulativeRainfallAsync(Guid stationId, int hoursBack, CancellationToken ct = default);
    Task<(int TotalCount24h, double PeakRainfall, double PeakWaterLevel, double PeakRisk)> GetTelemetryStats24hAsync(CancellationToken ct = default);
}

public interface IMlPredictionClient
{
    Task<MlFloodPredictionResponse> PredictFloodRiskAsync(MlFloodPredictionRequest request, CancellationToken ct = default);
}

public interface IJwtTokenGenerator
{
    (string Token, DateTime ExpiresAtUtc) GenerateToken(User user);
}

public interface IPasswordHasher
{
    string Hash(string password);
    bool Verify(string password, string passwordHash);
}

public interface IRealtimeNotifier
{
    Task BroadcastTelemetryAsync(StationDto station, SensorReadingDto reading, AlertDto? newAlert, CancellationToken ct = default);
}

public record SimulationConfigDto(
    string Scenario,
    string? TargetStationCode,
    int IntervalSeconds,
    DateTime UpdatedAtUtc,
    long TotalIngestedReadings);

public interface ISimulationControlService
{
    SimulationConfigDto GetConfig();
    SimulationConfigDto UpdateScenario(SimulationScenario scenario, string? targetStationCode, int? intervalSeconds);
    void RecordIngestion(int count = 1);
}
