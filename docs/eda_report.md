# Báo cáo Khám phá Dữ liệu (EDA — Bước 2)

> Thực hiện tự động trên tập dữ liệu **gốc (RAW)** chưa tiền xử lý: `flood_raw.csv`.

## 1. Tổng quan & Kiểm toán Chất lượng Dữ liệu Gốc
- **Kích thước tập dữ liệu gốc:** `6090` dòng × `16` cột (`14` đặc trưng đầu vào + `1` nhãn Phân loại `flood_occurred` + `1` nhãn Hồi quy `flood_depth_m`).
- **Bản ghi trùng lặp (Duplicate Packets):** `90` dòng (`1.48%`) → cần loại bỏ ở Bước 3.
- **Mất cân bằng lớp (Class Imbalance):** Lớp `0 (An toàn)`: `5114` mẫu (`84.0%`) vs Lớp `1 (Ngập/Lũ)`: `976` mẫu (`16.0%`) → **Không dùng Accuracy đơn thuần**, ưu tiên **F1-Score, Recall và ROC-AUC**, kết hợp `class_weight`/`scale_pos_weight` và tối ưu ngưỡng xác suất.
- **Chênh lệch thang đo (Scale Disparity):** Tỷ lệ biên độ lớn nhất / nhỏ nhất giữa các biến lên tới **`540.1x`** → bắt buộc dùng `StandardScaler` / `RobustScaler` cho các thuật toán tuyến tính & khoảng cách (Logistic Regression, Ridge, KNN, SVM, K-Means).

![Phân bố lớp mục tiêu](eda_charts/class_imbalance.svg)

## 2. Từ điển Dữ liệu (Ý nghĩa từng cột)
| Cột | Ý nghĩa | Đơn vị | Miền hợp lệ | Vai trò |
| :--- | :--- | :--- | :--- | :--- |
| `rainfall_mm_h` | Lượng mưa tức thời | mm/h | 0 – 250 | Cảm biến đo mưa (IoT / ERA5) |
| `rainfall_3h_cum_mm` | Tổng lượng mưa tích lũy 3 giờ gần nhất | mm | 0 – 450 | Tổng hợp cửa sổ 3h |
| `water_level_ratio` | Tỷ lệ mực nước so với ngưỡng báo động Đỏ | tỷ lệ (0–2.0) | 0 – 2.0 | Trạm thủy văn / GloFAS |
| `soil_moisture_pct` | Độ ẩm bão hòa đất bề mặt | % | 0 – 100 | Cảm biến độ ẩm đất |
| `humidity_pct` | Độ ẩm không khí tương đối | % | 0 – 100 | Trạm khí tượng |
| `temperature_c` | Nhiệt độ không khí bề mặt | °C | 0 – 50 | Trạm khí tượng |
| `wind_speed_kmh` | Tốc độ gió cực đại bề mặt | km/h | 0 – 220 | Cảm biến gió (Anemometer) |
| `pressure_hpa` | Áp suất khí quyển mực nước biển | hPa | 880 – 1050 | Khí áp kế (Barometer) |
| `monsoon_intensity` | Cường độ gió mùa theo vùng | thang 1–10 | 1 – 10 | Đặc trưng lưu vực (Kaggle schema) |
| `topography_drainage` | Khả năng tiêu thoát nước địa hình | thang 1–10 | 1 – 10 | Đặc trưng lưu vực |
| `river_management` | Chất lượng điều tiết/quản lý đê sông | thang 1–10 | 1 – 10 | Đặc trưng lưu vực |
| `deforestation_score` | Mức độ suy giảm độ che phủ rừng | thang 1–10 | 1 – 10 | Đặc trưng lưu vực |
| `urbanization_score` | Mức độ bê tông hóa / đô thị hóa | thang 1–10 | 1 – 10 | Đặc trưng lưu vực |
| `siltation_score` | Mức độ bồi lắng lòng sông | thang 1–10 | 1 – 10 | Đặc trưng lưu vực |
| `flood_occurred` | Biến mục tiêu Phân loại (0: An toàn, 1: Ngập/Lũ) | nhị phân {0,1} | 0 hoặc 1 | Nhãn mục tiêu Classification |
| `flood_depth_m` | Biến mục tiêu Hồi quy (Độ sâu ngập ước tính) | mét (m) | 0.0 – 5.0 | Nhãn mục tiêu Regression |

