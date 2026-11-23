using MediatR;
using WeatherAL.Application.Common.DTOs;
using WeatherAL.Application.Common.Interfaces;
using WeatherAL.Application.Common.Mappings;

namespace WeatherAL.Application.Features.Telemetry.Queries;

public record GetStationTelemetryQuery(Guid StationId, int HoursBack = 6, int Limit = 60)
    : IRequest<List<SensorReadingDto>>;

public class GetStationTelemetryHandler : IRequestHandler<GetStationTelemetryQuery, List<SensorReadingDto>>
{
    private readonly ISensorReadingRepository _readingRepository;

    public GetStationTelemetryHandler(ISensorReadingRepository readingRepository)
    {
        _readingRepository = readingRepository;
    }

    public async Task<List<SensorReadingDto>> Handle(GetStationTelemetryQuery request, CancellationToken ct)
    {
        var readings = await _readingRepository.GetByStationAsync(request.StationId, request.HoursBack, request.Limit, ct);
        return readings.Select(r => r.ToDto()).ToList();
    }
}
