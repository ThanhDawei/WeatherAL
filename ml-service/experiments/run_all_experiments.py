"""
Master Experiment Runner & Model Packaging Script (Step 4 -> Step 5):
1. Runs Experiments 1 through 6 sequentially (each independently reproducible!).
2. Trains the Multi-class Weather Regime Classifier (Clear / Cloudy / Rain / Storm).
3. Packages winning pipelines (.joblib) into BOTH:
   - ml-service/api/artifacts/   (Primary structured API deployment folder)
   - ml-service/models/          (Backward-compatible location for existing app/Dockerfile/tests)
4. Generates docs/experiments_comparison.md and models/model_metrics.json.

Usage:
    python experiments/run_all_experiments.py
"""

import json
import shutil
import sys
from pathlib import Path
import joblib
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.metrics import accuracy_score
from sklearn.pipeline import Pipeline

EXPERIMENTS_DIR = Path(__file__).resolve().parent
ROOT_DIR = EXPERIMENTS_DIR.parent
REPO_DIR = ROOT_DIR.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from experiments.Experiment_1_Baseline_GaussianNB.run_experiment import run as run_exp1
from experiments.Experiment_2_LogisticRegression_Scaled.run_experiment import run as run_exp2
from experiments.Experiment_3_KNN_and_SVM_RBF.run_experiment import run as run_exp3
from experiments.Experiment_4_DecisionTree_and_RandomForest.run_experiment import run as run_exp4
from experiments.Experiment_5_XGBoost_Tuned_Threshold.run_experiment import run as run_exp5
from experiments.Experiment_6_Regression_FloodSeverity.run_experiment import run as run_exp6
from preprocessing.pipeline import WEATHER_FEATURES

PROCESSED_DIR = ROOT_DIR / "data" / "processed"
API_ARTIFACTS_DIR = ROOT_DIR / "api" / "artifacts"
MODELS_DIR = ROOT_DIR / "models"
DOCS_DIR = REPO_DIR / "docs"


def train_weather_classifier() -> tuple[dict, Path]:
    w_train = pd.read_csv(PROCESSED_DIR / "weather_train.csv")
    w_test = pd.read_csv(PROCESSED_DIR / "weather_test.csv")

    pipe = Pipeline([
        ("imputer", SimpleImputer(strategy="median")),
        ("model", RandomForestClassifier(n_estimators=160, max_depth=12, random_state=42, n_jobs=1)),
    ])
    pipe.fit(w_train[WEATHER_FEATURES], w_train["weather_label"])
    preds = pipe.predict(w_test[WEATHER_FEATURES])
    acc = round(float(accuracy_score(w_test["weather_label"], preds)), 4)

    bundle = {
        "model_name": "RandomForestClassifier (Weather Regime)",
        "pipeline": pipe,
        "model": pipe.named_steps["model"],
        "features": WEATHER_FEATURES,
        "classes": [str(c) for c in pipe.named_steps["model"].classes_],
        "accuracy": acc,
    }
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    API_ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    out_path = API_ARTIFACTS_DIR / "weather_rf.joblib"
    joblib.dump(bundle, out_path)
    shutil.copy2(out_path, MODELS_DIR / "weather_rf.joblib")

    info = {
        "model": "RandomForestClassifier (Pipeline + Imputer)",
        "dataset_rows": int(len(w_train) + len(w_test)),
        "accuracy": acc,
        "classes": bundle["classes"],
    }
    print(f"[Auxiliary Weather Classifier] Acc={acc} | Classes={bundle['classes']}")
    return info, out_path


