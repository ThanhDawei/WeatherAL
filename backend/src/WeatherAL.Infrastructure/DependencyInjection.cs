using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using WeatherAL.Application.Common.Interfaces;
using WeatherAL.Infrastructure.Auth;
using WeatherAL.Infrastructure.Persistence;
using WeatherAL.Infrastructure.Repositories;
using WeatherAL.Infrastructure.Services;

namespace WeatherAL.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        services.AddDbContext<WeatherDbContext>((sp, opt) =>
        {
            var config = sp.GetRequiredService<IConfiguration>();
            var provider = config["DatabaseProvider"] ?? "SqlServer";
            if (string.Equals(provider, "Sqlite", StringComparison.OrdinalIgnoreCase))
            {
                var sqliteConn = config.GetConnectionString("SqliteConnection") ?? "Data Source=weatheral_dev.db";
                opt.UseSqlite(sqliteConn);
            }
            else
            {
                var sqlServerConn = config.GetConnectionString("SqlServerConnection")
                    ?? throw new InvalidOperationException("SqlServerConnection is not configured.");
                opt.UseSqlServer(sqlServerConn, sql => sql.EnableRetryOnFailure(5, TimeSpan.FromSeconds(5), null));
            }
        });

        services.AddSingleton<IDbConnectionFactory, DbConnectionFactory>();

        // EF Core relational repositories
        services.AddScoped<IStationRepository, StationRepository>();
        services.AddScoped<IAlertRepository, AlertRepository>();
        services.AddScoped<IUserRepository, UserRepository>();
        services.AddScoped<ISatelliteAssessmentRepository, SatelliteAssessmentRepository>();

        // Dapper high-throughput time-series repository
        services.AddScoped<ISensorReadingRepository, DapperSensorReadingRepository>();

        // Auth & Simulation services
        services.AddSingleton<IPasswordHasher, BcryptPasswordHasher>();
        services.AddSingleton<IJwtTokenGenerator, JwtTokenGenerator>();
        services.AddSingleton<ISimulationControlService, SimulationControlService>();

        // ML Microservice HTTP Client
        services.AddHttpClient<IMlPredictionClient, MlPredictionClient>((sp, client) =>
        {
            var config = sp.GetRequiredService<IConfiguration>();
            var mlUrl = config["MlService:BaseUrl"] ?? "http://localhost:8000";
            client.BaseAddress = new Uri(mlUrl);
            client.Timeout = TimeSpan.FromSeconds(4);
        });

        return services;
    }
}
