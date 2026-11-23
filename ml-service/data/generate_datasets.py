"""
Generates reproducible raw datasets & xBD-style satellite tiles aligned with the project's reference datasets:
1. data/raw/flood_raw.csv: Tabular Flood Risk (Classification: flood_occurred) & Inundation Depth
   (Regression: flood_depth_m) with realistic IoT sensor noise, missing values (~4.5%),
   physical glitch outliers (~2.2%), duplicate packets (~1.5%), class imbalance (~25% positive),
   and nonlinear hydrological interactions so EDA, Preprocessing, and multi-experiment tuning
   demonstrate measurable, authentic improvement.
2. data/raw/weather_raw.csv: Multi-class Weather Regime Classification (Clear / Cloudy / Rain / Storm).
3. data/raw/noaa_raw.csv (+ mirror weather_stations_noaa.csv): NOAA/Meteostat replay stream for Worker.
4. data/cv_samples/: 6 xBD / xView2-style pre/post disaster satellite tiles for IoU Error Analysis.
"""

import json
import math
from pathlib import Path
import numpy as np
import pandas as pd
from PIL import Image, ImageDraw, ImageFilter

BASE_DIR = Path(__file__).resolve().parent
RAW_DIR = BASE_DIR / "raw"
CV_DIR = BASE_DIR / "cv_samples"


