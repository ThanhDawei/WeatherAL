using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using WeatherAL.Application.Common.Interfaces;
using WeatherAL.Domain.Enums;

namespace WeatherAL.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public class SimulationController : ControllerBase
{
    private readonly ISimulationControlService _simulationControl;

    public SimulationController(ISimulationControlService simulationControl)
    {
        _simulationControl = simulationControl;
    }

    [HttpGet]
    public IActionResult GetConfig()
    {
        return Ok(_simulationControl.GetConfig());
    }

    [HttpPut]
    [Authorize(Roles = "Admin,Operator")]
    public IActionResult UpdateScenario([FromBody] UpdateSimulationRequest request)
    {
        if (!Enum.TryParse<SimulationScenario>(request.Scenario, ignoreCase: true, out var scenario))
            return BadRequest(new { message = $"Unknown scenario '{request.Scenario}'. Valid: Normal, HeavyRain, FlashFlood, Heatwave, CsvReplay" });

        var updated = _simulationControl.UpdateScenario(scenario, request.TargetStationCode, request.IntervalSeconds);
        return Ok(updated);
    }

    public record UpdateSimulationRequest(string Scenario, string? TargetStationCode = null, int? IntervalSeconds = null);
}
