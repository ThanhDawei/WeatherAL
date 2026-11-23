# Dàn ý Báo cáo & Hướng dẫn Bảo vệ Đồ án Cuối kỳ — WeatherAL

Tài liệu này bám sát **100% quy trình 5 bước, cấu trúc mã nguồn và tiêu chí chấm điểm của Giảng viên**, giúp nhóm hoàn thiện báo cáo Word/LaTeX theo mẫu của trường và tự tin trả lời vấn đáp.

---

## Phần A: Đối chiếu Yêu cầu Giảng viên vs Hiện trạng Dự án WeatherAL

| Yêu cầu của Giảng viên | Hiện trạng đã chuẩn hóa trong WeatherAL | Việc nhóm CẦN tự hoàn thiện trước khi nộp |
| :--- | :--- | :--- |
| **1. Bài toán Phân loại / Hồi quy; Phân cụm chỉ làm trung gian** | Có đủ **Phân loại** (`flood_occurred` + `weather_label`), **Hồi quy** (`flood_depth_m`), và **K-Means Clustering** làm bước phụ trợ sinh đặc trưng cụm rủi ro (`risk_cluster_id`, `cluster_flood_prior`). | Nắm chắc lý do vì sao không dùng phân cụm làm đầu ra cuối cùng. |
| **2. Không rập khuôn "1 lần gọi là xong"** | Có Endpoint phối hợp đa tầng **`POST /predict/disaster-assessment`**: chạy tuần tự **4 mô hình** (Weather Classifier + K-Means Cluster + XGBoost Classifier + XGBoost Regressor) + **vòng lặp gọi 4 lần Stress-Test** (`+0%`, `+20%`, `+40%`, `+60%`) rồi tổng hợp khuyến nghị. | Demo trực tiếp endpoint này trên Swagger (`:8000/docs`) và tab **Dự báo ML** trên React UI. |
| **3. Dữ liệu thực tế, mới, đúng bối cảnh hiện tại** | Đã cung cấp sẵn script **`ml-service/data/fetch_openmeteo_vietnam.py`** kéo dữ liệu thời tiết & lưu lượng sông **THẬT giai đoạn 2022–2025 tại 8 tỉnh Việt Nam** (nguồn ECMWF ERA5 + GloFAS, miễn phí, không cần API key). | **Rất quan trọng:** Chạy lệnh kéo dữ liệu thật trên máy có Internet (mục Bước 2 bên dưới) rồi chạy lại `eda → preprocessing → experiments` để số liệu báo cáo là **100% dữ liệu thực tế Việt Nam 2022–2025**! |
| **4. Bước 2 — EDA trên dữ liệu gốc (không train đại)** | Có sẵn `ml-service/eda/run_eda.py` tự sinh báo cáo `docs/eda_report.md` + 4 biểu đồ SVG (mất cân bằng lớp, dữ liệu thiếu, tương quan, phân bố độ sâu ngập) + kiểm tra VIF & giả định thuật toán. | Đọc hiểu và chèn bảng + biểu đồ từ `docs/eda_report.md` vào Chương 2 báo cáo. |
| **5. Bước 3 — Tiền xử lý & Đồng nhất Pipeline trên API** | Chia rõ **Common Preprocessing** (`Sanitizer → MedianImputer → QuantileWinsorizer → 6 Hydrological FE → KMeans`) và **Model-Specific** (`StandardScaler` / `RobustScaler`). Chia 80/20 **trước khi fit** (chống Data Leakage) và đóng gói **nguyên Pipeline** vào `.joblib` để FastAPI chạy y hệt lúc train. | Thử demo gửi JSON thiếu `soil_moisture_pct: null` hoặc cảm biến lỗi `rainfall_mm_h: 480` vào `/predict/flood` để chứng minh `preprocessing_audit` tự xử lý an toàn. |
| **6. Bước 4 — Nhiều thử nghiệm tái lập được** | Đã tách thành **6 thư mục độc lập** `ml-service/experiments/Experiment_1..6`, mỗi thư mục có code `run_experiment.py`, model `.joblib` và `metrics.json` riêng + bảng so sánh `docs/experiments_comparison.md`. | Mỗi thành viên phải hiểu sâu ít nhất 1–2 thử nghiệm mình phụ trách để khi thầy chỉ bất kỳ thử nghiệm nào cũng chạy lại & giải thích được siêu tham số. |
| **7. Cấu trúc thư mục & FastAPI file `.py`** | Chuẩn hóa đủ `api/`, `data/raw/`, `data/processed/`, `eda/`, `preprocessing/`, `experiments/Experiment_1..6/`, `docs/`, `requirements.txt`, `README.md`. API chạy trực tiếp qua `uvicorn api.main:app`. | Nén/push Git gọn gàng (loại bỏ `.venv/`, `node_modules/`, `bin/`, `obj/`). |
| **8. Quy cách Báo cáo & Chia % đóng góp (= 100%)** | Đã có sẵn dàn ý 5 chương và bảng mẫu chia % bên dưới. | **Bắt buộc tự làm:** Đổ nội dung vào **mẫu báo cáo chuẩn của trường** (trang bìa, logo, căn lề, đánh số trang) và tổ chức họp nhóm chốt bảng % trung thực có **tổng đúng 100%**. |

