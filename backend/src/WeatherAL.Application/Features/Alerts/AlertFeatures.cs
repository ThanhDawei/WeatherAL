using FluentValidation;
using MediatR;
using WeatherAL.Application.Common.DTOs;
using WeatherAL.Application.Common.Interfaces;
using WeatherAL.Application.Common.Mappings;
using WeatherAL.Domain.Entities;
using WeatherAL.Domain.Enums;
using WeatherAL.Domain.Exceptions;

namespace WeatherAL.Application.Features.Alerts;

public record GetAlertsQuery(
    AlertStatus? Status = null,
    AlertSeverity? Severity = null,
    Guid? StationId = null,
    int Limit = 50) : IRequest<List<AlertDto>>;

public class GetAlertsHandler : IRequestHandler<GetAlertsQuery, List<AlertDto>>
{
    private readonly IAlertRepository _alertRepository;

    public GetAlertsHandler(IAlertRepository alertRepository)
    {
        _alertRepository = alertRepository;
    }

    public async Task<List<AlertDto>> Handle(GetAlertsQuery request, CancellationToken ct)
    {
        var alerts = await _alertRepository.GetAlertsAsync(
            request.Status, request.Severity, request.StationId, request.Limit, ct);
        return alerts.Select(a => a.ToDto()).ToList();
    }
}

public record AcknowledgeAlertCommand(Guid AlertId, Guid UserId) : IRequest<AlertDto>;

public class AcknowledgeAlertHandler : IRequestHandler<AcknowledgeAlertCommand, AlertDto>
{
    private readonly IAlertRepository _alertRepository;

    public AcknowledgeAlertHandler(IAlertRepository alertRepository)
    {
        _alertRepository = alertRepository;
    }

    public async Task<AlertDto> Handle(AcknowledgeAlertCommand request, CancellationToken ct)
    {
        var alert = await _alertRepository.GetByIdAsync(request.AlertId, ct)
            ?? throw new NotFoundException(nameof(DisasterAlert), request.AlertId);

        try
        {
            alert.Acknowledge(request.UserId);
        }
        catch (InvalidOperationException ex)
        {
            throw new BusinessRuleException(ex.Message);
        }

        await _alertRepository.SaveChangesAsync(ct);
        return alert.ToDto();
    }
}

public record ResolveAlertCommand(Guid AlertId, string? Notes) : IRequest<AlertDto>;

public class ResolveAlertHandler : IRequestHandler<ResolveAlertCommand, AlertDto>
{
    private readonly IAlertRepository _alertRepository;

    public ResolveAlertHandler(IAlertRepository alertRepository)
    {
        _alertRepository = alertRepository;
    }

    public async Task<AlertDto> Handle(ResolveAlertCommand request, CancellationToken ct)
    {
        var alert = await _alertRepository.GetByIdAsync(request.AlertId, ct)
            ?? throw new NotFoundException(nameof(DisasterAlert), request.AlertId);

        alert.Resolve(request.Notes);
        await _alertRepository.SaveChangesAsync(ct);
        return alert.ToDto();
    }
}

public record GetAlertRulesQuery : IRequest<List<AlertRuleDto>>;

public class GetAlertRulesHandler : IRequestHandler<GetAlertRulesQuery, List<AlertRuleDto>>
{
    private readonly IAlertRepository _alertRepository;

    public GetAlertRulesHandler(IAlertRepository alertRepository)
    {
        _alertRepository = alertRepository;
    }

    public async Task<List<AlertRuleDto>> Handle(GetAlertRulesQuery request, CancellationToken ct)
    {
        var rules = await _alertRepository.GetRulesAsync(ct);
        return rules.Select(r => r.ToDto()).ToList();
    }
}

public record CreateAlertRuleCommand(
    Guid? StationId,
    string Name,
    string Parameter,
    double WarningThreshold,
    double CriticalThreshold) : IRequest<AlertRuleDto>;

public class CreateAlertRuleValidator : AbstractValidator<CreateAlertRuleCommand>
{
    public CreateAlertRuleValidator()
    {
        RuleFor(x => x.Name).NotEmpty().MaximumLength(150);
        RuleFor(x => x.Parameter).NotEmpty().MaximumLength(64);
        RuleFor(x => x.CriticalThreshold).GreaterThan(x => x.WarningThreshold);
    }
}

public class CreateAlertRuleHandler : IRequestHandler<CreateAlertRuleCommand, AlertRuleDto>
{
    private readonly IAlertRepository _alertRepository;

    public CreateAlertRuleHandler(IAlertRepository alertRepository)
    {
        _alertRepository = alertRepository;
    }

    public async Task<AlertRuleDto> Handle(CreateAlertRuleCommand request, CancellationToken ct)
    {
        var rule = new AlertRule
        {
            StationId = request.StationId,
            Name = request.Name.Trim(),
            Parameter = request.Parameter.Trim(),
            WarningThreshold = request.WarningThreshold,
            CriticalThreshold = request.CriticalThreshold,
            IsEnabled = true
        };

        await _alertRepository.AddRuleAsync(rule, ct);
        await _alertRepository.SaveChangesAsync(ct);

        return rule.ToDto();
    }
}
