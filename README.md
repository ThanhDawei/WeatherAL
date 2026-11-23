# WeatherAL — Hệ thống Dự báo Thiên tai & Cảnh báo Sớm Đa tầng

**WeatherAL** là đồ án xây dựng nền tảng giám sát khí tượng thủy văn, dự báo rủi ro thiên tai sớm bằng Machine Learning, và đánh giá thiệt hại từ ảnh vệ tinh (Computer Vision IoU Error Analysis).

## 1. Điểm nhấn Kiến trúc & Công nghệ

### Backend & Database (ASP.NET Core 8 + Clean Architecture + CQRS)
- **Clean Architecture** phân tách 4 tầng rõ ràng:
  - `WeatherAL.Domain`: Thực thể (`MonitoringStation`, `SensorReading`, `DisasterAlert`, `AlertRule`, `User`, `Role`, `SatelliteDamageAssessment`), Enum và luật nghiệp vụ đánh giá ngưỡng.
  - `WeatherAL.Application`: Triển khai **CQRS** với **MediatR** (tách bạch `Commands` ghi/cảnh báo và `Queries` đọc biểu đồ), **FluentValidation** và `PerformanceLoggingBehavior`.
  - `WeatherAL.Infrastructure`: Chiến lược **Hybrid ORM** trên **SQL Server 2022**:
    - **Dapper (`DapperSensorReadingRepository`)**: Chèn liên tục và truy vấn chuỗi thời gian hàng nghìn gói tin cảm biến tốc độ cao.
    - **Entity Framework Core 8 (`WeatherDbContext`)**: Quản lý các bảng quan hệ phức tạp (`Users`, `Roles`, `MonitoringStations`, `AlertRules`, `DisasterAlerts`, `SatelliteDamageAssessments`).
    - Hỗ trợ cấu hình provider `SqlServer` (mặc định trong Docker/Production) và `Sqlite` (chạy nhanh cục bộ khi phát triển/test).
  - `WeatherAL.API`: RESTful API + **Swagger/OpenAPI** + **JWT Bearer RBAC** (`Admin`, `Operator`, `Viewer`) + **SignalR Hub** (`/hubs/telemetry`) đẩy cảnh báo thời gian thực.

### Frontend SPA (React + TypeScript + Tailwind CSS + Leaflet.js)
- **Bản đồ địa lý trực quan (`Leaflet.js`)**: Hiển thị mạng lưới 8 trạm quan trắc trên lãnh thổ Việt Nam với marker màu sắc theo trạng thái (**Xanh**: An toàn, **Vàng**: Cảnh báo, **Đỏ** nhấp nháy: Vượt ngưỡng nguy hiểm).
- **Biểu đồ thời gian thực (`Recharts`)**: Theo dõi mực nước (so sánh với đường ngưỡng cảnh báo/nguy hiểm), lượng mưa và xác suất lũ từ ML.
- **Bảng điều khiển kịch bản Worker**: Cho phép chuyển đổi trực tiếp kịch bản thiên tai (`Normal`, `HeavyRain`, `FlashFlood`, `Heatwave`, `CsvReplay`) ngay trên giao diện khi bảo vệ đồ án.

### Machine Learning, IoT Simulator & Computer Vision
- **IoT Worker Service (`WeatherAL.Worker`)**: `.NET 8 BackgroundService` giả lập mạng lưới cảm biến gửi dữ liệu mỗi 3 giây theo kịch bản hoặc phát lại dữ liệu lịch sử NOAA/Meteostat CSV.
- **Quy trình Học máy 5 bước chuẩn (`ml-service`)**:
  - `data/raw/` & `data/processed/` + script [`fetch_openmeteo_vietnam.py`](ml-service/data/fetch_openmeteo_vietnam.py) kéo dữ liệu thật 2022–2025 tại 8 lưu vực Việt Nam (Open-Meteo ERA5 + GloFAS).
  - `eda/run_eda.py`: Tự động tạo báo cáo khám phá dữ liệu gốc ([`docs/eda_report.md`](docs/eda_report.md)) và 4 biểu đồ SVG.
  - `preprocessing/pipeline.py`: Pipeline tiền xử lý dùng chung cho cả Train & FastAPI (`Sanitizer → MedianImputer → Winsorizer → 6 Hydrological FE → K-Means Risk Cluster → Optional Scaler`).
  - `experiments/Experiment_1..6/`: 6 thử nghiệm tái lập độc lập cho cả **Phân loại** (`GaussianNB → LogisticRegression → KNN/SVM → DT/RF+KMeans → Tuned XGBoost`) và **Hồi quy độ sâu ngập** (`Ridge → RF → XGBRegressor`).
  - `api/main.py`: FastAPI production hỗ trợ `/predict/flood`, `/predict/weather`, `/predict/severity`, và endpoint phối hợp đa mô hình + 4x Stress-Test **`/predict/disaster-assessment`**.
- **Computer Vision (`IoU Error Analysis Lab`)**: Đánh giá độ chính xác vùng ngập trên các tile vệ tinh phong cách **xBD / xView2** qua **IoU (Intersection over Union)**, Dice, Precision, Recall; trực quan hóa bản đồ sai số **TP (Xanh) / FP (Đỏ) / FN (Vàng)** và phân loại nguyên nhân lỗi.

---

## 2. Cấu trúc Thư mục

