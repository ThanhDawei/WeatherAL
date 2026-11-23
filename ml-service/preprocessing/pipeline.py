"""
Step 3: Shared Preprocessing Pipeline (Common vs Model-Specific) used identically
during Training (Experiments 1-6) AND Production Inference (FastAPI endpoints).

Crucial ML Engineering Rule enforced here:
- Every fitted artifact (.joblib) wraps the COMPLETE scikit-learn Pipeline
  (Sanitizer -> Median Imputer -> Quantile Winsorizer -> Feature Engineering ->
   Auxiliary KMeans Cluster -> Optional Scaler -> Estimator).
- Raw JSON arriving at the FastAPI endpoint passes through the EXACT fitted
  transformers learned on the training fold -> zero train/serving skew & zero data leakage.
"""

from __future__ import annotations
from typing import Optional
import numpy as np
import pandas as pd
from sklearn.base import BaseEstimator, TransformerMixin
from sklearn.cluster import KMeans
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import RobustScaler, StandardScaler

RAW_FLOOD_FEATURES = [
    "rainfall_mm_h",
    "rainfall_3h_cum_mm",
    "water_level_ratio",
    "soil_moisture_pct",
    "humidity_pct",
    "temperature_c",
    "wind_speed_kmh",
    "pressure_hpa",
    "monsoon_intensity",
    "topography_drainage",
    "river_management",
    "deforestation_score",
    "urbanization_score",
    "siltation_score",
]

ENGINEERED_FEATURES = [
    "rain_intensity_ratio",
    "hydro_stress_index",
    "water_overflow_margin",
    "pressure_drop_hpa",
    "drainage_deficit",
    "env_vulnerability",
]

CLUSTER_FEATURES = [
    "risk_cluster_id",
    "cluster_flood_prior",
]

WEATHER_FEATURES = [
    "temp_c",
    "humidity_pct",
    "precipitation_mm",
    "wind_speed_kmh",
    "pressure_hpa",
]

PHYSICAL_VALID_RANGES = {
    "rainfall_mm_h": (0.0, 250.0),
    "rainfall_3h_cum_mm": (0.0, 450.0),
    "water_level_ratio": (0.0, 2.2),
    "soil_moisture_pct": (0.0, 100.0),
    "humidity_pct": (0.0, 100.0),
    "temperature_c": (-10.0, 52.0),
    "wind_speed_kmh": (0.0, 220.0),
    "pressure_hpa": (880.0, 1050.0),
    "monsoon_intensity": (1.0, 10.0),
    "topography_drainage": (1.0, 10.0),
    "river_management": (1.0, 10.0),
    "deforestation_score": (1.0, 10.0),
    "urbanization_score": (1.0, 10.0),
    "siltation_score": (1.0, 10.0),
}

CLUSTER_LABELS = {
    0: "Cụm 0 — Khí tượng ổn định (Rủi ro nền thấp)",
    1: "Cụm 1 — Mưa ẩm trung bình (Theo dõi tiêu thoát)",
    2: "Cụm 2 — Áp lực thủy văn cao (Nguy cơ ngập cục bộ)",
    3: "Cụm 3 — Tổ hợp bão & tràn lưu vực (Rủi ro lũ rất cao)",
}


def inspect_raw_input_quality(raw_payload: dict) -> dict:
    """Inspect a raw API request BEFORE preprocessing to report imputed/sanitized fields transparently."""
    missing_fields = []
    sanitized_fields = []
    for col in RAW_FLOOD_FEATURES:
        val = raw_payload.get(col)
        if val is None or (isinstance(val, float) and np.isnan(val)):
            missing_fields.append(col)
        else:
            lo, hi = PHYSICAL_VALID_RANGES[col]
            if float(val) < lo or float(val) > hi:
                sanitized_fields.append({"field": col, "raw_value": float(val), "valid_range": [lo, hi]})
    return {
        "missing_fields_imputed": missing_fields,
        "out_of_range_fields_sanitized": sanitized_fields,
    }


