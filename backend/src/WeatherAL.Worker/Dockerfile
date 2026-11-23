FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src

COPY backend/src/WeatherAL.Worker/WeatherAL.Worker.csproj backend/src/WeatherAL.Worker/
RUN dotnet restore backend/src/WeatherAL.Worker/WeatherAL.Worker.csproj

COPY backend/src/WeatherAL.Worker/ backend/src/WeatherAL.Worker/
RUN dotnet publish backend/src/WeatherAL.Worker/WeatherAL.Worker.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/runtime:8.0 AS final
WORKDIR /app
COPY --from=build /app/publish .
ENTRYPOINT ["dotnet", "WeatherAL.Worker.dll"]
