using Microsoft.EntityFrameworkCore;
using WeatherAL.Application.Common.Interfaces;
using WeatherAL.Domain.Entities;
using WeatherAL.Domain.Enums;
using WeatherAL.Infrastructure.Persistence;

namespace WeatherAL.Infrastructure.Repositories;

public class StationRepository : IStationRepository
{
    private readonly WeatherDbContext _db;

    public StationRepository(WeatherDbContext db) => _db = db;

    public Task<List<MonitoringStation>> GetAllAsync(CancellationToken ct = default) =>
        _db.MonitoringStations.OrderBy(s => s.StationCode).ToListAsync(ct);

    public Task<MonitoringStation?> GetByIdAsync(Guid id, CancellationToken ct = default) =>
        _db.MonitoringStations.FirstOrDefaultAsync(s => s.Id == id, ct);

    public Task<MonitoringStation?> GetByCodeAsync(string stationCode, CancellationToken ct = default) =>
        _db.MonitoringStations.FirstOrDefaultAsync(
            s => s.StationCode.ToUpper() == stationCode.Trim().ToUpper(), ct);

    public async Task AddAsync(MonitoringStation station, CancellationToken ct = default) =>
        await _db.MonitoringStations.AddAsync(station, ct);

    public Task SaveChangesAsync(CancellationToken ct = default) =>
        _db.SaveChangesAsync(ct);
}

public class AlertRepository : IAlertRepository
{
    private readonly WeatherDbContext _db;

    public AlertRepository(WeatherDbContext db) => _db = db;

    public async Task<List<DisasterAlert>> GetAlertsAsync(
        AlertStatus? status,
        AlertSeverity? severity,
        Guid? stationId,
        int limit,
        CancellationToken ct = default)
    {
        var query = _db.DisasterAlerts
            .Include(a => a.Station)
            .Include(a => a.AcknowledgedByUser)
            .AsNoTracking()
            .AsQueryable();

        if (status.HasValue)
            query = query.Where(a => a.Status == status.Value);

        if (severity.HasValue)
            query = query.Where(a => a.Severity == severity.Value);

        if (stationId.HasValue)
            query = query.Where(a => a.StationId == stationId.Value);

        return await query
            .OrderByDescending(a => a.CreatedAt)
            .Take(Math.Clamp(limit, 1, 200))
            .ToListAsync(ct);
    }

    public Task<DisasterAlert?> GetByIdAsync(Guid id, CancellationToken ct = default) =>
        _db.DisasterAlerts
            .Include(a => a.Station)
            .Include(a => a.AcknowledgedByUser)
            .FirstOrDefaultAsync(a => a.Id == id, ct);

    public async Task<bool> HasRecentActiveAlertAsync(
        Guid stationId,
        string alertType,
        TimeSpan cooldownWindow,
        CancellationToken ct = default)
    {
        var cutoff = DateTime.UtcNow.Subtract(cooldownWindow);
        return await _db.DisasterAlerts.AnyAsync(
            a => a.StationId == stationId
                 && a.AlertType == alertType
                 && a.Status != AlertStatus.Resolved
                 && a.CreatedAt >= cutoff,
            ct);
    }

    public Task<int> CountActiveAlertsAsync(CancellationToken ct = default) =>
        _db.DisasterAlerts.CountAsync(a => a.Status == AlertStatus.Active, ct);

    public Task<List<AlertRule>> GetRulesAsync(CancellationToken ct = default) =>
        _db.AlertRules
            .Include(r => r.Station)
            .AsNoTracking()
            .OrderBy(r => r.Name)
            .ToListAsync(ct);

    public Task<AlertRule?> GetRuleByIdAsync(Guid id, CancellationToken ct = default) =>
        _db.AlertRules.FirstOrDefaultAsync(r => r.Id == id, ct);

    public async Task AddAlertAsync(DisasterAlert alert, CancellationToken ct = default) =>
        await _db.DisasterAlerts.AddAsync(alert, ct);

    public async Task AddRuleAsync(AlertRule rule, CancellationToken ct = default) =>
        await _db.AlertRules.AddAsync(rule, ct);

    public Task SaveChangesAsync(CancellationToken ct = default) =>
        _db.SaveChangesAsync(ct);
}

public class UserRepository : IUserRepository
{
    private readonly WeatherDbContext _db;

    public UserRepository(WeatherDbContext db) => _db = db;

    public Task<User?> GetByUsernameWithRoleAsync(string username, CancellationToken ct = default) =>
        _db.Users
            .Include(u => u.Role)
            .FirstOrDefaultAsync(u => u.Username.ToLower() == username.ToLower(), ct);

    public Task<User?> GetByIdWithRoleAsync(Guid id, CancellationToken ct = default) =>
        _db.Users
            .Include(u => u.Role)
            .FirstOrDefaultAsync(u => u.Id == id, ct);

    public Task SaveChangesAsync(CancellationToken ct = default) =>
        _db.SaveChangesAsync(ct);
}

public class SatelliteAssessmentRepository : ISatelliteAssessmentRepository
{
    private readonly WeatherDbContext _db;

    public SatelliteAssessmentRepository(WeatherDbContext db) => _db = db;

    public Task<List<SatelliteDamageAssessment>> GetAllAsync(int limit = 50, CancellationToken ct = default) =>
        _db.SatelliteDamageAssessments
            .AsNoTracking()
            .OrderByDescending(s => s.CreatedAt)
            .Take(Math.Clamp(limit, 1, 100))
            .ToListAsync(ct);

    public async Task AddAsync(SatelliteDamageAssessment assessment, CancellationToken ct = default) =>
        await _db.SatelliteDamageAssessments.AddAsync(assessment, ct);

    public Task SaveChangesAsync(CancellationToken ct = default) =>
        _db.SaveChangesAsync(ct);
}
