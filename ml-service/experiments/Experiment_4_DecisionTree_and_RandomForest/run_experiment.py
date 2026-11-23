"""
Experiment 4 — Decision Tree (Overfitting vs Pruning) & Tuned Random Forest + Auxiliary K-Means Risk Clustering
Purpose:
- Introduce Auxiliary Unsupervised Clustering (KMeansRiskClusterTransformer: 4 hydrological risk regimes)
  strictly as an intermediate feature-enrichment step as guided in course requirements.
- Compare unpruned Decision Tree (overfitting check), pruned Decision Tree, and tuned Random Forest.

Reproduce:
    python experiments/Experiment_4_DecisionTree_and_RandomForest/run_experiment.py
"""

import sys
from pathlib import Path
import joblib
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import StratifiedKFold, cross_val_score
from sklearn.pipeline import Pipeline
from sklearn.tree import DecisionTreeClassifier

EXP_DIR = Path(__file__).resolve().parent
ROOT_DIR = EXP_DIR.parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from experiments.common_eval import evaluate_binary_classification, load_aligned_splits, save_json
from preprocessing.pipeline import build_flood_preprocessor


def run() -> dict:
    X_train, X_test, y_train, y_test, _, _ = load_aligned_splits()
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)

    # 4A: Unpruned Decision Tree (to observe overfitting gap: Train vs Test)
    preproc_dt_raw, feat_names = build_flood_preprocessor(
        sanitize_glitches=True, winsorize=True, feature_engineering=True, kmeans_clustering=True, scaler=None
    )
    dt_unpruned = Pipeline([
        ("preprocessor", preproc_dt_raw),
        ("model", DecisionTreeClassifier(max_depth=None, random_state=42)),
    ])
    dt_unpruned.fit(X_train, y_train)
    dt_unpruned_train_f1 = evaluate_binary_classification(y_train, dt_unpruned.predict_proba(X_train)[:, 1])["f1_score"]
    dt_unpruned_test = evaluate_binary_classification(y_test, dt_unpruned.predict_proba(X_test)[:, 1])

    # 4B: Pruned Decision Tree
    preproc_dt_pruned, _ = build_flood_preprocessor(
        sanitize_glitches=True, winsorize=True, feature_engineering=True, kmeans_clustering=True, scaler=None
    )
    dt_pruned = Pipeline([
        ("preprocessor", preproc_dt_pruned),
        ("model", DecisionTreeClassifier(max_depth=7, min_samples_leaf=12, class_weight="balanced", random_state=42)),
    ])
    dt_pruned.fit(X_train, y_train)
    dt_pruned_test = evaluate_binary_classification(y_test, dt_pruned.predict_proba(X_test)[:, 1])

    # 4C: Tuned Random Forest (Bagging ensemble)
    rf_candidates = [
        {"n_estimators": 200, "max_depth": 10, "min_samples_leaf": 4, "class_weight": None},
        {"n_estimators": 200, "max_depth": 12, "min_samples_leaf": 3, "class_weight": "balanced_subsample"},
        {"n_estimators": 240, "max_depth": 14, "min_samples_leaf": 2, "class_weight": "balanced_subsample"},
        {"n_estimators": 240, "max_depth": 16, "min_samples_leaf": 4, "class_weight": "balanced"},
    ]

    best_cv = -1.0
    best_cfg = None
    best_pipe = None
    trial_logs = []

    for cfg in rf_candidates:
        preproc_rf, feat_names = build_flood_preprocessor(
            sanitize_glitches=True, winsorize=True, feature_engineering=True, kmeans_clustering=True, scaler=None
        )
        pipe = Pipeline([
            ("preprocessor", preproc_rf),
            ("model", RandomForestClassifier(
                n_estimators=cfg["n_estimators"],
                max_depth=cfg["max_depth"],
                min_samples_leaf=cfg["min_samples_leaf"],
                class_weight=cfg["class_weight"],
                random_state=42,
                n_jobs=1,
            )),
        ])
        score = float(cross_val_score(pipe, X_train, y_train, cv=cv, scoring="f1", n_jobs=1).mean())
        trial_logs.append({"hyperparameters": cfg, "cv_f1": round(score, 4)})
        if score > best_cv:
            best_cv = score
            best_cfg = cfg
            best_pipe = pipe

    best_pipe.fit(X_train, y_train)
    rf_test = evaluate_binary_classification(y_test, best_pipe.predict_proba(X_test)[:, 1], threshold=0.50)
    rf_test["cv_5fold_f1"] = round(best_cv, 4)

    rf_model = best_pipe.named_steps["model"]
    importances = dict(
        sorted(
            zip(feat_names, [round(float(v), 5) for v in rf_model.feature_importances_]),
            key=lambda kv: kv[1],
            reverse=True,
        )
    )
    rf_test["feature_importances"] = importances

    artifact_path = EXP_DIR / "model_random_forest.joblib"
    joblib.dump(
        {
            "experiment_id": "Experiment_4",
            "model_name": "RandomForestClassifier (Tuned + FE + KMeans)",
            "pipeline": best_pipe,
            "features": feat_names,
            "threshold": 0.50,
            "metrics": rf_test,
        },
        artifact_path,
    )

    result = {
        "experiment_id": "Experiment_4",
        "title": "Decision Tree (Pruning) vs Random Forest + K-Means Risk Clustering",
        "task_type": "Classification",
        "code_file": "ml-service/experiments/Experiment_4_DecisionTree_and_RandomForest/run_experiment.py",
        "model_file": "ml-service/experiments/Experiment_4_DecisionTree_and_RandomForest/model_random_forest.joblib",
        "algorithm": "RandomForestClassifier",
        "preprocessing": "Common (Sanitizer + Imputer + Winsorizer + 6 Hydrological FE + 4-Cluster K-Means Risk Regime), NO scaling required",
        "hyperparameters": best_cfg,
        "tuning_trials": trial_logs,
        "sub_models": {
            "decision_tree_unpruned": {"train_f1": dt_unpruned_train_f1, "test_metrics": dt_unpruned_test},
            "decision_tree_pruned": {"max_depth": 7, "test_metrics": dt_pruned_test},
            "random_forest_tuned": {"hyperparameters": best_cfg, "test_metrics": rf_test},
        },
        "metrics": rf_test,
        "comment": (
            f"Cây đơn không cắt tỉa bị overfitting rõ rệt (Train F1={dt_unpruned_train_f1} nhưng Test F1={dt_unpruned_test['f1_score']}). "
            f"Cắt tỉa (Pruned DT) nâng Test F1 lên {dt_pruned_test['f1_score']}, và Random Forest kết hợp K-Means Risk Cluster "
            f"nâng tiếp lên F1={rf_test['f1_score']} (AUC={rf_test['roc_auc']}) đồng thời cung cấp Feature Importance rõ ràng. "
            "Bước tiếp theo (Experiment 5): dùng Gradient Boosting (XGBoost) + tối ưu ngưỡng xác suất trên Out-of-Fold CV."
        ),
    }
    save_json(EXP_DIR / "metrics.json", result)
    print(
        f"[Experiment 4 - DT vs RF+KMeans] DT(unpruned)={dt_unpruned_test['f1_score']} | "
        f"DT(pruned)={dt_pruned_test['f1_score']} | RF F1={rf_test['f1_score']} | AUC={rf_test['roc_auc']}"
    )
    return result


if __name__ == "__main__":
    run()
