# Tài liệu Kiến trúc Hệ thống (WeatherAL Architecture)

## 1. Luồng xử lý CQRS & Hybrid ORM (EF Core + Dapper)

```mermaid
flowchart LR
    W["WeatherAL.Worker<br/>(IoT Sensor Simulator / NOAA Replay)"] -->|POST /api/telemetry/ingest| API["ASP.NET Core 8 Web API"]
    API -->|MediatR Command| H["IngestSensorReadingHandler"]
    H -->|1. Query mưa 3h| DAP["Dapper Repository<br/>(T-SQL tốc độ cao)"]
    H -->|2. Dự báo rủi ro| ML["Python FastAPI<br/>(XGBoost / Random Forest)"]
    H -->|3. Insert Telemetry| DAP
    H -->|4. Update Station & Create Alert| EF["EF Core 8<br/>(Quan hệ & RBAC)"]
    DAP --> SQL[("SQL Server 2022")]
    EF --> SQL
    H -->|5. Realtime Push| SR["SignalR Hub"]
    SR --> FE["React + TypeScript + Leaflet SPA"]
```

### Tại sao dùng Hybrid ORM (Dapper + EF Core)?
- **Dapper** xử lý bảng `SensorReadings`: Dữ liệu cảm biến đổ về liên tục theo chu kỳ vài giây, không cần Change Tracking hay Navigation Properties. Dapper thực thi SQL tham số hóa trực tiếp với độ trễ cực thấp và hỗ trợ batch insert (`InsertBatchAsync`).
- **EF Core 8** xử lý `Users`, `Roles`, `MonitoringStations`, `AlertRules`, `DisasterAlerts`, `SatelliteDamageAssessments`: Các bảng này ít ghi liên tục nhưng có nhiều quan hệ khóa ngoại, kiểm tra ràng buộc toàn vẹn và truy vấn lọc phức tạp.

## 2. Clean Architecture Dependency Rule
- `WeatherAL.Domain`: Không phụ thuộc bất kỳ thư viện ngoài nào. Chứa domain logic cốt lõi như `MonitoringStation.EvaluateTelemetry(...)` và state machine của `DisasterAlert`.
- `WeatherAL.Application`: Chỉ phụ thuộc `Domain`, `MediatR`, `FluentValidation`. Định nghĩa interfaces (`ISensorReadingRepository`, `IStationRepository`, `IMlPredictionClient`).
- `WeatherAL.Infrastructure`: Cài đặt chi tiết EF Core, Dapper, BCrypt, JWT, HttpClient tới ML service.
- `WeatherAL.API`: Điểm vào HTTP/SignalR, giữ Controller mỏng (chỉ gọi `ISender.Send(...)`).
