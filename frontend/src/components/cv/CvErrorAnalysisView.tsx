import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertCircle, CheckCircle2, Layers, Save, Sliders, Upload } from 'lucide-react';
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
      setStatusMsg(`Đã lưu kết quả đánh giá IoU (${(evalResult.metrics.iou * 100).toFixed(2)}%) vào cơ sở dữ liệu!`);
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
    <div className="space-y-5">
      {/* Editorial Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="mb-1.5 text-xs text-[#657771]">xBD / xView2 Style · Intersection over Union &amp; Error Analysis</p>
          <h1 className="text-3xl font-medium tracking-[-.04em] text-[#142622]">Ảnh Vệ tinh &amp; IoU Lab</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedTile}
            onChange={(e) => setSelectedTile(e.target.value)}
            className="h-10 rounded-xl border border-[#dce2df] bg-white px-3.5 text-xs font-medium text-[#142622] shadow-sm outline-none"
          >
            {samples.map((s) => (
              <option key={s.tile_id} value={s.tile_id}>
                {s.region_name}
              </option>
            ))}
          </select>

          {canSave ? (
            <button
              type="button"
              onClick={handleSaveToDb}
              disabled={!evalResult}
              className="flex h-10 items-center gap-1.5 rounded-xl bg-[#173e36] px-4 text-xs font-medium text-white shadow-sm hover:bg-[#214b42] disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" /> Lưu Assessment
            </button>
          ) : (
            <button
              type="button"
              onClick={onQuickLoginOperator}
              className="h-10 rounded-xl bg-[#d5f36b] px-4 text-xs font-semibold text-[#173e36] hover:bg-[#c8e957]"
            >
              Đăng nhập Operator để lưu
            </button>
          )}
        </div>
      </div>

      {/* Threshold Sensitivity Bar */}
      <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-[#dfe5e2] bg-white px-4 py-3 text-xs shadow-sm">
        <label className="flex cursor-pointer items-center gap-2 font-medium text-[#142622]">
          <input
            type="checkbox"
            checked={useThreshold}
            onChange={(e) => setUseThreshold(e.target.checked)}
            className="accent-[#173e36]"
          />
          <Sliders className="h-3.5 w-3.5 text-[#173e36]" />
          Tinh chỉnh ngưỡng NDWI trực tiếp
        </label>
        {useThreshold && (
          <div className="flex min-w-[220px] flex-1 items-center gap-3">
            <input
              type="range"
              min={0.15}
              max={0.8}
              step={0.05}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              className="w-full max-w-xs accent-[#173e36]"
            />
            <span className="font-mono font-semibold text-[#173e36]">τ = {threshold.toFixed(2)}</span>
          </div>
        )}
      </div>

      {statusMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-[#bce0ce] bg-[#edf8f2] px-4 py-2.5 text-xs font-medium text-[#1c5e42]">
          <CheckCircle2 className="h-4 w-4" /> {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-[#f4573f]/35 bg-[#fef0ed] px-4 py-2.5 text-xs font-medium text-[#c73c26]">
          <AlertCircle className="h-4 w-4" /> {errorMsg}
        </div>
      )}

      {evalResult && (
        <div className="space-y-4">
          {/* 4 Core KPI Cards */}
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <div className="rounded-2xl border border-[#dfe5e2] bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs text-[#6c7b76]">
                <span>IoU Score</span>
                <span className="h-2 w-2 rounded-full bg-[#173e36]" />
              </div>
              <div className="mt-2.5 text-2xl font-medium tracking-[-.04em] text-[#142622]">
                {(evalResult.metrics.iou * 100).toFixed(2)}%
              </div>
              <div className="mt-1 text-[11px] text-[#82908b]">
                Dice: {(evalResult.metrics.dice_f1 * 100).toFixed(2)}%
              </div>
            </div>

            <div className="rounded-2xl border border-[#dfe5e2] bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs text-[#6c7b76]">
                <span>Precision / Recall</span>
                <span className="h-2 w-2 rounded-full bg-[#3b8fff]" />
              </div>
              <div className="mt-2.5 text-2xl font-medium tracking-[-.04em] text-[#142622]">
                {(evalResult.metrics.precision * 100).toFixed(1)}%{' '}
                <span className="text-base font-normal text-[#82908b]">/</span>{' '}
                {(evalResult.metrics.recall * 100).toFixed(1)}%
              </div>
              <div className="mt-1 text-[11px] text-[#82908b]">Chính xác / Độ phủ vùng ngập</div>
            </div>

            <div className="rounded-2xl border border-[#dfe5e2] bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs text-[#6c7b76]">
                <span>Diện tích ngập (GT)</span>
                <span className="h-2 w-2 rounded-full bg-[#f59e42]" />
              </div>
              <div className="mt-2.5 text-2xl font-medium tracking-[-.04em] text-[#142622]">
                {evalResult.metrics.flooded_area_gt_pct}%
              </div>
              <div className="mt-1 text-[11px] text-[#82908b]">
                Dự đoán: {evalResult.metrics.flooded_area_pred_pct}%
              </div>
            </div>

            <div className="rounded-2xl border border-[#dfe5e2] bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs text-[#6c7b76]">
                <span>Công trình hư hại</span>
                <span className="h-2 w-2 rounded-full bg-[#f4573f]" />
              </div>
              <div className="mt-2.5 text-2xl font-medium tracking-[-.04em] text-[#f4573f]">
                {evalResult.building_damage.damaged_gt}/{evalResult.building_damage.total}
              </div>
              <div className="mt-1 text-[11px] text-[#82908b]">
                Khớp đánh giá: {(evalResult.building_damage.agreement_accuracy * 100).toFixed(0)}%
              </div>
            </div>
          </div>

          {/* 5-Panel Satellite Inspector */}
          {evalResult.images && (
            <div className="rounded-[20px] border border-[#dfe5e2] bg-white p-5 shadow-sm">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-medium text-[#142622]">
                  {evalResult.scenario_description}
                </div>
                <div className="flex flex-wrap gap-3 text-[11px] text-[#52645e]">
                  <span className="flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded bg-[#5ac890]" /> TP Đúng
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded bg-[#f4573f]" /> FP Báo nhầm
                  </span>
                  <span className="flex items-center gap-1">
                    <span className="h-2.5 w-2.5 rounded bg-[#f59e42]" /> FN Bỏ sót
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {[
                  { title: '1. Trước thiên tai', src: evalResult.images.pre_disaster_b64 },
                  { title: '2. Sau thiên tai', src: evalResult.images.post_disaster_b64 },
                  { title: '3. Ground Truth', src: evalResult.images.ground_truth_b64 },
                  { title: '4. Dự đoán', src: evalResult.images.predicted_mask_b64 },
                  { title: '5. Error Overlay', src: evalResult.images.error_overlay_b64 },
                ].map((panel) => (
                  <div key={panel.title} className="overflow-hidden rounded-xl border border-[#e7ebe9] bg-[#f4f7f5]">
                    <div className="border-b border-[#e7ebe9] px-2.5 py-1.5 text-[11px] font-medium text-[#455a54]">
                      {panel.title}
                    </div>
                    <img src={panel.src} alt={panel.title} className="aspect-square w-full object-cover" />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Error Analysis + Batch Chart */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-3 rounded-[20px] border border-[#dfe5e2] bg-white p-5 shadow-sm">
              <h3 className="flex items-center gap-2 text-base font-medium tracking-[-.02em] text-[#142622]">
                <Layers className="h-4 w-4 text-[#f4573f]" />
                Phân tích nguyên nhân sai số
              </h3>
              <div className="rounded-xl border border-[#f4573f]/25 bg-[#fef0ed] p-3 text-xs">
                <div className="font-semibold text-[#c73c26]">
                  False Positive ({evalResult.confusion_pixels.fp.toLocaleString()} px):
                </div>
                <div className="mt-1 text-[#455a54]">{evalResult.error_analysis.primary_fp_cause}</div>
              </div>
              <div className="rounded-xl border border-[#f59e42]/30 bg-[#fff3eb] p-3 text-xs">
                <div className="font-semibold text-[#b75c2a]">
                  False Negative ({evalResult.confusion_pixels.fn.toLocaleString()} px):
                </div>
                <div className="mt-1 text-[#455a54]">{evalResult.error_analysis.primary_fn_cause}</div>
              </div>
              <div className="space-y-1.5 pt-1">
                {evalResult.error_analysis.recommendations.map((rec, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-[#e7ebe9] bg-[#f4f7f5] px-3 py-2 text-xs text-[#455a54]"
                  >
                    • {rec}
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-[20px] border border-[#dfe5e2] bg-white p-5 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-base font-medium tracking-[-.02em] text-[#142622]">
                  So sánh IoU trên 6 ảnh mẫu
                </h3>
                {batch && (
                  <span className="rounded-full bg-[#edf8f2] px-3 py-1 text-xs font-semibold text-[#1c5e42]">
                    mIoU = {(batch.mean_iou * 100).toFixed(2)}%
                  </span>
                )}
              </div>
              {batch && (
                <div className="h-60">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={batch.per_tile.map((t) => ({
                        name: t.tile_id.slice(0, 12),
                        iouPct: Number((t.iou * 100).toFixed(1)),
                        dicePct: Number((t.dice_f1 * 100).toFixed(1)),
                      }))}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e8edeb" />
                      <XAxis dataKey="name" tick={{ fill: '#72817c', fontSize: 10 }} />
                      <YAxis domain={[0, 100]} tick={{ fill: '#72817c', fontSize: 11 }} unit="%" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#ffffff',
                          borderColor: '#dfe5e2',
                          borderRadius: '10px',
                          fontSize: 12,
                        }}
                      />
                      <Bar dataKey="iouPct" name="IoU (%)" fill="#173e36" radius={[5, 5, 0, 0]} />
                      <Bar dataKey="dicePct" name="Dice (%)" fill="#5ac890" radius={[5, 5, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Upload Custom Masks + Saved History */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <form
          onSubmit={handleCustomUpload}
          className="space-y-3 rounded-[20px] border border-[#dfe5e2] bg-white p-5 shadow-sm"
        >
          <h3 className="flex items-center gap-2 text-sm font-medium text-[#142622]">
            <Upload className="h-4 w-4 text-[#173e36]" /> Upload Mask PNG tùy chọn
          </h3>
          <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
            <label className="rounded-xl border border-[#e7ebe9] bg-[#f4f7f5] p-2.5">
              <span className="mb-1 block text-[#52645e]">Ground Truth *</span>
              <input type="file" accept="image/*" onChange={(e) => setGtFile(e.target.files?.[0] ?? null)} className="w-full text-[11px]" />
            </label>
            <label className="rounded-xl border border-[#e7ebe9] bg-[#f4f7f5] p-2.5">
              <span className="mb-1 block text-[#52645e]">Predicted Mask *</span>
              <input type="file" accept="image/*" onChange={(e) => setPredFile(e.target.files?.[0] ?? null)} className="w-full text-[11px]" />
            </label>
            <label className="rounded-xl border border-[#e7ebe9] bg-[#f4f7f5] p-2.5">
              <span className="mb-1 block text-[#52645e]">Ảnh Post (tùy chọn)</span>
              <input type="file" accept="image/*" onChange={(e) => setPostFile(e.target.files?.[0] ?? null)} className="w-full text-[11px]" />
            </label>
          </div>
          <button
            type="submit"
            disabled={!gtFile || !predFile}
            className="rounded-xl bg-[#173e36] px-4 py-2 text-xs font-medium text-white hover:bg-[#214b42] disabled:opacity-40"
          >
            Tính IoU &amp; Phân tích
          </button>
        </form>

        <div className="rounded-[20px] border border-[#dfe5e2] bg-white p-5 shadow-sm">
          <h3 className="mb-2.5 text-sm font-medium text-[#142622]">Lịch sử đánh giá đã lưu</h3>
          <div className="max-h-40 space-y-2 overflow-y-auto">
            {savedList.length === 0 ? (
              <div className="rounded-xl bg-[#f4f7f5] p-4 text-center text-xs text-[#72817c]">
                Chưa có bản ghi nào được lưu.
              </div>
            ) : (
              savedList.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-xl border border-[#e7ebe9] bg-[#f4f7f5] px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-medium text-[#142622]">{item.regionName}</div>
                    <div className="text-[11px] text-[#72817c]">{item.tileId}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono font-semibold text-[#173e36]">
                      IoU: {(item.ioUScore * 100).toFixed(2)}%
                    </div>
                    <div className="text-[10px] text-[#72817c]">Dice: {(item.diceScore * 100).toFixed(2)}%</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