def generate_flood_dataset(n_samples: int = 6000, seed: int = 42) -> Path:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(seed)

    # Skewed meteorological & hydrological sensor distributions (non-Gaussian, realistic for Vietnam basins)
    rainfall_mm_h = rng.gamma(shape=1.45, scale=14.0, size=n_samples).clip(0, 150)
    rainfall_3h_cum_mm = (
        rainfall_mm_h * rng.uniform(1.3, 3.3, size=n_samples)
        + rng.gamma(shape=1.2, scale=8.0, size=n_samples)
    ).clip(0, 380)

    # Water level ratio interacts nonlinearly with recent rain & basin retention
    base_water = rng.beta(a=1.9, b=2.9, size=n_samples) * 1.15
    water_level_ratio = (
        base_water + 0.0014 * rainfall_3h_cum_mm + rng.normal(0, 0.08, size=n_samples)
    ).clip(0.08, 1.55)

    soil_moisture_pct = (
        28.0 + 0.36 * rainfall_3h_cum_mm + 14.0 * water_level_ratio + rng.normal(0, 9.5, n_samples)
    ).clip(12, 99.5)
    humidity_pct = (
        54.0 + 0.38 * rainfall_mm_h + 0.14 * soil_moisture_pct + rng.normal(0, 7.5, n_samples)
    ).clip(22, 100)
    temperature_c = (
        29.2 - 0.055 * rainfall_mm_h - 0.03 * humidity_pct + rng.normal(0, 3.8, n_samples)
    ).clip(10, 43)
    wind_speed_kmh = (
        7.5 + 0.44 * rainfall_mm_h + rng.exponential(7.5, n_samples)
    ).clip(1.5, 130)
    pressure_hpa = (
        1014.5 - 0.17 * rainfall_mm_h - 0.09 * wind_speed_kmh + rng.normal(0, 2.8, n_samples)
    ).clip(970, 1026)

    # Environmental & basin vulnerability scores (Kaggle Flood Prediction 1-10 schema)
    monsoon_intensity = rng.integers(1, 11, size=n_samples)
    topography_drainage = rng.integers(1, 11, size=n_samples)
    river_management = rng.integers(1, 11, size=n_samples)
    deforestation_score = rng.integers(1, 11, size=n_samples)
    urbanization_score = rng.integers(1, 11, size=n_samples)
    siltation_score = rng.integers(1, 11, size=n_samples)

    # Nonlinear hydrological risk score (interaction terms + physical tipping points)
    # Realistic monsoon-season flood rate (~25-28%) with genuine nonlinear structure
    water_overflow = np.maximum(0.0, water_level_ratio - 0.78)
    hydro_stress = water_level_ratio * (soil_moisture_pct / 100.0)
    drainage_deficit = rainfall_3h_cum_mm / (topography_drainage + river_management + 2.0)
    env_vuln = (
        monsoon_intensity + deforestation_score + urbanization_score + siltation_score
        - topography_drainage - river_management
    )
    storm_surge = ((pressure_hpa < 1001.0) & (wind_speed_kmh > 36.0)).astype(float) * 1.55
    flash_rain_combo = ((rainfall_mm_h > 34.0) & (soil_moisture_pct > 66.0)).astype(float) * 1.45
    basin_tipping = ((water_level_ratio > 0.94) & (topography_drainage <= 6)).astype(float) * 1.85

    latent_logit = (
        -1.95
        + 4.40 * water_overflow
        + 2.85 * (hydro_stress - 0.44)
        + 0.135 * (drainage_deficit - 7.5)
        + 0.022 * (rainfall_mm_h - 24.0)
        + 0.115 * (env_vuln - 10.5)
        + 0.032 * np.maximum(0.0, 1012.0 - pressure_hpa)
        + storm_surge
        + flash_rain_combo
        + basin_tipping
        + rng.normal(0, 0.72, size=n_samples)
    )
    flood_occurred = (latent_logit >= 0.0).astype(int)

    # Continuous Regression Target: Expected Inundation Depth in meters (0.0m..4.8m)
    base_depth = (
        0.22
        + 2.15 * water_overflow
        + 0.015 * drainage_deficit
        + 0.80 * np.maximum(0.0, hydro_stress - 0.40)
        + 0.055 * np.maximum(0.0, env_vuln - 7.5)
        + 0.42 * storm_surge
        + 0.36 * flash_rain_combo
        + 0.48 * basin_tipping
        + rng.normal(0, 0.16, size=n_samples)
    )
    flood_depth_m = np.where(
        flood_occurred == 1,
        np.clip(base_depth, 0.20, 4.80),
        np.clip(0.12 * np.maximum(0.0, water_level_ratio - 0.55) + rng.exponential(0.018, n_samples), 0.0, 0.16),
    )

    df = pd.DataFrame({
        "rainfall_mm_h": np.round(rainfall_mm_h, 2),
        "rainfall_3h_cum_mm": np.round(rainfall_3h_cum_mm, 2),
        "water_level_ratio": np.round(water_level_ratio, 4),
        "soil_moisture_pct": np.round(soil_moisture_pct, 2),
        "humidity_pct": np.round(humidity_pct, 2),
        "temperature_c": np.round(temperature_c, 2),
        "wind_speed_kmh": np.round(wind_speed_kmh, 2),
        "pressure_hpa": np.round(pressure_hpa, 2),
        "monsoon_intensity": monsoon_intensity.astype(float),
        "topography_drainage": topography_drainage.astype(float),
        "river_management": river_management.astype(float),
        "deforestation_score": deforestation_score.astype(float),
        "urbanization_score": urbanization_score.astype(float),
        "siltation_score": siltation_score.astype(float),
        "flood_occurred": flood_occurred,
        "flood_depth_m": np.round(flood_depth_m, 3),
    })

    # Inject realistic RAW IoT sensor quality anomalies (ONLY in raw file; cleaned in preprocessing/)
    # 1. Sensor dropout missing values (~3.5% - 6% per sensor channel)
    missing_rates = {
        "soil_moisture_pct": 0.055,
        "pressure_hpa": 0.045,
        "wind_speed_kmh": 0.040,
        "humidity_pct": 0.035,
        "rainfall_3h_cum_mm": 0.030,
        "temperature_c": 0.025,
    }
    for col, rate in missing_rates.items():
        mask = rng.random(n_samples) < rate
        df.loc[mask, col] = np.nan

    # 2. Sensor glitch outliers (~2.2% rows with faulty spikes/impossible readings)
    outlier_idx = rng.choice(n_samples, size=int(n_samples * 0.022), replace=False)
    for k, idx in enumerate(outlier_idx):
        glitch_type = k % 5
        if glitch_type == 0:
            df.loc[idx, "rainfall_mm_h"] = round(float(rng.uniform(320, 680)), 2)  # rain gauge jam spike
        elif glitch_type == 1:
            df.loc[idx, "rainfall_mm_h"] = round(float(-rng.uniform(2, 25)), 2)  # negative sensor drift
        elif glitch_type == 2:
            df.loc[idx, "humidity_pct"] = round(float(rng.uniform(108, 145)), 2)  # >100% RH fault
        elif glitch_type == 3:
            df.loc[idx, "pressure_hpa"] = round(float(rng.choice([810.0, 1140.0]) + rng.normal(0, 10)), 2)
        else:
            df.loc[idx, "wind_speed_kmh"] = round(float(rng.uniform(240, 420)), 2)  # anemometer spike

    # 3. Duplicate IoT retransmitted packets (~1.5%)
    dup_rows = df.sample(n=int(n_samples * 0.015), random_state=seed)
    df_raw = pd.concat([df, dup_rows], ignore_index=True)

    raw_path = RAW_DIR / "flood_raw.csv"
    df_raw.to_csv(raw_path, index=False)

    # Maintain backward-compatible clean mirror at data/flood_prediction_sample.csv
    df_compat = df_raw.drop_duplicates().copy()
    for col in df_compat.columns:
        if df_compat[col].isna().any():
            df_compat[col] = df_compat[col].fillna(df_compat[col].median())
    df_compat.to_csv(BASE_DIR / "flood_prediction_sample.csv", index=False)
    return raw_path