class RawInputAlignerAndSanitizer(BaseEstimator, TransformerMixin):
    """
    Common Step 3.1: Align columns to exact RAW_FLOOD_FEATURES order and convert
    physically impossible sensor glitches into NaN (so MedianImputer repairs them).
    """

    def __init__(self, sanitize_glitches: bool = True):
        self.sanitize_glitches = sanitize_glitches

    def fit(self, X, y=None):
        self.feature_names_in_ = list(RAW_FLOOD_FEATURES)
        self.is_fitted_ = True
        return self

    def transform(self, X):
        if isinstance(X, pd.DataFrame):
            df = X.copy()
        else:
            df = pd.DataFrame(X, columns=RAW_FLOOD_FEATURES)

        out = pd.DataFrame(index=df.index)
        for col in RAW_FLOOD_FEATURES:
            if col in df.columns:
                series = pd.to_numeric(df[col], errors="coerce").astype(float)
            else:
                series = pd.Series(np.nan, index=df.index, dtype=float)

            if self.sanitize_glitches and col in PHYSICAL_VALID_RANGES:
                lo, hi = PHYSICAL_VALID_RANGES[col]
                if col == "humidity_pct":
                    # Slight overshoot like 101-105% clipped; severe sensor fault >105% -> NaN for imputation
                    series = series.where((series >= lo) & (series <= 105.0), np.nan)
                    series = series.clip(lo, hi)
                else:
                    series = series.where((series >= lo) & (series <= hi), np.nan)

            out[col] = series

        return out.to_numpy(dtype=float)

    def get_feature_names_out(self, input_features=None):
        return np.array(RAW_FLOOD_FEATURES, dtype=object)


class QuantileWinsorizer(BaseEstimator, TransformerMixin):
    """
    Common Step 3.2: Cap extreme statistical outliers using quantile bounds learned ONLY on train data.
    """

    def __init__(self, lower_q: float = 0.005, upper_q: float = 0.995, enabled: bool = True):
        self.lower_q = lower_q
        self.upper_q = upper_q
        self.enabled = enabled

    def fit(self, X, y=None):
        arr = np.asarray(X, dtype=float)
        self.lower_bounds_ = np.nanquantile(arr, self.lower_q, axis=0)
        self.upper_bounds_ = np.nanquantile(arr, self.upper_q, axis=0)
        self.is_fitted_ = True
        return self

    def transform(self, X):
        arr = np.asarray(X, dtype=float)
        if not self.enabled:
            return arr
        return np.clip(arr, self.lower_bounds_, self.upper_bounds_)


class HydrologicalFeatureEngineer(BaseEstimator, TransformerMixin):
    """
    Common Step 3.3: Domain-driven hydrological interaction features derived from the 14 raw features.
    """

    def __init__(self, enabled: bool = True):
        self.enabled = enabled

    def fit(self, X, y=None):
        self.is_fitted_ = True
        return self

    def transform(self, X):
        arr = np.asarray(X, dtype=float)
        if not self.enabled:
            return arr

        rain_1h = arr[:, 0]
        rain_3h = arr[:, 1]
        water_ratio = arr[:, 2]
        soil_moist = arr[:, 3]
        pressure = arr[:, 7]
        monsoon = arr[:, 8]
        drainage = arr[:, 9]
        river_mgmt = arr[:, 10]
        defor = arr[:, 11]
        urban = arr[:, 12]
        silt = arr[:, 13]

        rain_intensity_ratio = rain_1h / (rain_3h + 1.0)
        hydro_stress_index = water_ratio * (soil_moist / 100.0)
        water_overflow_margin = np.maximum(0.0, water_ratio - 0.82)
        pressure_drop_hpa = np.maximum(0.0, 1013.25 - pressure)
        drainage_deficit = rain_3h / (drainage + river_mgmt + 2.0)
        env_vulnerability = (monsoon + defor + urban + silt) - (drainage + river_mgmt)

        extra = np.column_stack([
            rain_intensity_ratio,
            hydro_stress_index,
            water_overflow_margin,
            pressure_drop_hpa,
            drainage_deficit,
            env_vulnerability,
        ])
        return np.hstack([arr, extra])

    def get_feature_names_out(self, input_features=None):
        base = list(RAW_FLOOD_FEATURES)
        if self.enabled:
            return np.array(base + ENGINEERED_FEATURES, dtype=object)
        return np.array(base, dtype=object)


