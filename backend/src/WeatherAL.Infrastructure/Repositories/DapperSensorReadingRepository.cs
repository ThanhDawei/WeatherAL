using System.Data;
using Dapper;
using WeatherAL.Application.Common.Interfaces;
using WeatherAL.Domain.Entities;
using WeatherAL.Infrastructure.Persistence;

namespace WeatherAL.Infrastructure.Repositories;

internal sealed class FlexibleGuidTypeHandler : SqlMapper.TypeHandler<Guid>
{
    public override void SetValue(IDbDataParameter parameter, Guid value)
    {
        parameter.Value = value;
    }

    public override Guid Parse(object value) => value switch
    {
        Guid g => g,
        string s => Guid.Parse(s),
        byte[] bytes => new Guid(bytes),
        _ => Guid.Parse(value.ToString() ?? string.Empty)
    };
}

/// <summary>
/// High-performance Dapper repository for continuous IoT sensor telemetry inserts and time-series analytical queries.
/// Runs alongside EF Core (hybrid ORM strategy) to avoid EF change-tracking overhead on high-frequency telemetry.
/// </summary>
public class DapperSensorReadingRepository : ISensorReadingRepository
{
    private readonly IDbConnectionFactory _connectionFactory;

    static DapperSensorReadingRepository()
    {
        SqlMapper.AddTypeHandler(new FlexibleGuidTypeHandler());
    }

    public DapperSensorReadingRepository(IDbConnectionFactory connectionFactory)
    {
        _connectionFactory = connectionFactory;
    }

    public async Task<long> InsertAsync(SensorReading reading, CancellationToken ct = default)
    {
        await using var conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);

        if (_connectionFactory.Dialect == DatabaseDialect.Sqlite)
        {
            const string sqliteSql = """
                INSERT INTO SensorReadings
                (StationId, StationCode, Timestamp, TemperatureCelsius, HumidityPercent, RainfallMmPerHour,
                 WaterLevelMeters, WindSpeedKmh, PressureHpa, SoilMoisturePercent, MlFloodProbability, PredictedRiskLevel, Source)
                VALUES
                (@StationId, @StationCode, @Timestamp, @TemperatureCelsius, @HumidityPercent, @RainfallMmPerHour,
                 @WaterLevelMeters, @WindSpeedKmh, @PressureHpa, @SoilMoisturePercent, @MlFloodProbability, @PredictedRiskLevel, @Source);
                SELECT last_insert_rowid();
                """;

            return await conn.ExecuteScalarAsync<long>(new CommandDefinition(
                sqliteSql,
                new
                {
                    StationId = reading.StationId.ToString().ToUpperInvariant(),
                    reading.StationCode,
                    reading.Timestamp,
                    reading.TemperatureCelsius,
                    reading.HumidityPercent,
                    reading.RainfallMmPerHour,
                    reading.WaterLevelMeters,
                    reading.WindSpeedKmh,
                    reading.PressureHpa,
                    reading.SoilMoisturePercent,
                    reading.MlFloodProbability,
                    reading.PredictedRiskLevel,
                    reading.Source
                },
                cancellationToken: ct));
        }

        const string sqlServerSql = """
            INSERT INTO SensorReadings
            (StationId, StationCode, Timestamp, TemperatureCelsius, HumidityPercent, RainfallMmPerHour,
             WaterLevelMeters, WindSpeedKmh, PressureHpa, SoilMoisturePercent, MlFloodProbability, PredictedRiskLevel, Source)
            OUTPUT INSERTED.Id
            VALUES
            (@StationId, @StationCode, @Timestamp, @TemperatureCelsius, @HumidityPercent, @RainfallMmPerHour,
             @WaterLevelMeters, @WindSpeedKmh, @PressureHpa, @SoilMoisturePercent, @MlFloodProbability, @PredictedRiskLevel, @Source);
            """;

