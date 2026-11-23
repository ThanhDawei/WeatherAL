import numpy as np

from api.main import (
    FloodPredictPayload,
    WeatherPredictPayload,
    analyze_cv_batch,
    assess_disaster_multistage,
    evaluate_cv_sample,
    get_experiments,
    get_model_info,
    health,
    list_cv_samples,
    predict_flood,
    predict_severity,
    predict_weather,
)
from app.cv_evaluator import evaluate_masks


def test_iou_exact_math():
    gt = np.array([
        [1, 1, 0, 0],
        [1, 1, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
    ], dtype=np.uint8)
    pred = np.array([
        [1, 1, 1, 0],
        [1, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0],
    ], dtype=np.uint8)
    # TP=3, FP=1, FN=1 => IoU = 3 / (3 + 1 + 1) = 0.6
    res = evaluate_masks(gt, pred)
    assert res["metrics"]["iou"] == 0.6
    assert res["confusion_pixels"]["tp"] == 3
    assert res["confusion_pixels"]["fp"] == 1
    assert res["confusion_pixels"]["fn"] == 1


def test_ml_endpoints_pipeline_parity_and_multistage():
    h = health()
    assert h["status"] == "Healthy"
    assert h["preprocessing_parity"] is True
    assert h["regression_loaded"] is True
    assert "xgboost" in h["loaded_classifiers"]

    info = get_model_info()
    assert info["models"]["xgboost"]["roc_auc"] > 0.85
    assert info["models"]["random_forest"]["roc_auc"] > 0.85
    assert info["regression"]["metrics"]["r2"] > 0.70
    assert len(info["experiments"]) == 6

    exps = get_experiments()
    assert len(exps["experiments"]) == 6

    # High-risk flood sample across multiple models
    severe_payload = FloodPredictPayload(
        rainfall_mm_h=85.0,
        rainfall_3h_cum_mm=220.0,
        water_level_ratio=1.18,
        soil_moisture_pct=92.0,
        humidity_pct=96.0,
        temperature_c=24.0,
        wind_speed_kmh=68.0,
        pressure_hpa=988.0,
        monsoon_intensity=9,
        topography_drainage=3,
        river_management=4,
        deforestation_score=7,
        urbanization_score=8,
        siltation_score=7,
        model_type="xgboost",
    )
    pred = predict_flood(severe_payload)
    assert pred["flood_probability"] > 0.70
    assert pred["will_flood"] is True
    assert pred["pipeline_applied"] is True
    assert pred["risk_cluster"]["cluster_id"] in (0, 1, 2, 3)

    # Test Train/Serving Preprocessing Parity with missing & out-of-range raw sensor glitches!
    dirty_raw_payload = FloodPredictPayload(
        rainfall_mm_h=480.0,  # out-of-range gauge glitch (>250) -> sanitized & imputed
        rainfall_3h_cum_mm=160.0,
        water_level_ratio=0.95,
        soil_moisture_pct=None,  # missing -> imputed by fitted MedianImputer
        humidity_pct=130.0,  # >105 fault -> sanitized & imputed
        temperature_c=25.0,
        wind_speed_kmh=42.0,
        pressure_hpa=None,  # missing -> imputed
        model_type="logistic_regression",
    )
    dirty_pred = predict_flood(dirty_raw_payload)
    assert 0.0 <= dirty_pred["flood_probability"] <= 1.0
    assert "soil_moisture_pct" in dirty_pred["preprocessing_audit"]["missing_fields_imputed"]
    assert len(dirty_pred["preprocessing_audit"]["out_of_range_fields_sanitized"]) >= 2

    # Regression Endpoint (/predict/severity)
    sev = predict_severity(severe_payload)
    assert sev["estimated_flood_depth_m"] > 0.6
    assert 0.0 <= sev["severity_score_0_100"] <= 100.0

    # Multi-Stage Composite Endpoint (/predict/disaster-assessment: 4 models + 4x stress test)
    composite = assess_disaster_multistage(severe_payload)
    assert composite["overall_alert_level"] in ("EMERGENCY", "WARNING")
    assert len(composite["pipeline_stages_executed"]) == 6
    assert len(composite["stage_stress_test_4x"]) == 4
    assert composite["stage_weather"]["predicted_weather"] == "Storm"
    assert composite["stage_flood_regression"]["estimated_flood_depth_m"] > 0.5
    assert len(composite["downstream_recommendations"]) >= 1

    # Weather Classifier Endpoint
    w_pred = predict_weather(WeatherPredictPayload(
        temp_c=23.0,
        humidity_pct=96.0,
        precipitation_mm=65.0,
        wind_speed_kmh=70.0,
        pressure_hpa=990.0,
    ))
    assert w_pred["predicted_weather"] == "Storm"

    # CV IoU Error Analysis Endpoints
    samples = list_cv_samples()
    assert len(samples) == 6

    single = evaluate_cv_sample("tile_03_mekong_canopy_delta", threshold=None)
    assert "Tán cây" in single["error_analysis"]["primary_fn_cause"]

    tuned = evaluate_cv_sample("tile_01_hue_urban_overflow", threshold=0.45)
    assert 0.0 < tuned["metrics"]["iou"] <= 1.0

    batch = analyze_cv_batch()
    assert batch["total_tiles"] == 6
    assert 0.0 < batch["mean_iou"] < 1.0
