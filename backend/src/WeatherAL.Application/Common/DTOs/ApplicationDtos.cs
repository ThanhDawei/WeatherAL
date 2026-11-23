namespace WeatherAL.Application.Common.DTOs;

public record StationDto(
    Guid Id,
    string StationCode,
    string Name,
    string Region,
    string RiverBasin,
    double Latitude,
    double Longitude,
    double WarningWaterLevelMeters,
    double DangerWaterLevelMeters,
    double WarningRainfallMmPerHour,
    double DangerRainfallMmPerHour,
    int MonsoonIntensity,
    int TopographyDrainage,
    int RiverManagement,
    int DeforestationScore,
    int UrbanizationScore,
    int SiltationScore,
    string Status,
    DateTime? LastReadingAt,
    double? LastTemperatureCelsius,
    double? LastHumidityPercent,
    double? LastRainfallMmPerHour,
    double? LastWaterLevelMeters,
    double? LastWindSpeedKmh,
    double? LastMlFloodProbability,
    bool IsActive);

public record SensorReadingDto(
    long Id,
    Guid StationId,
    string StationCode,
    DateTime Timestamp,
    double TemperatureCelsius,
    double HumidityPercent,
    double RainfallMmPerHour,
    double WaterLevelMeters,
    double WindSpeedKmh,
    double PressureHpa,
    double SoilMoisturePercent,
    double MlFloodProbability,
    string PredictedRiskLevel,
    string Source);

public record AlertDto(
    Guid Id,
    Guid StationId,
    string StationCode,
    string StationName,
    string Region,
    string Severity,
    string AlertType,
    string Title,
    string Message,
    string TriggeredMetric,
    double TriggeredValue,
    double ThresholdValue,
    double MlFloodProbability,
    string Status,
    DateTime CreatedAt,
    DateTime? AcknowledgedAt,
    string? AcknowledgedByUsername,
    DateTime? ResolvedAt,
    string? ResolutionNotes);

public record AlertRuleDto(
    Guid Id,
    Guid? StationId,
    string? StationCode,
    string Name,
    string Parameter,
    double WarningThreshold,
    double CriticalThreshold,
    bool IsEnabled);

public record DashboardOverviewDto(
    int TotalStations,
    int SafeStations,
    int WarningStations,
    int CriticalStations,
    int ActiveAlertsCount,
    int TotalReadings24h,
    double PeakRainfallMmPerHour,
    double PeakWaterLevelMeters,
    double HighestFloodRiskProbability,
    string CurrentSimulationScenario,
    DateTime ServerTimeUtc);

public record LoginResultDto(
    string Token,
    string Username,
    string FullName,
    string Role,
    DateTime ExpiresAtUtc);

public record MlFloodPredictionRequest(
    double RainfallMmPerHour,
    double Rainfall3hCumMm,
    double WaterLevelRatio,
    double SoilMoisturePercent,
    double HumidityPercent,
    double TemperatureCelsius,
    double WindSpeedKmh,
    double PressureHpa,
    int MonsoonIntensity,
    int TopographyDrainage,
    int RiverManagement,
    int DeforestationScore,
    int UrbanizationScore,
    int SiltationScore,
    string ModelType = "xgboost");

public record MlFeatureContribution(string Feature, double Value, double Importance);

public record MlFloodPredictionResponse(
    double FloodProbability,
    string RiskLevel,
    bool WillFlood,
    string ModelUsed,
    List<MlFeatureContribution> TopFactors);

public record SatelliteAssessmentDto(
    Guid Id,
    string TileId,
    string RegionName,
    string DetectorName,
    double IoUScore,
    double DiceScore,
    double Precision,
    double Recall,
    double PixelAccuracy,
    double FloodedAreaPercent,
    int TotalBuildingsCount,
    int DamagedBuildingsCount,
    string PrimaryFalsePositiveCause,
    string PrimaryFalseNegativeCause,
    string ErrorSummaryJson,
    string? CreatedByUsername,
    DateTime CreatedAt);