        return await conn.ExecuteScalarAsync<long>(new CommandDefinition(sqlServerSql, reading, cancellationToken: ct));
    }

    public async Task<int> InsertBatchAsync(IEnumerable<SensorReading> readings, CancellationToken ct = default)
    {
        var list = readings.ToList();
        if (list.Count == 0) return 0;

        await using var conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);

        const string sql = """
            INSERT INTO SensorReadings
            (StationId, StationCode, Timestamp, TemperatureCelsius, HumidityPercent, RainfallMmPerHour,
             WaterLevelMeters, WindSpeedKmh, PressureHpa, SoilMoisturePercent, MlFloodProbability, PredictedRiskLevel, Source)
            VALUES
            (@StationId, @StationCode, @Timestamp, @TemperatureCelsius, @HumidityPercent, @RainfallMmPerHour,
             @WaterLevelMeters, @WindSpeedKmh, @PressureHpa, @SoilMoisturePercent, @MlFloodProbability, @PredictedRiskLevel, @Source);
            """;

        object param = _connectionFactory.Dialect == DatabaseDialect.Sqlite
            ? list.Select(r => new
            {
                StationId = r.StationId.ToString().ToUpperInvariant(),
                r.StationCode,
                r.Timestamp,
                r.TemperatureCelsius,
                r.HumidityPercent,
                r.RainfallMmPerHour,
                r.WaterLevelMeters,
                r.WindSpeedKmh,
                r.PressureHpa,
                r.SoilMoisturePercent,
                r.MlFloodProbability,
                r.PredictedRiskLevel,
                r.Source
            })
            : list;

        var affected = await conn.ExecuteAsync(new CommandDefinition(sql, param, transaction: tx, cancellationToken: ct));
        await tx.CommitAsync(ct);
        return affected;
    }

    public async Task<List<SensorReading>> GetByStationAsync(Guid stationId, int hoursBack, int limit, CancellationToken ct = default)
    {
        await using var conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        var cutoff = DateTime.UtcNow.AddHours(-Math.Max(1, hoursBack));

        if (_connectionFactory.Dialect == DatabaseDialect.Sqlite)
        {
            const string sqliteSql = """
                SELECT Id, StationId, StationCode, Timestamp, TemperatureCelsius, HumidityPercent,
                       RainfallMmPerHour, WaterLevelMeters, WindSpeedKmh, PressureHpa, SoilMoisturePercent,
                       MlFloodProbability, PredictedRiskLevel, Source
                FROM SensorReadings
                WHERE UPPER(StationId) = UPPER(@StationId) AND Timestamp >= @Cutoff
                ORDER BY Timestamp DESC
                LIMIT @Limit;
                """;

            var rows = await conn.QueryAsync<SensorReading>(new CommandDefinition(
                sqliteSql,
                new { StationId = stationId.ToString().ToUpperInvariant(), Cutoff = cutoff, Limit = limit },
                cancellationToken: ct));
            return rows.OrderBy(r => r.Timestamp).ToList();
        }

        const string sqlServerSql = """
            SELECT TOP (@Limit)
                   Id, StationId, StationCode, Timestamp, TemperatureCelsius, HumidityPercent,
                   RainfallMmPerHour, WaterLevelMeters, WindSpeedKmh, PressureHpa, SoilMoisturePercent,
                   MlFloodProbability, PredictedRiskLevel, Source
            FROM SensorReadings
            WHERE StationId = @StationId AND Timestamp >= @Cutoff
            ORDER BY Timestamp DESC;
            """;

        var result = await conn.QueryAsync<SensorReading>(new CommandDefinition(
            sqlServerSql,
            new { StationId = stationId, Cutoff = cutoff, Limit = limit },
            cancellationToken: ct));
        return result.OrderBy(r => r.Timestamp).ToList();
    }

    public async Task<double> GetRecentCumulativeRainfallAsync(Guid stationId, int hoursBack, CancellationToken ct = default)
    {
        await using var conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        var cutoff = DateTime.UtcNow.AddHours(-Math.Max(1, hoursBack));

        if (_connectionFactory.Dialect == DatabaseDialect.Sqlite)
        {
            const string sqliteSql = """
                SELECT COALESCE(AVG(RainfallMmPerHour), 0) * @HoursBack
                FROM SensorReadings
                WHERE UPPER(StationId) = UPPER(@StationId) AND Timestamp >= @Cutoff;
                """;

            return await conn.ExecuteScalarAsync<double>(new CommandDefinition(
                sqliteSql,
                new { StationId = stationId.ToString().ToUpperInvariant(), Cutoff = cutoff, HoursBack = hoursBack },
                cancellationToken: ct));
        }

        const string sqlServerSql = """
            SELECT COALESCE(AVG(RainfallMmPerHour), 0) * @HoursBack
            FROM SensorReadings
            WHERE StationId = @StationId AND Timestamp >= @Cutoff;
            """;

        return await conn.ExecuteScalarAsync<double>(new CommandDefinition(
            sqlServerSql,
            new { StationId = stationId, Cutoff = cutoff, HoursBack = hoursBack },
            cancellationToken: ct));
    }

    public async Task<(int TotalCount24h, double PeakRainfall, double PeakWaterLevel, double PeakRisk)> GetTelemetryStats24hAsync(CancellationToken ct = default)
    {
        await using var conn = _connectionFactory.CreateConnection();
        await conn.OpenAsync(ct);
        var cutoff = DateTime.UtcNow.AddHours(-24);

        const string sql = """
            SELECT COUNT(1) AS TotalCount24h,
                   COALESCE(MAX(RainfallMmPerHour), 0) AS PeakRainfall,
                   COALESCE(MAX(WaterLevelMeters), 0) AS PeakWaterLevel,
                   COALESCE(MAX(MlFloodProbability), 0) AS PeakRisk
            FROM SensorReadings
            WHERE Timestamp >= @Cutoff;
            """;

        var row = await conn.QuerySingleAsync<(int TotalCount24h, double PeakRainfall, double PeakWaterLevel, double PeakRisk)>(
            new CommandDefinition(sql, new { Cutoff = cutoff }, cancellationToken: ct));
        return row;
    }
}
