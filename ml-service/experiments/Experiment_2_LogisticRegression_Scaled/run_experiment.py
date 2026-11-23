"""
Experiment 2 — Logistic Regression + Common Preprocessing + StandardScaler + Class Weight Tuning
Purpose:
- Measure the direct gain from Step 3 Common Preprocessing (glitch sanitization + median imputation
  + quantile winsorization) + Model-Specific StandardScaler + GridSearch tuning over C & class_weight.
- Demonstrates how fixing data quality & scale disparity improves linear classification, while
  exposing the linear boundary ceiling on nonlinear hydrological tipping points.

Reproduce:
    python experiments/Experiment_2_LogisticRegression_Scaled/run_experiment.py
"""

import sys
from pathlib import Path
import joblib
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedKFold, cross_val_score
from sklearn.pipeline import Pipeline

EXP_DIR = Path(__file__).resolve().parent
ROOT_DIR = EXP_DIR.parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from experiments.common_eval import evaluate_binary_classification, load_aligned_splits, save_json
from preprocessing.pipeline import build_flood_preprocessor


def run() -> dict:
    X_train, X_test, y_train, y_test, _, _ = load_aligned_splits()

    candidates = [
        {"C": 0.05, "class_weight": None},
        {"C": 0.5, "class_weight": None},
        {"C": 0.1, "class_weight": "balanced"},
        {"C": 1.0, "class_weight": "balanced"},
        {"C": 5.0, "class_weight": "balanced"},
    ]

    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    trial_logs = []
    best_score = -1.0
    best_cfg = None
    best_pipe = None
    best_features = None

    for cfg in candidates:
        preproc, feature_names = build_flood_preprocessor(
            sanitize_glitches=True,
            winsorize=True,
            feature_engineering=False,
            kmeans_clustering=False,
            scaler="standard",
        )
        pipe = Pipeline([
            ("preprocessor", preproc),
            ("model", LogisticRegression(C=cfg["C"], class_weight=cfg["class_weight"], max_iter=1000, random_state=42)),
        ])
        cv_f1 = float(cross_val_score(pipe, X_train, y_train, cv=cv, scoring="f1", n_jobs=1).mean())
        trial_logs.append({"hyperparameters": cfg, "cv_f1": round(cv_f1, 4)})
        if cv_f1 > best_score:
            best_score = cv_f1
            best_cfg = cfg
            best_pipe = pipe
            best_features = feature_names

    best_pipe.fit(X_train, y_train)
    test_probs = best_pipe.predict_proba(X_test)[:, 1]
    metrics = evaluate_binary_classification(y_test, test_probs, threshold=0.50)
    metrics["cv_5fold_f1"] = round(best_score, 4)

    artifact_path = EXP_DIR / "model_logistic_regression.joblib"
    joblib.dump(
        {
            "experiment_id": "Experiment_2",
            "model_name": "LogisticRegression (Cleaned + StandardScaler)",
            "pipeline": best_pipe,
            "features": best_features,
            "threshold": 0.50,
            "metrics": metrics,
        },
        artifact_path,
    )

    result = {
        "experiment_id": "Experiment_2",
        "title": "Logistic Regression + Tiền xử lý chuẩn & StandardScaler",
        "task_type": "Classification",
        "code_file": "ml-service/experiments/Experiment_2_LogisticRegression_Scaled/run_experiment.py",
        "model_file": "ml-service/experiments/Experiment_2_LogisticRegression_Scaled/model_logistic_regression.joblib",
        "algorithm": "LogisticRegression",
        "preprocessing": "Common (Sanitizer + MedianImputer + QuantileWinsorizer) + Model-Specific StandardScaler",
        "hyperparameters": best_cfg,
        "tuning_trials": trial_logs,
        "metrics": metrics,
        "comment": (
            "Tiền xử lý ngoại lai, chuẩn hóa StandardScaler và class_weight giúp F1 & ROC-AUC tăng vọt so với Baseline 1. "
            "Tuy nhiên Logistic Regression vẫn chỉ học siêu phẳng tuyến tính, chưa nắm bắt trọn vẹn các tương tác nhân/ngưỡng "
            "phi tuyến (mực nước tràn + bão + địa hình thoát nước). Chuyển sang mô hình phi tuyến & Feature Engineering ở Experiment 3."
        ),
    }
    save_json(EXP_DIR / "metrics.json", result)
    print(f"[Experiment 2 - LogisticRegression] Best={best_cfg} | CV_F1={best_score:.4f} | Test F1={metrics['f1_score']} | AUC={metrics['roc_auc']}")
    return result


if __name__ == "__main__":
    run()
