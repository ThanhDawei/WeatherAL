"""
Experiment 5 — Tuned XGBoost + Full Hydrological FE + K-Means Risk Cluster + OOF Threshold Tuning
Purpose:
- Train Gradient Boosted Decision Trees (XGBClassifier) on the full 22-feature leak-free pipeline.
- Tune regularization, tree depth, learning rate, and class imbalance weight via 5-fold Stratified CV.
- Optimize classification decision threshold strictly on Out-of-Fold (OOF) validation probabilities
  (NEVER on the test set!) to balance Precision and Recall for disaster early warning.

Reproduce:
    python experiments/Experiment_5_XGBoost_Tuned_Threshold/run_experiment.py
"""

import sys
from pathlib import Path
import joblib
import numpy as np
from sklearn.metrics import f1_score
from sklearn.model_selection import StratifiedKFold, cross_val_predict, cross_validate
from sklearn.pipeline import Pipeline
from xgboost import XGBClassifier

EXP_DIR = Path(__file__).resolve().parent
ROOT_DIR = EXP_DIR.parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from experiments.common_eval import evaluate_binary_classification, load_aligned_splits, save_json
from preprocessing.pipeline import build_flood_preprocessor


def run() -> dict:
    X_train, X_test, y_train, y_test, _, _ = load_aligned_splits()
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)

    neg_count = int((y_train == 0).sum())
    pos_count = max(1, int((y_train == 1).sum()))
    balanced_spw = round(neg_count / pos_count, 2)

    candidates = [
        {"n_estimators": 160, "max_depth": 4, "learning_rate": 0.06, "subsample": 0.85, "colsample_bytree": 0.85, "scale_pos_weight": 1.0, "reg_lambda": 1.5},
        {"n_estimators": 220, "max_depth": 4, "learning_rate": 0.05, "subsample": 0.85, "colsample_bytree": 0.80, "scale_pos_weight": round(balanced_spw * 0.7, 2), "reg_lambda": 2.0},
        {"n_estimators": 240, "max_depth": 5, "learning_rate": 0.045, "subsample": 0.85, "colsample_bytree": 0.85, "scale_pos_weight": balanced_spw, "reg_lambda": 2.0},
        {"n_estimators": 280, "max_depth": 3, "learning_rate": 0.05, "subsample": 0.80, "colsample_bytree": 0.80, "scale_pos_weight": round(balanced_spw * 0.85, 2), "reg_lambda": 3.0},
    ]

    best_cv = -1.0
    best_cfg = None
    best_pipe = None
    best_features = None
    trial_logs = []

    for cfg in candidates:
        preproc, feat_names = build_flood_preprocessor(
            sanitize_glitches=True, winsorize=True, feature_engineering=True, kmeans_clustering=True, scaler=None
        )
        pipe = Pipeline([
            ("preprocessor", preproc),
            ("model", XGBClassifier(
                n_estimators=cfg["n_estimators"],
                max_depth=cfg["max_depth"],
                learning_rate=cfg["learning_rate"],
                subsample=cfg["subsample"],
                colsample_bytree=cfg["colsample_bytree"],
                scale_pos_weight=cfg["scale_pos_weight"],
                reg_lambda=cfg["reg_lambda"],
                eval_metric="logloss",
                random_state=42,
                n_jobs=1,
            )),
        ])
        cv_res = cross_validate(pipe, X_train, y_train, cv=cv, scoring=["f1", "roc_auc"], n_jobs=1)
        cv_f1 = float(cv_res["test_f1"].mean())
        cv_auc = float(cv_res["test_roc_auc"].mean())
        trial_logs.append({"hyperparameters": cfg, "cv_f1": round(cv_f1, 4), "cv_roc_auc": round(cv_auc, 4)})
        if cv_f1 > best_cv:
            best_cv = cv_f1
            best_cfg = cfg
            best_pipe = pipe
            best_features = feat_names

    # Strictly leak-free threshold optimization on Out-Of-Fold validation predictions
    oof_probs = cross_val_predict(best_pipe, X_train, y_train, cv=cv, method="predict_proba", n_jobs=1)[:, 1]
    best_tau = 0.50
    best_oof_f1 = -1.0
    for tau in np.arange(0.32, 0.68, 0.02):
        score = float(f1_score(y_train, (oof_probs >= tau).astype(int)))
        if score > best_oof_f1:
            best_oof_f1 = score
            best_tau = round(float(tau), 2)

    # Fit winning pipeline on full train fold and evaluate once on untouched test fold
    best_pipe.fit(X_train, y_train)
    test_probs = best_pipe.predict_proba(X_test)[:, 1]

    metrics_default_tau = evaluate_binary_classification(y_test, test_probs, threshold=0.50)
    metrics_tuned_tau = evaluate_binary_classification(y_test, test_probs, threshold=best_tau)
    metrics_tuned_tau["cv_5fold_f1"] = round(best_cv, 4)
    metrics_tuned_tau["oof_optimized_f1"] = round(best_oof_f1, 4)

    xgb_model = best_pipe.named_steps["model"]
    importances = dict(
        sorted(
            zip(best_features, [round(float(v), 5) for v in xgb_model.feature_importances_]),
            key=lambda kv: kv[1],
            reverse=True,
        )
    )
    metrics_tuned_tau["feature_importances"] = importances

    artifact_path = EXP_DIR / "model_xgboost_tuned.joblib"
    joblib.dump(
        {
            "experiment_id": "Experiment_5",
            "model_name": "XGBClassifier (Tuned + FE + KMeans + OOF Threshold)",
            "pipeline": best_pipe,
            "features": best_features,
            "threshold": best_tau,
            "metrics": metrics_tuned_tau,
        },
        artifact_path,
    )

    result = {
        "experiment_id": "Experiment_5",
        "title": "XGBoost Tuned + Full Feature Engineering + K-Means + OOF Threshold Tuning",
        "task_type": "Classification",
        "code_file": "ml-service/experiments/Experiment_5_XGBoost_Tuned_Threshold/run_experiment.py",
        "model_file": "ml-service/experiments/Experiment_5_XGBoost_Tuned_Threshold/model_xgboost_tuned.joblib",
        "algorithm": "XGBClassifier",
        "preprocessing": "Common (Sanitizer + Imputer + Winsorizer + 6 Hydrological FE + 4-Cluster K-Means Risk Regime)",
        "hyperparameters": {**best_cfg, "optimized_threshold_oof": best_tau},
        "tuning_trials": trial_logs,
        "metrics_at_default_0_50": metrics_default_tau,
        "metrics": metrics_tuned_tau,
        "comment": (
            f"XGBoost kết hợp đầy đủ Feature Engineering thủy văn, K-Means Risk Cluster và tối ưu ngưỡng "
            f"trên Out-of-Fold CV (tau={best_tau}) đạt kết quả tốt nhất trong toàn bộ các thử nghiệm phân loại: "
            f"F1={metrics_tuned_tau['f1_score']}, Recall={metrics_tuned_tau['recall']}, ROC-AUC={metrics_tuned_tau['roc_auc']}. "
            "Được chọn đóng gói làm mô hình chính (Production Flood Classifier) cho FastAPI."
        ),
    }
    save_json(EXP_DIR / "metrics.json", result)
    print(
        f"[Experiment 5 - XGBoost Tuned] BestTau={best_tau} | "
        f"Test F1={metrics_tuned_tau['f1_score']} | Recall={metrics_tuned_tau['recall']} | AUC={metrics_tuned_tau['roc_auc']}"
    )
    return result


if __name__ == "__main__":
    run()
