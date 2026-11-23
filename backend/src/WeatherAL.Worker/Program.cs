using WeatherAL.Worker;

var builder = Host.CreateApplicationBuilder(args);

var apiBaseUrl = builder.Configuration["ApiSettings:BaseUrl"]
    ?? Environment.GetEnvironmentVariable("API_BASE_URL")
    ?? "http://localhost:5000";

builder.Services.AddHttpClient("WeatherApi", client =>
{
    client.BaseAddress = new Uri(apiBaseUrl);
    client.Timeout = TimeSpan.FromSeconds(10);
});

builder.Services.AddHostedService<SensorSimulatorWorker>();

var host = builder.Build();
host.Run();
