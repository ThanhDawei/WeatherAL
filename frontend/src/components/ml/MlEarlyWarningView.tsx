import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { FlaskConical, Layers, ShieldAlert, Sparkles } from 'lucide-react';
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
    setForm((prev) => ({ ...prev, [key]: val }));
  };

  const featureChartData = modelInfo
    ? Object.entries(modelInfo.models.xgboost.feature_importances)
        .slice(0, 7)
        .map(([feature, importance]) => ({
          feature,
          importancePct: Number((importance * 100).toFixed(2)),
        }))
    : [];

  const classificationExps = (modelInfo?.experiments ?? []).filter((e) => e.task_type === 'Classification');

  return (
    <div className="space-y-5">
      {/* Editorial Title */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="mb-1.5 text-xs text-[#657771]">
            Classification · Regression · K-Means Auxiliary · 4x Stress-Test
          </p>
          <h1 className="text-3xl font-medium tracking-[-.04em] text-[#142622]">Phân tích &amp; Dự báo ML</h1>
        </div>
        {modelInfo && (
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-full border border-[#dce2df] bg-white px-3.5 py-1.5 text-[#52645e]">
              Dataset: <b className="text-[#142622]">{modelInfo.dataset_rows}</b> mẫu
            </span>
            <span className="rounded-full bg-[#edf8f2] px-3.5 py-1.5 font-medium text-[#1c5e42]">
              XGBoost F1: {modelInfo.models.xgboost.f1_score.toFixed(4)}
            </span>
            {modelInfo.regression && (
              <span className="rounded-full bg-[#fff3eb] px-3.5 py-1.5 font-medium text-[#b75c2a]">
                Depth R²: {modelInfo.regression.metrics.r2.toFixed(4)}
              </span>
            )}
          </div>
        )}
      </div>

      {modelError && (
        <div className="rounded-2xl border border-[#f59e42]/40 bg-[#fff3eb] p-3.5 text-xs text-[#9c4c1b]">
          Không kết nối được ML Microservice ({modelError}). API backend vẫn chạy dự đoán fallback an toàn.
        </div>
      )}

      {/* 6-Experiment Benchmark + Feature Importance */}
      {modelInfo && (
        <section className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          <div className="rounded-[20px] border border-[#dfe5e2] bg-white p-5 shadow-sm xl:col-span-2">
            <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-medium tracking-[-.02em] text-[#142622]">
                <FlaskConical className="h-4 w-4 text-[#173e36]" />
                Tiến trình 6 Thử nghiệm Tái lập (Exp 1 → Exp 6)
              </h2>
              {modelInfo.regression && (
                <span className="rounded-full bg-[#f4f7f5] px-3 py-1 text-[11px] font-medium text-[#173e36]">
                  Exp 6 Regression ({modelInfo.regression.best_model}): MAE {modelInfo.regression.metrics.mae}m · R²{' '}
                  {modelInfo.regression.metrics.r2}
                </span>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#e7ebe9] text-[11px] text-[#72817c]">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Thử nghiệm</th>
                    <th className="py-2 pr-3 font-medium">Thuật toán</th>
                    <th className="py-2 pr-2 text-right font-medium">Accuracy</th>
                    <th className="py-2 pr-2 text-right font-medium">Recall</th>
                    <th className="py-2 pr-2 text-right font-medium">F1-Score</th>
                    <th className="py-2 text-right font-medium">ROC-AUC</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef1f0]">
                  {classificationExps.map((exp) => {
                    const isBest = exp.experiment_id === 'Experiment_5';
                    return (
                      <tr key={exp.experiment_id} className={isBest ? 'bg-[#f4f7f5]' : ''}>
                        <td className="py-2.5 pr-3 font-medium text-[#142622]">
                          {exp.experiment_id}
                          {isBest && (
                            <span className="ml-1.5 rounded-full bg-[#d5f36b] px-2 py-0.5 text-[10px] font-semibold text-[#173e36]">
                              Winner
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-[#2e685a]">{exp.algorithm}</td>
                        <td className="py-2.5 pr-2 text-right text-[#52645e]">
                          {((exp.metrics.accuracy ?? 0) * 100).toFixed(2)}%
                        </td>
                        <td className="py-2.5 pr-2 text-right text-[#52645e]">
                          {(exp.metrics.recall ?? 0).toFixed(4)}
                        </td>
                        <td className="py-2.5 pr-2 text-right font-semibold text-[#173e36]">
                          {(exp.metrics.f1_score ?? 0).toFixed(4)}
                        </td>
                        <td className="py-2.5 text-right font-medium text-[#3b8fff]">
                          {(exp.metrics.roc_auc ?? 0).toFixed(4)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-[20px] border border-[#dfe5e2] bg-white p-5 shadow-sm">
            <h3 className="mb-3 text-base font-medium tracking-[-.02em] text-[#142622]">
              Top Đặc trưng (XGBoost)
            </h3>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={featureChartData} layout="vertical" margin={{ left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e8edeb" />
                  <XAxis type="number" tick={{ fill: '#72817c', fontSize: 10 }} unit="%" />
                  <YAxis dataKey="feature" type="category" width={120} tick={{ fill: '#455a54', fontSize: 10 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderColor: '#dfe5e2',
                      borderRadius: '10px',
                      fontSize: 12,
                    }}
                  />
                  <Bar dataKey="importancePct" name="Đóng góp (%)" fill="#173e36" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>
      )}

      {/* Interactive What-If Lab */}
      <section className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <div className="space-y-4 rounded-[20px] border border-[#dfe5e2] bg-white p-5 shadow-sm xl:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-medium tracking-[-.02em] text-[#142622]">
              <Sparkles className="h-4 w-4 text-[#f59e42]" />
              Mô phỏng Dự báo ("What-If" Lab)
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={form.modelType}
                onChange={(e) => handleField('modelType', e.target.value)}
                className="h-9 rounded-xl border border-[#dce2df] bg-[#f4f6f5] px-3 text-xs font-medium text-[#142622] outline-none"
              >
                <option value="xgboost">Exp 5: XGBoost Tuned (Winner)</option>
                <option value="random_forest">Exp 4: Random Forest + K-Means</option>
                <option value="svm_rbf">Exp 3: SVM (RBF Kernel)</option>
                <option value="logistic_regression">Exp 2: Logistic Regression</option>
                <option value="baseline_gnb">Exp 1: Baseline GaussianNB</option>
              </select>
              <button
                type="button"
                onClick={() => runPrediction(form)}
                disabled={predicting}
                className="h-9 rounded-xl bg-[#173e36] px-4 text-xs font-medium text-white transition-colors hover:bg-[#214b42] disabled:opacity-50"
              >
                {predicting ? 'Đang chạy...' : 'Chạy Dự đoán & Stress-Test'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {[
              { key: 'rainfallMmPerHour', label: 'Lượng mưa tức thời (mm/h)', min: 0, max: 140, step: 1 },
              { key: 'rainfall3hCumMm', label: 'Tổng mưa 3h gần nhất (mm)', min: 0, max: 350, step: 5 },
              { key: 'waterLevelRatio', label: 'Tỷ lệ Mực nước / Ngưỡng Đỏ', min: 0.1, max: 1.5, step: 0.02 },
              { key: 'soilMoisturePercent', label: 'Độ ẩm bão hòa đất (%)', min: 15, max: 100, step: 1 },
              { key: 'monsoonIntensity', label: 'Cường độ Gió mùa (1–10)', min: 1, max: 10, step: 1 },
              { key: 'topographyDrainage', label: 'Tiêu thoát nước địa hình (1–10)', min: 1, max: 10, step: 1 },
              { key: 'urbanizationScore', label: 'Đô thị hóa (1–10)', min: 1, max: 10, step: 1 },
              { key: 'deforestationScore', label: 'Suy giảm rừng đầu nguồn (1–10)', min: 1, max: 10, step: 1 },
            ].map((item) => {
              const val = form[item.key as keyof MlFloodPredictionRequest] as number;
              return (
                <div key={item.key} className="rounded-xl border border-[#e7ebe9] bg-[#f4f7f5] p-3">
                  <div className="mb-1.5 flex justify-between text-xs">
                    <span className="text-[#455a54]">{item.label}</span>
                    <span className="font-mono font-semibold text-[#173e36]">{val}</span>
                  </div>
                  <input
                    type="range"
                    min={item.min}
                    max={item.max}
                    step={item.step}
                    value={val}
                    onChange={(e) => handleField(item.key as keyof MlFloodPredictionRequest, Number(e.target.value))}
                    className="w-full accent-[#173e36]"
                  />
                </div>
              );
            })}
          </div>
        </div>

        {/* Classification Result Card */}
        <div className="flex flex-col justify-between rounded-[20px] border border-[#dfe5e2] bg-white p-5 shadow-sm">
          <div>
            <h3 className="text-base font-medium tracking-[-.02em] text-[#142622]">Kết quả Phân loại</h3>
            <p className="text-xs text-[#72817c]">Qua Pipeline đồng nhất Train/API</p>
          </div>

          {prediction && (
            <div className="my-4 space-y-4">
              <div className="rounded-2xl border border-[#e7ebe9] bg-[#f4f7f5] p-5 text-center">
                <div className="text-[11px] uppercase tracking-wider text-[#72817c]">Xác suất xảy ra lũ</div>
                <div
                  className={`mt-1 text-4xl font-semibold tracking-[-.04em] ${
                    prediction.floodProbability >= 0.8
                      ? 'text-[#f4573f]'
                      : prediction.floodProbability >= 0.55
                      ? 'text-[#f59e42]'
                      : 'text-[#236a4a]'
                  }`}
                >
                  {(prediction.floodProbability * 100).toFixed(1)}%
                </div>
                <div className="mt-2 inline-block rounded-full bg-[#173e36] px-3 py-1 text-[11px] font-medium text-white">
                  {prediction.riskLevel} · {prediction.modelUsed}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-medium text-[#52645e]">Top yếu tố đóng góp:</div>
                {prediction.topFactors.map((f) => (
                  <div
                    key={f.feature}
                    className="flex items-center justify-between rounded-xl border border-[#e7ebe9] bg-[#fafcfb] px-3 py-1.5 text-xs"
                  >
                    <span className="font-mono text-[#455a54]">{f.feature}</span>
                    <span className="font-medium text-[#173e36]">
                      {f.value}{' '}
                      <span className="font-normal text-[#82908b]">({(f.importance * 100).toFixed(1)}%)</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Multi-Stage Composite Assessment Card */}
      {multiStage && (
        <section className="rounded-[20px] border border-[#dfe5e2] bg-white p-5 shadow-sm md:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-base font-medium tracking-[-.02em] text-[#142622]">
                <Layers className="h-4 w-4 text-[#173e36]" />
                Đánh giá Đa tầng (4 Models + 4x Stress-Test)
              </h3>
              <p className="text-xs text-[#72817c]">
                Endpoint POST /predict/disaster-assessment kết hợp Phân loại, Phân cụm K-Means &amp; Hồi quy
              </p>
            </div>
            <span
              className={`rounded-full px-3.5 py-1 text-xs font-semibold ${
                multiStage.overall_alert_level === 'EMERGENCY'
                  ? 'bg-[#f4573f] text-white'
                  : multiStage.overall_alert_level === 'WARNING'
                  ? 'bg-[#fff3eb] text-[#b75c2a]'
                  : multiStage.overall_alert_level === 'WATCH'
                  ? 'bg-[#e8f2ff] text-[#2266c7]'
                  : 'bg-[#edf8f2] text-[#1c5e42]'
              }`}
            >
              Tổng hợp: {multiStage.overall_alert_level}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <div className="rounded-xl border border-[#e7ebe9] bg-[#f4f7f5] p-3.5 text-xs">
              <div className="text-[#6c7b76]">1. Hình thái thời tiết</div>
              <div className="mt-1 text-base font-semibold text-[#142622]">
                {multiStage.stage_weather.predicted_weather}
              </div>
              <div className="text-[11px] text-[#72817c]">
                Tin cậy: {(multiStage.stage_weather.confidence * 100).toFixed(1)}%
              </div>
            </div>

            <div className="rounded-xl border border-[#e7ebe9] bg-[#f4f7f5] p-3.5 text-xs">
              <div className="text-[#6c7b76]">2. Phân cụm K-Means</div>
              <div className="mt-1 text-xs font-semibold text-[#173e36]">
                {multiStage.stage_clustering.cluster_label}
              </div>
              <div className="mt-0.5 text-[11px] text-[#72817c]">
                Prior cụm: {(multiStage.stage_clustering.cluster_prior * 100).toFixed(1)}%
              </div>
            </div>

            <div className="rounded-xl border border-[#e7ebe9] bg-[#f4f7f5] p-3.5 text-xs">
              <div className="text-[#6c7b76]">3. Phân loại Lũ (XGBoost)</div>
              <div className="mt-1 text-base font-semibold text-[#f4573f]">
                {(multiStage.stage_flood_classification.flood_probability * 100).toFixed(1)}%
              </div>
              <div className="text-[11px] text-[#72817c]">
                Ngưỡng τ = {multiStage.stage_flood_classification.threshold_used}
              </div>
            </div>

            <div className="rounded-xl border border-[#e7ebe9] bg-[#f4f7f5] p-3.5 text-xs">
              <div className="text-[#6c7b76]">4. Hồi quy Độ sâu Ngập</div>
              <div className="mt-1 text-base font-semibold text-[#b75c2a]">
                {multiStage.stage_flood_regression.estimated_flood_depth_m.toFixed(2)} m
              </div>
              <div className="text-[11px] text-[#72817c]">
                Severity: {multiStage.stage_flood_regression.severity_score_0_100}/100
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-[#e7ebe9] bg-[#fafcfb] p-4">
              <div className="mb-2.5 text-xs font-medium text-[#142622]">
                Stress-Test leo thang 4 kịch bản (+0% → +60%)
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {multiStage.stage_stress_test_4x.map((s) => (
                  <div
                    key={s.scenario}
                    className="rounded-xl border border-[#e7ebe9] bg-white p-2.5 text-center text-xs"
                  >
                    <div className="text-[10px] text-[#72817c]">{s.scenario}</div>
                    <div className="mt-1 font-semibold text-[#173e36]">
                      {(s.flood_probability * 100).toFixed(1)}%
                    </div>
                    <div className="text-[11px] font-medium text-[#f59e42]">
                      {s.estimated_flood_depth_m.toFixed(2)}m
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[#e7ebe9] bg-[#fafcfb] p-4">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-[#173e36]">
                <ShieldAlert className="h-3.5 w-3.5 text-[#f4573f]" />
                Khuyến nghị hành động
              </div>
              <ul className="list-disc space-y-1 pl-4 text-xs text-[#455a54]">
                {multiStage.downstream_recommendations.map((rec, i) => (
                  <li key={i}>{rec}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
