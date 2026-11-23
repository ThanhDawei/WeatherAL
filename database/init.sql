-- ============================================================================
-- WeatherAL - SQL Server 2022 Schema Reference (EF Core + Dapper Hybrid)
-- Note: WeatherAL.API automatically ensures & seeds this schema on startup,
-- this script serves as SQL Server reference DDL for DBA & defense review.
-- ============================================================================

IF DB_ID('WeatherALDb') IS NULL
BEGIN
    CREATE DATABASE WeatherALDb;
END
GO

USE WeatherALDb;
GO

-- Relational tables managed by Entity Framework Core 8:
--   Roles, Users, MonitoringStations, AlertRules, DisasterAlerts, SatelliteDamageAssessments
-- High-throughput time-series table managed by Dapper:
--   SensorReadings (BIGINT IDENTITY + clustered/non-clustered composite time index)

IF OBJECT_ID('dbo.SensorReadings', 'U') IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_SensorReadings_StationId_Timestamp')
    CREATE NONCLUSTERED INDEX IX_SensorReadings_StationId_Timestamp
        ON dbo.SensorReadings (StationId, [Timestamp] DESC)
        INCLUDE (RainfallMmPerHour, WaterLevelMeters, MlFloodProbability);
END
GO
