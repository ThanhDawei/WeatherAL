using WeatherAL.Application.Common.DTOs;
using WeatherAL.Domain.Entities;

namespace WeatherAL.Application.Common.Mappings;

public static class EntityMappings
{
    public static StationDto ToDto(this MonitoringStation s) => new(
        s.Id,
        s.StationCode,
        s.Name,
        s.Region,
        s.RiverBasin,
        s.Latitude,
        s.Longitude,
        s.WarningWaterLevelMeters,
        s.DangerWaterLevelMeters,
        s.WarningRainfallMmPerHour,
        s.DangerRainfallMmPerHour,
        s.MonsoonIntensity,
        s.TopographyDrainage,
        s.RiverManagement,
        s.DeforestationScore,
        s.UrbanizationScore,
        s.SiltationScore,
        s.Status.ToString(),
        s.LastReadingAt,
        s.LastTemperatureCelsius,
        s.LastHumidityPercent,
        s.LastRainfallMmPerHour,
        s.LastWaterLevelMeters,
        s.LastWindSpeedKmh,
        s.LastMlFloodProbability,
        s.IsActive);

    public static SensorReadingDto ToDto(this SensorReading r) => new(
        r.Id,
        r.StationId,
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
        r.Source);

    public static AlertDto ToDto(this DisasterAlert a) => new(
        a.Id,
        a.StationId,
        a.Station?.StationCode ?? string.Empty,
        a.Station?.Name ?? string.Empty,
        a.Station?.Region ?? string.Empty,
        a.Severity.ToString(),
        a.AlertType,
        a.Title,
        a.Message,
        a.TriggeredMetric,
        a.TriggeredValue,
        a.ThresholdValue,
        a.MlFloodProbability,
        a.Status.ToString(),
        a.CreatedAt,
        a.AcknowledgedAt,
        a.AcknowledgedByUser?.Username,
        a.ResolvedAt,
        a.ResolutionNotes);

    public static AlertRuleDto ToDto(this AlertRule r) => new(
        r.Id,
        r.StationId,
        r.Station?.StationCode,
        r.Name,
        r.Parameter,
        r.WarningThreshold,
        r.CriticalThreshold,
        r.IsEnabled);

    public static SatelliteAssessmentDto ToDto(this SatelliteDamageAssessment s) => new(
        s.Id,
        s.TileId,
        s.RegionName,
        s.DetectorName,
        s.IoUScore,
        s.DiceScore,
        s.Precision,
        s.Recall,
        s.PixelAccuracy,
        s.FloodedAreaPercent,
        s.TotalBuildingsCount,
        s.DamagedBuildingsCount,
        s.PrimaryFalsePositiveCause,
        s.PrimaryFalseNegativeCause,
        s.ErrorSummaryJson,
        s.CreatedByUsername,
        s.CreatedAt);
}
