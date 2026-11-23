import type {
  AlertDto,
  AlertRuleDto,
  AuthSession,
  CvBatchAnalysis,
  CvEvaluationResult,
  CvSampleSummary,
  DashboardOverviewDto,
  MlFloodPredictionRequest,
  MlFloodPredictionResponse,
  MlModelInfoResponse,
  MultiStageAssessmentResponse,
  SatelliteAssessmentDto,
  SensorReadingDto,
  SimulationConfigDto,
  SimulationScenario,
  StationDto,
} from '../types';

const AUTH_STORAGE_KEY = 'weatheral_auth_session';

export function getStoredAuth(): AuthSession | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (new Date(parsed.expiresAtUtc).getTime() <= Date.now()) {
      localStorage.removeItem(AUTH_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function setStoredAuth(session: AuthSession | null): void {
  if (!session) {
    localStorage.removeItem(AUTH_STORAGE_KEY);
  } else {
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
  }
}

async function apiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const session = getStoredAuth();
  const headers = new Headers(options.headers);
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (session?.token) {
    headers.set('Authorization', `Bearer ${session.token}`);
  }

  const resp = await fetch(url, { ...options, headers });
  if (!resp.ok) {
    let message = `Request failed (${resp.status})`;
    try {
      const err = await resp.json();
      message = err.detail || err.message || err.title || message;
    } catch {
      // keep default message
    }
    throw new Error(message);
  }
  return (await resp.json()) as T;
}

export const api = {
  login: (username: string, password: string) =>
    apiRequest<AuthSession>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  getDashboardOverview: () => apiRequest<DashboardOverviewDto>('/api/dashboard/overview'),

  getStations: () => apiRequest<StationDto[]>('/api/stations'),

  getStationTelemetry: (stationId: string, hoursBack = 6, limit = 50) =>
    apiRequest<SensorReadingDto[]>(
      `/api/stations/${stationId}/telemetry?hoursBack=${hoursBack}&limit=${limit}`
    ),

  updateStationThresholds: (
    stationId: string,
    payload: {
      warningWaterLevelMeters: number;
      dangerWaterLevelMeters: number;
      warningRainfallMmPerHour: number;
      dangerRainfallMmPerHour: number;
    }
  ) =>
    apiRequest<StationDto>(`/api/stations/${stationId}/thresholds`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getAlerts: (status?: string) =>
    apiRequest<AlertDto[]>(status ? `/api/alerts?status=${status}` : '/api/alerts'),

  acknowledgeAlert: (alertId: string) =>
    apiRequest<AlertDto>(`/api/alerts/${alertId}/acknowledge`, { method: 'POST' }),

  resolveAlert: (alertId: string, notes?: string) =>
    apiRequest<AlertDto>(`/api/alerts/${alertId}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ notes }),
    }),

  getAlertRules: () => apiRequest<AlertRuleDto[]>('/api/alerts/rules'),

  getSimulation: () => apiRequest<SimulationConfigDto>('/api/simulation'),

  updateSimulation: (scenario: SimulationScenario, targetStationCode?: string | null) =>
    apiRequest<SimulationConfigDto>('/api/simulation', {
      method: 'PUT',
      body: JSON.stringify({ scenario, targetStationCode: targetStationCode || null }),
    }),

  injectTestReading: (payload: {
    stationCode: string;
    temperatureCelsius: number;
    humidityPercent: number;
    rainfallMmPerHour: number;
    waterLevelMeters: number;
    windSpeedKmh: number;
    pressureHpa: number;
    soilMoisturePercent: number;
  }) =>
    apiRequest('/api/telemetry/ingest', {
      method: 'POST',
      body: JSON.stringify({ ...payload, source: 'Manual-Dashboard-Trigger' }),
    }),

  predictFlood: (payload: MlFloodPredictionRequest) =>
    apiRequest<MlFloodPredictionResponse>('/api/ml/predict', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  assessDisasterMultiStage: (payload: MlFloodPredictionRequest) =>
    apiRequest<MultiStageAssessmentResponse>('/ml-api/predict/disaster-assessment', {
      method: 'POST',
      body: JSON.stringify({
        rainfall_mm_h: payload.rainfallMmPerHour,
        rainfall_3h_cum_mm: payload.rainfall3hCumMm,
        water_level_ratio: payload.waterLevelRatio,
        soil_moisture_pct: payload.soilMoisturePercent,
        humidity_pct: payload.humidityPercent,
        temperature_c: payload.temperatureCelsius,
        wind_speed_kmh: payload.windSpeedKmh,
        pressure_hpa: payload.pressureHpa,
        monsoon_intensity: payload.monsoonIntensity,
        topography_drainage: payload.topographyDrainage,
        river_management: payload.riverManagement,
        deforestation_score: payload.deforestationScore,
        urbanization_score: payload.urbanizationScore,
        siltation_score: payload.siltationScore,
        model_type: payload.modelType,
      }),
    }),

  getMlModelInfo: () => apiRequest<MlModelInfoResponse>('/ml-api/model/info'),

  getCvSamples: () => apiRequest<CvSampleSummary[]>('/ml-api/cv/samples'),

  evaluateCvSample: (tileId: string, threshold?: number | null) =>
    apiRequest<CvEvaluationResult>(
      threshold !== undefined && threshold !== null
        ? `/ml-api/cv/evaluate/${tileId}?threshold=${threshold}`
        : `/ml-api/cv/evaluate/${tileId}`
    ),

  analyzeCvBatch: () => apiRequest<CvBatchAnalysis>('/ml-api/cv/analyze-batch'),

  evaluateCustomMasks: (gt: File, pred: File, postImg?: File | null) => {
    const fd = new FormData();
    fd.append('ground_truth', gt);
    fd.append('predicted_mask', pred);
    if (postImg) fd.append('post_image', postImg);
    return apiRequest<CvEvaluationResult>('/ml-api/cv/evaluate-upload', {
      method: 'POST',
      body: fd,
    });
  },

  getSatelliteAssessments: () =>
    apiRequest<SatelliteAssessmentDto[]>('/api/satellite/assessments'),

  saveSatelliteAssessment: (payload: {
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
  }) =>
    apiRequest<SatelliteAssessmentDto>('/api/satellite/assessments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