---

## Phần B: Dàn ý Chi tiết Báo cáo 5 Chương (Outline-First)

### Chương 1: Phát biểu Bài toán & Tính Cấp thiết (Look at the Big Picture)

#### 1.1. Bối cảnh thực tế & Tính cấp thiết tại Việt Nam
- Việt Nam nằm trong vùng nhiệt đới gió mùa, hứng chịu trung bình 10–13 cơn bão/áp thấp nhiệt đới mỗi năm; đặc biệt khu vực **Miền Trung (Quảng Bình, Huế, Đà Nẵng)**, **Miền núi phía Bắc (Lào Cai)** và **ĐBSCL (Cần Thơ)** thường xuyên chịu lũ quét, ngập đô thị và triều cường.
- **Vấn đề thực tế của phương pháp truyền thống:** Cảnh báo chỉ dựa vào một ngưỡng mực nước đơn lẻ thường phát tín hiệu **quá muộn** (chỉ báo khi nước đã tràn đê), bỏ qua tương tác đa biến giữa *mưa tích lũy nhiều giờ + độ ẩm đất bão hòa + khả năng tiêu thoát nước đô thị + áp suất tâm bão*.
- **Giá trị sử dụng thực tế của mô hình:**
  - *Cơ quan phòng chống thiên tai:* Nhận cảnh báo sớm xác suất ngập + ước lượng độ sâu ngập (mét) trước khi mực nước chạm báo động 3 để chủ động sơ tán dân và điều tiết hồ chứa.
  - *Người dân & Giao thông đô thị:* Theo dõi trực quan điểm ngập, nhiệt độ, luồng gió trên bản đồ để tránh đi vào ngầm tràn/tuyến đường ngập sâu.
  - *Đội cứu hộ hậu thiên tai:* Sử dụng module Computer Vision phân tích ảnh vệ tinh trước–sau bão để khoanh vùng thiệt hại công trình nhanh chóng.

