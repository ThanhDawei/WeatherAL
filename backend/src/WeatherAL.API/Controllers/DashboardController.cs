using MediatR;
using Microsoft.AspNetCore.Mvc;
using WeatherAL.Application.Features.Dashboard.Queries;

namespace WeatherAL.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public class DashboardController : ControllerBase
{
    private readonly ISender _mediator;

    public DashboardController(ISender mediator) => _mediator = mediator;

    [HttpGet("overview")]
    public async Task<IActionResult> GetOverview(CancellationToken ct)
    {
        var result = await _mediator.Send(new GetDashboardOverviewQuery(), ct);
        return Ok(result);
    }
}
