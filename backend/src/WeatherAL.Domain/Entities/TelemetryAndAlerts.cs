using WeatherAL.Domain.Enums;

namespace WeatherAL.Domain.Entities;

public class SensorReading
{
    public long Id { get; set; }
    public Guid StationId { get; set; }
    public string StationCode { get; set; } = string.Empty;
    public DateTime Timestamp { get; set; } = DateTime.UtcNow;
    public double TemperatureCelsius { get; set; }
    public double HumidityPercent { get; set; }
    public double RainfallMmPerHour { get; set; }
    public double WaterLevelMeters { get; set; }
    public double WindSpeedKmh { get; set; }
    public double PressureHpa { get; set; }
    public double SoilMoisturePercent { get; set; }
    public double MlFloodProbability { get; set; }
    public string PredictedRiskLevel { get; set; } = "Low";
    public string Source { get; set; } = "Worker-Simulator";
}

public class AlertRule
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid? StationId { get; set; }
    public MonitoringStation? Station { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Parameter { get; set; } = "WaterLevelMeters";
    public double WarningThreshold { get; set; }
    public double CriticalThreshold { get; set; }
    public bool IsEnabled { get; set; } = true;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public class DisasterAlert
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid StationId { get; set; }
    public MonitoringStation Station { get; set; } = null!;
    public AlertSeverity Severity { get; set; }
    public string AlertType { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public string TriggeredMetric { get; set; } = string.Empty;
    public double TriggeredValue { get; set; }
    public double ThresholdValue { get; set; }
    public double MlFloodProbability { get; set; }
    public AlertStatus Status { get; set; } = AlertStatus.Active;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? AcknowledgedAt { get; set; }
    public Guid? AcknowledgedByUserId { get; set; }
    public User? AcknowledgedByUser { get; set; }
    public DateTime? ResolvedAt { get; set; }
    public string? ResolutionNotes { get; set; }

    public void Acknowledge(Guid userId)
    {
        if (Status == AlertStatus.Resolved)
            throw new InvalidOperationException("Cannot acknowledge a resolved alert.");

        Status = AlertStatus.Acknowledged;
        AcknowledgedByUserId = userId;
        AcknowledgedAt = DateTime.UtcNow;
    }

    public void Resolve(string? notes)
    {
        Status = AlertStatus.Resolved;
        ResolvedAt = DateTime.UtcNow;
        ResolutionNotes = notes;
    }
}

public class SatelliteDamageAssessment
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string TileId { get; set; } = string.Empty;
    public string RegionName { get; set; } = string.Empty;
    public string DetectorName { get; set; } = "NDWI-Spectral-Detector";
    public double IoUScore { get; set; }
    public double DiceScore { get; set; }
    public double Precision { get; set; }
    public double Recall { get; set; }
    public double PixelAccuracy { get; set; }
    public double FloodedAreaPercent { get; set; }
    public int TotalBuildingsCount { get; set; }
    public int DamagedBuildingsCount { get; set; }
    public string PrimaryFalsePositiveCause { get; set; } = string.Empty;
    public string PrimaryFalseNegativeCause { get; set; } = string.Empty;
    public string ErrorSummaryJson { get; set; } = "{}";
    public string? CreatedByUsername { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
