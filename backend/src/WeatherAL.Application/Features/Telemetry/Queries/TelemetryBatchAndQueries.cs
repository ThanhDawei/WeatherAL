using MediatR;
using WeatherAL.Application.Common.Interfaces;
using WeatherAL.Domain.Entities;

namespace WeatherAL.Application.Features.Telemetry.Commands;

public record IngestSensorBatchCommand(List<IngestSensorReadingCommand> Readings) : IRequest<int>;

public class IngestSensorBatchHandler : IRequestHandler<IngestSensorBatchCommand, int>
{
    private readonly IStationRepository _stationRepository;
    private readonly ISensorReadingRepository _readingRepository;
    private readonly ISimulationControlService _simulationControl;

    public IngestSensorBatchHandler(
        IStationRepository stationRepository,
        ISensorReadingRepository readingRepository,
        ISimulationControlService simulationControl)
    {
        _stationRepository = stationRepository;
        _readingRepository = readingRepository;
        _simulationControl = simulationControl;
    }

    public async Task<int> Handle(IngestSensorBatchCommand request, CancellationToken ct)
    {
        if (request.Readings.Count == 0) return 0;

        var stations = (await _stationRepository.GetAllAsync(ct))
            .ToDictionary(s => s.StationCode, StringComparer.OrdinalIgnoreCase);

        var entities = new List<SensorReading>();

        foreach (var item in request.Readings)
        {
            if (!stations.TryGetValue(item.StationCode, out var station))
                continue;

            var ratio = station.DangerWaterLevelMeters > 0
                ? item.WaterLevelMeters / station.DangerWaterLevelMeters
                : 0.4;
            var quickProb = Math.Clamp((ratio * 0.55) + (item.RainfallMmPerHour / 120.0 * 0.45), 0.01, 0.99);
            var riskLevel = quickProb >= 0.8 ? "Severe" : quickProb >= 0.55 ? "High" : quickProb >= 0.3 ? "Moderate" : "Low";

            var reading = new SensorReading
            {
                StationId = station.Id,
                StationCode = station.StationCode,
                Timestamp = item.Timestamp?.ToUniversalTime() ?? DateTime.UtcNow,
                TemperatureCelsius = item.TemperatureCelsius,
                HumidityPercent = item.HumidityPercent,
                RainfallMmPerHour = item.RainfallMmPerHour,
                WaterLevelMeters = item.WaterLevelMeters,
                WindSpeedKmh = item.WindSpeedKmh,
                PressureHpa = item.PressureHpa,
                SoilMoisturePercent = item.SoilMoisturePercent,
                MlFloodProbability = Math.Round(quickProb, 4),
                PredictedRiskLevel = riskLevel,
                Source = item.Source
            };

            entities.Add(reading);

            var eval = station.EvaluateTelemetry(
                reading.RainfallMmPerHour,
                reading.WaterLevelMeters,
                reading.WindSpeedKmh,
                reading.MlFloodProbability);

            station.ApplyLatestSnapshot(
                reading.Timestamp,
                reading.TemperatureCelsius,
                reading.HumidityPercent,
                reading.RainfallMmPerHour,
                reading.WaterLevelMeters,
                reading.WindSpeedKmh,
                reading.MlFloodProbability,
                eval.Status);
        }

        var inserted = await _readingRepository.InsertBatchAsync(entities, ct);
        _simulationControl.RecordIngestion(inserted);
        await _stationRepository.SaveChangesAsync(ct);

        return inserted;
    }
}
