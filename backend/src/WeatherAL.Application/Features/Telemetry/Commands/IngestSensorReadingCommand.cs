using FluentValidation;
using MediatR;
using WeatherAL.Application.Common.DTOs;
using WeatherAL.Application.Common.Interfaces;
using WeatherAL.Application.Common.Mappings;
using WeatherAL.Domain.Entities;
using WeatherAL.Domain.Enums;
using WeatherAL.Domain.Exceptions;

namespace WeatherAL.Application.Features.Telemetry.Commands;

public record IngestSensorReadingCommand(
    string StationCode,
    DateTime? Timestamp,
    double TemperatureCelsius,
    double HumidityPercent,
    double RainfallMmPerHour,
    double WaterLevelMeters,
    double WindSpeedKmh,
    double PressureHpa,
    double SoilMoisturePercent,
    string Source = "Worker-Simulator") : IRequest<IngestSensorReadingResult>;

public record IngestSensorReadingResult(
    SensorReadingDto Reading,
    StationDto Station,
    AlertDto? TriggeredAlert);

public class IngestSensorReadingValidator : AbstractValidator<IngestSensorReadingCommand>
{
    public IngestSensorReadingValidator()
    {
        RuleFor(x => x.StationCode).NotEmpty().MaximumLength(32);
        RuleFor(x => x.TemperatureCelsius).InclusiveBetween(-30, 60);
        RuleFor(x => x.HumidityPercent).InclusiveBetween(0, 100);
        RuleFor(x => x.RainfallMmPerHour).InclusiveBetween(0, 500);
        RuleFor(x => x.WaterLevelMeters).InclusiveBetween(0, 30);
        RuleFor(x => x.WindSpeedKmh).InclusiveBetween(0, 350);
        RuleFor(x => x.PressureHpa).InclusiveBetween(850, 1100);
        RuleFor(x => x.SoilMoisturePercent).InclusiveBetween(0, 100);
    }
}

public class IngestSensorReadingHandler : IRequestHandler<IngestSensorReadingCommand, IngestSensorReadingResult>
{
    private readonly IStationRepository _stationRepository;
    private readonly ISensorReadingRepository _readingRepository;
    private readonly IAlertRepository _alertRepository;
    private readonly IMlPredictionClient _mlClient;
    private readonly IRealtimeNotifier _notifier;
    private readonly ISimulationControlService _simulationControl;

    public IngestSensorReadingHandler(
        IStationRepository stationRepository,
        ISensorReadingRepository readingRepository,
        IAlertRepository alertRepository,
        IMlPredictionClient mlClient,
        IRealtimeNotifier notifier,
        ISimulationControlService simulationControl)
    {
        _stationRepository = stationRepository;
        _readingRepository = readingRepository;
        _alertRepository = alertRepository;
        _mlClient = mlClient;
        _notifier = notifier;
        _simulationControl = simulationControl;
    }

    public async Task<IngestSensorReadingResult> Handle(IngestSensorReadingCommand request, CancellationToken ct)
    {
        var station = await _stationRepository.GetByCodeAsync(request.StationCode, ct)
            ?? throw new NotFoundException(nameof(MonitoringStation), request.StationCode);

        var timestamp = request.Timestamp?.ToUniversalTime() ?? DateTime.UtcNow;

        // Fast Dapper query for recent cumulative 3h rainfall
        var recentRain = await _readingRepository.GetRecentCumulativeRainfallAsync(station.Id, 3, ct);
        var rainfall3hCum = Math.Round(recentRain + request.RainfallMmPerHour, 2);
        var waterLevelRatio = station.DangerWaterLevelMeters > 0
            ? Math.Round(request.WaterLevelMeters / station.DangerWaterLevelMeters, 3)
            : 0.5;

        // Predict early flood risk via ML Microservice (with graceful fallback inside client)
        var mlPrediction = await _mlClient.PredictFloodRiskAsync(new MlFloodPredictionRequest(
            request.RainfallMmPerHour,
            rainfall3hCum,
            waterLevelRatio,
            request.SoilMoisturePercent,
            request.HumidityPercent,
            request.TemperatureCelsius,
            request.WindSpeedKmh,
            request.PressureHpa,
            station.MonsoonIntensity,
            station.TopographyDrainage,
            station.RiverManagement,
            station.DeforestationScore,
            station.UrbanizationScore,
            station.SiltationScore), ct);

        // Insert telemetry via high-throughput Dapper repository
        var reading = new SensorReading
        {
            StationId = station.Id,
            StationCode = station.StationCode,
            Timestamp = timestamp,
            TemperatureCelsius = Math.Round(request.TemperatureCelsius, 2),
            HumidityPercent = Math.Round(request.HumidityPercent, 2),
            RainfallMmPerHour = Math.Round(request.RainfallMmPerHour, 2),
            WaterLevelMeters = Math.Round(request.WaterLevelMeters, 2),
            WindSpeedKmh = Math.Round(request.WindSpeedKmh, 2),
            PressureHpa = Math.Round(request.PressureHpa, 2),
            SoilMoisturePercent = Math.Round(request.SoilMoisturePercent, 2),
            MlFloodProbability = Math.Round(mlPrediction.FloodProbability, 4),
            PredictedRiskLevel = mlPrediction.RiskLevel,
            Source = request.Source
        };

        reading.Id = await _readingRepository.InsertAsync(reading, ct);
        _simulationControl.RecordIngestion(1);

        // Evaluate threshold + ML domain rules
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

        DisasterAlert? createdAlert = null;
        if (eval.AlertSeverity.HasValue && !string.IsNullOrEmpty(eval.AlertType))
        {
            // Prevent flooding duplicate active alerts within a 2-minute cooldown window unless escalated
            var hasRecent = await _alertRepository.HasRecentActiveAlertAsync(
                station.Id, eval.AlertType, TimeSpan.FromMinutes(2), ct);

            if (!hasRecent)
            {
                createdAlert = new DisasterAlert
                {
                    StationId = station.Id,
                    Station = station,
                    Severity = eval.AlertSeverity.Value,
                    AlertType = eval.AlertType,
                    Title = $"[{eval.AlertSeverity}] Cảnh báo tại {station.Name}",
                    Message = eval.SummaryReason ?? "Thông số khí tượng thủy văn vượt ngưỡng an toàn.",
                    TriggeredMetric = eval.TriggeredMetric ?? string.Empty,
                    TriggeredValue = eval.TriggeredValue,
                    ThresholdValue = eval.ThresholdValue,
                    MlFloodProbability = reading.MlFloodProbability,
                    Status = AlertStatus.Active,
                    CreatedAt = DateTime.UtcNow
                };

                await _alertRepository.AddAlertAsync(createdAlert, ct);
            }
        }

        await _stationRepository.SaveChangesAsync(ct);

        var stationDto = station.ToDto();
        var readingDto = reading.ToDto();
        var alertDto = createdAlert?.ToDto();

        await _notifier.BroadcastTelemetryAsync(stationDto, readingDto, alertDto, ct);

        return new IngestSensorReadingResult(readingDto, stationDto, alertDto);
    }
}
