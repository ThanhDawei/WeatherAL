using System.Diagnostics;
using MediatR;
using Microsoft.Extensions.Logging;

namespace WeatherAL.Application.Common.Behaviors;

public class PerformanceLoggingBehavior<TRequest, TResponse> : IPipelineBehavior<TRequest, TResponse>
    where TRequest : notnull
{
    private readonly ILogger<PerformanceLoggingBehavior<TRequest, TResponse>> _logger;

    public PerformanceLoggingBehavior(ILogger<PerformanceLoggingBehavior<TRequest, TResponse>> logger)
    {
        _logger = logger;
    }

    public async Task<TResponse> Handle(
        TRequest request,
        RequestHandlerDelegate<TResponse> next,
        CancellationToken cancellationToken)
    {
        var sw = Stopwatch.StartNew();
        var response = await next();
        sw.Stop();

        if (sw.ElapsedMilliseconds > 500)
        {
            _logger.LogWarning(
                "Slow CQRS Request: {RequestName} took {ElapsedMilliseconds}ms",
                typeof(TRequest).Name,
                sw.ElapsedMilliseconds);
        }
        else
        {
            _logger.LogDebug(
                "CQRS Request: {RequestName} completed in {ElapsedMilliseconds}ms",
                typeof(TRequest).Name,
                sw.ElapsedMilliseconds);
        }

        return response;
    }
}
