export type StationStatus = 'Safe' | 'Warning' | 'Critical' | 'Offline';
export type AlertSeverity = 'Info' | 'Warning' | 'Critical' | 'Emergency';
export type AlertStatus = 'Active' | 'Acknowledged' | 'Resolved';
export type SimulationScenario = 'Normal' | 'HeavyRain' | 'FlashFlood' | 'Heatwave' | 'CsvReplay';

export interface StationDto {
  id: string;
  stationCode: string;
  name: string;
  region: string;
  riverBasin: string;
  latitude: number;
  longitude: number;
  warningWaterLevelMeters: number;
  dangerWaterLevelMeters: number;
  warningRainfallMmPerHour: number;
  dangerRainfallMmPerHour: number;
  monsoonIntensity: number;
  topographyDrainage: number;
  riverManagement: number;
  deforestationScore: number;
  urbanizationScore: number;
  siltationScore: number;
  status: StationStatus;
  lastReadingAt: string | null;
  lastTemperatureCelsius: number | null;
  lastHumidityPercent: number | null;
  lastRainfallMmPerHour: number | null;
  lastWaterLevelMeters: number | null;
  lastWindSpeedKmh: number | null;
  lastMlFloodProbability: number | null;
  isActive: boolean;
}

export interface SensorReadingDto {
  id: number;
  stationId: string;
  stationCode: string;
  timestamp: string;
  temperatureCelsius: number;
  humidityPercent: number;
  rainfallMmPerHour: number;
  waterLevelMeters: number;
  windSpeedKmh: number;
  pressureHpa: number;
  soilMoisturePercent: number;
  mlFloodProbability: number;
  predictedRiskLevel: string;
  source: string;
}

export interface AlertDto {
  id: string;
  stationId: string;
  stationCode: string;
  stationName: string;
  region: string;
  severity: AlertSeverity;
  alertType: string;
  title: string;
  message: string;
  triggeredMetric: string;
  triggeredValue: number;
  thresholdValue: number;
  mlFloodProbability: number;
  status: AlertStatus;
  createdAt: string;
  acknowledgedAt: string | null;
  acknowledgedByUsername: string | null;
  resolvedAt: string | null;
  resolutionNotes: string | null;
}

export interface AlertRuleDto {
  id: string;
  stationId: string | null;
  stationCode: string | null;
  name: string;
  parameter: string;
  warningThreshold: number;
  criticalThreshold: number;
  isEnabled: boolean;
}

export interface DashboardOverviewDto {
  totalStations: number;
  safeStations: number;
  warningStations: number;
  criticalStations: number;
  activeAlertsCount: number;
  totalReadings24h: number;
  peakRainfallMmPerHour: number;
  peakWaterLevelMeters: number;
  highestFloodRiskProbability: number;
  currentSimulationScenario: SimulationScenario;
  serverTimeUtc: string;
}

export interface SimulationConfigDto {
  scenario: SimulationScenario;
  targetStationCode: string | null;
  intervalSeconds: number;
  updatedAtUtc: string;
  totalIngestedReadings: number;
}

export interface AuthSession {
  token: string;
  username: string;
  fullName: string;
  role: 'Admin' | 'Operator' | 'Viewer';
  expiresAtUtc: string;
}

export interface MlFloodPredictionRequest {
  rainfallMmPerHour: number;
  rainfall3hCumMm: number;
  waterLevelRatio: number;
  soilMoisturePercent: number;
  humidityPercent: number;
  temperatureCelsius: number;
  windSpeedKmh: number;
  pressureHpa: number;
  monsoonIntensity: number;
  topographyDrainage: number;
  riverManagement: number;
  deforestationScore: number;
  urbanizationScore: number;
  siltationScore: number;
  modelType: 'xgboost' | 'random_forest' | 'svm_rbf' | 'logistic_regression' | 'baseline_gnb';
}

export interface MlFloodPredictionResponse {
  floodProbability: number;
  riskLevel: string;
  willFlood: boolean;
  modelUsed: string;
  topFactors: { feature: string; value: number; importance: number }[];
}

export interface ExperimentSummaryItem {
  experiment_id: string;
  title: string;
  task_type: 'Classification' | 'Regression';
  algorithm: string;
  code_file: string;
  model_file: string;
  preprocessing: string;
  metrics: {
    accuracy?: number;
    precision?: number;
    recall?: number;
    f1_score?: number;
    roc_auc?: number;
    pr_auc?: number;
    threshold?: number;
    mae?: number;
    rmse?: number;
    r2?: number;
  };
  comment: string;
}

