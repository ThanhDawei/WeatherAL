using System.Security.Claims;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using WeatherAL.Application.Features.Alerts;
using WeatherAL.Domain.Enums;

namespace WeatherAL.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AlertsController : ControllerBase
{
    private readonly ISender _mediator;

    public AlertsController(ISender mediator) => _mediator = mediator;

    [HttpGet]
    public async Task<IActionResult> GetAlerts(
        [FromQuery] AlertStatus? status = null,
        [FromQuery] AlertSeverity? severity = null,
        [FromQuery] Guid? stationId = null,
        [FromQuery] int limit = 50,
        CancellationToken ct = default)
    {
        var alerts = await _mediator.Send(new GetAlertsQuery(status, severity, stationId, limit), ct);
        return Ok(alerts);
    }

    [HttpPost("{id:guid}/acknowledge")]
    [Authorize(Roles = "Admin,Operator")]
    public async Task<IActionResult> Acknowledge(Guid id, CancellationToken ct)
    {
        var userIdStr = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!Guid.TryParse(userIdStr, out var userId))
            return Unauthorized();

        var updated = await _mediator.Send(new AcknowledgeAlertCommand(id, userId), ct);
        return Ok(updated);
    }

    [HttpPost("{id:guid}/resolve")]
    [Authorize(Roles = "Admin,Operator")]
    public async Task<IActionResult> Resolve(Guid id, [FromBody] ResolveBody? body, CancellationToken ct)
    {
        var updated = await _mediator.Send(new ResolveAlertCommand(id, body?.Notes), ct);
        return Ok(updated);
    }

    [HttpGet("rules")]
    public async Task<IActionResult> GetRules(CancellationToken ct)
    {
        var rules = await _mediator.Send(new GetAlertRulesQuery(), ct);
        return Ok(rules);
    }

    [HttpPost("rules")]
    [Authorize(Roles = "Admin")]
    public async Task<IActionResult> CreateRule([FromBody] CreateAlertRuleCommand command, CancellationToken ct)
    {
        var created = await _mediator.Send(command, ct);
        return Ok(created);
    }

    public record ResolveBody(string? Notes);
}