```text
WeatherAL/
├── WeatherAL.sln
├── docker-compose.yml               # Triển khai toàn hệ thống trên WSL2 / Docker
├── database/init.sql                # Script tham chiếu schema & index SQL Server
├── backend/
│   ├── src/
│   │   ├── WeatherAL.Domain/
│   │   ├── WeatherAL.Application/
│   │   ├── WeatherAL.Infrastructure/
│   │   ├── WeatherAL.API/
│   │   └── WeatherAL.Worker/
│   └── tests/
│       ├── WeatherAL.UnitTests/
│       └── WeatherAL.IntegrationTests/
├── ml-service/
│   ├── api/                         # FastAPI (.py) & artifacts/ (best models + pipeline)
│   ├── data/                        # raw/, processed/, fetch_openmeteo_vietnam.py & CV tiles
│   ├── eda/                         # run_eda.py -> docs/eda_report.md + SVG charts
│   ├── preprocessing/               # pipeline.py (Train/API parity) & run_preprocessing.py
│   ├── experiments/                 # Experiment_1..6 độc lập + run_all_experiments.py
│   ├── app/                         # Proxy tương thích ngược + CV IoU Error Analysis
│   └── tests/
├── frontend/                        # React + TypeScript + Tailwind + Leaflet SPA
└── docs/                            # Báo cáo EDA, bảng 6 Experiments & dàn ý 5 bước chuẩn
```

---

## 3. Hướng dẫn Chạy Toàn hệ thống với Docker Compose (WSL2)

1. Mở terminal **WSL2 (Ubuntu)** tại thư mục dự án:
   ```bash
   cp .env.example .env
   docker compose up --build -d
   ```
2. Kiểm tra trạng thái các container:
   ```bash
   docker compose ps
   ```
3. Truy cập các dịch vụ:
   - **Frontend Dashboard**: http://localhost:3000
   - **ASP.NET Core Swagger API**: http://localhost:5000/swagger
   - **ML & CV FastAPI Docs**: http://localhost:8000/docs

### Tài khoản Demo (JWT RBAC)
- `admin` / `Admin@123` (Toàn quyền quản trị trạm, luật cảnh báo)
- `operator` / `Operator@123` (Điều khiển kịch bản Worker, xác nhận/xử lý cảnh báo, lưu đánh giá CV)
- `viewer` / `Viewer@123` (Chỉ xem bản đồ & báo cáo)

---

## 4. Hướng dẫn Chạy & Kiểm thử Cục bộ (Không cần Docker)

### Cách 1: Khởi chạy nhanh 1 lệnh trên Windows PowerShell
Toàn bộ thư viện (`node_modules`, `.venv`, mô hình đã train) đã được cài đặt sẵn. Bạn chỉ cần chạy:
```powershell
powershell -ExecutionPolicy Bypass -File .\start-local.ps1
```
Script sẽ tự động mở 4 cửa sổ terminal cho `ml-service` (`:8000`), `WeatherAL.API` (`:5000`), `WeatherAL.Worker` và `Frontend` (`:5173`). Sau đó truy cập:
- **Frontend Dashboard**: http://localhost:5173
- **Swagger API**: http://localhost:5000/swagger
- **ML & CV FastAPI Docs**: http://localhost:8000/docs

### Cách 2: Chạy thủ công từng dịch vụ (4 terminal)

#### Terminal 1 — ML & CV Service (Python FastAPI)
```powershell
cd ml-service
.\.venv\Scripts\python.exe -m uvicorn api.main:app --host 127.0.0.1 --port 8000
```

#### Terminal 2 — Backend API (.NET 8)
```powershell
dotnet run --project backend/src/WeatherAL.API
```
*(Mặc định [`launchSettings.json`](backend/src/WeatherAL.API/Properties/launchSettings.json) dùng profile `Development` với SQLite để chạy ngay không cần cài SQL Server. Nếu máy đã cài SQL Server Express/LocalDB và muốn dùng SQL Server trực tiếp, đổi `"DatabaseProvider": "SqlServer"` và chuỗi kết nối trong `appsettings.Development.json`).*

#### Terminal 3 — Worker Simulator (.NET 8)
```powershell
dotnet run --project backend/src/WeatherAL.Worker
```

#### Terminal 4 — Frontend (React + Vite)
```powershell
cd frontend
npm.cmd run dev
```

---

## 5. Kịch bản Demo khi Bảo vệ Đồ án (5 phút)
1. **Tổng quan Bản đồ & Clean Architecture**: Mở http://localhost:3000 — cho hội đồng xem 8 trạm quan trắc trên bản đồ Leaflet.js và các thông số live đang chảy từ `WeatherAL.Worker` qua `MediatR` -> `Dapper` -> `SignalR`.
2. **Kích hoạt Kịch bản Thiên tai**: Click **"Đăng nhập nhanh Operator"** -> chọn kịch bản **"Lũ quét / Bão lớn"** (hoặc bấm **"Bơm xung Lũ test"**) -> quan sát marker chuyển **Xanh -> Vàng -> Đỏ nhấp nháy**, biểu đồ mực nước vượt đường ngưỡng Đỏ, và cảnh báo mới xuất hiện tức thì.
3. **Xác nhận Cảnh báo (EF Core + RBAC)**: Chuyển tab **Cảnh báo & Ngưỡng** -> bấm *Tiếp nhận* và *Xử lý xong*.
4. **Dự đoán ML (Tabular Data)**: Chuyển tab **Dự báo ML**, so sánh **XGBoost vs Random Forest** (ROC-AUC, F1, Feature Importance) và kéo thanh trượt "What-If" để xem xác suất ngập thay đổi.
5. **Computer Vision & IoU Error Analysis**: Chuyển tab **Ảnh Vệ tinh & IoU Lab**, duyệt qua các tile (bóng mây FP, tán cây che khuất FN, nước lũ đục FN), chỉnh thanh ngưỡng `τ` trực tiếp và bấm **Lưu Assessment vào DB** để chứng minh kết quả lưu xuống SQL Server.
