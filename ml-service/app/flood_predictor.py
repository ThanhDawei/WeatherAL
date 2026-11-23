"""
Unified ML Inference Service loading full scikit-learn Pipelines (Preprocessing + Model)
packaged from Experiments 1-6.

Guarantees 100% Train/Serving Preprocessing Parity:
- Raw JSON arriving from API users passes through the EXACT fitted Sanitizer, MedianImputer,
  QuantileWinsorizer, HydrologicalFeatureEngineer, KMeansRiskClusterTransformer, and Scaler
  before reaching the estimator.
"""

from __future__ import annotations
import json
import sys
from pathlib import Path
import joblib
import numpy as np
import pandas as pd

ROOT_DIR = Path(__file__).resolve().parents[1]
API_ARTIFACTS_DIR = ROOT_DIR / "api" / "artifacts"
MODELS_DIR = ROOT_DIR / "models"

if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from preprocessing.pipeline import RAW_FLOOD_FEATURES, WEATHER_FEATURES, inspect_raw_input_quality


class FloodPredictorService:
    def __init__(self):
        self._bundles: dict[str, dict] = {}
        self._severity_bundle: dict | None = None
        self._weather_bundle: dict | None = None
        self._metrics: dict = {}
        self._experiments_summary: dict = {}
        self.ensure_loaded()

    def _resolve_artifact(self, filename: str) -> Path:
        p1 = API_ARTIFACTS_DIR / filename
        if p1.exists():
            return p1
        return MODELS_DIR / filename

    def ensure_loaded(self):
        required = [
            "flood_xgboost.joblib",
            "flood_rf.joblib",
            "flood_severity_regressor.joblib",
            "weather_rf.joblib",
            "model_metrics.json",
        ]
        if not all(self._resolve_artifact(f).exists() for f in required):
            from experiments.run_all_experiments import run_all
            run_all()

        model_files = {
            "xgboost": "flood_xgboost.joblib",
            "random_forest": "flood_rf.joblib",
            "svm_rbf": "flood_svm.joblib",
            "logistic_regression": "flood_logreg.joblib",
            "baseline_gnb": "flood_baseline_gnb.joblib",
        }
        for key, fname in model_files.items():
            path = self._resolve_artifact(fname)
            if path.exists():
                self._bundles[key] = joblib.load(path)

        self._severity_bundle = joblib.load(self._resolve_artifact("flood_severity_regressor.joblib"))
        self._weather_bundle = joblib.load(self._resolve_artifact("weather_rf.joblib"))

        with open(self._resolve_artifact("model_metrics.json"), "r", encoding="utf-8") as f:
            self._metrics = json.load(f)

        exp_path = self._resolve_artifact("experiments_summary.json")
        if exp_path.exists():
            with open(exp_path, "r", encoding="utf-8") as f:
                self._experiments_summary = json.load(f)

    def get_model_info(self) -> dict:
        return self._metrics

    def get_experiments_summary(self) -> dict:
        return self._experiments_summary or {"experiments": self._metrics.get("experiments", [])}

    def _to_raw_flood_df(self, payload: dict) -> pd.DataFrame:
        row = {}
        for feat in RAW_FLOOD_FEATURES:
            val = payload.get(feat, None)
            row[feat] = np.nan if val is None else float(val)
        return pd.DataFrame([row], columns=RAW_FLOOD_FEATURES)

    def _extract_cluster_info(self, pipeline, X_raw: pd.DataFrame) -> dict:
        preproc = pipeline.named_steps.get("preprocessor")
        if preproc is None or "risk_cluster" not in preproc.named_steps:
            return {"cluster_id": -1, "cluster_label": "Không bật K-Means ở thử nghiệm này", "cluster_prior": 0.0}
        cluster_step = preproc.named_steps["risk_cluster"]
        if not getattr(cluster_step, "enabled", False):
            return {"cluster_id": -1, "cluster_label": "Không bật K-Means ở thử nghiệm này", "cluster_prior": 0.0}

        # Transform up to feature_engineer before calling predict_cluster_info
        arr = X_raw
        for step_name in ("sanitizer", "imputer", "winsorizer", "feature_engineer"):
            arr = preproc.named_steps[step_name].transform(arr)
        return cluster_step.predict_cluster_info(arr)[0]

    def _extract_top_factors(self, bundle: dict, X_raw: pd.DataFrame) -> list[dict]:
        pipeline = bundle["pipeline"]
        model = pipeline.named_steps["model"]
        features = bundle.get("features", RAW_FLOOD_FEATURES)

        # Evaluate transformed feature vector (pre-scaler when possible, or final preprocessed values)
        preproc = pipeline.named_steps["preprocessor"]
        transformed = preproc.transform(X_raw)[0]

        if hasattr(model, "feature_importances_"):
            weights = [float(v) for v in model.feature_importances_]
        elif hasattr(model, "coef_"):
            coefs = np.abs(model.coef_[0])
            total = float(coefs.sum()) or 1.0
            weights = [float(v / total) for v in coefs]
        else:
            weights = [1.0 / len(features)] * len(features)

        ranked = sorted(
            zip(features, transformed, weights),
            key=lambda item: item[2],
            reverse=True,
        )[:5]
        return [
            {"feature": feat, "value": round(float(val), 3), "importance": round(float(imp), 4)}
            for feat, val, imp in ranked
        ]

    def _resolve_model_key(self, model_choice: str) -> str:
        choice = (model_choice or "xgboost").lower().strip()
        aliases = {
            "xgb": "xgboost",
            "xgboost": "xgboost",
            "rf": "random_forest",
            "random_forest": "random_forest",
            "randomforest": "random_forest",
            "svm": "svm_rbf",
            "svm_rbf": "svm_rbf",
            "lr": "logistic_regression",
            "logreg": "logistic_regression",
            "logistic_regression": "logistic_regression",
            "gnb": "baseline_gnb",
            "baseline": "baseline_gnb",
            "baseline_gnb": "baseline_gnb",
        }
        key = aliases.get(choice, "xgboost")
        return key if key in self._bundles else "xgboost"

    def predict_flood(self, payload: dict) -> dict:
        key = self._resolve_model_key(payload.get("model_type", "xgboost"))
        bundle = self._bundles[key]
        pipeline = bundle["pipeline"]
        threshold = float(bundle.get("threshold", 0.50))

        quality_report = inspect_raw_input_quality(payload)
        X_raw = self._to_raw_flood_df(payload)

        prob = float(pipeline.predict_proba(X_raw)[0, 1])
        will_flood = prob >= threshold
        risk_level = (
            "Severe" if prob >= 0.80 else
            "High" if prob >= max(0.55, threshold) else
            "Moderate" if prob >= 0.30 else
            "Low"
        )

        return {
            "flood_probability": round(prob, 4),
            "risk_level": risk_level,
            "will_flood": will_flood,
            "threshold_used": round(threshold, 3),
            "model_used": bundle.get("model_name", key),
            "experiment_id": bundle.get("experiment_id", "Experiment_5"),
            "pipeline_applied": True,
            "preprocessing_audit": quality_report,
            "risk_cluster": self._extract_cluster_info(pipeline, X_raw),
            "top_factors": self._extract_top_factors(bundle, X_raw),
        }

    def predict_severity(self, payload: dict) -> dict:
        bundle = self._severity_bundle
        pipeline = bundle["pipeline"]
        quality_report = inspect_raw_input_quality(payload)
        X_raw = self._to_raw_flood_df(payload)

        depth = float(np.clip(pipeline.predict(X_raw)[0], 0.0, 5.0))
        severity_score = round(min(100.0, (depth / 3.2) * 100.0), 1)

        if depth < 0.18:
            level = "None (Không ngập)"
        elif depth < 0.55:
            level = "Shallow (Ngập nông 0.18–0.55m)"
        elif depth < 1.25:
            level = "Moderate (Ngập trung bình 0.55–1.25m)"
        elif depth < 2.20:
            level = "Deep (Ngập sâu nguy hiểm 1.25–2.20m)"
        else:
            level = "Extreme (Ngập đặc biệt nghiêm trọng >2.20m)"

        return {
            "estimated_flood_depth_m": round(depth, 3),
            "severity_score_0_100": severity_score,
            "inundation_level": level,
            "model_used": bundle.get("model_name", "XGBRegressor"),
            "experiment_id": bundle.get("experiment_id", "Experiment_6"),
            "pipeline_applied": True,
            "preprocessing_audit": quality_report,
        }

    def predict_weather(self, payload: dict) -> dict:
        pipeline = self._weather_bundle["pipeline"]
        features = self._weather_bundle["features"]
        row = {feat: (np.nan if payload.get(feat) is None else float(payload.get(feat))) for feat in features}
        X = pd.DataFrame([row], columns=features)
        probs = pipeline.predict_proba(X)[0]
        classes = pipeline.named_steps["model"].classes_
        idx = int(probs.argmax())
        prob_map = {str(c): round(float(p), 4) for c, p in zip(classes, probs)}
        return {
            "predicted_weather": str(classes[idx]),
            "confidence": round(float(probs[idx]), 4),
            "probabilities": prob_map,
        }

    def assess_disaster_multistage(self, payload: dict) -> dict:
        """
        Composite Multi-Model + Iterative Stress-Test Assessment Endpoint:
        Demonstrates non-monolithic ML system design:
        - Stage 1: Raw input audit & unified preprocessing pipeline
        - Stage 2: Model 1 (Weather Regime Classifier) -> storm probability
        - Stage 3: Model 2 (K-Means Risk Clustering) -> hydrological regime cluster
        - Stage 4: Model 3 (Best Flood Classifier - Tuned XGBoost) -> flood risk probability
        - Stage 5: Model 4 (Flood Severity Regressor - XGBRegressor) -> estimated flood depth (m)
        - Stage 6: Iterative 4-pass Stress-Test Loop (+0%, +20%, +40%, +60% rain/water surge)
                   calling Classifier + Regressor repeatedly to compute escalation curve & actions.
        """
        # Stage 1 & 2: Weather Regime Classifier
        weather_res = self.predict_weather({
            "temp_c": payload.get("temperature_c", 26.0),
            "humidity_pct": payload.get("humidity_pct", 75.0),
            "precipitation_mm": payload.get("rainfall_mm_h", 0.0),
            "wind_speed_kmh": payload.get("wind_speed_kmh", 12.0),
            "pressure_hpa": payload.get("pressure_hpa", 1012.0),
        })
        storm_prob = float(weather_res["probabilities"].get("Storm", 0.0))

        # Stage 3 & 4: Flood Classifier (includes K-Means Cluster & Preprocessing Audit)
        flood_res = self.predict_flood({**payload, "model_type": "xgboost"})

        # Stage 5: Flood Severity Regressor
        severity_res = self.predict_severity(payload)

        # Stage 6: Iterative 4-scenario Stress-Test (multi-call aggregation!)
        multipliers = [
            ("Hiện tại (+0%)", 1.00),
            ("Mưa/Nước tăng +20%", 1.20),
            ("Mưa/Nước tăng +40%", 1.40),
            ("Cực đoan +60%", 1.60),
        ]
        escalation_curve = []
        base_rain = float(payload.get("rainfall_mm_h") or 0.0)
        base_rain3h = float(payload.get("rainfall_3h_cum_mm") or 0.0)
        base_water = float(payload.get("water_level_ratio") or 0.5)
        base_soil = float(payload.get("soil_moisture_pct") or 50.0)
        base_wind = float(payload.get("wind_speed_kmh") or 12.0)

        for label, mult in multipliers:
            sim_payload = {
                **payload,
                "rainfall_mm_h": min(240.0, round(base_rain * mult, 2)),
                "rainfall_3h_cum_mm": min(440.0, round(base_rain3h * mult, 2)),
                "water_level_ratio": min(2.0, round(base_water * (1.0 + (mult - 1.0) * 0.65), 3)),
                "soil_moisture_pct": min(99.5, round(base_soil * (1.0 + (mult - 1.0) * 0.25), 2)),
                "wind_speed_kmh": min(190.0, round(base_wind * (1.0 + (mult - 1.0) * 0.45), 2)),
            }
            sim_cls = self.predict_flood({**sim_payload, "model_type": "xgboost"})
            sim_reg = self.predict_severity(sim_payload)
            escalation_curve.append({
                "scenario": label,
                "multiplier": mult,
                "flood_probability": sim_cls["flood_probability"],
                "will_flood": sim_cls["will_flood"],
                "estimated_flood_depth_m": sim_reg["estimated_flood_depth_m"],
            })

        # Synthesize overall alert level & concrete downstream recommendations
        prob = flood_res["flood_probability"]
        depth = severity_res["estimated_flood_depth_m"]
        next_step_prob = escalation_curve[1]["flood_probability"]

        if prob >= 0.80 or depth >= 1.25 or (storm_prob >= 0.65 and prob >= 0.60):
            overall_level = "EMERGENCY"
            recommendations = [
                "Kích hoạt cảnh báo khẩn cấp cấp độ Đỏ qua SignalR Dashboard và hệ thống truyền thanh/SMS địa phương.",
                f"Dự báo độ sâu ngập ước tính ~{depth:.2f}m: triển khai sơ tán dân vùng trũng thấp và cắt điện khu vực ngập sâu.",
                "Kiểm tra vận hành điều tiết xả lũ hồ chứa thượng nguồn và chuẩn bị xuồng cứu hộ.",
            ]
        elif prob >= flood_res["threshold_used"] or depth >= 0.55:
            overall_level = "WARNING"
            recommendations = [
                f"Kích hoạt cảnh báo sớm (Xác suất lũ {prob*100:.1f}%, độ sâu dự kiến ~{depth:.2f}m).",
                "Thông báo người dân kê cao tài sản, khơi thông cống thoát nước và hạn chế đi qua ngầm tràn.",
                "Tăng tần suất lấy mẫu trạm IoT lên 1 phút/lần để theo dõi sát mực nước.",
            ]
        elif next_step_prob >= 0.55:
            overall_level = "WATCH"
            recommendations = [
                f"Hiện tại chưa ngập ({prob*100:.1f}%), nhưng Stress-Test +20% mưa đẩy xác suất lũ lên {next_step_prob*100:.1f}%.",
                "Đưa lưu vực vào chế độ trực ban theo dõi (Watch) trong 3 giờ tới.",
            ]
        else:
            overall_level = "SAFE"
            recommendations = [
                "Tình trạng khí tượng thủy văn ổn định; duy trì chế độ giám sát tự động bình thường.",
            ]

        return {
            "overall_alert_level": overall_level,
            "pipeline_stages_executed": [
                "1. Raw Input Sanitizer + Median Imputer + Quantile Winsorizer + 6 Hydrological Features",
                "2. Weather Regime Classifier (RandomForest - 4 classes)",
                "3. Auxiliary K-Means Risk Clustering (4 hydrological stress regimes)",
                "4. Flood Binary Classifier (Experiment 5 - Tuned XGBoost + OOF Threshold)",
                "5. Flood Depth Regressor (Experiment 6 - XGBRegressor in meters)",
                "6. 4x Iterative Stress-Test Sensitivity Loop (+0% / +20% / +40% / +60%)",
            ],
            "preprocessing_audit": flood_res["preprocessing_audit"],
            "stage_weather": weather_res,
            "stage_clustering": flood_res["risk_cluster"],
            "stage_flood_classification": {
                "flood_probability": flood_res["flood_probability"],
                "will_flood": flood_res["will_flood"],
                "risk_level": flood_res["risk_level"],
                "threshold_used": flood_res["threshold_used"],
                "model_used": flood_res["model_used"],
                "top_factors": flood_res["top_factors"],
            },
            "stage_flood_regression": {
                "estimated_flood_depth_m": severity_res["estimated_flood_depth_m"],
                "severity_score_0_100": severity_res["severity_score_0_100"],
                "inundation_level": severity_res["inundation_level"],
                "model_used": severity_res["model_used"],
            },
            "stage_stress_test_4x": escalation_curve,
            "downstream_recommendations": recommendations,
        }