export interface MultiStageAssessmentResponse {
  overall_alert_level: 'SAFE' | 'WATCH' | 'WARNING' | 'EMERGENCY';
  pipeline_stages_executed: string[];
  preprocessing_audit: {
    missing_fields_imputed: string[];
    out_of_range_fields_sanitized: { field: string; raw_value: number; valid_range: [number, number] }[];
  };
  stage_weather: {
    predicted_weather: string;
    confidence: number;
    probabilities: Record<string, number>;
  };
  stage_clustering: {
    cluster_id: number;
    cluster_label: string;
    cluster_prior: number;
  };
  stage_flood_classification: {
    flood_probability: number;
    will_flood: boolean;
    risk_level: string;
    threshold_used: number;
    model_used: string;
    top_factors: { feature: string; value: number; importance: number }[];
  };
  stage_flood_regression: {
    estimated_flood_depth_m: number;
    severity_score_0_100: number;
    inundation_level: string;
    model_used: string;
  };
  stage_stress_test_4x: {
    scenario: string;
    multiplier: number;
    flood_probability: number;
    will_flood: boolean;
    estimated_flood_depth_m: number;
  }[];
  downstream_recommendations: string[];
}

export interface ModelMetricsDetail {
  accuracy: number;
  precision: number;
  recall: number;
  f1_score: number;
  roc_auc: number;
  confusion_matrix: number[][];
  feature_importances: Record<string, number>;
}

export interface MlModelInfoResponse {
  dataset_rows: number;
  train_rows: number;
  test_rows: number;
  positive_rate: number;
  features: string[];
  models: {
    xgboost: ModelMetricsDetail;
    random_forest: ModelMetricsDetail;
    svm_rbf?: ModelMetricsDetail;
    logistic_regression?: ModelMetricsDetail;
    baseline_gnb?: ModelMetricsDetail;
  };
  regression?: {
    target: string;
    best_model: string;
    metrics: { mae: number; rmse: number; r2: number };
    comparison: Record<string, { mae: number; rmse: number; r2: number }>;
  };
  experiments?: ExperimentSummaryItem[];
  weather_classifier: {
    model: string;
    dataset_rows: number;
    accuracy: number;
    classes: string[];
  };
}

export interface CvSampleSummary {
  tile_id: string;
  region_name: string;
  scenario_description: string;
  detector_name: string;
  building_count: number;
}

export interface CvEvaluationResult {
  tile_id: string;
  region_name: string;
  scenario_description?: string;
  detector_name: string;
  threshold_applied?: number | null;
  metrics: {
    iou: number;
    dice_f1: number;
    precision: number;
    recall: number;
    pixel_accuracy: number;
    flooded_area_gt_pct: number;
    flooded_area_pred_pct: number;
  };
  confusion_pixels: {
    tp: number;
    fp: number;
    fn: number;
    tn: number;
    total: number;
  };
  error_analysis: {
    fp_breakdown: Record<string, number>;
    fn_breakdown: Record<string, number>;
    primary_fp_cause: string;
    primary_fn_cause: string;
    boundary_error_share_pct: number;
    recommendations: string[];
  };
  building_damage: {
    total: number;
    damaged_gt: number;
    damaged_pred: number;
    agreement_accuracy: number;
    breakdown: Record<string, number>;
  };
  images?: {
    pre_disaster_b64: string;
    post_disaster_b64: string;
    ground_truth_b64: string;
    predicted_mask_b64: string;
    error_overlay_b64: string;
  };
  error_overlay_b64?: string;
}

export interface CvBatchAnalysis {
  total_tiles: number;
  mean_iou: number;
  mean_dice: number;
  best_tile: string;
  worst_tile: string;
  global_fp_causes: Record<string, number>;
  global_fn_causes: Record<string, number>;
  per_tile: {
    tile_id: string;
    region_name: string;
    iou: number;
    dice_f1: number;
    precision: number;
    recall: number;
    primary_fp_cause: string;
    primary_fn_cause: string;
  }[];
}

export interface SatelliteAssessmentDto {
  id: string;
  tileId: string;
  regionName: string;
  detectorName: string;
  ioUScore: number;
  diceScore: number;
  precision: number;
  recall: number;
  pixelAccuracy: number;
  floodedAreaPercent: number;
  totalBuildingsCount: number;
  damagedBuildingsCount: number;
  primaryFalsePositiveCause: string;
  primaryFalseNegativeCause: string;
  errorSummaryJson: string;
  createdByUsername: string | null;
  createdAt: string;
}
