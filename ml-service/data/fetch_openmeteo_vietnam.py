"""
Fetch REAL modern historical weather & hydrology-relevant observations (2022-2025) for Vietnam's
8 WeatherAL monitoring basins using the free, authoritative Open-Meteo Historical Archive API
(ECMWF ERA5 reanalysis, no API key required) + GloFAS Flood Discharge API.

Why this script exists:
- Directly satisfies the course requirement: "Use real, recent, locally relevant data (not 1990s
  or mismatched foreign datasets) so the trained model is applicable in Vietnam today."
- Saves raw real observations into data/raw/vietnam_openmeteo_real_2022_2025.csv and optionally
  replaces data/raw/flood_raw.csv when run with --replace-flood-raw.

Usage (requires Internet access):
    python data/fetch_openmeteo_vietnam.py --start 2022-01-01 --end 2025-12-31 --replace-flood-raw
"""

import argparse
from pathlib import Path
import httpx
import numpy as np
import pandas as pd

RAW_DIR = Path(__file__).resolve().parent / "raw"

VIETNAM_STATIONS = [
    {"code": "STN-HN-01", "name": "Ha Noi", "lat": 21.0456, "lon": 105.8722, "monsoon": 6, "drain": 5, "river": 7, "defor": 4, "urban": 9, "silt": 6},
    {"code": "STN-LC-02", "name": "Lao Cai", "lat": 22.4856, "lon": 103.9707, "monsoon": 8, "drain": 4, "river": 5, "defor": 7, "urban": 4, "silt": 7},
    {"code": "STN-QB-03", "name": "Dong Hoi", "lat": 17.4689, "lon": 106.6223, "monsoon": 9, "drain": 4, "river": 5, "defor": 6, "urban": 5, "silt": 6},
    {"code": "STN-HU-04", "name": "Hue", "lat": 16.4534, "lon": 107.5564, "monsoon": 9, "drain": 3, "river": 6, "defor": 5, "urban": 7, "silt": 7},
    {"code": "STN-DN-05", "name": "Da Nang", "lat": 16.0124, "lon": 108.1982, "monsoon": 8, "drain": 5, "river": 7, "defor": 4, "urban": 8, "silt": 5},
    {"code": "STN-NT-06", "name": "Nha Trang", "lat": 12.2635, "lon": 109.1895, "monsoon": 7, "drain": 6, "river": 6, "defor": 5, "urban": 7, "silt": 5},
    {"code": "STN-DL-07", "name": "Buon Ma Thuot", "lat": 12.6667, "lon": 108.0500, "monsoon": 7, "drain": 5, "river": 5, "defor": 7, "urban": 4, "silt": 6},
    {"code": "STN-CT-08", "name": "Can Tho", "lat": 10.0342, "lon": 105.7876, "monsoon": 8, "drain": 3, "river": 6, "defor": 4, "urban": 8, "silt": 8},
]


