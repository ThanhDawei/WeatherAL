import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertCircle, CheckCircle2, Layers, Save, Satellite, Sliders, Upload } from 'lucide-react';
import { api } from '../../api/client';
import type {
  AuthSession,
  CvBatchAnalysis,
  CvEvaluationResult,
  CvSampleSummary,
  SatelliteAssessmentDto,
} from '../../types';

interface CvErrorAnalysisViewProps {
  session: AuthSession | null;
  onQuickLoginOperator: () => Promise<void>;
}

export function CvErrorAnalysisView({ session, onQuickLoginOperator }: CvErrorAnalysisViewProps) {
  const [samples, setSamples] = useState<CvSampleSummary[]>([]);
  const [selectedTile, setSelectedTile] = useState<string>('tile_01_hue_urban_overflow');
  const [useThreshold, setUseThreshold] = useState(false);
  const [threshold, setThreshold] = useState(0.45);

  const [evalResult, setEvalResult] = useState<CvEvaluationResult | null>(null);
  const [batch, setBatch] = useState<CvBatchAnalysis | null>(null);
  const [savedList, setSavedList] = useState<SatelliteAssessmentDto[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [gtFile, setGtFile] = useState<File | null>(null);
  const [predFile, setPredFile] = useState<File | null>(null);
  const [postFile, setPostFile] = useState<File | null>(null);

  const canSave = session && (session.role === 'Admin' || session.role === 'Operator');

  useEffect(() => {
    api
      .getCvSamples()
      .then((list) => {
        setSamples(list);
        if (list.length > 0) setSelectedTile(list[0].tile_id);
      })
      .catch((e) => setErrorMsg(e instanceof Error ? e.message : 'CV service offline'));

    api.analyzeCvBatch().then(setBatch).catch(() => {});
    api.getSatelliteAssessments().then(setSavedList).catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedTile) return;
    api
      .evaluateCvSample(selectedTile, useThreshold ? threshold : null)
      .then((res) => {
        setEvalResult(res);
        setErrorMsg(null);
      })
      .catch((e) => setErrorMsg(e instanceof Error ? e.message : 'Không thể phân tích tile'));
  }, [selectedTile, useThreshold, threshold]);

  const handleSaveToDb = async () => {
    if (!evalResult) return;
    try {
      await api.saveSatelliteAssessment({
        tileId: evalResult.tile_id,
        regionName: evalResult.region_name,
        detectorName: evalResult.detector_name,
        ioUScore: evalResult.metrics.iou,
        diceScore: evalResult.metrics.dice_f1,
        precision: evalResult.metrics.precision,
        recall: evalResult.metrics.recall,
        pixelAccuracy: evalResult.metrics.pixel_accuracy,
        floodedAreaPercent: evalResult.metrics.flooded_area_gt_pct,
        totalBuildingsCount: evalResult.building_damage.total,
        damagedBuildingsCount: evalResult.building_damage.damaged_gt,
        primaryFalsePositiveCause: evalResult.error_analysis.primary_fp_cause,
        primaryFalseNegativeCause: evalResult.error_analysis.primary_fn_cause,
        errorSummaryJson: JSON.stringify(evalResult.error_analysis),
      });
      setStatusMsg(`Đã lưu kết quả đánh giá IoU (${(evalResult.metrics.iou * 100).toFixed(2)}%) vào SQL Server!`);
      const updated = await api.getSatelliteAssessments();
      setSavedList(updated);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Lỗi lưu kết quả');
    }
  };

  const handleCustomUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gtFile || !predFile) return;
    try {
      const res = await api.evaluateCustomMasks(gtFile, predFile, postFile);
      setEvalResult(res);
      setStatusMsg('Đã tính toán IoU & Error Overlay cho ảnh mask tải lên!');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Upload thất bại');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-white">
              <Satellite className="h-5 w-5 text-cyan-400" />
              Đánh giá Thiệt hại Ảnh Vệ tinh & Error Analysis bằng IoU (xBD / xView2 Style)
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Đo lường độ chính xác vùng ngập dự đoán so với Ground Truth qua chỉ số Intersection over Union (IoU), phân tích nguyên nhân FP/FN.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedTile}
              onChange={(e) => setSelectedTile(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            >
              {samples.map((s) => (
                <option key={s.tile_id} value={s.tile_id}>
                  {s.region_name} ({s.tile_id})
                </option>
              ))}
            </select>

            {canSave ? (
              <button
                onClick={handleSaveToDb}
                disabled={!evalResult}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" /> Lưu Assessment vào DB
              </button>
            ) : (
              <button
                onClick={onQuickLoginOperator}
                className="rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
              >
                Đăng nhập Operator để lưu
              </button>
            )}
          </div>
        </div>

        {/* Interactive Threshold Sensitivity Bar */}
        <div className="mt-4 flex flex-wrap items-center gap-4 rounded-lg border border-slate-800 bg-slate-950/75 px-4 py-2.5 text-xs">
          <label className="flex items-center gap-2 font-medium text-slate-200">
            <input
              type="checkbox"
              checked={useThreshold}
              onChange={(e) => setUseThreshold(e.target.checked)}
              className="accent-cyan-500"
            />
            <Sliders className="h-3.5 w-3.5 text-cyan-400" />
            Thử nghiệm tinh chỉnh ngưỡng NDWI trực tiếp (Interactive Threshold Sensitivity)
          </label>
          {useThreshold && (
            <div className="flex flex-1 items-center gap-3 min-w-[220px]">
              <input
                type="range"
                min={0.15}
                max={0.8}
                step={0.05}
                value={threshold}
                onChange={(e) => setThreshold(Number(e.target.value))}
                className="w-full max-w-xs accent-cyan-500"
              />
              <span className="font-mono font-bold text-cyan-300">τ = {threshold.toFixed(2)}</span>
            </div>
          )}
        </div>

        {statusMsg && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
            <CheckCircle2 className="h-4 w-4" /> {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            <AlertCircle className="h-4 w-4" /> {errorMsg}
          </div>
        )}
      </div>

      {/* Main Tile Evaluation Panel */}
      {evalResult && (
        <div className="space-y-4">
          {/* Metric KPIs */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-xl border border-cyan-500/40 bg-slate-900/90 p-3.5">
              <div className="text-[11px] uppercase text-cyan-300">IoU Score</div>
              <div className="mt-1 text-2xl font-black text-white">
                {(evalResult.metrics.iou * 100).toFixed(2)}%
              </div>
              <div className="text-[10px] text-slate-400">TP / (TP + FP + FN)</div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3.5">
              <div className="text-[11px] uppercase text-slate-400">Dice / F1</div>
              <div className="mt-1 text-2xl font-bold text-emerald-400">
                {(evalResult.metrics.dice_f1 * 100).toFixed(2)}%
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3.5">
              <div className="text-[11px] uppercase text-slate-400">Precision</div>
              <div className="mt-1 text-2xl font-bold text-blue-400">
                {(evalResult.metrics.precision * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3.5">
              <div className="text-[11px] uppercase text-slate-400">Recall</div>
              <div className="mt-1 text-2xl font-bold text-amber-400">
                {(evalResult.metrics.recall * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3.5">
              <div className="text-[11px] uppercase text-slate-400">Diện tích Ngập (GT)</div>
              <div className="mt-1 text-2xl font-bold text-white">
                {evalResult.metrics.flooded_area_gt_pct}%
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3.5">
              <div className="text-[11px] uppercase text-slate-400">Công trình Hư hại</div>
              <div className="mt-1 text-2xl font-bold text-rose-400">
                {evalResult.building_damage.damaged_gt}/{evalResult.building_damage.total}
              </div>
              <div className="text-[10px] text-slate-400">
                Agreement: {(evalResult.building_damage.agreement_accuracy * 100).toFixed(0)}%
              </div>
            </div>
          </div>

          {/* 5-Panel Satellite & Mask Inspector */}
          {evalResult.images && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-200">
                  {evalResult.scenario_description} — <span className="font-mono text-cyan-400">{evalResult.detector_name}</span>
                </div>
                <div className="flex flex-wrap gap-3 text-[11px]">
                  <span className="flex items-center gap-1 text-emerald-400">
                    <span className="h-2.5 w-2.5 rounded bg-emerald-500" /> TP (Đúng vùng ngập)
                  </span>
                  <span className="flex items-center gap-1 text-rose-400">
                    <span className="h-2.5 w-2.5 rounded bg-rose-500" /> FP (Báo nhầm / Bóng đổ)
                  </span>
                  <span className="flex items-center gap-1 text-amber-400">
                    <span className="h-2.5 w-2.5 rounded bg-amber-500" /> FN (Bỏ sót / Tán cây, Nước đục)
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {[
                  { title: '1. Trước thiên tai (Pre)', src: evalResult.images.pre_disaster_b64 },
                  { title: '2. Sau thiên tai (Post)', src: evalResult.images.post_disaster_b64 },
                  { title: '3. Nhãn thực tế (GT Mask)', src: evalResult.images.ground_truth_b64 },
                  { title: '4. Detector Dự đoán', src: evalResult.images.predicted_mask_b64 },
                  { title: '5. Error Overlay (TP/FP/FN)', src: evalResult.images.error_overlay_b64 },
                ].map((panel) => (
                  <div key={panel.title} className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950">
                    <div className="border-b border-slate-800 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300">
                      {panel.title}
                    </div>
                    <img src={panel.src} alt={panel.title} className="aspect-square w-full object-cover" />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Error Analysis Root Causes & Recommendations */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-4 space-y-3">
              <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                <Layers className="h-4 w-4 text-rose-400" />
                Phân tích Sai số Chi tiết (Error Analysis Taxonomy)
              </h3>
              <div className="rounded-lg border border-rose-500/30 bg-rose-950/20 p-3 text-xs">
                <div className="font-semibold text-rose-300">Nguyên nhân False Positive chính ({evalResult.confusion_pixels.fp.toLocaleString()} px):</div>
                <div className="mt-1 text-slate-200">{evalResult.error_analysis.primary_fp_cause}</div>
              </div>
              <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-3 text-xs">
                <div className="font-semibold text-amber-300">Nguyên nhân False Negative chính ({evalResult.confusion_pixels.fn.toLocaleString()} px):</div>
                <div className="mt-1 text-slate-200">{evalResult.error_analysis.primary_fn_cause}</div>
              </div>
              <div className="text-xs text-slate-400">
                Tỷ lệ sai số vùng biên (Boundary Drift Error):{' '}
                <b className="text-white">{evalResult.error_analysis.boundary_error_share_pct}%</b> tổng số pixel sai.
              </div>
              <div className="space-y-1.5 pt-1">
                <div className="text-xs font-semibold text-cyan-300">Đề xuất cải thiện Detector:</div>
                {evalResult.error_analysis.recommendations.map((rec, idx) => (
                  <div key={idx} className="rounded bg-slate-950/80 px-3 py-2 text-xs text-slate-300 border border-slate-800">
                    • {rec}
                  </div>
                ))}
              </div>
            </div>

            {/* Batch Evaluation Chart across all 6 tiles */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">So sánh IoU trên Tập Kiểm thử (Batch Analysis)</h3>
                {batch && (
                  <span className="rounded-full bg-cyan-500/15 px-3 py-0.5 text-xs font-bold text-cyan-300">
                    mIoU = {(batch.mean_iou * 100).toFixed(2)}%
                  </span>
                )}
              </div>
              {batch && (
                <div className="h-60">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={batch.per_tile.map((t) => ({ name: t.tile_id.slice(0, 12), iouPct: Number((t.iou * 100).toFixed(1)), dicePct: Number((t.dice_f1 * 100).toFixed(1)) }))}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                      <YAxis domain={[0, 100]} tick={{ fill: '#94a3b8', fontSize: 11 }} unit="%" />
                      <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                      <Bar dataKey="iouPct" name="IoU (%)" fill="#06b6d4" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="dicePct" name="Dice (%)" fill="#10b981" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Custom Mask Upload + Saved SQL Server History */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <form onSubmit={handleCustomUpload} className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/75 p-4">
          <h3 className="flex items-center gap-2 text-sm font-bold text-white">
            <Upload className="h-4 w-4 text-cyan-400" /> Kiểm thử nhanh với Mask PNG tùy chọn
          </h3>
          <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
            <label className="rounded-lg border border-slate-800 bg-slate-950 p-2">
              <span className="block text-slate-400 mb-1">Ground Truth Mask *</span>
              <input type="file" accept="image/*" onChange={(e) => setGtFile(e.target.files?.[0] ?? null)} className="w-full text-[11px]" />
            </label>
            <label className="rounded-lg border border-slate-800 bg-slate-950 p-2">
              <span className="block text-slate-400 mb-1">Predicted Mask *</span>
              <input type="file" accept="image/*" onChange={(e) => setPredFile(e.target.files?.[0] ?? null)} className="w-full text-[11px]" />
            </label>
            <label className="rounded-lg border border-slate-800 bg-slate-950 p-2">
              <span className="block text-slate-400 mb-1">Ảnh Post-Disaster (tùy chọn)</span>
              <input type="file" accept="image/*" onChange={(e) => setPostFile(e.target.files?.[0] ?? null)} className="w-full text-[11px]" />
            </label>
          </div>
          <button
            type="submit"
            disabled={!gtFile || !predFile}
            className="rounded-lg bg-cyan-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-40"
          >
            Tính IoU & Phân tích Sai số
          </button>
        </form>

        <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-4">
          <h3 className="mb-2 text-sm font-bold text-white">Lịch sử Đánh giá đã lưu (SQL Server / EF Core)</h3>
          <div className="max-h-40 overflow-y-auto space-y-2">
            {savedList.map((item) => (
              <div key={item.id} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs">
                <div>
                  <div className="font-semibold text-white">{item.regionName}</div>
                  <div className="text-[11px] text-slate-400">{item.tileId} • {item.detectorName}</div>
                </div>
                <div className="text-right">
                  <div className="font-mono font-bold text-cyan-400">IoU: {(item.ioUScore * 100).toFixed(2)}%</div>
                  <div className="text-[10px] text-slate-400">Dice: {(item.diceScore * 100).toFixed(2)}%</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