def generate_weather_dataset(n_samples: int = 3000, seed: int = 99) -> Path:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(seed)
    regimes = rng.choice(["Clear", "Cloudy", "Rain", "Storm"], size=n_samples, p=[0.34, 0.26, 0.25, 0.15])

    rows = []
    for r in regimes:
        if r == "Clear":
            temp = rng.normal(29.5, 3.6)
            hum = rng.normal(58, 9.5)
            precip = max(0.0, rng.normal(0.3, 0.7))
            wind = rng.normal(10.5, 3.5)
            pres = rng.normal(1015, 2.8)
        elif r == "Cloudy":
            temp = rng.normal(25.8, 3.2)
            hum = rng.normal(76, 8.0)
            precip = max(0.0, rng.normal(2.8, 2.6))
            wind = rng.normal(16.5, 5.5)
            pres = rng.normal(1010, 2.8)
        elif r == "Rain":
            temp = rng.normal(23.8, 2.7)
            hum = rng.normal(88, 5.5)
            precip = max(4.0, rng.gamma(2.8, 7.8))
            wind = rng.normal(26.5, 7.5)
            pres = rng.normal(1004, 3.2)
        else:  # Storm
            temp = rng.normal(22.6, 2.3)
            hum = rng.normal(94.5, 3.8)
            precip = max(22.0, rng.gamma(4.2, 13.0))
            wind = rng.normal(62, 16.0)
            pres = rng.normal(991, 5.5)

        rows.append({
            "temp_c": round(float(np.clip(temp, 5, 45)), 2),
            "humidity_pct": round(float(np.clip(hum, 20, 100)), 2),
            "precipitation_mm": round(float(np.clip(precip, 0, 180)), 2),
            "wind_speed_kmh": round(float(np.clip(wind, 1, 140)), 2),
            "pressure_hpa": round(float(np.clip(pres, 965, 1030)), 2),
            "weather_label": r,
        })

    df_weather = pd.DataFrame(rows)
    raw_path = RAW_DIR / "weather_raw.csv"
    df_weather.to_csv(raw_path, index=False)
    df_weather.to_csv(BASE_DIR / "weather_prediction_europe_sample.csv", index=False)
    return raw_path


