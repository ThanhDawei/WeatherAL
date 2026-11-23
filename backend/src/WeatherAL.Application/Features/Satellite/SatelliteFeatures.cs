using FluentValidation;
using MediatR;
using WeatherAL.Application.Common.DTOs;
using WeatherAL.Application.Common.Interfaces;
using WeatherAL.Application.Common.Mappings;
using WeatherAL.Domain.Entities;

namespace WeatherAL.Application.Features.Satellite;

public record GetSatelliteAssessmentsQuery(int Limit = 30) : IRequest<List<SatelliteAssessmentDto>>;

public class GetSatelliteAssessmentsHandler : IRequestHandler<GetSatelliteAssessmentsQuery, List<SatelliteAssessmentDto>>
{
    private readonly ISatelliteAssessmentRepository _repository;

    public GetSatelliteAssessmentsHandler(ISatelliteAssessmentRepository repository)
    {
        _repository = repository;
    }

    public async Task<List<SatelliteAssessmentDto>> Handle(GetSatelliteAssessmentsQuery request, CancellationToken ct)
    {
        var items = await _repository.GetAllAsync(request.Limit, ct);
        return items.Select(x => x.ToDto()).ToList();
    }
}

public record SaveSatelliteAssessmentCommand(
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
    string? CreatedByUsername) : IRequest<SatelliteAssessmentDto>;

public class SaveSatelliteAssessmentValidator : AbstractValidator<SaveSatelliteAssessmentCommand>
{
    public SaveSatelliteAssessmentValidator()
    {
        RuleFor(x => x.TileId).NotEmpty().MaximumLength(100);
        RuleFor(x => x.RegionName).NotEmpty().MaximumLength(150);
        RuleFor(x => x.IoUScore).InclusiveBetween(0, 1);
        RuleFor(x => x.DiceScore).InclusiveBetween(0, 1);
        RuleFor(x => x.Precision).InclusiveBetween(0, 1);
        RuleFor(x => x.Recall).InclusiveBetween(0, 1);
        RuleFor(x => x.PixelAccuracy).InclusiveBetween(0, 1);
    }
}

public class SaveSatelliteAssessmentHandler : IRequestHandler<SaveSatelliteAssessmentCommand, SatelliteAssessmentDto>
{
    private readonly ISatelliteAssessmentRepository _repository;

    public SaveSatelliteAssessmentHandler(ISatelliteAssessmentRepository repository)
    {
        _repository = repository;
    }

    public async Task<SatelliteAssessmentDto> Handle(SaveSatelliteAssessmentCommand request, CancellationToken ct)
    {
        var entity = new SatelliteDamageAssessment
        {
            TileId = request.TileId,
            RegionName = request.RegionName,
            DetectorName = request.DetectorName,
            IoUScore = Math.Round(request.IoUScore, 4),
            DiceScore = Math.Round(request.DiceScore, 4),
            Precision = Math.Round(request.Precision, 4),
            Recall = Math.Round(request.Recall, 4),
            PixelAccuracy = Math.Round(request.PixelAccuracy, 4),
            FloodedAreaPercent = Math.Round(request.FloodedAreaPercent, 2),
            TotalBuildingsCount = request.TotalBuildingsCount,
            DamagedBuildingsCount = request.DamagedBuildingsCount,
            PrimaryFalsePositiveCause = request.PrimaryFalsePositiveCause,
            PrimaryFalseNegativeCause = request.PrimaryFalseNegativeCause,
            ErrorSummaryJson = request.ErrorSummaryJson,
            CreatedByUsername = request.CreatedByUsername
        };

        await _repository.AddAsync(entity, ct);
        await _repository.SaveChangesAsync(ct);

        return entity.ToDto();
    }
}
