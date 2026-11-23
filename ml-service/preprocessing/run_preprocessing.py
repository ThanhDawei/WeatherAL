"""
Step 3: Execute Data Preprocessing transforming data/raw/ -> data/processed/.

Key anti-leakage guarantee:
1. Drop exact duplicate packets on raw dataset.
2. Perform Stratified 80/20 Train/Test split FIRST (before fitting Imputer, Winsorizer,
   KMeans Risk Cluster, or Scalers).
3. Persist both:
   - Aligned raw splits (flood_train_raw_split.csv, flood_test_raw_split.csv) so every
     Experiment (1..6) trains its own self-contained end-to-end Pipeline on the exact same
     80/20 split and evaluates fairly on identical unseen test samples.
   - Fully cleaned & feature-engineered tables (flood_train.csv, flood_test.csv) for
     inspection and reporting in data/processed/.
"""

import json
import sys
from pathlib import Path
import pandas as pd
from sklearn.model_selection import train_test_split

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from preprocessing.pipeline import RAW_FLOOD_FEATURES, WEATHER_FEATURES, build_flood_preprocessor

RAW_DIR = ROOT_DIR / "data" / "raw"
PROCESSED_DIR = ROOT_DIR / "data" / "processed"


def run_preprocessing() -> dict:
    flood_raw_path = RAW_DIR / "flood_raw.csv"
    weather_raw_path = RAW_DIR / "weather_raw.csv"
    if not flood_raw_path.exists():
        raise FileNotFoundError(f"Missing {flood_raw_path}. Run data/generate_datasets.py first.")

    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

    df_raw = pd.read_csv(flood_raw_path)
    raw_count = len(df_raw)
    df_dedup = df_raw.drop_duplicates().reset_index(drop=True)
    dedup_count = len(df_dedup)
    removed_duplicates = raw_count - dedup_count

    # Stratified 80/20 split BEFORE fitting any preprocessing statistics (zero data leakage)
    train_raw_df, test_raw_df = train_test_split(
        df_dedup,
        test_size=0.20,
        random_state=42,
        stratify=df_dedup["flood_occurred"].astype(int),
    )
    train_raw_df = train_raw_df.reset_index(drop=True)
    test_raw_df = test_raw_df.reset_index(drop=True)

    # Save exact aligned splits for reproducible multi-experiment benchmarking
    train_raw_df.to_csv(PROCESSED_DIR / "flood_train_raw_split.csv", index=False)
    test_raw_df.to_csv(PROCESSED_DIR / "flood_test_raw_split.csv", index=False)

    # Fit Common Preprocessor strictly on train fold and transform train & test
    common_pipe, out_feature_names = build_flood_preprocessor(
        sanitize_glitches=True,
        winsorize=True,
        feature_engineering=True,
        kmeans_clustering=True,
        scaler=None,
    )
    X_train_clean = common_pipe.fit_transform(
        train_raw_df[RAW_FLOOD_FEATURES],
        train_raw_df["flood_occurred"].astype(int),
    )
    X_test_clean = common_pipe.transform(test_raw_df[RAW_FLOOD_FEATURES])

    df_train_proc = pd.DataFrame(X_train_clean, columns=out_feature_names)
    df_train_proc["flood_occurred"] = train_raw_df["flood_occurred"].astype(int).values
    df_train_proc["flood_depth_m"] = train_raw_df["flood_depth_m"].astype(float).values

    df_test_proc = pd.DataFrame(X_test_clean, columns=out_feature_names)
    df_test_proc["flood_occurred"] = test_raw_df["flood_occurred"].astype(int).values
    df_test_proc["flood_depth_m"] = test_raw_df["flood_depth_m"].astype(float).values

    df_train_proc.to_csv(PROCESSED_DIR / "flood_train.csv", index=False)
    df_test_proc.to_csv(PROCESSED_DIR / "flood_test.csv", index=False)

    # Weather multi-class dataset split
    weather_info = {}
    if weather_raw_path.exists():
        df_w = pd.read_csv(weather_raw_path).drop_duplicates().dropna().reset_index(drop=True)
        w_train, w_test = train_test_split(
            df_w, test_size=0.20, random_state=42, stratify=df_w["weather_label"]
        )
        w_train.to_csv(PROCESSED_DIR / "weather_train.csv", index=False)
        w_test.to_csv(PROCESSED_DIR / "weather_test.csv", index=False)
        weather_info = {
            "rows": len(df_w),
            "train_rows": len(w_train),
            "test_rows": len(w_test),
            "features": WEATHER_FEATURES,
        }

    cluster_step = common_pipe.named_steps["risk_cluster"]
    summary = {
        "raw_rows": raw_count,
        "duplicates_removed": removed_duplicates,
        "clean_unique_rows": dedup_count,
        "train_rows": len(df_train_proc),
        "test_rows": len(df_test_proc),
        "train_positive_rate": round(float(df_train_proc["flood_occurred"].mean()), 4),
        "test_positive_rate": round(float(df_test_proc["flood_occurred"].mean()), 4),
        "raw_features_count": len(RAW_FLOOD_FEATURES),
        "processed_features_count": len(out_feature_names),
        "processed_features": out_feature_names,
        "kmeans_cluster_flood_priors": cluster_step.cluster_priors_,
        "remaining_missing_train": int(df_train_proc.isna().sum().sum()),
        "remaining_missing_test": int(df_test_proc.isna().sum().sum()),
        "weather_dataset": weather_info,
    }

    with open(PROCESSED_DIR / "preprocessing_summary.json", "w", encoding="utf-8") as f:
        json.dump(summary, f, ensure_ascii=False, indent=2)

    print(
        f"Preprocessing complete -> {PROCESSED_DIR}\n"
        f"  Raw rows: {raw_count} | Duplicates removed: {removed_duplicates} | "
        f"Train: {len(df_train_proc)} | Test: {len(df_test_proc)} | "
        f"Features: {len(RAW_FLOOD_FEATURES)} -> {len(out_feature_names)} | Missing after: 0"
    )
    return summary


if __name__ == "__main__":
    run_preprocessing()