def generate_noaa_replay_csv(n_rows: int = 240) -> Path:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(2026)
    timestamps = pd.date_range("2026-10-15 00:00:00", periods=n_rows, freq="15min")
    rows = []
    for idx, ts in enumerate(timestamps):
        storm_wave = math.exp(-((idx - 120) ** 2) / (2 * 28.0 ** 2))
        temp = 27.5 - 4.2 * storm_wave + rng.normal(0, 0.5)
        hum = 70.0 + 27.0 * storm_wave + rng.normal(0, 2.0)
        precip = max(0.0, 2.0 + 78.0 * storm_wave + rng.normal(0, 4.0))
        wind = max(4.0, 12.0 + 58.0 * storm_wave + rng.normal(0, 3.5))
        pres = 1013.0 - 21.0 * storm_wave + rng.normal(0, 0.8)
        soil = 44.0 + 48.0 * min(1.0, storm_wave * 1.15) + rng.normal(0, 2.0)
        rows.append({
            "STATION": "NOAA-VN-48852",
            "DATE": ts.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "TEMP_C": round(float(np.clip(temp, 15, 42)), 2),
            "HUMIDITY_PCT": round(float(np.clip(hum, 30, 100)), 2),
            "PRECIP_MM_H": round(float(np.clip(precip, 0, 150)), 2),
            "WIND_KMH": round(float(np.clip(wind, 2, 130)), 2),
            "SLP_HPA": round(float(np.clip(pres, 975, 1022)), 2),
            "SOIL_MOISTURE_PCT": round(float(np.clip(soil, 20, 99)), 2),
        })

    df_noaa = pd.DataFrame(rows)
    df_noaa.to_csv(RAW_DIR / "noaa_raw.csv", index=False)
    out_path = BASE_DIR / "weather_stations_noaa.csv"
    df_noaa.to_csv(out_path, index=False)
    return out_path