#### 1.2. Phân tích Hệ thống Upstream & Downstream (Big Picture)
```text
[UPSTREAM — Nguồn dữ liệu đầu vào]
  ├── Mạng cảm biến IoT / Worker Simulator (nhiệt độ, mưa, mực nước, gió, áp suất, độ ẩm đất)
  ├── Dữ liệu thời tiết & lưu lượng sông thực tế (Open-Meteo ERA5 / GloFAS 2022–2025)
  └── Ảnh vệ tinh trước & sau thiên tai (xBD-style PNG upload)
                    │
                    ▼  (JSON thô / Multipart PNG)
[TRUNG TÂM — WeatherAL ML & CV FastAPI Service (api/main.py)]
  ├── Preprocessing Pipeline đồng nhất (Sanitizer → Imputer → Winsorizer → 6 FE → K-Means → Scaler)
  ├── Endpoint 1: POST /predict/flood               (Classification — Xác suất lũ 0–100%)
  ├── Endpoint 2: POST /predict/weather             (Multi-class — Clear/Cloudy/Rain/Storm)
  ├── Endpoint 3: POST /predict/severity            (Regression — Độ sâu ngập ước tính m)
  ├── Endpoint 4: POST /predict/disaster-assessment (Multi-Stage: 4 Models + 4x Stress-Test)
  └── Endpoint 5: POST /cv/evaluate-upload          (Multipart Image — IoU Error Analysis)
                    │
                    ▼  (JSON kết quả dự báo & khuyến nghị)
[DOWNSTREAM — Hệ thống tiêu thụ kết quả]
  ├── ASP.NET Core 8 Alert Engine (Clean Architecture + CQRS/MediatR + Dapper/EF Core)
  ├── SignalR Real-time Hub → React + Leaflet Dashboard (Bản đồ nhiệt độ, luồng gió, marker nhấp nháy)
  └── Đội vận hành/ứng phó (Operator xác nhận cảnh báo, điều phối sơ tán, lưu đánh giá vệ tinh)
```

- **Tiêu chí thế nào là mô hình "Tốt" theo góc nhìn Downstream:**
  - Trong dự báo thiên tai, **bỏ sót lũ (`False Negative`) nguy hiểm hơn nhiều so với báo động nhầm (`False Positive`)**.
  - Vì dữ liệu mất cân bằng lớp (~16%–25% có lũ), **không đánh giá chỉ bằng Accuracy**, mà tối ưu đồng bộ **Recall, F1-Score, ROC-AUC, PR-AUC** (cho Phân loại) và **RMSE / MAE / $R^2$** (cho Hồi quy độ sâu ngập).

#### 1.3. Đặc tả 5 Endpoint API chính
1. `POST /predict/flood` — **Input:** JSON 14 thông số khí tượng–thủy văn–lưu vực (cho phép thiếu/null cảm biến). **Output:** `flood_probability`, `will_flood`, `risk_level`, `threshold_used`, `risk_cluster`, `top_factors`, `preprocessing_audit`.
2. `POST /predict/weather` — **Input:** JSON 5 thông số khí tượng (`temp_c`, `humidity_pct`, `precipitation_mm`, `wind_speed_kmh`, `pressure_hpa`). **Output:** Nhãn thời tiết (`Clear`, `Cloudy`, `Rain`, `Storm`) + xác suất từng lớp.
3. `POST /predict/severity` — **Input:** JSON 14 thông số thô. **Output:** `estimated_flood_depth_m` (mét), `severity_score_0_100`, `inundation_level`.
4. `POST /predict/disaster-assessment` — **Input:** JSON 14 thông số thô. **Output:** Tổng hợp 6 giai đoạn gồm hình thái thời tiết + cụm K-Means + phân loại lũ + hồi quy độ sâu + đường cong leo thang Stress-Test 4 lần (`+0%`, `+20%`, `+40%`, `+60%`) + khuyến nghị hành động.
5. `POST /cv/evaluate-upload` — **Input:** `multipart/form-data` gồm `ground_truth`, `predicted_mask`, `post_image` (PNG). **Output:** IoU, Dice, Precision, Recall, phân loại nguyên nhân FP/FN, ảnh Error Overlay (TP/FP/FN).

---

### Chương 2: Tìm kiếm & Khám phá Dữ liệu (EDA)