def run_all() -> dict:
    API_ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    DOCS_DIR.mkdir(parents=True, exist_ok=True)

    # Ensure preprocessing splits exist
    if not (PROCESSED_DIR / "flood_train_raw_split.csv").exists():
        from data.generate_datasets import generate_all
        from eda.run_eda import run_eda
        from preprocessing.run_preprocessing import run_preprocessing

        generate_all()
        run_eda()
        run_preprocessing()

    exp1 = run_exp1()
    exp2 = run_exp2()
    exp3 = run_exp3()
    exp4 = run_exp4()
    exp5 = run_exp5()
    exp6 = run_exp6()
    weather_info, _ = train_weather_classifier()

    # Package artifacts into api/artifacts/ AND models/ for zero-downtime compatibility
    artifact_map = {
        EXPERIMENTS_DIR / "Experiment_1_Baseline_GaussianNB" / "model_baseline_gnb.joblib": "flood_baseline_gnb.joblib",
        EXPERIMENTS_DIR / "Experiment_2_LogisticRegression_Scaled" / "model_logistic_regression.joblib": "flood_logreg.joblib",
        EXPERIMENTS_DIR / "Experiment_3_KNN_and_SVM_RBF" / "model_svm_rbf.joblib": "flood_svm.joblib",
        EXPERIMENTS_DIR / "Experiment_4_DecisionTree_and_RandomForest" / "model_random_forest.joblib": "flood_rf.joblib",
        EXPERIMENTS_DIR / "Experiment_5_XGBoost_Tuned_Threshold" / "model_xgboost_tuned.joblib": "flood_xgboost.joblib",
        EXPERIMENTS_DIR / "Experiment_6_Regression_FloodSeverity" / "model_severity_regressor.joblib": "flood_severity_regressor.joblib",
    }
    for src, dst_name in artifact_map.items():
        shutil.copy2(src, API_ARTIFACTS_DIR / dst_name)
        shutil.copy2(src, MODELS_DIR / dst_name)

    with open(PROCESSED_DIR / "preprocessing_summary.json", "r", encoding="utf-8") as f:
        prep_summary = json.load(f)

    all_experiments = [exp1, exp2, exp3, exp4, exp5, exp6]

    # Backward-compatible model_metrics.json enriched with all 6 experiments & regression!
    model_metrics = {
        "dataset_rows": prep_summary["clean_unique_rows"],
        "raw_rows_before_dedup": prep_summary["raw_rows"],
        "train_rows": prep_summary["train_rows"],
        "test_rows": prep_summary["test_rows"],
        "positive_rate": prep_summary["train_positive_rate"],
        "features": prep_summary["processed_features"],
        "models": {
            "xgboost": exp5["metrics"],
            "random_forest": exp4["metrics"],
            "svm_rbf": exp3["metrics"],
            "logistic_regression": exp2["metrics"],
            "baseline_gnb": exp1["metrics"],
        },
        "regression": {
            "target": "flood_depth_m",
            "best_model": exp6["algorithm"],
            "metrics": exp6["metrics"],
            "comparison": exp6["sub_models"],
        },
        "weather_classifier": weather_info,
        "preprocessing_summary": prep_summary,
        "experiments": [
            {
                "experiment_id": e["experiment_id"],
                "title": e["title"],
                "task_type": e["task_type"],
                "algorithm": e["algorithm"],
                "code_file": e["code_file"],
                "model_file": e["model_file"],
                "preprocessing": e["preprocessing"],
                "hyperparameters": e["hyperparameters"],
                "metrics": {k: v for k, v in e["metrics"].items() if k != "feature_importances"},
                "comment": e["comment"],
            }
            for e in all_experiments
        ],
    }

    for target_dir in (API_ARTIFACTS_DIR, MODELS_DIR):
        with open(target_dir / "model_metrics.json", "w", encoding="utf-8") as f:
            json.dump(model_metrics, f, ensure_ascii=False, indent=2)
        with open(target_dir / "experiments_summary.json", "w", encoding="utf-8") as f:
            json.dump({"experiments": all_experiments}, f, ensure_ascii=False, indent=2)

    # Generate Vietnamese Markdown comparison report for Step 4 & Step 5 of the thesis report
    cls_exps = [exp1, exp2, exp3, exp4, exp5]
    md = [
        "# Bảng Tổng hợp & So sánh 6 Thử nghiệm Học máy (Bước 4 & Bước 5)",
        "",
        f"> Tập dữ liệu: `{prep_summary['clean_unique_rows']}` mẫu duy nhất (loại bỏ `{prep_summary['duplicates_removed']}` bản ghi trùng) • "
        f"Chia Stratified 80/20 **trước khi fit tiền xử lý**: Train `{prep_summary['train_rows']}` / Test `{prep_summary['test_rows']}` • "
        f"Tỷ lệ lũ: `{prep_summary['train_positive_rate']*100:.2f}%`.",
        "",
        "## 1. So sánh Bài toán Phân loại — Dự báo Ngập lụt (`flood_occurred`)",
        "| Thử nghiệm | Thuật toán | Tiền xử lý & Đặc trưng | Threshold | Accuracy | Precision | Recall | **F1-Score** | **ROC-AUC** | PR-AUC |",
        "| :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for e in cls_exps:
        m = e["metrics"]
        md.append(
            f"| **{e['experiment_id']}** | `{e['algorithm']}` | {e['preprocessing'][:58]}... | "
            f"{m['threshold']:.2f} | {m['accuracy']*100:.2f}% | {m['precision']:.4f} | {m['recall']:.4f} | "
            f"**{m['f1_score']:.4f}** | **{m['roc_auc']:.4f}** | {m['pr_auc']:.4f} |"
        )

    f1_gain = round((exp5["metrics"]["f1_score"] - exp1["metrics"]["f1_score"]) * 100, 2)
    auc_gain = round((exp5["metrics"]["roc_auc"] - exp1["metrics"]["roc_auc"]) * 100, 2)
    md += [
        "",
        f"**Tiến bộ tổng thể từ Experiment 1 (Baseline) → Experiment 5 (Tuned XGBoost):** "
        f"F1-Score tăng **`+{f1_gain}%`** (`{exp1['metrics']['f1_score']:.4f}` → `{exp5['metrics']['f1_score']:.4f}`), "
        f"ROC-AUC tăng **`+{auc_gain}%`** (`{exp1['metrics']['roc_auc']:.4f}` → `{exp5['metrics']['roc_auc']:.4f}`).",
        "",
        "## 2. So sánh Bài toán Hồi quy — Dự đoán Độ sâu Ngập (`flood_depth_m` — Experiment 6)",
        "| Mô hình Hồi quy | Tiền xử lý | MAE (m) | RMSE (m) | **R² Score** |",
        "| :--- | :--- | ---: | ---: | ---: |",
        f"| `Ridge` (Baseline tuyến tính) | Common + StandardScaler (14 raw features) | {exp6['sub_models']['ridge_baseline']['mae']:.4f} | {exp6['sub_models']['ridge_baseline']['rmse']:.4f} | {exp6['sub_models']['ridge_baseline']['r2']:.4f} |",
        f"| `RandomForestRegressor` | Common + 6 Hydrological FE + K-Means (22 features) | {exp6['sub_models']['random_forest_regressor']['mae']:.4f} | {exp6['sub_models']['random_forest_regressor']['rmse']:.4f} | {exp6['sub_models']['random_forest_regressor']['r2']:.4f} |",
        f"| **`XGBRegressor` (Winner)** | Common + 6 Hydrological FE + K-Means (22 features) | **{exp6['sub_models']['xgboost_regressor']['mae']:.4f}** | **{exp6['sub_models']['xgboost_regressor']['rmse']:.4f}** | **{exp6['sub_models']['xgboost_regressor']['r2']:.4f}** |",
        "",
        "## 3. Chi tiết Tái lập & Bình luận từng Thử nghiệm (Reproducibility Log)",
    ]
    for e in all_experiments:
        md += [
            f"### {e['experiment_id']}: {e['title']}",
            f"- **Bài toán:** {e['task_type']} | **Thuật toán:** `{e['algorithm']}`",
            f"- **File code tái lập:** `{e['code_file']}`",
            f"- **File model đóng gói:** `{e['model_file']}`",
            f"- **Lệnh chạy lại khi vấn đáp:** `python {e['code_file'].replace('ml-service/', '')}`",
            f"- **Siêu tham số chốt:** `{json.dumps(e['hyperparameters'], ensure_ascii=False)}`",
            f"- **Bình luận:** {e['comment']}",
            "",
        ]

    (DOCS_DIR / "experiments_comparison.md").write_text("\n".join(md), encoding="utf-8")
    print(f"\nAll 6 experiments completed & packaged! Summary saved to {DOCS_DIR / 'experiments_comparison.md'}")
    return model_metrics


if __name__ == "__main__":
    run_all()
