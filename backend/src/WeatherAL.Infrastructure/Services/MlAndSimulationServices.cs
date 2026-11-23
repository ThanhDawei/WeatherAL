using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Logging;
using WeatherAL.Application.Common.DTOs;
using WeatherAL.Application.Common.Interfaces;
using WeatherAL.Domain.Enums;

namespace WeatherAL.Infrastructure.Services;

public class MlPredictionClient : IMlPredictionClient
{
    private readonly HttpClient _httpClient;
    private readonly ILogger<MlPredictionClient> _logger;

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower,
        PropertyNameCaseInsensitive = true
    };

    public MlPredictionClient(HttpClient httpClient, ILogger<MlPredictionClient> logger)
    {
        _httpClient = httpClient;
        _logger = logger;
    }

    public async Task<MlFloodPredictionResponse> PredictFloodRiskAsync(
        MlFloodPredictionRequest request,
        CancellationToken ct = default)
    {
        try
        {
            var payload = new
            {
                rainfall_mm_h = request.RainfallMmPerHour,
                rainfall_3h_cum_mm = request.Rainfall3hCumMm,
                water_level_ratio = request.WaterLevelRatio,
                soil_moisture_pct = request.SoilMoisturePercent,
                humidity_pct = request.HumidityPercent,
                temperature_c = request.TemperatureCelsius,
                wind_speed_kmh = request.WindSpeedKmh,
                pressure_hpa = request.PressureHpa,
                monsoon_intensity = request.MonsoonIntensity,
                topography_drainage = request.TopographyDrainage,
                river_management = request.RiverManagement,
                deforestation_score = request.DeforestationScore,
                urbanization_score = request.UrbanizationScore,
                siltation_score = request.SiltationScore,
                model_type = request.ModelType
            };

            using var response = await _httpClient.PostAsJsonAsync("/predict/flood", payload, JsonOptions, ct);
            if (response.IsSuccessStatusCode)
            {
                var result = await response.Content.ReadFromJsonAsync<MlServiceWireResponse>(JsonOptions, ct);
                if (result is not null)
                {
                    return new MlFloodPredictionResponse(
                        result.FloodProbability,
                        result.RiskLevel,
                        result.WillFlood,
                        result.ModelUsed,
                        result.TopFactors.Select(f => new MlFeatureContribution(f.Feature, f.Value, f.Importance)).ToList());
                }
            }
        }
        catch (Exception ex)
        {
            _logger.LogDebug(ex, "ML Service unavailable; using resilient hydrological fallback estimator.");
        }

        // Resilient calibrated fallback estimator when ML container is offline or starting
        return ComputeFallbackPrediction(request);
    }

    private static MlFloodPredictionResponse ComputeFallbackPrediction(MlFloodPredictionRequest req)
    {
        var score =
            (Math.Clamp(req.WaterLevelRatio, 0, 1.5) * 0.42) +
            (Math.Clamp(req.RainfallMmPerHour / 80.0, 0, 1.5) * 0.25) +
            (Math.Clamp(req.Rainfall3hCumMm / 180.0, 0, 1.5) * 0.14) +
            (Math.Clamp(req.SoilMoisturePercent / 100.0, 0, 1.0) * 0.11) +
            (Math.Clamp((req.MonsoonIntensity + req.UrbanizationScore - req.TopographyDrainage) / 20.0, 0, 1.0) * 0.08);

        var prob = Math.Clamp(1.0 / (1.0 + Math.Exp(-6.0 * (score - 0.56))), 0.01, 0.99);
        var riskLevel = prob >= 0.80 ? "Severe" : prob >= 0.55 ? "High" : prob >= 0.30 ? "Moderate" : "Low";

        return new MlFloodPredictionResponse(
            Math.Round(prob, 4),
            riskLevel,
            prob >= 0.5,
            "Hydrological-Fallback-Estimator",
            new List<MlFeatureContribution>
            {
                new("water_level_ratio", req.WaterLevelRatio, 0.42),
                new("rainfall_mm_h", req.RainfallMmPerHour, 0.25),
                new("soil_moisture_pct", req.SoilMoisturePercent, 0.11)
            });
    }

    private sealed class MlServiceWireResponse
    {
        public double FloodProbability { get; set; }
        public string RiskLevel { get; set; } = "Low";
        public bool WillFlood { get; set; }
        public string ModelUsed { get; set; } = "xgboost";
        public List<WireFactor> TopFactors { get; set; } = new();
    }

    private sealed class WireFactor
    {
        public string Feature { get; set; } = string.Empty;
        public double Value { get; set; }
        public double Importance { get; set; }
    }
}

public class SimulationControlService : ISimulationControlService
{
    private readonly object _lock = new();
    private SimulationScenario _scenario = SimulationScenario.Normal;
    private string? _targetStationCode;
    private int _intervalSeconds = 3;
    private DateTime _updatedAtUtc = DateTime.UtcNow;
    private long _totalIngestedReadings;

    public SimulationConfigDto GetConfig()
    {
        lock (_lock)
        {
            return new SimulationConfigDto(
                _scenario.ToString(),
                _targetStationCode,
                _intervalSeconds,
                _updatedAtUtc,
                _totalIngestedReadings);
        }
    }

    public SimulationConfigDto UpdateScenario(SimulationScenario scenario, string? targetStationCode, int? intervalSeconds)
    {
        lock (_lock)
        {
            _scenario = scenario;
            _targetStationCode = string.IsNullOrWhiteSpace(targetStationCode) ? null : targetStationCode.Trim().ToUpperInvariant();
            if (intervalSeconds.HasValue)
                _intervalSeconds = Math.Clamp(intervalSeconds.Value, 1, 60);
            _updatedAtUtc = DateTime.UtcNow;

            return new SimulationConfigDto(
                _scenario.ToString(),
                _targetStationCode,
                _intervalSeconds,
                _updatedAtUtc,
                _totalIngestedReadings);
        }
    }

    public void RecordIngestion(int count = 1)
    {
        Interlocked.Add(ref _totalIngestedReadings, count);
    }
}
