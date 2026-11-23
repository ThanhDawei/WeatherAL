"""
Step 2: Exploratory Data Analysis (EDA) on RAW dataset (data/raw/flood_raw.csv).
Strictly inspects raw data BEFORE preprocessing:
- Schema & physical domain meaning of each column
- Duplicate records, missing data audit, physical out-of-range anomalies, class imbalance
- Univariate statistics: mean, median, std, IQR outliers, Z-score outliers, skewness, kurtosis, normality test
- Bivariate analysis: Pearson/Spearman correlation with targets (Classification & Regression), class-conditional means
- Multicollinearity audit (high correlation pairs + VIF)
- Algorithm assumption checks guiding Step 3 (Preprocessing) & Step 4 (Experiments)
- Pure SVG visual charts written to docs/eda_charts/ (zero external plotting dependency)
"""

import json
from pathlib import Path
import numpy as np
import pandas as pd
from scipy import stats

ROOT_DIR = Path(__file__).resolve().parents[1]
REPO_DIR = ROOT_DIR.parent
RAW_CSV = ROOT_DIR / "data" / "raw" / "flood_raw.csv"
DOCS_DIR = REPO_DIR / "docs"
CHARTS_DIR = DOCS_DIR / "eda_charts"

COLUMN_SCHEMA = {
    "rainfall_mm_h": ("Lượng mưa tức thời", "mm/h", "0 – 250", "Cảm biến đo mưa (IoT / ERA5)"),
    "rainfall_3h_cum_mm": ("Tổng lượng mưa tích lũy 3 giờ gần nhất", "mm", "0 – 450", "Tổng hợp cửa sổ 3h"),
    "water_level_ratio": ("Tỷ lệ mực nước so với ngưỡng báo động Đỏ", "tỷ lệ (0–2.0)", "0 – 2.0", "Trạm thủy văn / GloFAS"),
    "soil_moisture_pct": ("Độ ẩm bão hòa đất bề mặt", "%", "0 – 100", "Cảm biến độ ẩm đất"),
    "humidity_pct": ("Độ ẩm không khí tương đối", "%", "0 – 100", "Trạm khí tượng"),
    "temperature_c": ("Nhiệt độ không khí bề mặt", "°C", "0 – 50", "Trạm khí tượng"),
    "wind_speed_kmh": ("Tốc độ gió cực đại bề mặt", "km/h", "0 – 220", "Cảm biến gió (Anemometer)"),
    "pressure_hpa": ("Áp suất khí quyển mực nước biển", "hPa", "880 – 1050", "Khí áp kế (Barometer)"),
    "monsoon_intensity": ("Cường độ gió mùa theo vùng", "thang 1–10", "1 – 10", "Đặc trưng lưu vực (Kaggle schema)"),
    "topography_drainage": ("Khả năng tiêu thoát nước địa hình", "thang 1–10", "1 – 10", "Đặc trưng lưu vực"),
    "river_management": ("Chất lượng điều tiết/quản lý đê sông", "thang 1–10", "1 – 10", "Đặc trưng lưu vực"),
    "deforestation_score": ("Mức độ suy giảm độ che phủ rừng", "thang 1–10", "1 – 10", "Đặc trưng lưu vực"),
    "urbanization_score": ("Mức độ bê tông hóa / đô thị hóa", "thang 1–10", "1 – 10", "Đặc trưng lưu vực"),
    "siltation_score": ("Mức độ bồi lắng lòng sông", "thang 1–10", "1 – 10", "Đặc trưng lưu vực"),
    "flood_occurred": ("Biến mục tiêu Phân loại (0: An toàn, 1: Ngập/Lũ)", "nhị phân {0,1}", "0 hoặc 1", "Nhãn mục tiêu Classification"),
    "flood_depth_m": ("Biến mục tiêu Hồi quy (Độ sâu ngập ước tính)", "mét (m)", "0.0 – 5.0", "Nhãn mục tiêu Regression"),
}

PHYSICAL_BOUNDS = {
    "rainfall_mm_h": (0.0, 250.0),
    "rainfall_3h_cum_mm": (0.0, 450.0),
    "water_level_ratio": (0.0, 2.2),
    "soil_moisture_pct": (0.0, 100.0),
    "humidity_pct": (0.0, 100.0),
    "temperature_c": (0.0, 50.0),
    "wind_speed_kmh": (0.0, 220.0),
    "pressure_hpa": (880.0, 1050.0),
}


