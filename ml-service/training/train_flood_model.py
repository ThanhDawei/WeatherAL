"""
Wrapper script bridging legacy CLI (`python training/train_flood_model.py`)
to the full 5-step ML workflow:
1. Generate/load raw data (or ingest --kaggle-csv)
2. Run EDA (eda/run_eda.py)
3. Run leak-free Preprocessing (preprocessing/run_preprocessing.py)
4. Run all 6 reproducible Experiments & package best pipelines (experiments/run_all_experiments.py)
"""

import argparse
import sys
from pathlib import Path
import pandas as pd

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from data.generate_datasets import RAW_DIR, generate_all
from eda.run_eda import run_eda
from experiments.run_all_experiments import run_all
from preprocessing.run_preprocessing import run_preprocessing


def train_all(kaggle_csv: Path | None = None):
    if not (RAW_DIR / "flood_raw.csv").exists() or not (ROOT_DIR / "data" / "cv_samples").exists():
        generate_all()

    if kaggle_csv is not None:
        df = pd.read_csv(kaggle_csv)
        if "FloodProbability" in df.columns and "flood_occurred" not in df.columns:
            df["flood_occurred"] = (df["FloodProbability"] >= 0.5).astype(int)
        if "flood_depth_m" not in df.columns:
            df["flood_depth_m"] = df["flood_occurred"].astype(float) * 1.2
        RAW_DIR.mkdir(parents=True, exist_ok=True)
        df.to_csv(RAW_DIR / "flood_raw.csv", index=False)

    run_eda()
    run_preprocessing()
    return run_all()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Run full EDA -> Preprocessing -> 6 Experiments pipeline.")
    parser.add_argument("--kaggle-csv", type=Path, default=None, help="Optional Kaggle CSV path")
    args = parser.parse_args()
    train_all(args.kaggle_csv)
