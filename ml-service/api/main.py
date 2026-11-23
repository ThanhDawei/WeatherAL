"""
Step 5: Standalone FastAPI Deployment Entrypoint (.py) inside ml-service/api/
Run directly from ml-service/:
    uvicorn api.main:app --host 127.0.0.1 --port 8000 --reload
or:
    python api/main.py

Endpoints:
1. GET  /health                       - Service health & loaded models
2. GET  /model/info                   - Full benchmark metrics (Classification + Regression + 6 Experiments)
3. GET  /experiments                  - Complete reproducible log of Experiments 1-6
4. POST /predict/flood                - Endpoint 1 (Classification): Raw JSON -> Preprocessing Pipeline -> Flood Risk
5. POST /predict/weather              - Endpoint 2 (Multi-class Classification): Weather Regime (Clear/Cloudy/Rain/Storm)
6. POST /predict/severity             - Endpoint 3 (Regression): Raw JSON -> Estimated Flood Depth (m) & Severity 0-100
7. POST /predict/disaster-assessment  - Endpoint 4 (Multi-Model Composite + 4x Iterative Stress-Test Pipeline)
8. GET/POST /cv/*                     - Endpoint 5 (Image / Multipart): Satellite Flood Damage & IoU Error Analysis
"""

import io
import sys
from pathlib import Path
from typing import Optional
import numpy as np
from fastapi import FastAPI, File, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image
from pydantic import BaseModel, Field

ROOT_DIR = Path(__file__).resolve().parents[1]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from app.cv_evaluator import CvErrorAnalysisService, evaluate_masks
from app.flood_predictor import FloodPredictorService

app = FastAPI(
    title="WeatherAL — Multi-Stage Disaster ML & Computer Vision API",
    version="2.0.0",
    description=(
        "Production ML API với Preprocessing Pipeline đồng nhất Train/Serving:\n"
        "- Classification: Dự báo xác suất lũ (5 Experiments: GaussianNB -> Logistic -> SVM/KNN -> RF+KMeans -> Tuned XGBoost)\n"
        "- Regression: Dự đoán độ sâu ngập (m) (Experiment 6: Ridge -> RF -> XGBRegressor)\n"
        "- Multi-Stage Composite Endpoint: Kết hợp 4 mô hình + K-Means Clustering phụ trợ + Stress-Test lặp 4 kịch bản\n"
        "- Computer Vision (Multipart Image): Đánh giá IoU & Error Analysis ảnh vệ tinh ngập lụt."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

flood_service = FloodPredictorService()
cv_service = CvErrorAnalysisService()


class FloodPredictPayload(BaseModel):
    """
    Accepts RAW meteorological & hydrological JSON inputs.
    Optional sensor fields may be omitted/null -> automatically repaired by the fitted MedianImputer
    inside the saved scikit-learn Pipeline (demonstrating Train/Serving Preprocessing Parity).
    """

    rainfall_mm_h: Optional[float] = Field(default=None, description="Lượng mưa tức thời (mm/h)")
    rainfall_3h_cum_mm: Optional[float] = Field(default=None, description="Lượng mưa tích lũy 3h gần nhất (mm)")
    water_level_ratio: Optional[float] = Field(default=None, description="Tỷ lệ mực nước / ngưỡng nguy hiểm")
    soil_moisture_pct: Optional[float] = Field(default=None, description="Độ ẩm đất (%)")
    humidity_pct: Optional[float] = Field(default=None, description="Độ ẩm không khí (%)")
    temperature_c: Optional[float] = Field(default=None, description="Nhiệt độ không khí (°C)")
    wind_speed_kmh: Optional[float] = Field(default=None, description="Tốc độ gió (km/h)")
    pressure_hpa: Optional[float] = Field(default=None, description="Áp suất khí quyển (hPa)")
    monsoon_intensity: Optional[float] = Field(default=6, ge=1, le=10)
    topography_drainage: Optional[float] = Field(default=5, ge=1, le=10)
    river_management: Optional[float] = Field(default=5, ge=1, le=10)
    deforestation_score: Optional[float] = Field(default=5, ge=1, le=10)
    urbanization_score: Optional[float] = Field(default=6, ge=1, le=10)
    siltation_score: Optional[float] = Field(default=5, ge=1, le=10)
    model_type: str = Field(
        default="xgboost",
        description="Chọn model: xgboost | random_forest | svm_rbf | logistic_regression | baseline_gnb",
    )


class WeatherPredictPayload(BaseModel):
    temp_c: float
    humidity_pct: float
    precipitation_mm: float
    wind_speed_kmh: float
    pressure_hpa: float


@app.get("/health")
def health():
    return {
        "status": "Healthy",
        "service": "WeatherAL.ML.CV",
        "version": "2.0.0",
        "loaded_classifiers": list(flood_service._bundles.keys()),
        "regression_loaded": flood_service._severity_bundle is not None,
        "preprocessing_parity": True,
    }


@app.get("/model/info")
def get_model_info():
    return flood_service.get_model_info()


@app.get("/experiments")
def get_experiments():
    return flood_service.get_experiments_summary()


@app.post("/predict/flood")
def predict_flood(payload: FloodPredictPayload):
    return flood_service.predict_flood(payload.model_dump())


@app.post("/predict/severity")
def predict_severity(payload: FloodPredictPayload):
    return flood_service.predict_severity(payload.model_dump())


@app.post("/predict/weather")
def predict_weather(payload: WeatherPredictPayload):
    return flood_service.predict_weather(payload.model_dump())


@app.post("/predict/disaster-assessment")
def assess_disaster_multistage(payload: FloodPredictPayload):
    return flood_service.assess_disaster_multistage(payload.model_dump())


@app.get("/cv/samples")
def list_cv_samples():
    return cv_service.list_samples()


@app.get("/cv/evaluate/{tile_id}")
def evaluate_cv_sample(
    tile_id: str,
    threshold: Optional[float] = Query(default=None, ge=0.05, le=0.95),
):
    try:
        return cv_service.evaluate_sample(tile_id, threshold=threshold)
    except FileNotFoundError as ex:
        raise HTTPException(status_code=404, detail=str(ex))


@app.get("/cv/analyze-batch")
def analyze_cv_batch():
    return cv_service.analyze_batch()


@app.post("/cv/evaluate-upload")
async def evaluate_uploaded_masks(
    ground_truth: UploadFile = File(...),
    predicted_mask: UploadFile = File(...),
    post_image: Optional[UploadFile] = File(default=None),
):
    gt_bytes = await ground_truth.read()
    pred_bytes = await predicted_mask.read()

    gt_img = Image.open(io.BytesIO(gt_bytes)).convert("L")
    pred_img = Image.open(io.BytesIO(pred_bytes)).convert("L").resize(gt_img.size, Image.NEAREST)

    gt_bool = (np.array(gt_img) > 127).astype(np.uint8)
    pred_bool = (np.array(pred_img) > 127).astype(np.uint8)

    post_rgb = None
    if post_image is not None:
        post_bytes = await post_image.read()
        post_rgb = np.array(Image.open(io.BytesIO(post_bytes)).convert("RGB").resize(gt_img.size))

    analysis = evaluate_masks(gt_bool=gt_bool, pred_bool=pred_bool, post_rgb=post_rgb)
    return {
        "tile_id": "custom_upload",
        "region_name": "Uploaded Satellite Tile",
        "detector_name": "Custom-Uploaded-Detector-Mask",
        **analysis,
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("api.main:app", host="127.0.0.1", port=8000, reload=False)