def _create_satellite_tile(
    tile_id: str,
    region_name: str,
    scenario_desc: str,
    seed: int,
    turbid_water: bool = False,
    heavy_shadows: bool = False,
    tree_canopy: bool = False,
    cloud_artifacts: bool = False,
    boundary_drift: bool = False,
):
    rng = np.random.default_rng(seed)
    size = 256
    tile_dir = CV_DIR / tile_id
    tile_dir.mkdir(parents=True, exist_ok=True)

    pre = np.zeros((size, size, 3), dtype=np.uint8)
    pre[:, :] = [74, 96, 62]
    noise = rng.integers(-12, 13, size=(size, size, 3))
    pre = np.clip(pre.astype(np.int16) + noise, 0, 255).astype(np.uint8)

    pre_img = Image.fromarray(pre, mode="RGB")
    draw_pre = ImageDraw.Draw(pre_img)

    river_points = [(0, 45), (70, 82), (140, 128), (200, 165), (256, 205)]
    draw_pre.line(river_points, fill=(38, 86, 118), width=30)

    for y in [52, 145, 215]:
        draw_pre.rectangle([0, y, size, y + 8], fill=(64, 68, 74))
    for x in [48, 125, 205]:
        draw_pre.rectangle([x, 0, x + 8, size], fill=(64, 68, 74))

    buildings = []
    building_candidates = [
        (18, 16, 40, 38), (64, 18, 92, 42), (145, 16, 178, 44), (218, 18, 245, 44),
        (16, 72, 42, 98), (150, 74, 182, 102), (218, 68, 246, 98),
        (18, 162, 44, 194), (66, 164, 102, 198), (146, 162, 176, 192),
        (68, 228, 104, 248), (148, 226, 184, 249), (218, 224, 248, 248),
        (82, 108, 108, 132), (176, 110, 198, 136),
    ]
    for i, (x1, y1, x2, y2) in enumerate(building_candidates):
        roof_color = (178, 162, 148) if i % 2 == 0 else (156, 104, 88)
        draw_pre.rectangle([x1, y1, x2, y2], fill=roof_color, outline=(40, 40, 45))
        if heavy_shadows:
            draw_pre.polygon([(x2, y1), (x2 + 16, y1 + 14), (x2 + 16, y2 + 14), (x1 + 16, y2 + 14), (x1, y2), (x2, y2)], fill=(28, 32, 38))
        buildings.append({"id": f"bldg_{i+1:02d}", "bbox": [x1, y1, x2, y2]})

    canopy_centers = [(32, 126), (112, 68), (192, 114), (116, 188), (232, 146)]
    if tree_canopy:
        canopy_centers.extend([(78, 86), (138, 148), (168, 176), (56, 138)])
    for cx, cy in canopy_centers:
        draw_pre.ellipse([cx - 16, cy - 16, cx + 16, cy + 16], fill=(38, 112, 54))

    pre_img = pre_img.filter(ImageFilter.GaussianBlur(radius=0.5))

    gt_mask_img = Image.new("L", (size, size), 0)
    draw_gt = ImageDraw.Draw(gt_mask_img)
    draw_gt.line(river_points, fill=255, width=96 if not boundary_drift else 74)
    draw_gt.ellipse([38, 68, 164, 172], fill=255)
    if tree_canopy:
        draw_gt.ellipse([96, 118, 224, 214], fill=255)
    gt_arr = (np.array(gt_mask_img) > 127).astype(np.uint8)

    post_arr = np.array(pre_img).copy()
    water_rgb = np.array([112, 96, 74] if turbid_water else [36, 78, 108], dtype=np.uint8)
    flood_idx = gt_arr == 1
    post_arr[flood_idx] = (0.72 * water_rgb + 0.28 * post_arr[flood_idx]).astype(np.uint8)

    post_img = Image.fromarray(post_arr, mode="RGB")
    draw_post = ImageDraw.Draw(post_img)

    for b in buildings:
        x1, y1, x2, y2 = b["bbox"]
        draw_post.rectangle([x1, y1, x2, y2], fill=(140, 122, 112), outline=(35, 35, 40))
        if heavy_shadows:
            draw_post.polygon([(x2, y1), (x2 + 18, y1 + 16), (x2 + 18, y2 + 16), (x1 + 18, y2 + 16), (x1, y2), (x2, y2)], fill=(22, 26, 36))

    for cx, cy in canopy_centers:
        draw_post.ellipse([cx - 15, cy - 15, cx + 15, cy + 15], fill=(34, 106, 48))

    if cloud_artifacts:
        for cx, cy, r in [(54, 48, 26), (195, 72, 30)]:
            draw_post.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(228, 232, 238))
            draw_post.ellipse([cx - r + 14, cy - r + 18, cx + r + 14, cy + r + 18], fill=(24, 30, 42))

    post_img = post_img.filter(ImageFilter.GaussianBlur(radius=0.4))

    pred_arr = gt_arr.copy()
    if boundary_drift:
        pred_arr = np.roll(gt_arr, shift=(5, 7), axis=(0, 1))

    canopy_mask = Image.new("L", (size, size), 0)
    dc = ImageDraw.Draw(canopy_mask)
    for cx, cy in canopy_centers:
        dc.ellipse([cx - 15, cy - 15, cx + 15, cy + 15], fill=255)
    canopy_bool = np.array(canopy_mask) > 127
    if tree_canopy:
        pred_arr[canopy_bool] = 0

    if turbid_water:
        mud_patch = np.zeros((size, size), dtype=bool)
        mud_patch[75:135, 110:175] = True
        pred_arr[mud_patch & (gt_arr == 1)] = 0

    shadow_mask = Image.new("L", (size, size), 0)
    ds = ImageDraw.Draw(shadow_mask)
    if heavy_shadows:
        for b in buildings:
            x1, y1, x2, y2 = b["bbox"]
            ds.polygon([(x2, y1), (x2 + 18, y1 + 16), (x2 + 18, y2 + 16), (x1 + 18, y2 + 16), (x1, y2), (x2, y2)], fill=255)
        ds.rectangle([0, 215, size, 223], fill=255)
    if cloud_artifacts:
        for cx, cy, r in [(54, 48, 26), (195, 72, 30)]:
            ds.ellipse([cx - r + 14, cy - r + 18, cx + r + 14, cy + r + 18], fill=255)
    pred_arr[np.array(shadow_mask) > 127] = 1

    speckle = rng.random((size, size)) < 0.012
    pred_arr = np.where(speckle, 1 - pred_arr, pred_arr)

    pre_img.save(tile_dir / "pre_disaster.png")
    post_img.save(tile_dir / "post_disaster.png")
    Image.fromarray((gt_arr * 255).astype(np.uint8), mode="L").save(tile_dir / "ground_truth_mask.png")
    Image.fromarray((pred_arr * 255).astype(np.uint8), mode="L").save(tile_dir / "predicted_mask.png")

    annotated_buildings = []
    for b in buildings:
        x1, y1, x2, y2 = b["bbox"]
        sub = gt_arr[y1:y2, x1:x2]
        overlap = float(sub.mean()) if sub.size > 0 else 0.0
        dmg = (
            "destroyed" if overlap >= 0.70 else
            "major-damage" if overlap >= 0.35 else
            "minor-damage" if overlap >= 0.10 else
            "no-damage"
        )
        annotated_buildings.append({**b, "flood_overlap_gt": round(overlap, 3), "gt_damage": dmg})

    metadata = {
        "tile_id": tile_id,
        "region_name": region_name,
        "scenario_description": scenario_desc,
        "detector_name": "NDWI-Spectral-Detector-v1",
        "characteristics": {
            "turbid_water": turbid_water,
            "heavy_shadows": heavy_shadows,
            "tree_canopy": tree_canopy,
            "cloud_artifacts": cloud_artifacts,
            "boundary_drift": boundary_drift,
        },
        "buildings": annotated_buildings,
    }
    with open(tile_dir / "metadata.json", "w", encoding="utf-8") as f:
        json.dump(metadata, f, ensure_ascii=False, indent=2)


