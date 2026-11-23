namespace WeatherAL.Domain.Enums;

public enum UserRole
{
    Viewer = 0,
    Operator = 1,
    Admin = 2
}

public enum StationStatus
{
    Safe = 0,
    Warning = 1,
    Critical = 2,
    Offline = 3
}

public enum AlertSeverity
{
    Info = 0,
    Warning = 1,
    Critical = 2,
    Emergency = 3
}

public enum AlertStatus
{
    Active = 0,
    Acknowledged = 1,
    Resolved = 2
}

public enum SimulationScenario
{
    Normal = 0,
    HeavyRain = 1,
    FlashFlood = 2,
    Heatwave = 3,
    CsvReplay = 4
}