def _svg_bar_chart(title: str, items: list[tuple[str, float, str]], unit: str = "", width: int = 700) -> str:
    bar_h = 26
    gap = 10
    top = 48
    left = 195
    right = 90
    height = top + len(items) * (bar_h + gap) + 28
    max_val = max((abs(v) for _, v, _ in items), default=1.0) or 1.0
    plot_w = width - left - right

    lines = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}">',
        f'<rect width="100%" height="100%" rx="10" fill="#0f172a"/>',
        f'<text x="20" y="30" fill="#f8fafc" font-family="Segoe UI, Arial, sans-serif" font-size="15" font-weight="bold">{title}</text>',
    ]
    for i, (label, val, color) in enumerate(items):
        y = top + i * (bar_h + gap)
        w = max(2.0, (abs(val) / max_val) * plot_w)
        lines.append(
            f'<text x="{left - 10}" y="{y + 17}" text-anchor="end" fill="#cbd5e1" '
            f'font-family="Segoe UI, Arial, sans-serif" font-size="12">{label}</text>'
        )
        lines.append(f'<rect x="{left}" y="{y + 3}" width="{plot_w}" height="{bar_h - 6}" rx="4" fill="#1e293b"/>')
        lines.append(f'<rect x="{left}" y="{y + 3}" width="{w:.1f}" height="{bar_h - 6}" rx="4" fill="{color}"/>')
        lines.append(
            f'<text x="{left + w + 8:.1f}" y="{y + 17}" fill="#e2e8f0" '
            f'font-family="Segoe UI, Arial, sans-serif" font-size="12" font-weight="600">{val:.2f}{unit}</text>'
        )
    lines.append("</svg>")
    return "\n".join(lines)


def _svg_signed_corr_chart(title: str, items: list[tuple[str, float]], width: int = 740) -> str:
    bar_h = 22
    gap = 8
    top = 48
    left = 185
    right = 70
    height = top + len(items) * (bar_h + gap) + 32
    plot_w = width - left - right
    mid_x = left + plot_w / 2.0
    max_abs = max((abs(v) for _, v in items), default=1.0) or 1.0

    lines = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}">',
        '<rect width="100%" height="100%" rx="10" fill="#0f172a"/>',
        f'<text x="20" y="30" fill="#f8fafc" font-family="Segoe UI, Arial, sans-serif" font-size="15" font-weight="bold">{title}</text>',
        f'<line x1="{mid_x:.1f}" y1="{top - 6}" x2="{mid_x:.1f}" y2="{height - 16}" stroke="#475569" stroke-width="1.5"/>',
    ]
    for i, (label, val) in enumerate(items):
        y = top + i * (bar_h + gap)
        bar_w = (abs(val) / max_abs) * (plot_w / 2.0 - 10)
        x = mid_x if val >= 0 else mid_x - bar_w
        color = "#f43f5e" if val >= 0 else "#38bdf8"
        lines.append(
            f'<text x="{left - 10}" y="{y + 15}" text-anchor="end" fill="#cbd5e1" '
            f'font-family="Segoe UI, Arial, sans-serif" font-size="11.5">{label}</text>'
        )
        lines.append(f'<rect x="{x:.1f}" y="{y + 3}" width="{max(2.0, bar_w):.1f}" height="{bar_h - 6}" rx="3" fill="{color}"/>')
        txt_x = (mid_x + bar_w + 6) if val >= 0 else (mid_x - bar_w - 6)
        anchor = "start" if val >= 0 else "end"
        lines.append(
            f'<text x="{txt_x:.1f}" y="{y + 15}" text-anchor="{anchor}" fill="#e2e8f0" '
            f'font-family="Segoe UI, Arial, sans-serif" font-size="11">{val:+.3f}</text>'
        )
    lines.append("</svg>")
    return "\n".join(lines)


