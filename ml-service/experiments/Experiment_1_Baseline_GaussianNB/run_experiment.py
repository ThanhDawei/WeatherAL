"""
Experiment 1 — Baseline (Gaussian Naive Bayes on Minimal Preprocessed Raw Features)
Purpose:
- Establish an honest, weak starting baseline BEFORE outlier cleaning, scaling,
  hydrological feature engineering, K-Means clustering, or class-imbalance tuning.
- Validates the EDA hypothesis: GaussianNB degrades when features are right-skewed
  (gamma rainfall), contain sensor spikes, and exhibit strong multicollinearity.

Reproduce:
    python experiments/Experiment_1_Baseline_GaussianNB/run_experiment.py
"""

import sys
from pathlib import Path
import joblib
from sklearn.naive_bayes import GaussianNB
from sklearn.pipeline import Pipeline

EXP_DIR = Path(__file__).resolve().parent
ROOT_DIR = EXP_DIR.parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from experiments.common_eval import evaluate_binary_classification, load_aligned_splits, save_json
from preprocessing.pipeline import build_flood_preprocessor


def run() -> dict:
    X_train, X_test, y_train, y_test, _, _ = load_aligned_splits()

    # Minimal preprocessing ONLY: no glitch sanitization, no winsorizing, no FE, no clustering, no scaler
    preproc, feature_names = build_flood_preprocessor(
        sanitize_glitches=False,
        winsorize=False,
        feature_engineering=False,
        kmeans_clustering=False,
        scaler=None,
    )

    pipeline = Pipeline([
        ("preprocessor", preproc),
        ("model", GaussianNB(var_smoothing=1e-9)),
    ])
    pipeline.fit(X_train, y_train)

    test_probs = pipeline.predict_proba(X_test)[:, 1]
    metrics = evaluate_binary_classification(y_test, test_probs, threshold=0.50)

    artifact_path = EXP_DIR / "model_baseline_gnb.joblib"
    joblib.dump(
        {
            "experiment_id": "Experiment_1",
            "model_name": "GaussianNB (Raw Baseline)",
            "pipeline": pipeline,
            "features": feature_names,
            "threshold": 0.50,
            "metrics": metrics,
        },
        artifact_path,
    )

    result = {
        "experiment_id": "Experiment_1",
        "title": "Baseline Gaussian Naive Bayes (Raw Minimal)",
        "task_type": "Classification",
        "code_file": "ml-service/experiments/Experiment_1_Baseline_GaussianNB/run_experiment.py",
        "model_file": "ml-service/experiments/Experiment_1_Baseline_GaussianNB/model_baseline_gnb.joblib",
        "algorithm": "GaussianNB",
        "preprocessing": "Median Imputer only (NO glitch cleaning, NO outlier winsorizer, NO scaler, NO feature engineering)",
        "hyperparameters": {"var_smoothing": 1e-9},
        "metrics": metrics,
        "comment": (
            "Đúng như dự đoán ở Bước 2 (EDA): do giữ nguyên ngoại lai cảm biến, không chuẩn hóa và vi phạm giả định "
            "phân phối chuẩn/độc lập của Naive Bayes, chỉ số F1 & Recall ở mức thấp (Baseline xuất phát). "
            "Cần áp dụng làm sạch ngoại lai, chuẩn hóa và xử lý mất cân bằng lớp ở Experiment 2."
        ),
    }
    save_json(EXP_DIR / "metrics.json", result)
    print(f"[Experiment 1 - Baseline GNB] Acc={metrics['accuracy']} | F1={metrics['f1_score']} | Recall={metrics['recall']} | AUC={metrics['roc_auc']}")
    return result


if __name__ == "__main__":
    run()