## 3. Kiểm tra Dữ liệu Thiếu (Missing) & Giá trị Vô lý Vật lý (Sensor Glitches)
| Cột | Số dòng thiếu | Tỷ lệ thiếu (%) | Giá trị ngoài miền vật lý |
| :--- | ---: | ---: | ---: |
| `rainfall_mm_h` | 0 | 0.0% | 57 |
| `rainfall_3h_cum_mm` | 172 | 2.82% | 0 |
| `soil_moisture_pct` | 320 | 5.25% | 0 |
| `humidity_pct` | 208 | 3.42% | 26 |
| `temperature_c` | 149 | 2.45% | 0 |
| `wind_speed_kmh` | 242 | 3.97% | 26 |
| `pressure_hpa` | 274 | 4.5% | 26 |

![Tỷ lệ dữ liệu thiếu](eda_charts/missing_values.svg)

## 4. Phân tích Đơn biến (Univariate) & Ngoại lai (Outliers)
| Đặc trưng | Mean | Median | Std | Min | Max | IQR Outliers (%) | Skewness | NormalTest p |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `rainfall_mm_h` | 22.384 | 16.025 | 37.548 | -24.41 | 648.61 | 286 (4.7%) | 10.975 | 0.00e+00 |
| `rainfall_3h_cum_mm` | 56.725 | 45.345 | 42.731 | 0.86 | 380.0 | 288 (4.87%) | 1.822 | 0.00e+00 |
| `water_level_ratio` | 0.533 | 0.515 | 0.252 | 0.08 | 1.326 | 3 (0.05%) | 0.307 | 8.39e-50 |
| `soil_moisture_pct` | 55.435 | 53.3 | 17.458 | 12.0 | 99.5 | 179 (3.1%) | 0.557 | 6.49e-58 |
| `humidity_pct` | 69.652 | 68.49 | 11.687 | 34.32 | 143.55 | 142 (2.41%) | 0.787 | 6.97e-164 |
| `temperature_c` | 25.965 | 26.01 | 3.964 | 10.0 | 39.12 | 43 (0.72%) | -0.079 | 3.20e-02 |
| `wind_speed_kmh` | 25.358 | 21.815 | 24.193 | 7.71 | 415.92 | 196 (3.35%) | 11.331 | 0.00e+00 |
| `pressure_hpa` | 1008.692 | 1009.32 | 12.151 | 790.98 | 1155.12 | 148 (2.54%) | -7.209 | 0.00e+00 |
| `monsoon_intensity` | 5.547 | 6.0 | 2.886 | 1.0 | 10.0 | 0 (0.0%) | -0.031 | 0.00e+00 |
| `topography_drainage` | 5.498 | 5.5 | 2.869 | 1.0 | 10.0 | 0 (0.0%) | 0.005 | 0.00e+00 |
| `river_management` | 5.54 | 6.0 | 2.886 | 1.0 | 10.0 | 0 (0.0%) | -0.007 | 0.00e+00 |
| `deforestation_score` | 5.488 | 5.0 | 2.847 | 1.0 | 10.0 | 0 (0.0%) | 0.016 | 0.00e+00 |
| `urbanization_score` | 5.497 | 5.0 | 2.88 | 1.0 | 10.0 | 0 (0.0%) | -0.001 | 0.00e+00 |
| `siltation_score` | 5.487 | 5.0 | 2.871 | 1.0 | 10.0 | 0 (0.0%) | 0.015 | 0.00e+00 |
| `flood_depth_m` | 0.317 | 0.026 | 0.727 | 0.0 | 4.8 | 986 (16.19%) | 2.615 | 0.00e+00 |

![Phân bố độ sâu ngập](eda_charts/flood_depth_distribution.svg)

