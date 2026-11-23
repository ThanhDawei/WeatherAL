# Hướng dẫn Tích hợp Bộ Dữ liệu Thực tế (Datasets Guide)

Hệ thống WeatherAL được thiết kế tương thích trực tiếp với các bộ dữ liệu chuẩn được khuyến nghị trong đề cương đồ án:

## 1. Dữ liệu Dạng bảng (Tabular Data — XGBoost / Random Forest)
- **Flood Prediction Dataset (Kaggle)**:
  - Chứa các yếu tố môi trường/thủy văn (`MonsoonIntensity`, `TopographyDrainage`, `RiverManagement`, `Deforestation`, `Urbanization`, `Siltation`, `FloodProbability`).
  - Mặc định `ml-service/data/generate_datasets.py` tạo `flood_prediction_sample.csv` (5.000 dòng) kết hợp giữa đặc trưng cảm biến thời gian thực và hệ số địa hình Kaggle.
  - Nếu bạn tải file CSV gốc từ Kaggle về, có thể train lại ngay bằng lệnh:
    ```bash
    python ml-service/training/train_flood_model.py --kaggle-csv path/to/flood.csv
    ```
- **Weather Prediction Dataset (GitHub) / Weather Forecast Dataset (Kaggle)**:
  - Sử dụng để huấn luyện bộ phân loại hình thái thời tiết (`Clear`, `Cloudy`, `Rain`, `Storm`) trong `weather_rf.joblib` dựa trên nhiệt độ, độ ẩm, tốc độ gió, áp suất và lượng mưa.

## 2. Dữ liệu Khí tượng thô cho Giả lập IoT (Worker Service)
- **NOAA Climate Data Online (CDO) & Meteostat**:
  - Định dạng chuẩn được cấu hình trong `ml-service/data/weather_stations_noaa.csv` (`STATION, DATE, TEMP_C, HUMIDITY_PCT, PRECIP_MM_H, WIND_KMH, SLP_HPA, SOIL_MOISTURE_PCT`).
  - Bạn có thể thay thế file này bằng dữ liệu lịch sử tải từ NOAA CDO hoặc thư viện Python `meteostat` theo tọa độ Việt Nam, sau đó chọn kịch bản **"Phát lại NOAA CSV"** trên Dashboard.

## 3. Dữ liệu Ảnh Vệ tinh cho Computer Vision (xBD / xView2)
- **xBD Dataset (xView2)**:
  - Cung cấp cặp ảnh trước/sau thiên tai kèm polygon thiệt hại tòa nhà (`no-damage`, `minor-damage`, `major-damage`, `destroyed`).
  - Thư mục `ml-service/data/cv_samples/` mô phỏng 6 tình huống xBD kinh điển tại các vùng lũ Việt Nam để thực hành **Error Analysis** với chỉ số **IoU**:
    1. `tile_01_hue_urban_overflow`: Lũ đô thị baseline.
    2. `tile_02_hanoi_red_river_turbid`: Lỗi False Negative do nước lũ phù sa đục.
    3. `tile_03_mekong_canopy_delta`: Lỗi False Negative do tán cây che phủ.
    4. `tile_04_danang_cloud_coastal`: Lỗi False Positive do bóng mây.
    5. `tile_05_quangbinh_flash_flood`: Lỗi lệch biên vùng lũ hẹp (Boundary Drift).
    6. `tile_06_cantho_high_density`: Lỗi False Positive do bóng nhà cao tầng & nhựa đường tối.
  - Trên tab **Ảnh Vệ tinh & IoU Lab**, bạn cũng có thể upload trực tiếp cặp mask PNG thật trích từ xBD để tính IoU và xem Error Overlay.