- **Nguồn gốc dữ liệu:**
  - Bộ dữ liệu mặc định (`ml-service/data/raw/flood_raw.csv`, `6.090` dòng thô) thiết kế theo schema chuẩn **Kaggle Flood Prediction** kết hợp cảm biến khí tượng thủy văn 8 lưu vực Việt Nam (có sẵn nhiễu cảm biến, dữ liệu thiếu, trùng lặp và mất cân bằng lớp thực tế).
  - **Nâng cấp khuyến nghị cho bản nộp chính thức (Dữ liệu thực tế Việt Nam 2022–2025):** Chạy lệnh sau trên máy có mạng để kéo dữ liệu thật từ **Open-Meteo ECMWF ERA5 + GloFAS Flood Archive** cho đúng 8 tỉnh Việt Nam:
    ```powershell
    cd ml-service
    .\.venv\Scripts\python.exe data/fetch_openmeteo_vietnam.py --start 2022-01-01 --end 2025-12-31 --replace-flood-raw
    .\.venv\Scripts\python.exe eda/run_eda.py
    .\.venv\Scripts\python.exe preprocessing/run_preprocessing.py
    .\.venv\Scripts\python.exe experiments/run_all_experiments.py
    ```
- **Kết quả EDA chi tiết:** Lấy trực tiếp toàn bộ bảng từ điển cột, missing audit, outliers IQR/Z-score, tương quan Pearson/Spearman, VIF, kiểm tra giả định thuật toán và 4 biểu đồ SVG trong **[`docs/eda_report.md`](eda_report.md)**.
- **4 phát hiện EDA quyết định kiến trúc Bước 3 & Bước 4:**
  1. Có `90` dòng trùng lặp (`1.48%`), tỷ lệ thiếu `2.45%–5.25%` ở 6 kênh cảm biến và nhiều điểm cảm biến lỗi ngoài miền vật lý (mưa âm `-24.41 mm/h`, mưa vọt `648.61 mm/h`, độ ẩm `143.55%`, áp suất `790.98 hPa`).
  2. Lớp mục tiêu mất cân bằng (`84.0%` An toàn vs `16.0%` Ngập/Lũ).
  3. Độ lệch thang đo giữa các biến lên tới **`540.1x`** và `14/14` biến đều không theo phân phối chuẩn (`p < 0.05`).
  4. Tồn tại tương quan chặt giữa các biến mưa/ẩm (`rainfall_3h_cum_mm ↔ soil_moisture_pct: r = +0.8043`, `VIF = 3.597`) → **Gaussian Naive Bayes sẽ yếu**, các mô hình tuyến tính/khoảng cách **bắt buộc phải chuẩn hóa**, còn **Random Forest / XGBoost** là ứng viên tối ưu nhất.

---

### Chương 3: Tiền xử lý Dữ liệu & Đảm bảo Đồng nhất Pipeline API

#### 3.1. Nguyên tắc chống rò rỉ dữ liệu (Zero Data Leakage)
- Loại bỏ `90` bản ghi trùng lặp trên tập gốc (`6.090 → 6.000` mẫu duy nhất).
- Chia **Stratified 80/20** (`4.800` Train / `1.200` Test) **TRƯỚC KHI** tính median, ngưỡng quantile Winsorizer, tâm cụm K-Means hay mean/std của Scaler (`preprocessing/run_preprocessing.py`).

#### 3.2. Phân tách Tiền xử lý Chung vs Tiền xử lý Riêng (`preprocessing/pipeline.py`)
- **Tiền xử lý chung (Common Preprocessing):**
  1. `RawInputAlignerAndSanitizer`: Đưa giá trị cảm biến vô lý vật lý về `NaN`.
  2. `SimpleImputer(strategy='median')`: Điền thiếu bằng trung vị học từ tập Train (bền với ngoại lai hơn mean).
  3. `QuantileWinsorizer(0.005, 0.995)`: Cắt ngọn ngoại lai thống kê theo phân vị tập Train.
  4. `HydrologicalFeatureEngineer`: Tạo 6 đặc trưng nghiệp vụ thủy văn (`rain_intensity_ratio`, `hydro_stress_index`, `water_overflow_margin`, `pressure_drop_hpa`, `drainage_deficit`, `env_vulnerability`).
  5. `KMeansRiskClusterTransformer (k=4)`: Phân cụm phụ trợ gán 4 chế độ rủi ro môi trường (`0 → 3`) kèm `cluster_flood_prior` → nâng từ `14` lên `22` đặc trưng.
