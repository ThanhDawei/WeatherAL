using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using WeatherAL.Application.Features.Stations;
using WeatherAL.Application.Features.Telemetry.Queries;

namespace WeatherAL.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public class StationsController : ControllerBase
{
    private readonly ISender _mediator;

    public StationsController(ISender mediator) => _mediator = mediator;

    [HttpGet]
    public async Task<IActionResult> GetAll(CancellationToken ct)
    {
        var stations = await _mediator.Send(new GetStationsQuery(), ct);
        return Ok(stations);
    }

    [HttpGet("{id:guid}")]
    public async Task<IActionResult> GetById(Guid id, CancellationToken ct)
    {
        var station = await _mediator.Send(new GetStationByIdQuery(id), ct);
        return Ok(station);
    }

    [HttpGet("{id:guid}/telemetry")]
    public async Task<IActionResult> GetTelemetry(
        Guid id,
        [FromQuery] int hoursBack = 6,
        [FromQuery] int limit = 60,
        CancellationToken ct = default)
    {
        var readings = await _mediator.Send(new GetStationTelemetryQuery(id, hoursBack, limit), ct);
        return Ok(readings);
    }

    [HttpPost]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> Create([FromBody] CreateStationCommand command, CancellationToken ct)
    {
        var created = await _mediator.Send(command, ct);
        return CreatedAtAction(nameof(GetById), new { id = created.Id }, created);
    }

    [HttpPut("{id:guid}/thresholds")]
    [Authorize(Roles = "Admin,Operator")]
    public async Task<IActionResult> UpdateThresholds(
        Guid id,
        [FromBody] UpdateThresholdsBody body,
        CancellationToken ct)
    {
        var updated = await _mediator.Send(new UpdateStationThresholdsCommand(
            id,
            body.WarningWaterLevelMeters,
            body.DangerWaterLevelMeters,
            body.WarningRainfallMmPerHour,
            body.DangerRainfallMmPerHour), ct);

        return Ok(updated);
    }

    public record UpdateThresholdsBody(
        double WarningWaterLevelMeters,
        double DangerWaterLevelMeters,
        double WarningRainfallMmPerHour,
        double DangerRainfallMmPerHour);
}
