import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BrainCircuit, FlaskConical, Layers, ShieldAlert, Sparkles } from 'lucide-react';
import { api } from '../../api/client';
import type {
  MlFloodPredictionRequest,
  MlFloodPredictionResponse,
  MlModelInfoResponse,
  MultiStageAssessmentResponse,
} from '../../types';

export function MlEarlyWarningView() {
  const [modelInfo, setModelInfo] = useState<MlModelInfoResponse | null>(null);
  const [modelError, setModelError] = useState<string | null>(null);
  const [prediction, setPrediction] = useState<MlFloodPredictionResponse | null>(null);
  const [multiStage, setMultiStage] = useState<MultiStageAssessmentResponse | null>(null);
  const [predicting, setPredicting] = useState(false);

  const [form, setForm] = useState<MlFloodPredictionRequest>({
    rainfallMmPerHour: 58,
    rainfall3hCumMm: 145,
    waterLevelRatio: 0.96,
    soilMoisturePercent: 84,
    humidityPercent: 93,
    temperatureCelsius: 24.5,
    windSpeedKmh: 48,
    pressureHpa: 996,
    monsoonIntensity: 8,
    topographyDrainage: 4,
    riverManagement: 5,
    deforestationScore: 6,
    urbanizationScore: 7,
    siltationScore: 6,
    modelType: 'xgboost',
  });

  useEffect(() => {
    api
      .getMlModelInfo()
      .then(setModelInfo)
      .catch((e) => setModelError(e instanceof Error ? e.message : 'ML service offline'));
    runPrediction(form);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runPrediction = async (payload: MlFloodPredictionRequest) => {
    setPredicting(true);
    try {
      const [clsRes, multiRes] = await Promise.allSettled([
        api.predictFlood(payload),
        api.assessDisasterMultiStage(payload),
      ]);
      if (clsRes.status === 'fulfilled') setPrediction(clsRes.value);
      if (multiRes.status === 'fulfilled') setMultiStage(multiRes.value);
    } finally {
      setPredicting(false);
    }
  };

  const handleField = (key: keyof MlFloodPredictionRequest, val: number | string) => {
    const updated = { ...form, [key]: val };
    setForm(updated);
  };

  const featureChartData = modelInfo
    ? Object.entries(modelInfo.models.xgboost.feature_importances)
        .slice(0, 8)
        .map(([feature, importance]) => ({
          feature,
          importancePct: Number((importance * 100).toFixed(2)),
        }))
    : [];

  const classificationExps = (modelInfo?.experiments ?? []).filter((e) => e.task_type === 'Classification');
  const regressionExp = (modelInfo?.experiments ?? []).find((e) => e.task_type === 'Regression');

  return (
    <div className="space-y-6">
      {/* Model Performance Comparison */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <BrainCircuit className="h-5 w-5 text-cyan-400" />
              Đánh giá Mô hình Học máy (Classification + Regression + K-Means Auxiliary)
            </h2>
            <p className="text-xs text-slate-400">
              Tiến trình 6 thử nghiệm tái lập trên cùng tập chia Stratified 80/20 (chống Data Leakage, đồng nhất Pipeline Train/API).
            </p>
          </div>
          {modelInfo && (
            <span className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1 text-xs text-slate-300">
              Dataset: <b>{modelInfo.dataset_rows}</b> mẫu • Weather Acc:{' '}
              <b className="text-emerald-400">{(modelInfo.weather_classifier.accuracy * 100).toFixed(1)}%</b>
              {modelInfo.regression && (
                <>
                  {' '}• Depth R²:{' '}
                  <b className="text-amber-300">{modelInfo.regression.metrics.r2.toFixed(4)}</b>
                </>
              )}
            </span>
          )}
        </div>

        {modelError && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            Không kết nối được ML Microservice ({modelError}). API backend vẫn hỗ trợ dự đoán fallback an toàn.
          </div>
        )}

        {modelInfo && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {(['xgboost', 'random_forest'] as const).map((key) => {
              const m = modelInfo.models[key];
              const label = key === 'xgboost' ? 'Exp 5: XGBoost Tuned (Winner)' : 'Exp 4: Random Forest + K-Means';
              return (
                <div key={key} className="rounded-xl border border-slate-800 bg-slate-950/80 p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="text-sm font-bold text-white">{label}</h3>
                    <span className="rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-xs font-bold text-cyan-300">
                      AUC {m.roc_auc.toFixed(4)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded bg-slate-900 p-2">
                      <div className="text-slate-400">Accuracy</div>
                      <div className="text-sm font-bold text-white">{(m.accuracy * 100).toFixed(2)}%</div>
                    </div>
                    <div className="rounded bg-slate-900 p-2">
                      <div className="text-slate-400">F1-Score</div>
                      <div className="text-sm font-bold text-emerald-400">{m.f1_score.toFixed(4)}</div>
                    </div>
                    <div className="rounded bg-slate-900 p-2">
                      <div className="text-slate-400">Precision</div>
                      <div className="text-sm font-bold text-slate-200">{m.precision.toFixed(4)}</div>
                    </div>
                    <div className="rounded bg-slate-900 p-2">
                      <div className="text-slate-400">Recall</div>
                      <div className="text-sm font-bold text-slate-200">{m.recall.toFixed(4)}</div>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Top Feature Importances */}
            <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-4">
              <h3 className="mb-2 text-sm font-bold text-white">Top Đặc trưng Ảnh hưởng (XGBoost)</h3>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={featureChartData} layout="vertical" margin={{ left: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis type="number" tick={{ fill: '#94a3b8', fontSize: 10 }} unit="%" />
                    <YAxis dataKey="feature" type="category" width={125} tick={{ fill: '#cbd5e1', fontSize: 10 }} />
                    <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                    <Bar dataKey="importancePct" name="Importance (%)" fill="#06b6d4" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}

        {/* Reproducible 6-Experiment Benchmark Table */}
        {classificationExps.length > 0 && (
          <div className="mt-5 rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-300">
                <FlaskConical className="h-4 w-4" />
                Bảng Tiến trình 6 Thử nghiệm Tái lập (Experiments 1 → 6)
              </h3>
              {regressionExp && modelInfo?.regression && (
                <span className="rounded bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                  Exp 6 Regression ({modelInfo.regression.best_model}): MAE {modelInfo.regression.metrics.mae}m • RMSE{' '}
                  {modelInfo.regression.metrics.rmse}m • R² {modelInfo.regression.metrics.r2}
                </span>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-[11px] text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Thử nghiệm</th>
                    <th className="py-2 pr-3">Thuật toán</th>
                    <th className="py-2 pr-3">Tiền xử lý & Đặc trưng</th>
                    <th className="py-2 pr-2 text-right">Accuracy</th>
                    <th className="py-2 pr-2 text-right">Precision</th>
                    <th className="py-2 pr-2 text-right">Recall</th>
                    <th className="py-2 pr-2 text-right">F1-Score</th>
                    <th className="py-2 text-right">ROC-AUC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {classificationExps.map((exp) => {
                    const isBest = exp.experiment_id === 'Experiment_5';
                    return (
                      <tr key={exp.experiment_id} className={isBest ? 'bg-cyan-950/30' : ''}>
                        <td className="py-2 pr-3 font-bold text-white">
                          {exp.experiment_id}
                          {isBest && (
                            <span className="ml-1.5 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300">
                              Best
                            </span>
                          )}
                        </td>
                        <td className="py-2 pr-3 font-mono text-cyan-300">{exp.algorithm}</td>
                        <td className="py-2 pr-3 text-[11px] text-slate-400">{exp.preprocessing}</td>
                        <td className="py-2 pr-2 text-right text-slate-200">
                          {((exp.metrics.accuracy ?? 0) * 100).toFixed(2)}%
                        </td>
                        <td className="py-2 pr-2 text-right text-slate-300">{(exp.metrics.precision ?? 0).toFixed(4)}</td>
                        <td className="py-2 pr-2 text-right text-slate-300">{(exp.metrics.recall ?? 0).toFixed(4)}</td>
                        <td className="py-2 pr-2 text-right font-bold text-emerald-400">
                          {(exp.metrics.f1_score ?? 0).toFixed(4)}
                        </td>
                        <td className="py-2 text-right font-bold text-cyan-300">
                          {(exp.metrics.roc_auc ?? 0).toFixed(4)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Interactive What-If Simulator */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-900/75 p-5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-white">
              <Sparkles className="h-4 w-4 text-amber-400" />
              Mô phỏng Dự báo & Đánh giá Đa tầng ("What-If" Interactive Lab)
            </h3>
            <div className="flex items-center gap-2">
              <select
                value={form.modelType}
                onChange={(e) => handleField('modelType', e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="xgboost">Exp 5: XGBoost Tuned (Winner)</option>
                <option value="random_forest">Exp 4: Random Forest + K-Means</option>
                <option value="svm_rbf">Exp 3: SVM (RBF Kernel)</option>
                <option value="logistic_regression">Exp 2: Logistic Regression</option>
                <option value="baseline_gnb">Exp 1: Baseline GaussianNB</option>
              </select>
              <button
                onClick={() => runPrediction(form)}
                disabled={predicting}
                className="rounded-lg bg-cyan-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
              >
                {predicting ? 'Đang chạy Pipeline...' : 'Chạy Dự đoán & Stress-Test'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {[
              { key: 'rainfallMmPerHour', label: 'Lượng mưa tức thời (mm/h)', min: 0, max: 140, step: 1 },
              { key: 'rainfall3hCumMm', label: 'Tổng mưa tích lũy 3h (mm)', min: 0, max: 350, step: 5 },
              { key: 'waterLevelRatio', label: 'Tỷ lệ Mực nước / Ngưỡng Đỏ', min: 0.1, max: 1.5, step: 0.02 },
              { key: 'soilMoisturePercent', label: 'Độ ẩm bão hòa đất (%)', min: 15, max: 100, step: 1 },
              { key: 'monsoonIntensity', label: 'Cường độ Gió mùa (1–10)', min: 1, max: 10, step: 1 },
              { key: 'topographyDrainage', label: 'Khả năng thoát nước địa hình (1–10)', min: 1, max: 10, step: 1 },
              { key: 'urbanizationScore', label: 'Mức độ đô thị hóa (1–10)', min: 1, max: 10, step: 1 },
              { key: 'deforestationScore', label: 'Mức độ suy giảm rừng đầu nguồn (1–10)', min: 1, max: 10, step: 1 },
            ].map((item) => {
              const val = form[item.key as keyof MlFloodPredictionRequest] as number;
              return (
                <div key={item.key} className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-slate-300">{item.label}</span>
                    <span className="font-mono font-bold text-cyan-400">{val}</span>
                  </div>
                  <input
                    type="range"
                    min={item.min}
                    max={item.max}
                    step={item.step}
                    value={val}
                    onChange={(e) => handleField(item.key as keyof MlFloodPredictionRequest, Number(e.target.value))}
                    className="w-full accent-cyan-500"
                  />
                </div>
              );
            })}
          </div>
        </div>

        {/* Prediction Gauge Output */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/75 p-5">
          <div>
            <h3 className="text-sm font-bold text-white">Kết quả Dự báo Phân loại</h3>
            <p className="text-xs text-slate-400">Chạy trực tiếp qua Pipeline Tiền xử lý & Model</p>
          </div>

          {prediction && (
            <div className="my-4 space-y-4">
              <div className="rounded-xl border border-slate-800 bg-slate-950 p-5 text-center">
                <div className="text-xs uppercase tracking-wider text-slate-400">Xác suất xảy ra Lũ lụt</div>
                <div
                  className={`mt-1 text-4xl font-black ${
                    prediction.floodProbability >= 0.8
                      ? 'text-rose-500'
                      : prediction.floodProbability >= 0.55
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                  }`}
                >
                  {(prediction.floodProbability * 100).toFixed(1)}%
                </div>
                <div className="mt-2 inline-block rounded-full bg-slate-800 px-3 py-1 text-xs font-semibold text-white">
                  Mức rủi ro: {prediction.riskLevel} ({prediction.modelUsed})
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-300">Yếu tố đóng góp chính:</div>
                {prediction.topFactors.map((f) => (
                  <div key={f.feature} className="flex items-center justify-between rounded bg-slate-950 px-3 py-1.5 text-xs">
                    <span className="font-mono text-slate-300">{f.feature}</span>
                    <span className="text-cyan-300">
                      val={f.value} <span className="text-slate-500">({(f.importance * 100).toFixed(1)}%)</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Multi-Stage Composite Endpoint Visualization (4 Models + K-Means + 4x Iterative Stress-Test) */}
      {multiStage && (
        <div className="rounded-xl border border-cyan-500/30 bg-slate-900/80 p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                <Layers className="h-4 w-4 text-cyan-400" />
                Endpoint Phối hợp Đa mô hình & Chạy lặp (POST /predict/disaster-assessment)
              </h3>
              <p className="text-xs text-slate-400">
                Chuỗi 6 giai đoạn: Tiền xử lý → Weather Classifier → K-Means Risk Cluster → Tuned XGBoost Classifier → Flood Depth Regressor → 4x Stress-Test.
              </p>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-xs font-bold ${
                multiStage.overall_alert_level === 'EMERGENCY'
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                  : multiStage.overall_alert_level === 'WARNING'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  : multiStage.overall_alert_level === 'WATCH'
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                  : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
              }`}
            >
              Tổng hợp: {multiStage.overall_alert_level}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3.5 text-xs">
              <div className="text-slate-400">Model 1 — Hình thái Thời tiết</div>
              <div className="mt-1 text-base font-bold text-sky-300">{multiStage.stage_weather.predicted_weather}</div>
              <div className="text-[11px] text-slate-400">
                Độ tin cậy: {(multiStage.stage_weather.confidence * 100).toFixed(1)}%
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3.5 text-xs">
              <div className="text-slate-400">Model 2 — K-Means Risk Cluster</div>
              <div className="mt-1 text-sm font-bold text-purple-300">{multiStage.stage_clustering.cluster_label}</div>
              <div className="text-[11px] text-slate-400">
                Prior ngập cụm: {(multiStage.stage_clustering.cluster_prior * 100).toFixed(1)}%
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3.5 text-xs">
              <div className="text-slate-400">Model 3 — Phân loại Lũ (XGBoost)</div>
              <div className="mt-1 text-base font-bold text-rose-300">
                {(multiStage.stage_flood_classification.flood_probability * 100).toFixed(1)}%
              </div>
              <div className="text-[11px] text-slate-400">
                Ngưỡng OOF: {multiStage.stage_flood_classification.threshold_used} •{' '}
                {multiStage.stage_flood_classification.will_flood ? 'Cảnh báo Lũ' : 'Chưa vượt ngưỡng'}
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/80 p-3.5 text-xs">
              <div className="text-slate-400">Model 4 — Hồi quy Độ sâu Ngập</div>
              <div className="mt-1 text-base font-bold text-amber-300">
                {multiStage.stage_flood_regression.estimated_flood_depth_m.toFixed(2)} m
              </div>
              <div className="text-[11px] text-slate-400">
                Severity: {multiStage.stage_flood_regression.severity_score_0_100}/100
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5">
              <div className="mb-2 text-xs font-bold text-slate-200">
                Stage 6 — Stress-Test Gọi lặp 4 kịch bản leo thang (+0% → +60%)
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {multiStage.stage_stress_test_4x.map((s) => (
                  <div key={s.scenario} className="rounded border border-slate-800 bg-slate-900/90 p-2.5 text-center text-xs">
                    <div className="text-[10px] text-slate-400">{s.scenario}</div>
                    <div className="mt-1 font-bold text-cyan-300">{(s.flood_probability * 100).toFixed(1)}%</div>
                    <div className="text-[11px] text-amber-300">{s.estimated_flood_depth_m.toFixed(2)}m</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-amber-300">
                <ShieldAlert className="h-3.5 w-3.5" />
                Khuyến nghị Hành động cho Hệ thống Downstream
              </div>
              <ul className="list-disc space-y-1 pl-4 text-xs text-slate-300">
                {multiStage.downstream_recommendations.map((rec, i) => (
                  <li key={i}>{rec}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
