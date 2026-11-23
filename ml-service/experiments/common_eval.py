"""Shared leak-free data loader and evaluation helpers for Experiments 1-6."""

from __future__ import annotations
import json
import sys
from pathlib import Path
import numpy as np
import pandas as pd
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    confusion_matrix,
    f1_score,
    mean_absolute_error,
    precision_score,
    r2_score,
    recall_score,
    roc_auc_score,
    root_mean_squared_error,
)

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from preprocessing.pipeline import RAW_FLOOD_FEATURES

PROCESSED_DIR = ROOT_DIR / "data" / "processed"


def load_aligned_splits():
    """Load identical stratified 80/20 raw train/test splits for fair, zero-leakage comparison."""
    train_path = PROCESSED_DIR / "flood_train_raw_split.csv"
    test_path = PROCESSED_DIR / "flood_test_raw_split.csv"
    if not train_path.exists() or not test_path.exists():
        raise FileNotFoundError(
            f"Missing aligned splits in {PROCESSED_DIR}. Run preprocessing/run_preprocessing.py first."
        )

    df_train = pd.read_csv(train_path)
    df_test = pd.read_csv(test_path)

    X_train = df_train[RAW_FLOOD_FEATURES].copy()
    X_test = df_test[RAW_FLOOD_FEATURES].copy()
    y_train_cls = df_train["flood_occurred"].astype(int).to_numpy()
    y_test_cls = df_test["flood_occurred"].astype(int).to_numpy()
    y_train_reg = df_train["flood_depth_m"].astype(float).to_numpy()
    y_test_reg = df_test["flood_depth_m"].astype(float).to_numpy()

    return X_train, X_test, y_train_cls, y_test_cls, y_train_reg, y_test_reg


def evaluate_binary_classification(y_true, probs, threshold: float = 0.50) -> dict:
    probs = np.asarray(probs, dtype=float)
    preds = (probs >= threshold).astype(int)
    cm = confusion_matrix(y_true, preds).tolist()
    return {
        "threshold": round(float(threshold), 4),
        "accuracy": round(float(accuracy_score(y_true, preds)), 4),
        "precision": round(float(precision_score(y_true, preds, zero_division=0)), 4),
        "recall": round(float(recall_score(y_true, preds, zero_division=0)), 4),
        "f1_score": round(float(f1_score(y_true, preds, zero_division=0)), 4),
        "roc_auc": round(float(roc_auc_score(y_true, probs)), 4),
        "pr_auc": round(float(average_precision_score(y_true, probs)), 4),
        "confusion_matrix": cm,
    }


def evaluate_regression(y_true, y_pred) -> dict:
    y_pred = np.clip(np.asarray(y_pred, dtype=float), 0.0, None)
    return {
        "mae": round(float(mean_absolute_error(y_true, y_pred)), 4),
        "rmse": round(float(root_mean_squared_error(y_true, y_pred)), 4),
        "r2": round(float(r2_score(y_true, y_pred)), 4),
    }


def save_json(path: Path, payload: dict):
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
