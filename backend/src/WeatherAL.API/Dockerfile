FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src

COPY WeatherAL.sln ./
COPY global.json ./
COPY backend/src/WeatherAL.Domain/WeatherAL.Domain.csproj backend/src/WeatherAL.Domain/
COPY backend/src/WeatherAL.Application/WeatherAL.Application.csproj backend/src/WeatherAL.Application/
COPY backend/src/WeatherAL.Infrastructure/WeatherAL.Infrastructure.csproj backend/src/WeatherAL.Infrastructure/
COPY backend/src/WeatherAL.API/WeatherAL.API.csproj backend/src/WeatherAL.API/
RUN dotnet restore backend/src/WeatherAL.API/WeatherAL.API.csproj

COPY backend/src/ backend/src/
RUN dotnet publish backend/src/WeatherAL.API/WeatherAL.API.csproj -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:8.0 AS final
WORKDIR /app
EXPOSE 8080
ENV ASPNETCORE_URLS=http://+:8080
ENV DOTNET_RUNNING_IN_CONTAINER=true

COPY --from=build /app/publish .
ENTRYPOINT ["dotnet", "WeatherAL.API.dll"]