- **Tiền xử lý riêng theo thuật toán (Model-Specific):**
  - *Logistic Regression / Ridge Regression:* Thêm `StandardScaler()`.
  - *KNN / SVM-RBF:* Thêm `RobustScaler()` (giảm nhạy cảm với ngoại lai còn sót).
  - *Decision Tree / Random Forest / XGBoost:* Không ép chuẩn hóa scale để giữ nguyên ý nghĩa ngưỡng vật lý khi chia nhánh cây.

#### 3.3. Đồng nhất Pipeline Train & API (Train/Serving Parity)
- Toàn bộ các bước trên được đóng gói thành một đối tượng `sklearn.pipeline.Pipeline` duy nhất trong file `.joblib` tại `ml-service/api/artifacts/`.
- Khi người dùng gọi `POST /predict/flood` với JSON thô (thậm chí thiếu giá trị hoặc gửi nhầm số cực đoan), FastAPI đẩy thẳng qua `pipeline.predict_proba(X_raw)` → tự động đi qua đúng `Sanitizer → Imputer → Winsorizer → FeatureEngineer → KMeans → Scaler → Model`, không bao giờ sai lệch thang đo như khi tách rời code tiền xử lý.

---

### Chương 4: Huấn luyện & Các Thử nghiệm (6 Thử nghiệm Tái lập)

Bảng tóm tắt kết quả thực nghiệm đo được từ **[`docs/experiments_comparison.md`](experiments_comparison.md)** (tất cả chạy công bằng trên cùng tập Test `1.200` mẫu chưa từng thấy):

| Thử nghiệm | Bài toán | Thuật toán | Kết quả nổi bật | File tái lập |
| :--- | :--- | :--- | :--- | :--- |
| **Experiment 1** | Classification (Baseline) | `GaussianNB` (Raw Minimal) | `F1 = 0.7487`, `Recall = 0.7604`, `AUC = 0.9530` | `experiments/Experiment_1_Baseline_GaussianNB/run_experiment.py` |
| **Experiment 2** | Classification | `LogisticRegression` + Cleaned + `StandardScaler` | `F1 = 0.8174` (**+6.87%**), `AUC = 0.9802` | `experiments/Experiment_2_LogisticRegression_Scaled/run_experiment.py` |
| **Experiment 3** | Classification | `KNN` (`F1=0.7715`) vs `SVC(rbf)` + 6 FE + `RobustScaler` | `F1 = 0.8401` (**+2.27%**), `AUC = 0.9808` | `experiments/Experiment_3_KNN_and_SVM_RBF/run_experiment.py` |
| **Experiment 4** | Classification | `DT` (unpruned `0.7688` → pruned `0.7870`) vs `RandomForest + KMeans` | `F1 = 0.8272`, `AUC = 0.9821` + Feature Importance | `experiments/Experiment_4_DecisionTree_and_RandomForest/run_experiment.py` |
| **Experiment 5** | Classification (**Winner**) | `XGBClassifier` + 22 FE + KMeans + OOF Threshold (`τ=0.38`) | **`F1 = 0.8630` (+11.43%)**, **`Recall = 0.8698`**, **`AUC = 0.9855`** | `experiments/Experiment_5_XGBoost_Tuned_Threshold/run_experiment.py` |
| **Experiment 6** | **Regression** (`flood_depth_m`) | `Ridge` (`R²=0.5888`) → `RF` (`0.8460`) → **`XGBRegressor`** | **`R² = 0.8742`**, **`MAE = 0.1135m`**, **`RMSE = 0.2543m`** | `experiments/Experiment_6_Regression_FloodSeverity/run_experiment.py` |

