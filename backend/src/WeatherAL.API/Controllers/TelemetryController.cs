using MediatR;
using Microsoft.AspNetCore.Mvc;
using WeatherAL.Application.Features.Telemetry.Commands;

namespace WeatherAL.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public class TelemetryController : ControllerBase
{
    private readonly ISender _mediator;

    public TelemetryController(ISender mediator) => _mediator = mediator;

    [HttpPost("ingest")]
    public async Task<IActionResult> Ingest([FromBody] IngestSensorReadingCommand command, CancellationToken ct)
    {
        var result = await _mediator.Send(command, ct);
        return Ok(result);
    }

    [HttpPost("ingest-batch")]
    public async Task<IActionResult> IngestBatch([FromBody] List<IngestSensorReadingCommand> readings, CancellationToken ct)
    {
        var inserted = await _mediator.Send(new IngestSensorBatchCommand(readings), ct);
        return Ok(new { insertedCount = inserted });
    }
}
