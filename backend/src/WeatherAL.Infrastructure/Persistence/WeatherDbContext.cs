using Microsoft.EntityFrameworkCore;
using WeatherAL.Domain.Entities;

namespace WeatherAL.Infrastructure.Persistence;

public class WeatherDbContext : DbContext
{
    public WeatherDbContext(DbContextOptions<WeatherDbContext> options) : base(options) { }

    public DbSet<Role> Roles => Set<Role>();
    public DbSet<User> Users => Set<User>();
    public DbSet<MonitoringStation> MonitoringStations => Set<MonitoringStation>();
    public DbSet<AlertRule> AlertRules => Set<AlertRule>();
    public DbSet<DisasterAlert> DisasterAlerts => Set<DisasterAlert>();
    public DbSet<SensorReading> SensorReadings => Set<SensorReading>();
    public DbSet<SatelliteDamageAssessment> SatelliteDamageAssessments => Set<SatelliteDamageAssessment>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<Role>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.Name).HasMaxLength(50).IsRequired();
            b.Property(x => x.Description).HasMaxLength(250);
            b.HasIndex(x => x.Name).IsUnique();
        });

        modelBuilder.Entity<User>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.Username).HasMaxLength(64).IsRequired();
            b.Property(x => x.Email).HasMaxLength(150).IsRequired();
            b.Property(x => x.FullName).HasMaxLength(150).IsRequired();
            b.Property(x => x.PasswordHash).HasMaxLength(255).IsRequired();
            b.HasIndex(x => x.Username).IsUnique();
            b.HasOne(x => x.Role)
                .WithMany(r => r.Users)
                .HasForeignKey(x => x.RoleId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<MonitoringStation>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.StationCode).HasMaxLength(32).IsRequired();
            b.Property(x => x.Name).HasMaxLength(150).IsRequired();
            b.Property(x => x.Region).HasMaxLength(100).IsRequired();
            b.Property(x => x.RiverBasin).HasMaxLength(100).IsRequired();
            b.HasIndex(x => x.StationCode).IsUnique();
        });

        modelBuilder.Entity<AlertRule>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.Name).HasMaxLength(150).IsRequired();
            b.Property(x => x.Parameter).HasMaxLength(64).IsRequired();
            b.HasOne(x => x.Station)
                .WithMany(s => s.AlertRules)
                .HasForeignKey(x => x.StationId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<DisasterAlert>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.AlertType).HasMaxLength(64).IsRequired();
            b.Property(x => x.Title).HasMaxLength(200).IsRequired();
            b.Property(x => x.Message).HasMaxLength(1000).IsRequired();
            b.Property(x => x.TriggeredMetric).HasMaxLength(64);
            b.Property(x => x.ResolutionNotes).HasMaxLength(500);
            b.HasIndex(x => new { x.Status, x.CreatedAt });
            b.HasOne(x => x.Station)
                .WithMany(s => s.Alerts)
                .HasForeignKey(x => x.StationId)
                .OnDelete(DeleteBehavior.Cascade);
            b.HasOne(x => x.AcknowledgedByUser)
                .WithMany()
                .HasForeignKey(x => x.AcknowledgedByUserId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        // Schema definition for SensorReadings; runtime CRUD uses high-speed Dapper!
        modelBuilder.Entity<SensorReading>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.Id).ValueGeneratedOnAdd();
            b.Property(x => x.StationCode).HasMaxLength(32).IsRequired();
            b.Property(x => x.PredictedRiskLevel).HasMaxLength(32).IsRequired();
            b.Property(x => x.Source).HasMaxLength(64).IsRequired();
            b.HasIndex(x => new { x.StationId, x.Timestamp });
            b.HasIndex(x => x.Timestamp);
        });

        modelBuilder.Entity<SatelliteDamageAssessment>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.TileId).HasMaxLength(100).IsRequired();
            b.Property(x => x.RegionName).HasMaxLength(150).IsRequired();
            b.Property(x => x.DetectorName).HasMaxLength(100).IsRequired();
            b.Property(x => x.PrimaryFalsePositiveCause).HasMaxLength(250);
            b.Property(x => x.PrimaryFalseNegativeCause).HasMaxLength(250);
            b.Property(x => x.CreatedByUsername).HasMaxLength(64);
            b.HasIndex(x => x.CreatedAt);
        });
    }
}
