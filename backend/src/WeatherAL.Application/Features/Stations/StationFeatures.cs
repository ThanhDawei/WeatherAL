using FluentValidation;
using MediatR;
using WeatherAL.Application.Common.DTOs;
using WeatherAL.Application.Common.Interfaces;
using WeatherAL.Application.Common.Mappings;
using WeatherAL.Domain.Entities;
using WeatherAL.Domain.Exceptions;

namespace WeatherAL.Application.Features.Stations;

public record GetStationsQuery : IRequest<List<StationDto>>;

public class GetStationsHandler : IRequestHandler<GetStationsQuery, List<StationDto>>
{
    private readonly IStationRepository _stationRepository;

    public GetStationsHandler(IStationRepository stationRepository)
    {
        _stationRepository = stationRepository;
    }

    public async Task<List<StationDto>> Handle(GetStationsQuery request, CancellationToken ct)
    {
        var stations = await _stationRepository.GetAllAsync(ct);
        return stations.Select(s => s.ToDto()).ToList();
    }
}

public record GetStationByIdQuery(Guid Id) : IRequest<StationDto>;

public class GetStationByIdHandler : IRequestHandler<GetStationByIdQuery, StationDto>
{
    private readonly IStationRepository _stationRepository;

    public GetStationByIdHandler(IStationRepository stationRepository)
    {
        _stationRepository = stationRepository;
    }

    public async Task<StationDto> Handle(GetStationByIdQuery request, CancellationToken ct)
    {
        var station = await _stationRepository.GetByIdAsync(request.Id, ct)
            ?? throw new NotFoundException(nameof(MonitoringStation), request.Id);
        return station.ToDto();
    }
}

public record CreateStationCommand(
    string StationCode,
    string Name,
    string Region,
    string RiverBasin,
    double Latitude,
    double Longitude,
    double WarningWaterLevelMeters,
    double DangerWaterLevelMeters,
    double WarningRainfallMmPerHour,
    double DangerRainfallMmPerHour) : IRequest<StationDto>;

public class CreateStationValidator : AbstractValidator<CreateStationCommand>
{
    public CreateStationValidator()
    {
        RuleFor(x => x.StationCode).NotEmpty().MaximumLength(32);
        RuleFor(x => x.Name).NotEmpty().MaximumLength(150);
        RuleFor(x => x.Latitude).InclusiveBetween(-90, 90);
        RuleFor(x => x.Longitude).InclusiveBetween(-180, 180);
        RuleFor(x => x.DangerWaterLevelMeters).GreaterThan(x => x.WarningWaterLevelMeters);
        RuleFor(x => x.DangerRainfallMmPerHour).GreaterThan(x => x.WarningRainfallMmPerHour);
    }
}

public class CreateStationHandler : IRequestHandler<CreateStationCommand, StationDto>
{
    private readonly IStationRepository _stationRepository;

    public CreateStationHandler(IStationRepository stationRepository)
    {
        _stationRepository = stationRepository;
    }

    public async Task<StationDto> Handle(CreateStationCommand request, CancellationToken ct)
    {
        var existing = await _stationRepository.GetByCodeAsync(request.StationCode, ct);
        if (existing is not null)
            throw new BusinessRuleException($"Station code '{request.StationCode}' already exists.");

        var station = new MonitoringStation
        {
            StationCode = request.StationCode.Trim().ToUpperInvariant(),
            Name = request.Name.Trim(),
            Region = request.Region.Trim(),
            RiverBasin = request.RiverBasin.Trim(),
            Latitude = request.Latitude,
            Longitude = request.Longitude,
            WarningWaterLevelMeters = request.WarningWaterLevelMeters,
            DangerWaterLevelMeters = request.DangerWaterLevelMeters,
            WarningRainfallMmPerHour = request.WarningRainfallMmPerHour,
            DangerRainfallMmPerHour = request.DangerRainfallMmPerHour
        };

        await _stationRepository.AddAsync(station, ct);
        await _stationRepository.SaveChangesAsync(ct);

        return station.ToDto();
    }
}

public record UpdateStationThresholdsCommand(
    Guid Id,
    double WarningWaterLevelMeters,
    double DangerWaterLevelMeters,
    double WarningRainfallMmPerHour,
    double DangerRainfallMmPerHour) : IRequest<StationDto>;

public class UpdateStationThresholdsHandler : IRequestHandler<UpdateStationThresholdsCommand, StationDto>
{
    private readonly IStationRepository _stationRepository;

    public UpdateStationThresholdsHandler(IStationRepository stationRepository)
    {
        _stationRepository = stationRepository;
    }

    public async Task<StationDto> Handle(UpdateStationThresholdsCommand request, CancellationToken ct)
    {
        var station = await _stationRepository.GetByIdAsync(request.Id, ct)
            ?? throw new NotFoundException(nameof(MonitoringStation), request.Id);

        if (request.DangerWaterLevelMeters <= request.WarningWaterLevelMeters)
            throw new BusinessRuleException("Danger water level must exceed warning water level.");

        station.WarningWaterLevelMeters = request.WarningWaterLevelMeters;
        station.DangerWaterLevelMeters = request.DangerWaterLevelMeters;
        station.WarningRainfallMmPerHour = request.WarningRainfallMmPerHour;
        station.DangerRainfallMmPerHour = request.DangerRainfallMmPerHour;

        await _stationRepository.SaveChangesAsync(ct);
        return station.ToDto();
    }
}