- **Lệnh tái lập bất kỳ thử nghiệm nào khi thầy yêu cầu lúc vấn đáp:**
  ```powershell
  cd ml-service
  .\.venv\Scripts\python.exe experiments/Experiment_5_XGBoost_Tuned_Threshold/run_experiment.py
  ```

---

### Chương 5: Kết luận, Đóng gói, Demo API & Đóng góp Thành viên

#### 5.1. Lựa chọn Mô hình & Đóng gói
- **Phân loại Lũ (Production):** Chọn **Experiment 5 (`XGBClassifier` + OOF Threshold `0.38`)** vì đạt F1 (`0.8630`), Recall (`0.8698` — ít bỏ sót lũ nhất) và ROC-AUC (`0.9855`) cao nhất.
- **Hồi quy Độ sâu Ngập (Production):** Chọn **Experiment 6 (`XGBRegressor`)** vì đạt sai số thấp nhất (`MAE = 0.11m`, `R² = 0.8742`), vượt xa mô hình tuyến tính `Ridge` (`R² = 0.5888`).
- **Tất cả đóng gói nhị phân `.joblib` kèm Pipeline** trong `ml-service/api/artifacts/`.

#### 5.2. Hướng dẫn chạy & Demo API nhanh (FastAPI `.py`)
```powershell
cd ml-service
.\.venv\Scripts\python.exe -m uvicorn api.main:app --host 127.0.0.1 --port 8000
```
Mở Swagger UI tại **`http://localhost:8000/docs`** và demo theo thứ tự 4 bước:
1. Gọi `GET /experiments` để cho thầy xem log đầy đủ 6 thử nghiệm.
2. Gọi `POST /predict/flood` với JSON cố tình thiếu `"soil_moisture_pct": null` và lỗi cảm biến `"rainfall_mm_h": 480` → chỉ vào `preprocessing_audit` chứng minh Pipeline API tự lọc ngoại lai và điền thiếu.
3. Gọi `POST /predict/disaster-assessment` → chứng minh hệ thống chạy **4 mô hình + vòng lặp 4 lần Stress-Test** trả về mức cảnh báo tổng hợp và khuyến nghị.
4. Mở Dashboard React (`http://localhost:5173`) → xem bản đồ nhiệt độ/luồng gió thời gian thực + tab **Dự báo ML** hiển thị bảng 6 thử nghiệm và Stress-Test trực quan.

#### 5.3. Bảng Phân chia % Đóng góp Thành viên (Mẫu — Nhóm tự họp chốt sao cho Tổng = 100%)
> **Lưu ý quy định của Giảng viên:** Tổng cột `% Đóng góp` **bắt buộc bằng đúng `100%`**. Nếu khó thống nhất, nhóm tự bỏ phiếu ẩn danh lấy trung bình (tối đa 3 vòng).

| STT | Họ và Tên | MSSV | Nhiệm vụ & Thử nghiệm phụ trách chính | % Đóng góp |
| :---: | :--- | :--- | :--- | :---: |
| 1 | [Thành viên A — Nhóm trưởng] | [MSSV] | Phát biểu bài toán, thu thập dữ liệu, EDA (`eda/run_eda.py`), Experiment 1 & 2, ghép báo cáo | **25%** |
| 2 | [Thành viên B] | [MSSV] | Xây dựng Preprocessing Pipeline (`preprocessing/pipeline.py`), Feature Engineering & K-Means, Experiment 3 & 4 | **25%** |
| 3 | [Thành viên C] | [MSSV] | Experiment 5 (XGBoost + OOF Threshold), Experiment 6 (Regression), đóng gói FastAPI (`api/main.py`) & `pytest` | **25%** |
| 4 | [Thành viên D] | [MSSV] | Tích hợp Backend ASP.NET Core / Worker, Frontend React + Leaflet + ML/CV Dashboard & kịch bản Demo | **25%** |
| | **TỔNG CỘNG** | | | **100%** |