class KMeansRiskClusterTransformer(BaseEstimator, TransformerMixin):
    """
    Auxiliary Clustering Step (Un-supervised K-Means -> Ordered Risk Regime Pseudo-Labels):
    Learns 4 hydrological-meteorological clusters on train features and ranks clusters
    by empirical flood intensity (0 = calmest -> 3 = highest flood risk), appending
    [risk_cluster_id, cluster_flood_prior] as auxiliary features for downstream models.
    """

    def __init__(self, n_clusters: int = 4, random_state: int = 42, enabled: bool = True):
        self.n_clusters = n_clusters
        self.random_state = random_state
        self.enabled = enabled

    def fit(self, X, y=None):
        arr = np.asarray(X, dtype=float)
        self.is_fitted_ = True
        if not self.enabled:
            self.remap_ = {}
            self.cluster_priors_ = {}
            return self

        self.scaler_ = StandardScaler()
        X_scaled = self.scaler_.fit_transform(arr)
        self.kmeans_ = KMeans(n_clusters=self.n_clusters, n_init=10, random_state=self.random_state)
        raw_labels = self.kmeans_.fit_predict(X_scaled)

        # Order clusters cleanly from lowest risk (0) to highest risk (n_clusters - 1)
        if y is not None:
            y_arr = np.asarray(y, dtype=float)
            # If y is binary classification or continuous depth, mean(y) orders risk monotonically
            cluster_scores = {
                c: float(y_arr[raw_labels == c].mean()) if np.any(raw_labels == c) else 0.0
                for c in range(self.n_clusters)
            }
        else:
            # Fallback unsupervised ordering by combined rain + water level ratio
            proxy = arr[:, 2] + arr[:, 0] / 100.0
            cluster_scores = {
                c: float(proxy[raw_labels == c].mean()) if np.any(raw_labels == c) else 0.0
                for c in range(self.n_clusters)
            }

        ordered_old_ids = [c for c, _ in sorted(cluster_scores.items(), key=lambda kv: kv[1])]
        self.remap_ = {old_id: new_id for new_id, old_id in enumerate(ordered_old_ids)}
        self.cluster_priors_ = {
            new_id: round(cluster_scores[old_id], 4)
            for new_id, old_id in enumerate(ordered_old_ids)
        }
        return self

    def predict_cluster_info(self, X) -> list[dict]:
        arr = np.asarray(X, dtype=float)
        if not self.enabled:
            return [{"cluster_id": -1, "cluster_label": "Disabled", "cluster_prior": 0.0} for _ in range(len(arr))]
        raw_ids = self.kmeans_.predict(self.scaler_.transform(arr))
        infos = []
        for rid in raw_ids:
            cid = self.remap_[int(rid)]
            infos.append({
                "cluster_id": cid,
                "cluster_label": CLUSTER_LABELS.get(cid, f"Cluster {cid}"),
                "cluster_prior": self.cluster_priors_[cid],
            })
        return infos

    def transform(self, X):
        arr = np.asarray(X, dtype=float)
        if not self.enabled:
            return arr
        raw_ids = self.kmeans_.predict(self.scaler_.transform(arr))
        mapped_ids = np.array([self.remap_[int(r)] for r in raw_ids], dtype=float)
        priors = np.array([self.cluster_priors_[int(cid)] for cid in mapped_ids], dtype=float)
        return np.hstack([arr, np.column_stack([mapped_ids, priors])])


def build_flood_preprocessor(
    sanitize_glitches: bool = True,
    winsorize: bool = True,
    feature_engineering: bool = True,
    kmeans_clustering: bool = True,
    scaler: Optional[str] = None,
) -> tuple[Pipeline, list[str]]:
    """
    Constructs a leak-free scikit-learn preprocessing Pipeline separating:
    - Common Preprocessing: Sanitizer -> MedianImputer -> Winsorizer -> FeatureEngineer -> KMeansCluster
    - Model-Specific Preprocessing: optional StandardScaler / RobustScaler for linear, KNN, SVM models
    """
    steps = [
        ("sanitizer", RawInputAlignerAndSanitizer(sanitize_glitches=sanitize_glitches)),
        ("imputer", SimpleImputer(strategy="median")),
        ("winsorizer", QuantileWinsorizer(lower_q=0.005, upper_q=0.995, enabled=winsorize)),
        ("feature_engineer", HydrologicalFeatureEngineer(enabled=feature_engineering)),
        ("risk_cluster", KMeansRiskClusterTransformer(n_clusters=4, random_state=42, enabled=kmeans_clustering)),
    ]

    if scaler == "standard":
        steps.append(("scaler", StandardScaler()))
    elif scaler == "robust":
        steps.append(("scaler", RobustScaler()))

    feature_names = list(RAW_FLOOD_FEATURES)
    if feature_engineering:
        feature_names += ENGINEERED_FEATURES
    if kmeans_clustering:
        feature_names += CLUSTER_FEATURES

    return Pipeline(steps), feature_names