## 5. Phân tích Hai biến (Bivariate), Tương quan & Đa cộng tuyến (VIF)
| Đặc trưng | Pearson r (Flood) | Spearman ρ (Flood) | Pearson r (Depth m) | Mean (An toàn) | Mean (Ngập/Lũ) | VIF |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| `rainfall_3h_cum_mm` | +0.6376 | +0.5112 | +0.6201 | 44.804 | 118.986 | 3.597 |
| `soil_moisture_pct` | +0.5931 | +0.5178 | +0.5733 | 50.894 | 79.037 | 3.293 |
| `humidity_pct` | +0.4641 | +0.4295 | +0.4390 | 67.277 | 82.033 | 1.83 |
| `water_level_ratio` | +0.3721 | +0.3324 | +0.4467 | 0.492 | 0.748 | 1.192 |
| `rainfall_mm_h` | +0.2903 | +0.4874 | +0.2757 | 17.621 | 47.336 | 1.227 |
| `wind_speed_kmh` | +0.2038 | +0.4058 | +0.1953 | 23.203 | 36.64 | 1.105 |
| `temperature_c` | -0.1940 | -0.1813 | -0.1777 | 26.301 | 24.205 | 1.081 |
| `pressure_hpa` | -0.1756 | -0.4201 | -0.1763 | 1009.624 | 1003.806 | 1.069 |
| `topography_drainage` | -0.1318 | -0.1319 | -0.1401 | 5.663 | 4.632 | 1.001 |
| `river_management` | -0.0756 | -0.0755 | -0.0708 | 5.636 | 5.041 | 1.002 |
| `siltation_score` | +0.0633 | +0.0632 | +0.0624 | 5.408 | 5.903 | 1.002 |
| `monsoon_intensity` | +0.0583 | +0.0583 | +0.0669 | 5.474 | 5.932 | 1.002 |
| `deforestation_score` | +0.0414 | +0.0414 | +0.0462 | 5.437 | 5.758 | 1.003 |
| `urbanization_score` | +0.0318 | +0.0318 | +0.0361 | 5.457 | 5.707 | 1.004 |

![Tương quan với mục tiêu](eda_charts/feature_correlations.svg)

### Các cặp biến tương quan cao (`|r| >= 0.45`)
- `rainfall_3h_cum_mm` ↔ `soil_moisture_pct`: **r = +0.8043**
- `rainfall_3h_cum_mm` ↔ `humidity_pct`: **r = +0.6457**
- `soil_moisture_pct` ↔ `humidity_pct`: **r = +0.5999**

## 6. Kiểm tra Giả định Thuật toán (Định hướng cho Bước 3 & Bước 4)
| Nhóm Thuật toán | Giả định chính | Kết quả kiểm tra trên tập dữ liệu | Hệ quả & Định hướng xử lý |
| :--- | :--- | :--- | :--- |
| **Gaussian Naive Bayes** | Phân phối chuẩn & các đặc trưng độc lập có điều kiện | **Vi phạm mạnh**: `14/14` biến không chuẩn (`p < 0.05`, mưa lệch phải) và các cặp khí tượng tương quan chặt (`r > 0.6`) | Dùng làm **Experiment 1 (Baseline yếu)** để đối chiếu tiến bộ. |
| **Logistic / Ridge Regression** | Biên quyết định tuyến tính, ít ngoại lai, đồng nhất thang đo | **Vi phạm một phần**: Chênh lệch thang đo `540.1x`, tồn tại cảm biến lỗi ngoại lai và tương tác phi tuyến (ngưỡng tràn mực nước) | Cần **Winsorizer + StandardScaler + Class Weight** ở Experiment 2; dự báo sẽ tốt hơn Baseline nhưng vẫn thua mô hình phi tuyến. |
| **KNN / SVM (RBF Kernel)** | Không gian khoảng cách/kernel nhạy cảm với scale & nhiễu ngoại lai | Dữ liệu có ngoại lai & khác đơn vị | Áp dụng **RobustScaler + Feature Engineering** (Experiment 3) để học ranh giới phi tuyến mượt. |
| **Decision Tree / Random Forest / XGBoost** | Không yêu cầu phân phối chuẩn hay chuẩn hóa scale; xử lý tốt tương tác phi tuyến & ngưỡng gãy | **Phù hợp cao nhất** với bài toán thủy văn có ngưỡng tràn & tổ hợp mưa–địa hình | Kiểm soát overfitting bằng `max_depth`/`min_samples_leaf`, xử lý mất cân bằng lớp, bổ sung **K-Means Risk Cluster** và **tối ưu ngưỡng xác suất** (Experiment 4, 5, 6). |
