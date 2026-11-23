using Microsoft.AspNetCore.SignalR;
using WeatherAL.Application.Common.DTOs;
using WeatherAL.Application.Common.Interfaces;

namespace WeatherAL.API.Hubs;

public class TelemetryHub : Hub
{
}

public class SignalRRealtimeNotifier : IRealtimeNotifier
{
    private readonly IHubContext<TelemetryHub> _hubContext;

    public SignalRRealtimeNotifier(IHubContext<TelemetryHub> hubContext)
    {
        _hubContext = hubContext;
    }

    public async Task BroadcastTelemetryAsync(
        StationDto station,
        SensorReadingDto reading,
        AlertDto? newAlert,
        CancellationToken ct = default)
    {
        await _hubContext.Clients.All.SendAsync(
            "TelemetryReceived",
            new { station, reading, newAlert },
            ct);
    }
}