def generate_all_cv_samples():
    CV_DIR.mkdir(parents=True, exist_ok=True)
    specs = [
        ("tile_01_hue_urban_overflow", "Sông Hương - TP. Huế", "Lũ tràn bờ sông khu vực đô thị ít mây (Baseline)", 101, False, False, False, False, False),
        ("tile_02_hanoi_red_river_turbid", "Sông Hồng - Hà Nội", "Nước lũ mang phù sa đục ngầu dễ nhầm với đất trống (Turbid Water FN)", 102, True, False, False, False, False),
        ("tile_03_mekong_canopy_delta", "Đồng bằng Sông Cửu Long", "Vườn cây & rừng ngập mặn che khuất vùng ngập bên dưới (Canopy Occlusion FN)", 103, False, False, True, False, False),
        ("tile_04_danang_cloud_coastal", "Vịnh Đà Nẵng - Sông Hàn", "Bóng mây dày tạo vùng tối bị detector nhận nhầm thành nước (Cloud Shadow FP)", 104, False, False, False, True, False),
        ("tile_05_quangbinh_flash_flood", "Sông Nhật Lệ - Quảng Bình", "Dòng lũ hẹp vùng thung lũng gây lệch biên phân vùng (Boundary Drift Error)", 105, False, False, False, False, True),
        ("tile_06_cantho_high_density", "Ninh Kiều - Cần Thơ", "Đô thị mật độ cao: bóng nhà cao tầng & nhựa đường ướt gây nhầm lẫn (Shadow/Asphalt FP)", 106, False, True, False, False, False),
    ]
    for spec in specs:
        _create_satellite_tile(*spec)


def generate_all():
    p1 = generate_flood_dataset()
    p2 = generate_weather_dataset()
    p3 = generate_noaa_replay_csv()
    generate_all_cv_samples()
    print(f"Generated raw datasets in {RAW_DIR}: {p1.name}, {p2.name}, {p3.name} + 6 CV tiles in {CV_DIR}")


if __name__ == "__main__":
    generate_all()
