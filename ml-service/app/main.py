"""
Backward-compatible ASGI entry point re-exporting api.main so existing commands
(`uvicorn app.main:app`, Dockerfile, start-local.ps1, and pytest) continue working seamlessly.
"""

from api.main import (
    FloodPredictPayload,
    WeatherPredictPayload,
    analyze_cv_batch,
    app,
    assess_disaster_multistage,
    cv_service,
    evaluate_cv_sample,
    evaluate_uploaded_masks,
    flood_service,
    get_experiments,
    get_model_info,
    health,
    list_cv_samples,
    predict_flood,
    predict_severity,
    predict_weather,
)

__all__ = [
    "app",
    "FloodPredictPayload",
    "WeatherPredictPayload",
    "flood_service",
    "cv_service",
    "health",
    "get_model_info",
    "get_experiments",
    "predict_flood",
    "predict_severity",
    "predict_weather",
    "assess_disaster_multistage",
    "list_cv_samples",
    "evaluate_cv_sample",
    "analyze_cv_batch",
    "evaluate_uploaded_masks",
]
