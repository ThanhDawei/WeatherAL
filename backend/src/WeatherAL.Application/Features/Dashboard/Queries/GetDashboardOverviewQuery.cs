using MediatR;
using WeatherAL.Application.Common.DTOs;
using WeatherAL.Application.Common.Interfaces;
using WeatherAL.Domain.Enums;

namespace WeatherAL.Application.Features.Dashboard.Queries;

public record GetDashboardOverviewQuery : IRequest<DashboardOverviewDto>;

public class GetDashboardOverviewHandler : IRequestHandler<GetDashboardOverviewQuery, DashboardOverviewDto>
{
    private readonly IStationRepository _stationRepository;
    private readonly IAlertRepository _alertRepository;
    private readonly ISensorReadingRepository _readingRepository;
    private readonly ISimulationControlService _simulationControl;

    public GetDashboardOverviewHandler(
        IStationRepository stationRepository,
        IAlertRepository alertRepository,
        ISensorReadingRepository readingRepository,
        ISimulationControlService simulationControl)
    {
        _stationRepository = stationRepository;
        _alertRepository = alertRepository;
        _readingRepository = readingRepository;
        _simulationControl = simulationControl;
    }

    public async Task<DashboardOverviewDto> Handle(GetDashboardOverviewQuery request, CancellationToken ct)
    {
        var stations = await _stationRepository.GetAllAsync(ct);
        var activeAlerts = await _alertRepository.CountActiveAlertsAsync(ct);
        var stats24h = await _readingRepository.GetTelemetryStats24hAsync(ct);
        var simConfig = _simulationControl.GetConfig();

        return new DashboardOverviewDto(
            TotalStations: stations.Count,
            SafeStations: stations.Count(s => s.Status == StationStatus.Safe),
            WarningStations: stations.Count(s => s.Status == StationStatus.Warning),
            CriticalStations: stations.Count(s => s.Status == StationStatus.Critical),
            ActiveAlertsCount: activeAlerts,
            TotalReadings24h: stats24h.TotalCount24h,
            PeakRainfallMmPerHour: Math.Round(stats24h.PeakRainfall, 2),
            PeakWaterLevelMeters: Math.Round(stats24h.PeakWaterLevel, 2),
            HighestFloodRiskProbability: Math.Round(stats24h.PeakRisk, 4),
            CurrentSimulationScenario: simConfig.Scenario,
            ServerTimeUtc: DateTime.UtcNow);
    }
}
