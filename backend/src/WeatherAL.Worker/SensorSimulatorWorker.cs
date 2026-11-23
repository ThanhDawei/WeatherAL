using System.Globalization;
using System.Net.Http.Json;

namespace WeatherAL.Worker;

public class SensorSimulatorWorker : BackgroundService
{
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IConfiguration _configuration;
    private readonly ILogger<SensorSimulatorWorker> _logger;
    private readonly Random _rng = new();

    private readonly Dictionary<string, StationState> _states = new(StringComparer.OrdinalIgnoreCase);
    private List<NoaaCsvRow> _csvRows = new();
    private int _csvIndex;

    public SensorSimulatorWorker(
        IHttpClientFactory httpClientFactory,
        IConfiguration configuration,
        ILogger<SensorSimulatorWorker> logger)
    {
        _httpClientFactory = httpClientFactory;
        _configuration = configuration;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        _logger.LogInformation("WeatherAL IoT Sensor Network Simulator starting...");
        LoadCsvReplayData();

        var client = _httpClientFactory.CreateClient("WeatherApi");
        List<StationSummary> stations = new();

        while (!stoppingToken.IsCancellationRequested && stations.Count == 0)
        {
            try
            {
                var fetched = await client.GetFromJsonAsync<List<StationSummary>>("/api/stations", stoppingToken);
                if (fetched is { Count: > 0 })
                {
                    stations = fetched;
                    InitializeStates(stations);
                    _logger.LogInformation("Loaded {Count} monitoring stations from API.", stations.Count);
                    break;
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning("Waiting for WeatherAL.API to become available... ({Message})", ex.Message);
            }

            await Task.Delay(TimeSpan.FromSeconds(3), stoppingToken);
        }

        int tick = 0;
        while (!stoppingToken.IsCancellationRequested)
        {
            tick++;
            int intervalSeconds = 3;

            try
            {
                var simConfig = await client.GetFromJsonAsync<SimulationConfigResponse>("/api/simulation", stoppingToken);
                var scenario = simConfig?.Scenario ?? "Normal";
                var targetStation = simConfig?.TargetStationCode;
                intervalSeconds = Math.Clamp(simConfig?.IntervalSeconds ?? 3, 1, 60);

                if (scenario.Equals("CsvReplay", StringComparison.OrdinalIgnoreCase) && _csvRows.Count > 0)
                {
                    await ReplayCsvTickAsync(client, stations, stoppingToken);
                }
                else
                {
                    await SimulateScenarioTickAsync(client, stations, scenario, targetStation, tick, stoppingToken);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Error during sensor simulation tick #{Tick}", tick);
            }

            await Task.Delay(TimeSpan.FromSeconds(intervalSeconds), stoppingToken);
        }
    }

    private void InitializeStates(List<StationSummary> stations)
    {
        foreach (var s in stations)
        {
            _states[s.StationCode] = new StationState
            {
                Temperature = s.LastTemperatureCelsius ?? 26.5,
                Humidity = s.LastHumidityPercent ?? 74.0,
                Rainfall = s.LastRainfallMmPerHour ?? 3.5,
                WaterLevel = s.LastWaterLevelMeters ?? (s.WarningWaterLevelMeters * 0.55),
                WindSpeed = s.LastWindSpeedKmh ?? 12.0,
                Pressure = 1011.0,
                SoilMoisture = 48.0
            };
        }
    }

    private async Task SimulateScenarioTickAsync(
        HttpClient client,
        List<StationSummary> stations,
        string scenario,
        string? targetStationCode,
        int tick,
        CancellationToken ct)
    {
        foreach (var st in stations)
        {
            if (!_states.TryGetValue(st.StationCode, out var state))
                continue;

            bool isTargeted = string.IsNullOrWhiteSpace(targetStationCode)
                ? IsDefaultStormCluster(st.StationCode)
                : st.StationCode.Equals(targetStationCode, StringComparison.OrdinalIgnoreCase);

            ApplyScenarioStep(st, state, scenario, isTargeted, tick);

            var payload = new
            {
                stationCode = st.StationCode,
                timestamp = DateTime.UtcNow,
                temperatureCelsius = Math.Round(state.Temperature, 2),
                humidityPercent = Math.Round(state.Humidity, 2),
                rainfallMmPerHour = Math.Round(state.Rainfall, 2),
                waterLevelMeters = Math.Round(state.WaterLevel, 2),
                windSpeedKmh = Math.Round(state.WindSpeed, 2),
                pressureHpa = Math.Round(state.Pressure, 2),
                soilMoisturePercent = Math.Round(state.SoilMoisture, 2),
                source = $"Worker-{scenario}"
            };

            var resp = await client.PostAsJsonAsync("/api/telemetry/ingest", payload, ct);
            if (!resp.IsSuccessStatusCode)
            {
                _logger.LogWarning("Ingest failed for {Code}: {Status}", st.StationCode, resp.StatusCode);
            }
        }

        _logger.LogInformation("Tick #{Tick} | Scenario={Scenario} | Pushed telemetry for {Count} stations.",
            tick, scenario, stations.Count);
    }

    private static bool IsDefaultStormCluster(string code) =>
        code is "STN-HU-04" or "STN-QB-03" or "STN-DN-05" or "STN-LC-02";

    private void ApplyScenarioStep(
        StationSummary st,
        StationState state,
        string scenario,
        bool isTargeted,
        int tick)
    {
        double jitter(double amp) => (_rng.NextDouble() * 2 - 1) * amp;

        switch (scenario)
        {
            case "FlashFlood" when isTargeted:
                // Rapid storm intensification crossing danger thresholds
                state.Rainfall = Math.Clamp(state.Rainfall + 11.5 + jitter(4.0), 42.0, 118.0);
                state.Humidity = Math.Clamp(state.Humidity + 3.0 + jitter(1.0), 88.0, 99.5);
                state.SoilMoisture = Math.Clamp(state.SoilMoisture + 4.5, 72.0, 98.0);
                state.WindSpeed = Math.Clamp(state.WindSpeed + 7.5 + jitter(4.0), 45.0, 92.0);
                state.Pressure = Math.Clamp(state.Pressure - 2.2 + jitter(0.5), 984.0, 1004.0);
                state.Temperature = Math.Clamp(state.Temperature - 0.4 + jitter(0.3), 21.0, 27.0);
                var targetDanger = st.DangerWaterLevelMeters * (1.06 + 0.04 * Math.Sin(tick * 0.4));
                state.WaterLevel = MoveToward(state.WaterLevel, targetDanger, st.DangerWaterLevelMeters * 0.14);
                break;

            case "HeavyRain" when isTargeted:
                state.Rainfall = MoveToward(state.Rainfall, 38.0 + jitter(7.0), 8.0);
                state.Humidity = MoveToward(state.Humidity, 92.0 + jitter(2.0), 3.5);
                state.SoilMoisture = MoveToward(state.SoilMoisture, 78.0, 3.0);
                state.WindSpeed = MoveToward(state.WindSpeed, 34.0 + jitter(5.0), 5.0);
                state.Pressure = MoveToward(state.Pressure, 1001.0, 1.5);
                state.Temperature = MoveToward(state.Temperature, 24.0 + jitter(0.6), 0.6);
                var targetWarn = (st.WarningWaterLevelMeters + st.DangerWaterLevelMeters) * 0.51;
                state.WaterLevel = MoveToward(state.WaterLevel, targetWarn, st.WarningWaterLevelMeters * 0.09);
                break;

            case "Heatwave":
                state.Rainfall = MoveToward(state.Rainfall, 0.0, 10.0);
                state.Humidity = MoveToward(state.Humidity, 34.0 + jitter(3.5), 5.0);
                state.SoilMoisture = MoveToward(state.SoilMoisture, 22.0 + jitter(2.0), 3.0);
                state.WindSpeed = MoveToward(state.WindSpeed, 15.0 + jitter(4.0), 3.0);
                state.Pressure = MoveToward(state.Pressure, 1015.0, 1.5);
                state.Temperature = MoveToward(state.Temperature, 39.5 + jitter(1.5), 1.4);
                state.WaterLevel = MoveToward(state.WaterLevel, st.WarningWaterLevelMeters * 0.32, st.WarningWaterLevelMeters * 0.08);
                break;

            default: // Normal or non-targeted station gentle baseline + smooth recovery
                var wave = Math.Sin((tick + st.StationCode.GetHashCode()) * 0.3);
                state.Rainfall = Math.Max(0, MoveToward(state.Rainfall, 3.5 + wave * 3.0 + jitter(1.5), 9.0));
                state.Humidity = Math.Clamp(MoveToward(state.Humidity, 72.0 + wave * 5.0 + jitter(2.0), 4.0), 45, 95);
                state.SoilMoisture = Math.Clamp(MoveToward(state.SoilMoisture, 46.0 + wave * 4.0, 3.0), 25, 80);
                state.WindSpeed = Math.Clamp(MoveToward(state.WindSpeed, 12.5 + jitter(3.5), 5.0), 3, 35);
                state.Pressure = MoveToward(state.Pressure, 1012.0 + jitter(0.6), 1.5);
                state.Temperature = MoveToward(state.Temperature, 27.5 + wave * 1.5 + jitter(0.4), 0.8);
                state.WaterLevel = MoveToward(state.WaterLevel, st.WarningWaterLevelMeters * (0.52 + 0.05 * wave), st.WarningWaterLevelMeters * 0.12);
                break;
        }
    }

    private async Task ReplayCsvTickAsync(HttpClient client, List<StationSummary> stations, CancellationToken ct)
    {
        var batch = new List<object>();
        foreach (var st in stations)
        {
            var row = _csvRows[_csvIndex % _csvRows.Count];
            _csvIndex++;

            batch.Add(new
            {
                stationCode = st.StationCode,
                timestamp = DateTime.UtcNow,
                temperatureCelsius = row.TemperatureC,
                humidityPercent = row.HumidityPct,
                rainfallMmPerHour = row.PrecipitationMm,
                waterLevelMeters = Math.Round(st.WarningWaterLevelMeters * row.WaterLevelFactor, 2),
                windSpeedKmh = row.WindSpeedKmh,
                pressureHpa = row.PressureHpa,
                soilMoisturePercent = row.SoilMoisturePct,
                source = "NOAA-CSV-Replay"
            });
        }

        await client.PostAsJsonAsync("/api/telemetry/ingest-batch", batch, ct);
        _logger.LogInformation("NOAA/Meteostat CSV Replay pushed batch of {Count} readings.", batch.Count);
    }

    private void LoadCsvReplayData()
    {
        var configured = _configuration["ApiSettings:CsvReplayPath"];
        var candidates = new[]
        {
            configured,
            "/app/data/weather_stations_noaa.csv",
            Path.Combine(AppContext.BaseDirectory, "data", "weather_stations_noaa.csv"),
            Path.GetFullPath(Path.Combine(Directory.GetCurrentDirectory(), "..", "..", "ml-service", "data", "weather_stations_noaa.csv")),
            Path.GetFullPath(Path.Combine(Directory.GetCurrentDirectory(), "ml-service", "data", "weather_stations_noaa.csv"))
        };

        var file = candidates.FirstOrDefault(p => !string.IsNullOrWhiteSpace(p) && File.Exists(p));
        if (file is null)
        {
            _logger.LogInformation("NOAA CSV file not found locally; CsvReplay will use fallback when generated.");
            return;
        }

        var lines = File.ReadAllLines(file).Skip(1);
        foreach (var line in lines)
        {
            if (string.IsNullOrWhiteSpace(line)) continue;
            var cols = line.Split(',');
            if (cols.Length < 8) continue;

            if (double.TryParse(cols[2], CultureInfo.InvariantCulture, out var temp) &&
                double.TryParse(cols[3], CultureInfo.InvariantCulture, out var hum) &&
                double.TryParse(cols[4], CultureInfo.InvariantCulture, out var precip) &&
                double.TryParse(cols[5], CultureInfo.InvariantCulture, out var wind) &&
                double.TryParse(cols[6], CultureInfo.InvariantCulture, out var pressure) &&
                double.TryParse(cols[7], CultureInfo.InvariantCulture, out var soil))
            {
                var waterFactor = precip > 40 ? 1.32 : precip > 20 ? 1.05 : 0.58;
                _csvRows.Add(new NoaaCsvRow(temp, hum, precip, wind, pressure, soil, waterFactor));
            }
        }

        _logger.LogInformation("Loaded {Count} NOAA/Meteostat replay rows from {File}", _csvRows.Count, file);
    }

    private static double MoveToward(double current, double target, double maxStep)
    {
        var diff = target - current;
        if (Math.Abs(diff) <= maxStep) return target;
        return current + Math.Sign(diff) * maxStep;
    }

    private sealed class StationState
    {
        public double Temperature { get; set; }
        public double Humidity { get; set; }
        public double Rainfall { get; set; }
        public double WaterLevel { get; set; }
        public double WindSpeed { get; set; }
        public double Pressure { get; set; }
        public double SoilMoisture { get; set; }
    }

    private sealed record StationSummary(
        Guid Id,
        string StationCode,
        string Name,
        double WarningWaterLevelMeters,
        double DangerWaterLevelMeters,
        double? LastTemperatureCelsius,
        double? LastHumidityPercent,
        double? LastRainfallMmPerHour,
        double? LastWaterLevelMeters,
        double? LastWindSpeedKmh);

    private sealed record SimulationConfigResponse(
        string Scenario,
        string? TargetStationCode,
        int IntervalSeconds);

    private sealed record NoaaCsvRow(
        double TemperatureC,
        double HumidityPct,
        double PrecipitationMm,
        double WindSpeedKmh,
        double PressureHpa,
        double SoilMoisturePct,
        double WaterLevelFactor);
}