---

## Phần C: Các Câu hỏi Vấn đáp Thầy hay hỏi & Cách Trả lời Ăn điểm

1. **"Vì sao nhóm không dùng ngay Accuracy làm thước đo chính?"**
   → *Trả lời:* Do tập dữ liệu mất cân bằng lớp (~16% lũ vs ~84% không lũ). Một mô hình đoán "không lũ" cho mọi mẫu vẫn đạt 84% Accuracy nhưng bỏ sót 100% thiên tai (`Recall = 0`). Vì vậy nhóm ưu tiên **F1-Score, Recall, ROC-AUC, PR-AUC** và tối ưu ngưỡng xác suất trên Out-of-Fold (`tau = 0.38`) để tăng độ nhạy phát hiện lũ.
2. **"Nếu khi train có dùng StandardScaler/Winsorizer thì lúc người dùng gọi API nhập số thô có bị sai không?"**
   → *Trả lời:* Không, vì toàn bộ các bước tiền xử lý (`RawInputAlignerAndSanitizer`, `SimpleImputer`, `QuantileWinsorizer`, `HydrologicalFeatureEngineer`, `KMeansRiskClusterTransformer`, `StandardScaler`/`RobustScaler`) đều được bọc chung trong `sklearn.pipeline.Pipeline` và lưu vào file `.joblib`. Khi API nhận JSON thô, dữ liệu đi qua chính pipeline đã fit trên tập train rồi mới vào model.
3. **"Tại sao lại chia Train/Test trước rồi mới fit Imputer, Winsorizer, K-Means và Scaler?"**
   → *Trả lời:* Để ngăn **Data Leakage** (rò rỉ thông tin từ tập Test vào các tham số thống kê như trung vị, phân vị ngoại lai hay tâm cụm K-Means), giúp điểm đánh giá trên tập Test phản ánh trung thực năng lực tổng quát hóa ngoài thực tế.
4. **"Trong Experiment 5, các tham số `max_depth`, `learning_rate`, `subsample`, `reg_lambda`, `tau=0.38` của XGBoost có ý nghĩa gì?"**
   → *Trả lời:*
   - `max_depth=4`: Giới hạn độ sâu mỗi cây quyết định con nhằm tránh học thuộc nhiễu (overfitting).
   - `learning_rate=0.06` & `n_estimators=160`: Tốc độ học nhỏ kết hợp nhiều cây tuần tự giúp sửa sai số dư mượt hơn.
   - `subsample=0.85` & `colsample_bytree=0.85`: Lấy ngẫu nhiên 85% dòng và 85% đặc trưng cho từng cây để tăng đa dạng, giảm phương sai.
   - `reg_lambda=1.5`: Chuẩn hóa L2 lên trọng số lá để phạt mô hình quá phức tạp.
   - `tau=0.38`: Ngưỡng cắt xác suất được chọn trên Out-of-Fold CV (không nhìn Test) nhằm giảm bỏ sót lũ (tăng Recall lên `86.98%`).
5. **"Phân cụm K-Means đóng vai trò gì trong hệ thống?"**
   → *Trả lời:* Đúng tinh thần phân cụm làm bước trung gian hỗ trợ: K-Means (`k=4`) gom các trạng thái khí tượng–địa hình thành 4 cụm rủi ro (`0 → 3`) và cung cấp xác suất nền của cụm (`cluster_flood_prior`) làm đặc trưng bổ sung cho Random Forest, XGBoost và hiển thị giải thích cho người vận hành trên API đa tầng.
