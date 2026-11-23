using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using WeatherAL.Application.Common.Interfaces;
using WeatherAL.Domain.Entities;
using WeatherAL.Domain.Enums;

namespace WeatherAL.Infrastructure.Persistence;

public static class DatabaseSeeder
{
    public static async Task InitializeAndSeedAsync(IServiceProvider serviceProvider, CancellationToken ct = default)
    {
        using var scope = serviceProvider.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<WeatherDbContext>();
        var readingRepo = scope.ServiceProvider.GetRequiredService<ISensorReadingRepository>();
        var hasher = scope.ServiceProvider.GetRequiredService<IPasswordHasher>();
        var logger = scope.ServiceProvider.GetRequiredService<ILogger<WeatherDbContext>>();

        // Retry loop for SQL Server container warm-up
        const int maxRetries = 10;
        for (int attempt = 1; attempt <= maxRetries; attempt++)
        {
            try
            {
                await db.Database.EnsureCreatedAsync(ct);
                break;
            }
            catch (Exception ex) when (attempt < maxRetries)
            {
                logger.LogWarning(ex, "Database not ready yet (attempt {Attempt}/{Max}). Retrying in 3s...", attempt, maxRetries);
                await Task.Delay(TimeSpan.FromSeconds(3), ct);
            }
        }

        // 1. Seed Roles & Users (EF Core)
        if (!await db.Roles.AnyAsync(ct))
        {
            var adminRole = new Role { Id = 1, Name = "Admin", Description = "Quản trị viên toàn hệ thống" };
            var operatorRole = new Role { Id = 2, Name = "Operator", Description = "Điều hành viên xử lý cảnh báo & kịch bản" };
            var viewerRole = new Role { Id = 3, Name = "Viewer", Description = "Cán bộ theo dõi bản đồ & báo cáo" };

            await db.Roles.AddRangeAsync(new[] { adminRole, operatorRole, viewerRole }, ct);
            await db.SaveChangesAsync(ct);

            var users = new[]
            {
                new User
                {
                    Username = "admin",
                    Email = "admin@weatheral.vn",
                    FullName = "Nguyễn Văn An (Admin)",
                    PasswordHash = hasher.Hash("Admin@123"),
                    RoleId = adminRole.Id,
                    IsActive = true
                },
                new User
                {
                    Username = "operator",
                    Email = "operator@weatheral.vn",
                    FullName = "Trần Minh Quân (Operator)",
                    PasswordHash = hasher.Hash("Operator@123"),
                    RoleId = operatorRole.Id,
                    IsActive = true
                },
                new User
                {
                    Username = "viewer",
                    Email = "viewer@weatheral.vn",
                    FullName = "Lê Thu Hà (Viewer)",
                    PasswordHash = hasher.Hash("Viewer@123"),
                    RoleId = viewerRole.Id,
                    IsActive = true
                }
            };

            await db.Users.AddRangeAsync(users, ct);
            await db.SaveChangesAsync(ct);
        }

        // 2. Seed Monitoring Stations across Vietnam
        if (!await db.MonitoringStations.AnyAsync(ct))
        {
            var now = DateTime.UtcNow;
            var stations = new List<MonitoringStation>
            {
                new()
                {
                    StationCode = "STN-HN-01", Name = "Trạm Long Biên (Hà Nội)", Region = "Bắc Bộ",
                    RiverBasin = "Sông Hồng", Latitude = 21.0456, Longitude = 105.8722,
                    WarningWaterLevelMeters = 9.5, DangerWaterLevelMeters = 11.5,
                    WarningRainfallMmPerHour = 30, DangerRainfallMmPerHour = 60,
                    MonsoonIntensity = 6, TopographyDrainage = 5, RiverManagement = 7,
                    DeforestationScore = 4, UrbanizationScore = 9, SiltationScore = 6
                },
                new()
                {
                    StationCode = "STN-LC-02", Name = "Trạm Lào Cai (Thượng nguồn)", Region = "Tây Bắc",
                    RiverBasin = "Sông Thao", Latitude = 22.4856, Longitude = 103.9707,
                    WarningWaterLevelMeters = 80.0, DangerWaterLevelMeters = 83.5,
                    WarningRainfallMmPerHour = 25, DangerRainfallMmPerHour = 50,
                    MonsoonIntensity = 8, TopographyDrainage = 4, RiverManagement = 5,
                    DeforestationScore = 7, UrbanizationScore = 4, SiltationScore = 7
                },
                new()
                {
                    StationCode = "STN-QB-03", Name = "Trạm Đồng Hới (Quảng Bình)", Region = "Bắc Trung Bộ",
                    RiverBasin = "Sông Nhật Lệ", Latitude = 17.4689, Longitude = 106.6223,
                    WarningWaterLevelMeters = 2.5, DangerWaterLevelMeters = 4.0,
                    WarningRainfallMmPerHour = 30, DangerRainfallMmPerHour = 55,
                    MonsoonIntensity = 9, TopographyDrainage = 4, RiverManagement = 5,
                    DeforestationScore = 6, UrbanizationScore = 5, SiltationScore = 6
                },
                new()
                {
                    StationCode = "STN-HU-04", Name = "Trạm Kim Long (Thừa Thiên Huế)", Region = "Trung Trung Bộ",
                    RiverBasin = "Sông Hương", Latitude = 16.4534, Longitude = 107.5564,
                    WarningWaterLevelMeters = 2.0, DangerWaterLevelMeters = 3.5,
                    WarningRainfallMmPerHour = 30, DangerRainfallMmPerHour = 55,
                    MonsoonIntensity = 9, TopographyDrainage = 3, RiverManagement = 6,
                    DeforestationScore = 5, UrbanizationScore = 7, SiltationScore = 7
                },
                new()
                {
                    StationCode = "STN-DN-05", Name = "Trạm Cẩm Lệ (Đà Nẵng)", Region = "Trung Trung Bộ",
                    RiverBasin = "Sông Hàn - Vu Gia", Latitude = 16.0124, Longitude = 108.1982,
                    WarningWaterLevelMeters = 2.2, DangerWaterLevelMeters = 3.6,
                    WarningRainfallMmPerHour = 30, DangerRainfallMmPerHour = 60,
                    MonsoonIntensity = 8, TopographyDrainage = 5, RiverManagement = 7,
                    DeforestationScore = 4, UrbanizationScore = 8, SiltationScore = 5
                },
                new()
                {
                    StationCode = "STN-NT-06", Name = "Trạm Nha Trang (Khánh Hòa)", Region = "Nam Trung Bộ",
                    RiverBasin = "Sông Cái Nha Trang", Latitude = 12.2635, Longitude = 109.1895,
                    WarningWaterLevelMeters = 8.0, DangerWaterLevelMeters = 11.0,
                    WarningRainfallMmPerHour = 25, DangerRainfallMmPerHour = 50,
                    MonsoonIntensity = 7, TopographyDrainage = 6, RiverManagement = 6,
                    DeforestationScore = 5, UrbanizationScore = 7, SiltationScore = 5
                },
                new()
                {
                    StationCode = "STN-DL-07", Name = "Trạm Buôn Ma Thuột (Đắk Lắk)", Region = "Tây Nguyên",
                    RiverBasin = "Sông Sêrêpôk", Latitude = 12.6667, Longitude = 108.0500,
                    WarningWaterLevelMeters = 4.5, DangerWaterLevelMeters = 6.5,
                    WarningRainfallMmPerHour = 25, DangerRainfallMmPerHour = 50,
                    MonsoonIntensity = 7, TopographyDrainage = 5, RiverManagement = 5,
                    DeforestationScore = 7, UrbanizationScore = 4, SiltationScore = 6
                },
                new()
                {
                    StationCode = "STN-CT-08", Name = "Trạm Ninh Kiều (Cần Thơ)", Region = "Đồng bằng Sông Cửu Long",
                    RiverBasin = "Sông Hậu", Latitude = 10.0342, Longitude = 105.7876,
                    WarningWaterLevelMeters = 1.9, DangerWaterLevelMeters = 2.3,
                    WarningRainfallMmPerHour = 25, DangerRainfallMmPerHour = 50,
                    MonsoonIntensity = 8, TopographyDrainage = 3, RiverManagement = 6,
                    DeforestationScore = 4, UrbanizationScore = 8, SiltationScore = 8
                }
            };

            await db.MonitoringStations.AddRangeAsync(stations, ct);

            // Seed default AlertRules
            var rules = new List<AlertRule>
            {
                new()
                {
                    Name = "Cảnh báo Lượng mưa cực đoan (Toàn hệ thống)",
                    Parameter = "RainfallMmPerHour",
                    WarningThreshold = 30,
                    CriticalThreshold = 55,
                    IsEnabled = true
                },
                new()
                {
                    Name = "Cảnh báo Xác suất Lũ sớm từ ML (XGBoost)",
                    Parameter = "MlFloodProbability",
                    WarningThreshold = 0.55,
                    CriticalThreshold = 0.80,
                    IsEnabled = true
                },
                new()
                {
                    Name = "Cảnh báo Gió giật Bão cấp 8+",
                    Parameter = "WindSpeedKmh",
                    WarningThreshold = 55,
                    CriticalThreshold = 75,
                    IsEnabled = true
                }
            };
            await db.AlertRules.AddRangeAsync(rules, ct);
            await db.SaveChangesAsync(ct);

            // Seed baseline telemetry via Dapper so charts render smoothly immediately
            var baselineReadings = new List<SensorReading>();
            var rng = new Random(2026);
            foreach (var st in stations)
            {
                // Make Huế slightly elevated as initial demo attention point while keeping system mostly Safe
                var isElevated = st.StationCode == "STN-HU-04";
                for (int i = 11; i >= 0; i--)
                {
                    var ts = now.AddMinutes(-i * 3);
                    var rain = isElevated ? 18 + rng.NextDouble() * 14 : 2 + rng.NextDouble() * 8;
                    var water = isElevated
                        ? st.WarningWaterLevelMeters * (0.85 + 0.02 * (11 - i))
                        : st.WarningWaterLevelMeters * (0.45 + rng.NextDouble() * 0.15);
                    var temp = 25.0 + rng.NextDouble() * 5.0;
                    var hum = isElevated ? 86 + rng.NextDouble() * 9 : 68 + rng.NextDouble() * 14;
                    var wind = isElevated ? 24 + rng.NextDouble() * 12 : 8 + rng.NextDouble() * 10;
                    var soil = isElevated ? 74 + rng.NextDouble() * 12 : 42 + rng.NextDouble() * 18;
                    var prob = isElevated ? 0.58 + (11 - i) * 0.008 : 0.08 + rng.NextDouble() * 0.12;
                    var risk = prob >= 0.8 ? "Severe" : prob >= 0.55 ? "High" : prob >= 0.3 ? "Moderate" : "Low";

                    baselineReadings.Add(new SensorReading
                    {
                        StationId = st.Id,
                        StationCode = st.StationCode,
                        Timestamp = ts,
                        TemperatureCelsius = Math.Round(temp, 2),
                        HumidityPercent = Math.Round(hum, 2),
                        RainfallMmPerHour = Math.Round(rain, 2),
                        WaterLevelMeters = Math.Round(water, 2),
                        WindSpeedKmh = Math.Round(wind, 2),
                        PressureHpa = Math.Round(isElevated ? 1002.4 : 1012.2, 2),
                        SoilMoisturePercent = Math.Round(soil, 2),
                        MlFloodProbability = Math.Round(prob, 4),
                        PredictedRiskLevel = risk,
                        Source = "Initial-Baseline-Seed"
                    });

                    if (i == 0)
                    {
                        var eval = st.EvaluateTelemetry(rain, water, wind, prob);
                        st.ApplyLatestSnapshot(ts, Math.Round(temp, 2), Math.Round(hum, 2),
                            Math.Round(rain, 2), Math.Round(water, 2), Math.Round(wind, 2),
                            Math.Round(prob, 4), eval.Status);

                        if (eval.AlertSeverity.HasValue)
                        {
                            await db.DisasterAlerts.AddAsync(new DisasterAlert
                            {
                                StationId = st.Id,
                                Severity = eval.AlertSeverity.Value,
                                AlertType = eval.AlertType ?? "ThresholdWarning",
                                Title = $"[{eval.AlertSeverity}] Cảnh báo tại {st.Name}",
                                Message = eval.SummaryReason ?? "Mực nước và rủi ro ngập tăng cao.",
                                TriggeredMetric = eval.TriggeredMetric ?? "WaterLevelMeters",
                                TriggeredValue = Math.Round(eval.TriggeredValue, 2),
                                ThresholdValue = Math.Round(eval.ThresholdValue, 2),
                                MlFloodProbability = Math.Round(prob, 4),
                                Status = AlertStatus.Active,
                                CreatedAt = ts
                            }, ct);
                        }
                    }
                }
            }

            await readingRepo.InsertBatchAsync(baselineReadings, ct);
            await db.SaveChangesAsync(ct);
        }

        // 3. Seed 1 initial Satellite Assessment record
        if (!await db.SatelliteDamageAssessments.AnyAsync(ct))
        {
            await db.SatelliteDamageAssessments.AddAsync(new SatelliteDamageAssessment
            {
                TileId = "tile_01_hue_urban_overflow",
                RegionName = "Sông Hương - TP. Huế (xBD-style)",
                DetectorName = "NDWI-Spectral-Baseline",
                IoUScore = 0.7842,
                DiceScore = 0.8791,
                Precision = 0.8510,
                Recall = 0.9091,
                PixelAccuracy = 0.9265,
                FloodedAreaPercent = 34.8,
                TotalBuildingsCount = 42,
                DamagedBuildingsCount = 16,
                PrimaryFalsePositiveCause = "Bóng đổ tòa nhà cao tầng & mặt đường nhựa ướt (Shadow/Asphalt Confusion)",
                PrimaryFalseNegativeCause = "Tán cây ven sông che phủ mặt nước ngập (Canopy Occlusion)",
                ErrorSummaryJson = "{\"fp_shadow_pct\":62.4,\"fp_boundary_pct\":37.6,\"fn_canopy_pct\":58.1,\"fn_turbid_water_pct\":41.9}",
                CreatedByUsername = "system"
            }, ct);
            await db.SaveChangesAsync(ct);
        }
    }
}
