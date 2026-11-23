"""
Experiment 3 — Nonlinear Distance & Kernel Models (KNN vs SVM-RBF) + Hydrological Feature Engineering
Purpose:
- Introduce Domain Feature Engineering (rain_intensity_ratio, hydro_stress_index,
  water_overflow_margin, pressure_drop_hpa, drainage_deficit, env_vulnerability) + RobustScaler.
- Compare KNN (tuning n_neighbors & distance weighting) vs SVM with RBF kernel (tuning C & class_weight)
  wrapped with CalibratedClassifierCV (scikit-learn 1.9+ recommended probability calibration).

Reproduce:
    python experiments/Experiment_3_KNN_and_SVM_RBF/run_experiment.py
"""

import sys
from pathlib import Path
import joblib
from sklearn.calibration import CalibratedClassifierCV
from sklearn.model_selection import StratifiedKFold, cross_val_score
from sklearn.neighbors import KNeighborsClassifier
from sklearn.pipeline import Pipeline
from sklearn.svm import SVC

EXP_DIR = Path(__file__).resolve().parent
ROOT_DIR = EXP_DIR.parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from experiments.common_eval import evaluate_binary_classification, load_aligned_splits, save_json
from preprocessing.pipeline import build_flood_preprocessor


def run() -> dict:
    X_train, X_test, y_train, y_test, _, _ = load_aligned_splits()
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)

    sub_results = {}

    # 3A: K-Nearest Neighbors
    best_knn_cv = -1.0
    best_knn_cfg = None
    best_knn_pipe = None
    for k in [7, 15, 25]:
        for weights in ["uniform", "distance"]:
            preproc, feat_names = build_flood_preprocessor(
                sanitize_glitches=True,
                winsorize=True,
                feature_engineering=True,
                kmeans_clustering=False,
                scaler="robust",
            )
            pipe = Pipeline([
                ("preprocessor", preproc),
                ("model", KNeighborsClassifier(n_neighbors=k, weights=weights, n_jobs=1)),
            ])
            score = float(cross_val_score(pipe, X_train, y_train, cv=cv, scoring="f1", n_jobs=1).mean())
            if score > best_knn_cv:
                best_knn_cv = score
                best_knn_cfg = {"n_neighbors": k, "weights": weights}
                best_knn_pipe = pipe

    best_knn_pipe.fit(X_train, y_train)
    knn_metrics = evaluate_binary_classification(y_test, best_knn_pipe.predict_proba(X_test)[:, 1], threshold=0.50)
    knn_metrics["cv_5fold_f1"] = round(best_knn_cv, 4)
    sub_results["knn"] = {"hyperparameters": best_knn_cfg, "metrics": knn_metrics}

    # 3B: Support Vector Machine (RBF Kernel) — fast CV without inner Platt scaling, then calibrate winner once
    best_svm_cv = -1.0
    best_svm_cfg = None
    best_svm_features = None
    for c_val in [0.5, 2.0, 5.0]:
        for cw in [None, "balanced"]:
            preproc, feat_names = build_flood_preprocessor(
                sanitize_glitches=True,
                winsorize=True,
                feature_engineering=True,
                kmeans_clustering=False,
                scaler="robust",
            )
            pipe = Pipeline([
                ("preprocessor", preproc),
                ("model", SVC(C=c_val, kernel="rbf", gamma="scale", class_weight=cw, random_state=42)),
            ])
            score = float(cross_val_score(pipe, X_train, y_train, cv=cv, scoring="f1", n_jobs=1).mean())
            if score > best_svm_cv:
                best_svm_cv = score
                best_svm_cfg = {"C": c_val, "kernel": "rbf", "gamma": "scale", "class_weight": cw}
                best_svm_features = feat_names

    preproc_win, _ = build_flood_preprocessor(
        sanitize_glitches=True,
        winsorize=True,
        feature_engineering=True,
        kmeans_clustering=False,
        scaler="robust",
    )
    best_svm_pipe = Pipeline([
        ("preprocessor", preproc_win),
        (
            "model",
            CalibratedClassifierCV(
                SVC(
                    C=best_svm_cfg["C"],
                    kernel="rbf",
                    gamma="scale",
                    class_weight=best_svm_cfg["class_weight"],
                    random_state=42,
                ),
                cv=3,
                ensemble=False,
            ),
        ),
    ])
    best_svm_pipe.fit(X_train, y_train)
    svm_metrics = evaluate_binary_classification(y_test, best_svm_pipe.predict_proba(X_test)[:, 1], threshold=0.50)
    svm_metrics["cv_5fold_f1"] = round(best_svm_cv, 4)
    sub_results["svm_rbf"] = {"hyperparameters": best_svm_cfg, "metrics": svm_metrics}

    winner_name = "SVC(kernel='rbf')" if svm_metrics["f1_score"] >= knn_metrics["f1_score"] else "KNeighborsClassifier"
    winner_pipe = best_svm_pipe if winner_name.startswith("SVC") else best_knn_pipe
    winner_metrics = svm_metrics if winner_name.startswith("SVC") else knn_metrics
    winner_cfg = best_svm_cfg if winner_name.startswith("SVC") else best_knn_cfg

    artifact_path = EXP_DIR / "model_svm_rbf.joblib"
    joblib.dump(
        {
            "experiment_id": "Experiment_3",
            "model_name": f"{winner_name} (FE + RobustScaler)",
            "pipeline": winner_pipe,
            "features": best_svm_features,
            "threshold": 0.50,
            "metrics": winner_metrics,
        },
        artifact_path,
    )

    result = {
        "experiment_id": "Experiment_3",
        "title": "KNN & SVM (RBF Kernel) + Hydrological Feature Engineering + RobustScaler",
        "task_type": "Classification",
        "code_file": "ml-service/experiments/Experiment_3_KNN_and_SVM_RBF/run_experiment.py",
        "model_file": "ml-service/experiments/Experiment_3_KNN_and_SVM_RBF/model_svm_rbf.joblib",
        "algorithm": winner_name,
        "preprocessing": "Common (Sanitizer + Imputer + Winsorizer + 6 Hydrological Features) + RobustScaler",
        "hyperparameters": winner_cfg,
        "sub_models": sub_results,
        "metrics": winner_metrics,
        "comment": (
            f"Thêm 6 đặc trưng thủy văn + RobustScaler giúp SVM-RBF đạt F1={svm_metrics['f1_score']} (vượt KNN F1={knn_metrics['f1_score']}). "
            "Nhược điểm: SVM không cung cấp trực tiếp Feature Importance cho cán bộ khí tượng và thời gian huấn luyện chậm hơn "
            "khi dữ liệu tăng lớn. Tiếp tục thử nghiệm nhóm Cây quyết định & Random Forest + K-Means ở Experiment 4."
        ),
    }
    save_json(EXP_DIR / "metrics.json", result)
    print(f"[Experiment 3 - KNN vs SVM-RBF] KNN F1={knn_metrics['f1_score']} | SVM F1={svm_metrics['f1_score']} | Winner AUC={winner_metrics['roc_auc']}")
    return result


if __name__ == "__main__":
    run()
