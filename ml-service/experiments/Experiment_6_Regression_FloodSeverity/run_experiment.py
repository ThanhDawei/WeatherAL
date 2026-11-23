"""
Experiment 6 — Regression Task: Predicting Estimated Flood Inundation Depth (flood_depth_m)
Purpose:
- Fulfill the Regression problem track alongside Classification!
- Predict continuous estimated flood depth in meters (0.0m -> 4.8m) to quantify expected severity.
- Compare 3 regressors on the identical aligned split:
    1. Ridge Regression + StandardScaler (Linear Baseline)
    2. RandomForestRegressor (Bagging Ensemble)
    3. XGBRegressor (Gradient Boosted Regressor)
- Evaluate with MAE (meters), RMSE (meters), and R² Score; package the best regressor pipeline.

Reproduce:
    python experiments/Experiment_6_Regression_FloodSeverity/run_experiment.py
"""

import sys
from pathlib import Path
import joblib
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.pipeline import Pipeline
from xgboost import XGBRegressor

EXP_DIR = Path(__file__).resolve().parent
ROOT_DIR = EXP_DIR.parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from experiments.common_eval import evaluate_regression, load_aligned_splits, save_json
from preprocessing.pipeline import build_flood_preprocessor


def run() -> dict:
    X_train, X_test, _, _, y_train_reg, y_test_reg = load_aligned_splits()

    # 6A: Ridge Linear Regression Baseline (with StandardScaler, without complex FE)
    preproc_ridge, _ = build_flood_preprocessor(
        sanitize_glitches=True, winsorize=True, feature_engineering=False, kmeans_clustering=False, scaler="standard"
    )
    ridge_pipe = Pipeline([
        ("preprocessor", preproc_ridge),
        ("model", Ridge(alpha=2.0)),
    ])
    ridge_pipe.fit(X_train, y_train_reg)
    ridge_metrics = evaluate_regression(y_test_reg, ridge_pipe.predict(X_test))

    # 6B: Random Forest Regressor (with FE + KMeans)
    preproc_rf, feat_names = build_flood_preprocessor(
        sanitize_glitches=True, winsorize=True, feature_engineering=True, kmeans_clustering=True, scaler=None
    )
    rf_pipe = Pipeline([
        ("preprocessor", preproc_rf),
        ("model", RandomForestRegressor(n_estimators=180, max_depth=14, min_samples_leaf=4, random_state=42, n_jobs=1)),
    ])
    rf_pipe.fit(X_train, y_train_reg)
    rf_metrics = evaluate_regression(y_test_reg, rf_pipe.predict(X_test))

    # 6C: XGBoost Regressor (with FE + KMeans)
    preproc_xgb, feat_names = build_flood_preprocessor(
        sanitize_glitches=True, winsorize=True, feature_engineering=True, kmeans_clustering=True, scaler=None
    )
    xgb_pipe = Pipeline([
        ("preprocessor", preproc_xgb),
        ("model", XGBRegressor(
            n_estimators=220,
            max_depth=5,
            learning_rate=0.05,
            subsample=0.85,
            colsample_bytree=0.85,
            reg_lambda=2.0,
            random_state=42,
            n_jobs=1,
        )),
    ])
    xgb_pipe.fit(X_train, y_train_reg)
    xgb_metrics = evaluate_regression(y_test_reg, xgb_pipe.predict(X_test))

    # Pick lowest RMSE winner
    candidates = [
        ("Ridge", ridge_pipe, ridge_metrics, {"alpha": 2.0}),
        ("RandomForestRegressor", rf_pipe, rf_metrics, {"n_estimators": 180, "max_depth": 14, "min_samples_leaf": 4}),
        ("XGBRegressor", xgb_pipe, xgb_metrics, {"n_estimators": 220, "max_depth": 5, "learning_rate": 0.05, "reg_lambda": 2.0}),
    ]
    winner_name, winner_pipe, winner_metrics, winner_cfg = min(candidates, key=lambda x: x[2]["rmse"])

    artifact_path = EXP_DIR / "model_severity_regressor.joblib"
    joblib.dump(
        {
            "experiment_id": "Experiment_6",
            "model_name": f"{winner_name} (Flood Depth m)",
            "pipeline": winner_pipe,
            "features": feat_names,
            "target": "flood_depth_m",
            "metrics": winner_metrics,
        },
        artifact_path,
    )

    result = {
        "experiment_id": "Experiment_6",
        "title": "Regression — Dự đoán Độ sâu Ngập (flood_depth_m): Ridge vs RF vs XGBoost",
        "task_type": "Regression",
        "code_file": "ml-service/experiments/Experiment_6_Regression_FloodSeverity/run_experiment.py",
        "model_file": "ml-service/experiments/Experiment_6_Regression_FloodSeverity/model_severity_regressor.joblib",
        "algorithm": winner_name,
        "preprocessing": "Common (Sanitizer + Imputer + Winsorizer + 6 Hydrological FE + 4-Cluster K-Means Risk Regime)",
        "hyperparameters": winner_cfg,
        "sub_models": {
            "ridge_baseline": ridge_metrics,
            "random_forest_regressor": rf_metrics,
            "xgboost_regressor": xgb_metrics,
        },
        "metrics": winner_metrics,
        "comment": (
            f"Ở bài toán Hồi quy dự đoán độ sâu ngập (m), Ridge tuyến tính chỉ đạt R²={ridge_metrics['r2']} (RMSE={ridge_metrics['rmse']}m). "
            f"RandomForestRegressor cải thiện lên R²={rf_metrics['r2']} (RMSE={rf_metrics['rmse']}m) và XGBRegressor đạt "
            f"R²={xgb_metrics['r2']} (RMSE={xgb_metrics['rmse']}m, MAE={xgb_metrics['mae']}m). "
            "Được đóng gói vào Endpoint /predict/severity và tích hợp vào chuỗi suy luận đa tầng /predict/disaster-assessment."
        ),
    }
    save_json(EXP_DIR / "metrics.json", result)
    print(
        f"[Experiment 6 - Regression flood_depth_m] Ridge R2={ridge_metrics['r2']} | "
        f"RF R2={rf_metrics['r2']} | XGB R2={xgb_metrics['r2']} (MAE={xgb_metrics['mae']}m, RMSE={xgb_metrics['rmse']}m)"
    )
    return result


if __name__ == "__main__":
    run()
