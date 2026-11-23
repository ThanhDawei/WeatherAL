# Bảng Tổng hợp & So sánh 6 Thử nghiệm Học máy (Bước 4 & Bước 5)

> Tập dữ liệu: `6000` mẫu duy nhất (loại bỏ `90` bản ghi trùng) • Chia Stratified 80/20 **trước khi fit tiền xử lý**: Train `4800` / Test `1200` • Tỷ lệ lũ: `15.96%`.

## 1. So sánh Bài toán Phân loại — Dự báo Ngập lụt (`flood_occurred`)
| Thử nghiệm | Thuật toán | Tiền xử lý & Đặc trưng | Threshold | Accuracy | Precision | Recall | **F1-Score** | **ROC-AUC** | PR-AUC |
| :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Experiment_1** | `GaussianNB` | Median Imputer only (NO glitch cleaning, NO outlier winsor... | 0.50 | 91.83% | 0.7374 | 0.7604 | **0.7487** | **0.9530** | 0.7940 |
| **Experiment_2** | `LogisticRegression` | Common (Sanitizer + MedianImputer + QuantileWinsorizer) + ... | 0.50 | 94.42% | 0.8571 | 0.7812 | **0.8174** | **0.9802** | 0.9170 |
| **Experiment_3** | `SVC(kernel='rbf')` | Common (Sanitizer + Imputer + Winsorizer + 6 Hydrological ... | 0.50 | 95.08% | 0.8757 | 0.8073 | **0.8401** | **0.9808** | 0.9246 |
| **Experiment_4** | `RandomForestClassifier` | Common (Sanitizer + Imputer + Winsorizer + 6 Hydrological ... | 0.50 | 94.50% | 0.8316 | 0.8229 | **0.8272** | **0.9821** | 0.9244 |
| **Experiment_5** | `XGBClassifier` | Common (Sanitizer + Imputer + Winsorizer + 6 Hydrological ... | 0.38 | 95.58% | 0.8564 | 0.8698 | **0.8630** | **0.9855** | 0.9370 |

**Tiến bộ tổng thể từ Experiment 1 (Baseline) → Experiment 5 (Tuned XGBoost):** F1-Score tăng **`+11.43%`** (`0.7487` → `0.8630`), ROC-AUC tăng **`+3.25%`** (`0.9530` → `0.9855`).

## 2. So sánh Bài toán Hồi quy — Dự đoán Độ sâu Ngập (`flood_depth_m` — Experiment 6)
| Mô hình Hồi quy | Tiền xử lý | MAE (m) | RMSE (m) | **R² Score** |
| :--- | :--- | ---: | ---: | ---: |
| `Ridge` (Baseline tuyến tính) | Common + StandardScaler (14 raw features) | 0.2943 | 0.4597 | 0.5888 |
| `RandomForestRegressor` | Common + 6 Hydrological FE + K-Means (22 features) | 0.1226 | 0.2813 | 0.8460 |
| **`XGBRegressor` (Winner)** | Common + 6 Hydrological FE + K-Means (22 features) | **0.1135** | **0.2543** | **0.8742** |

## 3. Chi tiết Tái lập & Bình luận từng Thử nghiệm (Reproducibility Log)
### Experiment_1: Baseline Gaussian Naive Bayes (Raw Minimal)
- **Bài toán:** Classification | **Thuật toán:** `GaussianNB`
- **File code tái lập:** `ml-service/experiments/Experiment_1_Baseline_GaussianNB/run_experiment.py`
- **File model đóng gói:** `ml-service/experiments/Experiment_1_Baseline_GaussianNB/model_baseline_gnb.joblib`
- **Lệnh chạy lại khi vấn đáp:** `python experiments/Experiment_1_Baseline_GaussianNB/run_experiment.py`
- **Siêu tham số chốt:** `{"var_smoothing": 1e-09}`
- **Bình luận:** Đúng như dự đoán ở Bước 2 (EDA): do giữ nguyên ngoại lai cảm biến, không chuẩn hóa và vi phạm giả định phân phối chuẩn/độc lập của Naive Bayes, chỉ số F1 & Recall ở mức thấp (Baseline xuất phát). Cần áp dụng làm sạch ngoại lai, chuẩn hóa và xử lý mất cân bằng lớp ở Experiment 2.

### Experiment_2: Logistic Regression + Tiền xử lý chuẩn & StandardScaler
- **Bài toán:** Classification | **Thuật toán:** `LogisticRegression`
- **File code tái lập:** `ml-service/experiments/Experiment_2_LogisticRegression_Scaled/run_experiment.py`
- **File model đóng gói:** `ml-service/experiments/Experiment_2_LogisticRegression_Scaled/model_logistic_regression.joblib`
- **Lệnh chạy lại khi vấn đáp:** `python experiments/Experiment_2_LogisticRegression_Scaled/run_experiment.py`
- **Siêu tham số chốt:** `{"C": 0.5, "class_weight": null}`
- **Bình luận:** Tiền xử lý ngoại lai, chuẩn hóa StandardScaler và class_weight giúp F1 & ROC-AUC tăng vọt so với Baseline 1. Tuy nhiên Logistic Regression vẫn chỉ học siêu phẳng tuyến tính, chưa nắm bắt trọn vẹn các tương tác nhân/ngưỡng phi tuyến (mực nước tràn + bão + địa hình thoát nước). Chuyển sang mô hình phi tuyến & Feature Engineering ở Experiment 3.

### Experiment_3: KNN & SVM (RBF Kernel) + Hydrological Feature Engineering + RobustScaler
- **Bài toán:** Classification | **Thuật toán:** `SVC(kernel='rbf')`
- **File code tái lập:** `ml-service/experiments/Experiment_3_KNN_and_SVM_RBF/run_experiment.py`
- **File model đóng gói:** `ml-service/experiments/Experiment_3_KNN_and_SVM_RBF/model_svm_rbf.joblib`
- **Lệnh chạy lại khi vấn đáp:** `python experiments/Experiment_3_KNN_and_SVM_RBF/run_experiment.py`
- **Siêu tham số chốt:** `{"C": 5.0, "kernel": "rbf", "gamma": "scale", "class_weight": null}`
- **Bình luận:** Thêm 6 đặc trưng thủy văn + RobustScaler giúp SVM-RBF đạt F1=0.8401 (vượt KNN F1=0.7715). Nhược điểm: SVM không cung cấp trực tiếp Feature Importance cho cán bộ khí tượng và thời gian huấn luyện chậm hơn khi dữ liệu tăng lớn. Tiếp tục thử nghiệm nhóm Cây quyết định & Random Forest + K-Means ở Experiment 4.

### Experiment_4: Decision Tree (Pruning) vs Random Forest + K-Means Risk Clustering
- **Bài toán:** Classification | **Thuật toán:** `RandomForestClassifier`
- **File code tái lập:** `ml-service/experiments/Experiment_4_DecisionTree_and_RandomForest/run_experiment.py`
- **File model đóng gói:** `ml-service/experiments/Experiment_4_DecisionTree_and_RandomForest/model_random_forest.joblib`
- **Lệnh chạy lại khi vấn đáp:** `python experiments/Experiment_4_DecisionTree_and_RandomForest/run_experiment.py`
- **Siêu tham số chốt:** `{"n_estimators": 200, "max_depth": 12, "min_samples_leaf": 3, "class_weight": "balanced_subsample"}`
- **Bình luận:** Cây đơn không cắt tỉa bị overfitting rõ rệt (Train F1=1.0 nhưng Test F1=0.7688). Cắt tỉa (Pruned DT) nâng Test F1 lên 0.787, và Random Forest kết hợp K-Means Risk Cluster nâng tiếp lên F1=0.8272 (AUC=0.9821) đồng thời cung cấp Feature Importance rõ ràng. Bước tiếp theo (Experiment 5): dùng Gradient Boosting (XGBoost) + tối ưu ngưỡng xác suất trên Out-of-Fold CV.

### Experiment_5: XGBoost Tuned + Full Feature Engineering + K-Means + OOF Threshold Tuning
- **Bài toán:** Classification | **Thuật toán:** `XGBClassifier`
- **File code tái lập:** `ml-service/experiments/Experiment_5_XGBoost_Tuned_Threshold/run_experiment.py`
- **File model đóng gói:** `ml-service/experiments/Experiment_5_XGBoost_Tuned_Threshold/model_xgboost_tuned.joblib`
- **Lệnh chạy lại khi vấn đáp:** `python experiments/Experiment_5_XGBoost_Tuned_Threshold/run_experiment.py`
- **Siêu tham số chốt:** `{"n_estimators": 160, "max_depth": 4, "learning_rate": 0.06, "subsample": 0.85, "colsample_bytree": 0.85, "scale_pos_weight": 1.0, "reg_lambda": 1.5, "optimized_threshold_oof": 0.38}`
- **Bình luận:** XGBoost kết hợp đầy đủ Feature Engineering thủy văn, K-Means Risk Cluster và tối ưu ngưỡng trên Out-of-Fold CV (tau=0.38) đạt kết quả tốt nhất trong toàn bộ các thử nghiệm phân loại: F1=0.863, Recall=0.8698, ROC-AUC=0.9855. Được chọn đóng gói làm mô hình chính (Production Flood Classifier) cho FastAPI.

### Experiment_6: Regression — Dự đoán Độ sâu Ngập (flood_depth_m): Ridge vs RF vs XGBoost
- **Bài toán:** Regression | **Thuật toán:** `XGBRegressor`
- **File code tái lập:** `ml-service/experiments/Experiment_6_Regression_FloodSeverity/run_experiment.py`
- **File model đóng gói:** `ml-service/experiments/Experiment_6_Regression_FloodSeverity/model_severity_regressor.joblib`
- **Lệnh chạy lại khi vấn đáp:** `python experiments/Experiment_6_Regression_FloodSeverity/run_experiment.py`
- **Siêu tham số chốt:** `{"n_estimators": 220, "max_depth": 5, "learning_rate": 0.05, "reg_lambda": 2.0}`
- **Bình luận:** Ở bài toán Hồi quy dự đoán độ sâu ngập (m), Ridge tuyến tính chỉ đạt R²=0.5888 (RMSE=0.4597m). RandomForestRegressor cải thiện lên R²=0.846 (RMSE=0.2813m) và XGBRegressor đạt R²=0.8742 (RMSE=0.2543m, MAE=0.1135m). Được đóng gói vào Endpoint /predict/severity và tích hợp vào chuỗi suy luận đa tầng /predict/disaster-assessment.