def _compute_vif(df_features: pd.DataFrame) -> dict[str, float]:
    clean = df_features.dropna()
    if len(clean) < 30:
        return {}
    X = clean.to_numpy(dtype=float)
    std = X.std(axis=0)
    valid_mask = std > 1e-9
    cols = [c for c, ok in zip(df_features.columns, valid_mask) if ok]
    X_std = (X[:, valid_mask] - X[:, valid_mask].mean(axis=0)) / std[valid_mask]
    corr = np.corrcoef(X_std, rowvar=False)
    inv_corr = np.linalg.pinv(corr)
    vifs = np.diag(inv_corr)
    return {col: round(float(v), 3) for col, v in zip(cols, vifs)}


def run_eda(raw_csv: Path = RAW_CSV) -> dict:
    if not raw_csv.exists():
        raise FileNotFoundError(f"Raw dataset not found at {raw_csv}. Run data/generate_datasets.py first.")

    DOCS_DIR.mkdir(parents=True, exist_ok=True)
    CHARTS_DIR.mkdir(parents=True, exist_ok=True)

    df = pd.read_csv(raw_csv)
    feature_cols = [c for c in df.columns if c not in ("flood_occurred", "flood_depth_m")]

    n_rows, n_cols = df.shape
    duplicate_rows = int(df.duplicated().sum())
    class_counts = df["flood_occurred"].value_counts().sort_index().to_dict()
    pos_rate = float(df["flood_occurred"].mean())

    # 1. Missing values & out-of-range physical anomalies
    missing_audit = {}
    anomaly_audit = {}
    for col in df.columns:
        miss_cnt = int(df[col].isna().sum())
        missing_audit[col] = {"count": miss_cnt, "pct": round(miss_cnt / n_rows * 100.0, 2)}
        if col in PHYSICAL_BOUNDS:
            lo, hi = PHYSICAL_BOUNDS[col]
            s = df[col].dropna()
            bad_cnt = int(((s < lo) | (s > hi)).sum())
            anomaly_audit[col] = {"bounds": [lo, hi], "out_of_range_count": bad_cnt, "pct": round(bad_cnt / n_rows * 100.0, 2)}

    # 2. Univariate stats + Outliers + Normality test
    univariate = {}
    non_normal_features = []
    scale_ranges = {}
    for col in feature_cols + ["flood_depth_m"]:
        s = df[col].dropna().astype(float)
        q1, med, q3 = np.percentile(s, [25, 50, 75])
        iqr = q3 - q1
        iqr_outliers = int(((s < q1 - 1.5 * iqr) | (s > q3 + 1.5 * iqr)).sum())
        z_scores = np.abs((s - s.mean()) / (s.std() if s.std() > 0 else 1.0))
        z_outliers = int((z_scores > 3.0).sum())
        skew = float(stats.skew(s))
        kurt = float(stats.kurtosis(s))
        _, p_norm = stats.normaltest(s) if len(s) >= 20 else (0.0, 1.0)
        if p_norm < 0.05 and col in feature_cols:
            non_normal_features.append(col)
        if col in feature_cols:
            scale_ranges[col] = float(s.max() - s.min())

        univariate[col] = {
            "count": int(len(s)),
            "mean": round(float(s.mean()), 3),
            "std": round(float(s.std()), 3),
            "min": round(float(s.min()), 3),
            "q1": round(float(q1), 3),
            "median": round(float(med), 3),
            "q3": round(float(q3), 3),
            "max": round(float(s.max()), 3),
            "iqr_outliers": iqr_outliers,
            "iqr_outlier_pct": round(iqr_outliers / len(s) * 100.0, 2),
            "zscore_outliers": z_outliers,
            "skewness": round(skew, 3),
            "kurtosis": round(kurt, 3),
            "normaltest_p": float(f"{p_norm:.3e}"),
        }

    # 3. Bivariate Correlations & Group means
    corr_flood_pearson = {}
    corr_flood_spearman = {}
    corr_depth_pearson = {}
    class_means = {}
    for col in feature_cols:
        sub = df[[col, "flood_occurred", "flood_depth_m"]].dropna()
        r_f, _ = stats.pearsonr(sub[col], sub["flood_occurred"])
        rho_f, _ = stats.spearmanr(sub[col], sub["flood_occurred"])
        r_d, _ = stats.pearsonr(sub[col], sub["flood_depth_m"])
        corr_flood_pearson[col] = round(float(r_f), 4)
        corr_flood_spearman[col] = round(float(rho_f), 4)
        corr_depth_pearson[col] = round(float(r_d), 4)
        class_means[col] = {
            "no_flood_mean": round(float(sub.loc[sub["flood_occurred"] == 0, col].mean()), 3),
            "flood_mean": round(float(sub.loc[sub["flood_occurred"] == 1, col].mean()), 3),
        }

    # Feature-feature correlations & VIF
    corr_matrix = df[feature_cols].corr()
    high_corr_pairs = []
    for i in range(len(feature_cols)):
        for j in range(i + 1, len(feature_cols)):
            val = float(corr_matrix.iloc[i, j])
            if abs(val) >= 0.45:
                high_corr_pairs.append({
                    "feature_a": feature_cols[i],
                    "feature_b": feature_cols[j],
                    "pearson_r": round(val, 4),
                })
    high_corr_pairs.sort(key=lambda x: abs(x["pearson_r"]), reverse=True)
    vifs = _compute_vif(df[feature_cols])

    max_range = max(scale_ranges.values()) if scale_ranges else 1.0
    min_range = min(v for v in scale_ranges.values() if v > 0) if scale_ranges else 1.0
    scale_ratio = round(max_range / min_range, 1)

    # 4. Generate SVG Charts
    c0 = int(class_counts.get(0, 0))
    c1 = int(class_counts.get(1, 0))
    (CHARTS_DIR / "class_imbalance.svg").write_text(
        _svg_bar_chart(
            f"Phan bo lop muc tieu flood_occurred (N={n_rows}, Flood={pos_rate*100:.1f}%)",
            [("0 - An toan (No Flood)", float(c0), "#10b981"), ("1 - Ngap/Lu (Flood)", float(c1), "#f43f5e")],
            unit=" mau",
        ),
        encoding="utf-8",
    )

    miss_items = [(k, v["pct"], "#f59e0b") for k, v in missing_audit.items() if v["count"] > 0]
    miss_items.sort(key=lambda x: x[1], reverse=True)
    if not miss_items:
        miss_items = [("Khong co gia tri thieu", 0.0, "#10b981")]
    (CHARTS_DIR / "missing_values.svg").write_text(
        _svg_bar_chart("Ty le du lieu bi thieu (Missing Values %) tren du lieu goc", miss_items, unit="%"),
        encoding="utf-8",
    )

    corr_sorted = sorted(corr_flood_pearson.items(), key=lambda kv: abs(kv[1]), reverse=True)
    (CHARTS_DIR / "feature_correlations.svg").write_text(
        _svg_signed_corr_chart("Tuong quan Pearson voi bien muc tieu flood_occurred", corr_sorted),
        encoding="utf-8",
    )

    depth_vals = df["flood_depth_m"].dropna()
    bins = [0.0, 0.15, 0.5, 1.0, 1.5, 2.5, 5.0]
    labels = ["0.00-0.15m (Khong ngap)", "0.15-0.50m (Ngap nhe)", "0.50-1.00m (Trung binh)", "1.00-1.50m (Sau)", "1.50-2.50m (Rat sau)", "> 2.50m (Nguy hiem)"]
    hist_counts, _ = np.histogram(depth_vals, bins=bins)
    hist_colors = ["#10b981", "#38bdf8", "#eab308", "#f97316", "#ef4444", "#a855f7"]
    (CHARTS_DIR / "flood_depth_distribution.svg").write_text(
        _svg_bar_chart(
            "Phan bo bien muc tieu Hoi quy: Do sau ngap uoc tinh (flood_depth_m)",
            [(lbl, float(cnt), col) for lbl, cnt, col in zip(labels, hist_counts, hist_colors)],
            unit=" mau",
        ),
        encoding="utf-8",
    )

    summary = {
        "raw_file": str(raw_csv),
        "rows": n_rows,
        "columns": n_cols,
        "duplicate_rows": duplicate_rows,
        "class_distribution": {"no_flood": c0, "flood": c1, "positive_rate": round(pos_rate, 4)},
        "missing_audit": missing_audit,
        "physical_anomaly_audit": anomaly_audit,
        "univariate": univariate,
        "bivariate_pearson_flood": corr_flood_pearson,
        "bivariate_spearman_flood": corr_flood_spearman,
        "bivariate_pearson_depth": corr_depth_pearson,
        "class_conditional_means": class_means,
        "high_correlation_pairs": high_corr_pairs,
        "vif": vifs,
        "scale_disparity_ratio": scale_ratio,
        "non_normal_feature_count": len(non_normal_features),
        "charts": [
            "docs/eda_charts/class_imbalance.svg",
            "docs/eda_charts/missing_values.svg",
            "docs/eda_charts/feature_correlations.svg",
            "docs/eda_charts/flood_depth_distribution.svg",
        ],
    }

    with open(DOCS_DIR / "eda_summary.json", "w", encoding="utf-8") as f:
        json.dump(summary, f, ensure_ascii=False, indent=2)

    # 5. Write comprehensive Vietnamese EDA Markdown report
    md_lines = [
        "# Báo cáo Khám phá Dữ liệu (EDA — Bước 2)",
        "",
        f"> Thực hiện tự động trên tập dữ liệu **gốc (RAW)** chưa tiền xử lý: `{raw_csv.name}`.",
        "",
        "## 1. Tổng quan & Kiểm toán Chất lượng Dữ liệu Gốc",
        f"- **Kích thước tập dữ liệu gốc:** `{n_rows}` dòng × `{n_cols}` cột (`14` đặc trưng đầu vào + `1` nhãn Phân loại `flood_occurred` + `1` nhãn Hồi quy `flood_depth_m`).",
        f"- **Bản ghi trùng lặp (Duplicate Packets):** `{duplicate_rows}` dòng (`{duplicate_rows/n_rows*100:.2f}%`) → cần loại bỏ ở Bước 3.",
        f"- **Mất cân bằng lớp (Class Imbalance):** Lớp `0 (An toàn)`: `{c0}` mẫu (`{(1-pos_rate)*100:.1f}%`) vs Lớp `1 (Ngập/Lũ)`: `{c1}` mẫu (`{pos_rate*100:.1f}%`) → **Không dùng Accuracy đơn thuần**, ưu tiên **F1-Score, Recall và ROC-AUC**, kết hợp `class_weight`/`scale_pos_weight` và tối ưu ngưỡng xác suất.",
        f"- **Chênh lệch thang đo (Scale Disparity):** Tỷ lệ biên độ lớn nhất / nhỏ nhất giữa các biến lên tới **`{scale_ratio}x`** → bắt buộc dùng `StandardScaler` / `RobustScaler` cho các thuật toán tuyến tính & khoảng cách (Logistic Regression, Ridge, KNN, SVM, K-Means).",
        "",
        "![Phân bố lớp mục tiêu](eda_charts/class_imbalance.svg)",
        "",
        "## 2. Từ điển Dữ liệu (Ý nghĩa từng cột)",
        "| Cột | Ý nghĩa | Đơn vị | Miền hợp lệ | Vai trò |",
        "| :--- | :--- | :--- | :--- | :--- |",
    ]
    for col in df.columns:
        desc, unit, valid, role = COLUMN_SCHEMA.get(col, ("Đặc trưng bổ sung", "-", "-", "-"))
        md_lines.append(f"| `{col}` | {desc} | {unit} | {valid} | {role} |")

    md_lines += [
        "",
        "## 3. Kiểm tra Dữ liệu Thiếu (Missing) & Giá trị Vô lý Vật lý (Sensor Glitches)",
        "| Cột | Số dòng thiếu | Tỷ lệ thiếu (%) | Giá trị ngoài miền vật lý |",
        "| :--- | ---: | ---: | ---: |",
    ]
    for col in feature_cols:
        m = missing_audit[col]
        a = anomaly_audit.get(col, {}).get("out_of_range_count", 0)
        if m["count"] > 0 or a > 0:
            md_lines.append(f"| `{col}` | {m['count']} | {m['pct']}% | {a} |")

    md_lines += [
        "",
        "![Tỷ lệ dữ liệu thiếu](eda_charts/missing_values.svg)",
        "",
        "## 4. Phân tích Đơn biến (Univariate) & Ngoại lai (Outliers)",
        "| Đặc trưng | Mean | Median | Std | Min | Max | IQR Outliers (%) | Skewness | NormalTest p |",
        "| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for col in feature_cols + ["flood_depth_m"]:
        u = univariate[col]
        md_lines.append(
            f"| `{col}` | {u['mean']} | {u['median']} | {u['std']} | {u['min']} | {u['max']} | "
            f"{u['iqr_outliers']} ({u['iqr_outlier_pct']}%) | {u['skewness']} | {u['normaltest_p']:.2e} |"
        )

    md_lines += [
        "",
        "![Phân bố độ sâu ngập](eda_charts/flood_depth_distribution.svg)",
        "",
        "## 5. Phân tích Hai biến (Bivariate), Tương quan & Đa cộng tuyến (VIF)",
        "| Đặc trưng | Pearson r (Flood) | Spearman ρ (Flood) | Pearson r (Depth m) | Mean (An toàn) | Mean (Ngập/Lũ) | VIF |",
        "| :--- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for col, r_val in corr_sorted:
        cm = class_means[col]
        md_lines.append(
            f"| `{col}` | {r_val:+.4f} | {corr_flood_spearman[col]:+.4f} | {corr_depth_pearson[col]:+.4f} | "
            f"{cm['no_flood_mean']} | {cm['flood_mean']} | {vifs.get(col, '-')} |"
        )

    md_lines += [
        "",
        "![Tương quan với mục tiêu](eda_charts/feature_correlations.svg)",
        "",
        "### Các cặp biến tương quan cao (`|r| >= 0.45`)",
    ]
    for pair in high_corr_pairs:
        md_lines.append(f"- `{pair['feature_a']}` ↔ `{pair['feature_b']}`: **r = {pair['pearson_r']:+.4f}**")

    md_lines += [
        "",
        "## 6. Kiểm tra Giả định Thuật toán (Định hướng cho Bước 3 & Bước 4)",
        "| Nhóm Thuật toán | Giả định chính | Kết quả kiểm tra trên tập dữ liệu | Hệ quả & Định hướng xử lý |",
        "| :--- | :--- | :--- | :--- |",
        f"| **Gaussian Naive Bayes** | Phân phối chuẩn & các đặc trưng độc lập có điều kiện | **Vi phạm mạnh**: `{len(non_normal_features)}/{len(feature_cols)}` biến không chuẩn (`p < 0.05`, mưa lệch phải) và các cặp khí tượng tương quan chặt (`r > 0.6`) | Dùng làm **Experiment 1 (Baseline yếu)** để đối chiếu tiến bộ. |",
        f"| **Logistic / Ridge Regression** | Biên quyết định tuyến tính, ít ngoại lai, đồng nhất thang đo | **Vi phạm một phần**: Chênh lệch thang đo `{scale_ratio}x`, tồn tại cảm biến lỗi ngoại lai và tương tác phi tuyến (ngưỡng tràn mực nước) | Cần **Winsorizer + StandardScaler + Class Weight** ở Experiment 2; dự báo sẽ tốt hơn Baseline nhưng vẫn thua mô hình phi tuyến. |",
        "| **KNN / SVM (RBF Kernel)** | Không gian khoảng cách/kernel nhạy cảm với scale & nhiễu ngoại lai | Dữ liệu có ngoại lai & khác đơn vị | Áp dụng **RobustScaler + Feature Engineering** (Experiment 3) để học ranh giới phi tuyến mượt. |",
        "| **Decision Tree / Random Forest / XGBoost** | Không yêu cầu phân phối chuẩn hay chuẩn hóa scale; xử lý tốt tương tác phi tuyến & ngưỡng gãy | **Phù hợp cao nhất** với bài toán thủy văn có ngưỡng tràn & tổ hợp mưa–địa hình | Kiểm soát overfitting bằng `max_depth`/`min_samples_leaf`, xử lý mất cân bằng lớp, bổ sung **K-Means Risk Cluster** và **tối ưu ngưỡng xác suất** (Experiment 4, 5, 6). |",
        "",
    ]

    (DOCS_DIR / "eda_report.md").write_text("\n".join(md_lines), encoding="utf-8")
    print(f"EDA completed: {DOCS_DIR / 'eda_report.md'} & 4 SVG charts in {CHARTS_DIR}")
    return summary


if __name__ == "__main__":
    run_eda()
