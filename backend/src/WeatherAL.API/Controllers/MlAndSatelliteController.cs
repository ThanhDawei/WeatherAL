using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using WeatherAL.Application.Common.DTOs;
using WeatherAL.Application.Common.Interfaces;
using WeatherAL.Application.Features.Satellite;

namespace WeatherAL.API.Controllers;

[ApiController]
[Route("api")]
public class MlAndSatelliteController : ControllerBase
{
    private readonly ISender _mediator;
    private readonly IMlPredictionClient _mlClient;

    public MlAndSatelliteController(ISender mediator, IMlPredictionClient mlClient)
    {
        _mediator = mediator;
        _mlClient = mlClient;
    }

    [HttpPost("ml/predict")]
    public async Task<IActionResult> PredictFlood([FromBody] MlFloodPredictionRequest request, CancellationToken ct)
    {
        var result = await _mlClient.PredictFloodRiskAsync(request, ct);
        return Ok(result);
    }

    [HttpGet("satellite/assessments")]
    public async Task<IActionResult> GetSatelliteAssessments([FromQuery] int limit = 30, CancellationToken ct = default)
    {
        var items = await _mediator.Send(new GetSatelliteAssessmentsQuery(limit), ct);
        return Ok(items);
    }

    [HttpPost("satellite/assessments")]
    [Authorize(Roles = "Admin,Operator")]
    public async Task<IActionResult> SaveSatelliteAssessment([FromBody] SaveAssessmentBody body, CancellationToken ct)
    {
        var username = User.Identity?.Name;
        var saved = await _mediator.Send(new SaveSatelliteAssessmentCommand(
            body.TileId,
            body.RegionName,
            body.DetectorName,
            body.IoUScore,
            body.DiceScore,
            body.Precision,
            body.Recall,
            body.PixelAccuracy,
            body.FloodedAreaPercent,
            body.TotalBuildingsCount,
            body.DamagedBuildingsCount,
            body.PrimaryFalsePositiveCause,
            body.PrimaryFalseNegativeCause,
            body.ErrorSummaryJson,
            username), ct);

        return Ok(saved);
    }

    public record SaveAssessmentBody(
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
        string ErrorSummaryJson);
}