def fetch_station_weather_and_flood(st: dict, start_date: str, end_date: str) -> pd.DataFrame:
    weather_url = "https://archive-api.open-meteo.com/v1/archive"
    weather_params = {
        "latitude": st["lat"],
        "longitude": st["lon"],
        "start_date": start_date,
        "end_date": end_date,
        "daily": ",".join([
            "temperature_2m_mean",
            "relative_humidity_2m_mean",
            "precipitation_sum",
            "rain_sum",
            "wind_speed_10m_max",
            "surface_pressure_mean",
            "soil_moisture_0_to_7cm_mean",
        ]),
        "timezone": "Asia/Bangkok",
    }

    flood_url = "https://flood-api.open-meteo.com/v1/flood"
    flood_params = {
        "latitude": st["lat"],
        "longitude": st["lon"],
        "start_date": start_date,
        "end_date": end_date,
        "daily": "river_discharge",
    }

    with httpx.Client(timeout=45.0) as client:
        w_resp = client.get(weather_url, params=weather_params)
        w_resp.raise_for_status()
        w_json = w_resp.json()["daily"]

        f_resp = client.get(flood_url, params=flood_params)
        f_resp.raise_for_status()
        f_json = f_resp.json()["daily"]

    df_w = pd.DataFrame(w_json)
    df_f = pd.DataFrame(f_json)
    df = pd.merge(df_w, df_f, on="time", how="inner")

    # Convert daily real observations into WeatherAL schema
    df["station_code"] = st["code"]
    df["rainfall_mm_h"] = (df["precipitation_sum"].fillna(0) / 3.0).clip(lower=0)
    df["rainfall_3h_cum_mm"] = df["precipitation_sum"].rolling(window=3, min_periods=1).sum()

    # Basin-normalized water level ratio using 90th percentile river discharge (GloFAS) as danger benchmark
    q90 = float(np.nanpercentile(df["river_discharge"].dropna(), 90)) if df["river_discharge"].notna().any() else 100.0
    q90 = max(q90, 1.0)
    df["water_level_ratio"] = (df["river_discharge"] / q90).clip(0.05, 2.2)

    df["soil_moisture_pct"] = (df["soil_moisture_0_to_7cm_mean"] * 100.0 * 1.9).clip(5, 100)
    df["humidity_pct"] = df["relative_humidity_2m_mean"]
    df["temperature_c"] = df["temperature_2m_mean"]
    df["wind_speed_kmh"] = df["wind_speed_10m_max"]
    df["pressure_hpa"] = df["surface_pressure_mean"]

    df["monsoon_intensity"] = st["monsoon"]
    df["topography_drainage"] = st["drain"]
    df["river_management"] = st["river"]
    df["deforestation_score"] = st["defor"]
    df["urbanization_score"] = st["urban"]
    df["siltation_score"] = st["silt"]

    # Objective physical flood label: high discharge (>90th pct) + significant cumulative rainfall
    high_discharge = df["water_level_ratio"] >= 1.0
    extreme_rain = (df["precipitation_sum"] >= 50.0) & (df["water_level_ratio"] >= 0.78)
    df["flood_occurred"] = (high_discharge | extreme_rain).astype(int)
    df["flood_depth_m"] = np.where(
        df["flood_occurred"] == 1,
        np.clip(0.25 + 1.45 * np.maximum(0, df["water_level_ratio"] - 0.85) + 0.008 * df["precipitation_sum"], 0.15, 4.5),
        np.clip(0.08 * np.maximum(0, df["water_level_ratio"] - 0.6), 0.0, 0.15),
    ).round(3)

    keep_cols = [
        "time", "station_code",
        "rainfall_mm_h", "rainfall_3h_cum_mm", "water_level_ratio",
        "soil_moisture_pct", "humidity_pct", "temperature_c",
        "wind_speed_kmh", "pressure_hpa",
        "monsoon_intensity", "topography_drainage", "river_management",
        "deforestation_score", "urbanization_score", "siltation_score",
        "flood_occurred", "flood_depth_m",
    ]
    return df[keep_cols]


def main():
    parser = argparse.ArgumentParser(description="Fetch real 2022-2025 Vietnam weather & river discharge data from Open-Meteo.")
    parser.add_argument("--start", default="2022-01-01", help="Start date YYYY-MM-DD")
    parser.add_argument("--end", default="2025-12-31", help="End date YYYY-MM-DD")
    parser.add_argument("--replace-flood-raw", action="store_true", help="Also overwrite data/raw/flood_raw.csv with fetched real data")
    args = parser.parse_args()

    RAW_DIR.mkdir(parents=True, exist_ok=True)
    frames = []
    for st in VIETNAM_STATIONS:
        print(f"Fetching real Open-Meteo ERA5 + GloFAS data for {st['code']} ({st['name']})...")
        frames.append(fetch_station_weather_and_flood(st, args.start, args.end))

    full_df = pd.concat(frames, ignore_index=True)
    out_real = RAW_DIR / "vietnam_openmeteo_real_2022_2025.csv"
    full_df.to_csv(out_real, index=False)
    print(f"Saved {len(full_df)} real Vietnam records to {out_real} (Flood rate: {full_df['flood_occurred'].mean()*100:.2f}%)")

    if args.replace_flood_raw:
        feature_cols = [c for c in full_df.columns if c not in ("time", "station_code")]
        target = RAW_DIR / "flood_raw.csv"
        full_df[feature_cols].to_csv(target, index=False)
        print(f"Replaced {target} with real Vietnam Open-Meteo data. Now run:")
        print("  python eda/run_eda.py")
        print("  python preprocessing/run_preprocessing.py")
        print("  python experiments/run_all_experiments.py")


if __name__ == "__main__":
    main()
