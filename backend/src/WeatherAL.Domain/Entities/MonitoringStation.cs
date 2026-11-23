using WeatherAL.Domain.Enums;

namespace WeatherAL.Domain.Entities;

public record TelemetryEvaluationResult(
    StationStatus Status,
    AlertSeverity? AlertSeverity,
    string? AlertType,
    string? TriggeredMetric,
    double TriggeredValue,
    double ThresholdValue,
    string? SummaryReason);

public class MonitoringStation
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string StationCode { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Region { get; set; } = string.Empty;
    public string RiverBasin { get; set; } = string.Empty;
    public double Latitude { get; set; }
    public double Longitude { get; set; }

    // Hydrological & meteorological thresholds
    public double WarningWaterLevelMeters { get; set; } = 3.0;
    public double DangerWaterLevelMeters { get; set; } = 4.5;
    public double WarningRainfallMmPerHour { get; set; } = 25.0;
    public double DangerRainfallMmPerHour { get; set; } = 50.0;

    // Environmental risk factors (Kaggle Flood Prediction feature alignment, 1-10 scale)
    public int MonsoonIntensity { get; set; } = 6;
    public int TopographyDrainage { get; set; } = 5;
    public int RiverManagement { get; set; } = 5;
    public int DeforestationScore { get; set; } = 4;
    public int UrbanizationScore { get; set; } = 6;
    public int SiltationScore { get; set; } = 5;

    // Live telemetry snapshot
    public StationStatus Status { get; set; } = StationStatus.Safe;
    public DateTime? LastReadingAt { get; set; }
    public double? LastTemperatureCelsius { get; set; }
    public double? LastHumidityPercent { get; set; }
    public double? LastRainfallMmPerHour { get; set; }
    public double? LastWaterLevelMeters { get; set; }
    public double? LastWindSpeedKmh { get; set; }
    public double? LastMlFloodProbability { get; set; }

    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;

    public ICollection<AlertRule> AlertRules { get; set; } = new List<AlertRule>();
    public ICollection<DisasterAlert> Alerts { get; set; } = new List<DisasterAlert>();

    public TelemetryEvaluationResult EvaluateTelemetry(
        double rainfallMmPerHour,
        double waterLevelMeters,
        double windSpeedKmh,
        double mlFloodProbability)
    {
        // Critical threshold check
        if (waterLevelMeters >= DangerWaterLevelMeters)
        {
            var severity = mlFloodProbability >= 0.85 ? AlertSeverity.Emergency : AlertSeverity.Critical;
            return new TelemetryEvaluationResult(
                StationStatus.Critical,
                severity,
                "ThresholdExceeded",
                "WaterLevelMeters",
                waterLevelMeters,
                DangerWaterLevelMeters,
                $"Mực nước đạt {waterLevelMeters:F2}m, vượt ngưỡng nguy hiểm ({DangerWaterLevelMeters:F2}m).");
        }

        if (rainfallMmPerHour >= DangerRainfallMmPerHour)
        {
            return new TelemetryEvaluationResult(
                StationStatus.Critical,
                AlertSeverity.Critical,
                "ThresholdExceeded",
                "RainfallMmPerHour",
                rainfallMmPerHour,
                DangerRainfallMmPerHour,
                $"Lượng mưa cực lớn {rainfallMmPerHour:F1} mm/h, vượt ngưỡng nguy hiểm ({DangerRainfallMmPerHour:F1} mm/h).");
        }

        if (mlFloodProbability >= 0.80)
        {
            return new TelemetryEvaluationResult(
                StationStatus.Critical,
                AlertSeverity.Critical,
                "MlEarlyWarning",
                "MlFloodProbability",
                mlFloodProbability,
                0.80,
                $"Mô hình ML cảnh báo xác suất ngập lụt rất cao ({mlFloodProbability * 100:F1}%).");
        }

        if (windSpeedKmh >= 75.0)
        {
            return new TelemetryEvaluationResult(
                StationStatus.Critical,
                AlertSeverity.Critical,
                "SevereStormWind",
                "WindSpeedKmh",
                windSpeedKmh,
                75.0,
                $"Gió giật mạnh đạt {windSpeedKmh:F1} km/h (nguy cơ bão).");
        }

        // Warning threshold check
        if (waterLevelMeters >= WarningWaterLevelMeters)
        {
            return new TelemetryEvaluationResult(
                StationStatus.Warning,
                AlertSeverity.Warning,
                "ThresholdWarning",
                "WaterLevelMeters",
                waterLevelMeters,
                WarningWaterLevelMeters,
                $"Mực nước tăng lên {waterLevelMeters:F2}m, vượt mức cảnh báo ({WarningWaterLevelMeters:F2}m).");
        }

        if (rainfallMmPerHour >= WarningRainfallMmPerHour)
        {
            return new TelemetryEvaluationResult(
                StationStatus.Warning,
                AlertSeverity.Warning,
                "ThresholdWarning",
                "RainfallMmPerHour",
                rainfallMmPerHour,
                WarningRainfallMmPerHour,
                $"Mưa lớn {rainfallMmPerHour:F1} mm/h, vượt ngưỡng cảnh báo ({WarningRainfallMmPerHour:F1} mm/h).");
        }

        if (mlFloodProbability >= 0.55)
        {
            return new TelemetryEvaluationResult(
                StationStatus.Warning,
                AlertSeverity.Warning,
                "MlEarlyWarning",
                "MlFloodProbability",
                mlFloodProbability,
                0.55,
                $"Mô hình ML phát hiện rủi ro lũ lụt gia tăng ({mlFloodProbability * 100:F1}%).");
        }

        return new TelemetryEvaluationResult(
            StationStatus.Safe,
            null,
            null,
            string.Empty,
            0,
            0,
            null);
    }

    public void ApplyLatestSnapshot(
        DateTime timestamp,
        double temperature,
        double humidity,
        double rainfall,
        double waterLevel,
        double windSpeed,
        double mlProbability,
        StationStatus newStatus)
    {
        LastReadingAt = timestamp;
        LastTemperatureCelsius = temperature;
        LastHumidityPercent = humidity;
        LastRainfallMmPerHour = rainfall;
        LastWaterLevelMeters = waterLevel;
        LastWindSpeedKmh = windSpeed;
        LastMlFloodProbability = mlProbability;
        Status = newStatus;
    }
}
