import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Eye, Sliders, ShieldCheck } from 'lucide-react';
import { api } from '../../api/client';
import type { AlertDto, AlertRuleDto, AuthSession, StationDto } from '../../types';

interface AlertsViewProps {
  alerts: AlertDto[];
  stations: StationDto[];
  session: AuthSession | null;
  onRefresh: () => Promise<void>;
  onQuickLoginOperator: () => Promise<void>;
}

export function AlertsView({
  alerts,
  stations,
  session,
  onRefresh,
  onQuickLoginOperator,
}: AlertsViewProps) {
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [rules, setRules] = useState<AlertRuleDto[]>([]);
  const [editingStation, setEditingStation] = useState<StationDto | null>(null);
  const [warnWater, setWarnWater] = useState(3.0);
  const [dangerWater, setDangerWater] = useState(4.5);
  const [warnRain, setWarnRain] = useState(30);
  const [dangerRain, setDangerRain] = useState(55);
  const [feedback, setFeedback] = useState<string | null>(null);

  const canOperate = session && (session.role === 'Admin' || session.role === 'Operator');

  useEffect(() => {
    api.getAlertRules().then(setRules).catch(() => {});
  }, []);

  const filtered = statusFilter === 'ALL' ? alerts : alerts.filter((a) => a.status === statusFilter);

  const handleAck = async (id: string) => {
    try {
      await api.acknowledgeAlert(id);
      setFeedback('Đã xác nhận tiếp nhận cảnh báo (Acknowledged).');
      await onRefresh();
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : 'Lỗi thao tác');
    }
  };

  const handleResolve = async (id: string) => {
    try {
      await api.resolveAlert(id, 'Đã kiểm tra hiện trường & xử lý qua dashboard.');
      setFeedback('Đã đóng cảnh báo (Resolved).');
      await onRefresh();
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : 'Lỗi thao tác');
    }
  };

  const openEditStation = (st: StationDto) => {
    setEditingStation(st);
    setWarnWater(st.warningWaterLevelMeters);
    setDangerWater(st.dangerWaterLevelMeters);
    setWarnRain(st.warningRainfallMmPerHour);
    setDangerRain(st.dangerRainfallMmPerHour);
  };

  const saveThresholds = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStation) return;
    try {
      await api.updateStationThresholds(editingStation.id, {
        warningWaterLevelMeters: warnWater,
        dangerWaterLevelMeters: dangerWater,
        warningRainfallMmPerHour: warnRain,
        dangerRainfallMmPerHour: dangerRain,
      });
      setFeedback(`Đã cập nhật ngưỡng cho trạm ${editingStation.stationCode}.`);
      setEditingStation(null);
      await onRefresh();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Lỗi cập nhật ngưỡng');
    }
  };

  return (
    <div className="space-y-6">
      {!canOperate && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
          <span>Đăng nhập quyền Operator/Admin để xác nhận, đóng cảnh báo hoặc hiệu chỉnh ngưỡng trạm.</span>
          <button
            onClick={onQuickLoginOperator}
            className="rounded-lg bg-amber-500 px-3 py-1.5 font-semibold text-slate-950 hover:bg-amber-400"
          >
            Đăng nhập nhanh Operator
          </button>
        </div>
      )}

      {feedback && (
        <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-4 py-2 text-xs text-cyan-200">
          {feedback}
        </div>
      )}

      {/* Alerts Feed */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-bold text-white">
            <AlertTriangle className="h-5 w-5 text-rose-400" />
            Danh sách Cảnh báo Thiên tai (EF Core Relational Store)
          </h2>
          <div className="flex gap-1.5">
            {['ALL', 'Active', 'Acknowledged', 'Resolved'].map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  statusFilter === st
                    ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                    : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-white'
                }`}
              >
                {st === 'ALL' ? 'Tất cả' : st}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2.5">
          {filtered.length === 0 ? (
            <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-6 text-center text-sm text-slate-400">
              Không có cảnh báo nào ở trạng thái đã chọn.
            </div>
          ) : (
            filtered.map((a) => {
              const sevColor =
                a.severity === 'Emergency' || a.severity === 'Critical'
                  ? 'border-rose-500/40 bg-rose-950/20'
                  : 'border-amber-500/40 bg-amber-950/20';
              return (
                <div
                  key={a.id}
                  className={`flex flex-col justify-between gap-3 rounded-xl border p-4 sm:flex-row sm:items-center ${sevColor}`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          a.severity === 'Critical' || a.severity === 'Emergency'
                            ? 'bg-rose-500 text-white'
                            : 'bg-amber-500 text-slate-950'
                        }`}
                      >
                        {a.severity}
                      </span>
                      <span className="font-semibold text-white">{a.title}</span>
                      <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] font-mono text-slate-300">
                        {a.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300">{a.message}</p>
                    <div className="flex flex-wrap gap-3 text-[11px] text-slate-400">
                      <span>Trạm: {a.stationCode} ({a.region})</span>
                      <span>Giá trị đo: <b className="text-white">{a.triggeredValue}</b> (Ngưỡng: {a.thresholdValue})</span>
                      <span>ML Risk: <b className="text-cyan-300">{(a.mlFloodProbability * 100).toFixed(1)}%</b></span>
                      <span>Lúc: {new Date(a.createdAt).toLocaleString('vi-VN')}</span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {a.status === 'Active' && (
                      <button
                        disabled={!canOperate}
                        onClick={() => handleAck(a.id)}
                        className="flex items-center gap-1 rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-300 border border-amber-500/40 hover:bg-amber-500/30 disabled:opacity-40"
                      >
                        <Eye className="h-3.5 w-3.5" /> Tiếp nhận
                      </button>
                    )}
                    {a.status !== 'Resolved' && (
                      <button
                        disabled={!canOperate}
                        onClick={() => handleResolve(a.id)}
                        className="flex items-center gap-1 rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30 disabled:opacity-40"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Xử lý xong
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Station Thresholds & Alert Rules */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-4">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
            <Sliders className="h-4 w-4 text-cyan-400" /> Ngưỡng Cảnh báo theo Trạm (EF Core)
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2">Trạm</th>
                  <th className="py-2">Mực nước (Vàng / Đỏ)</th>
                  <th className="py-2">Mưa (Vàng / Đỏ)</th>
                  <th className="py-2 text-right">Hành động</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {stations.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-800/40">
                    <td className="py-2">
                      <div className="font-semibold text-white">{s.stationCode}</div>
                      <div className="text-[11px] text-slate-400">{s.name}</div>
                    </td>
                    <td className="py-2 font-mono text-slate-200">
                      {s.warningWaterLevelMeters}m / <span className="text-rose-400">{s.dangerWaterLevelMeters}m</span>
                    </td>
                    <td className="py-2 font-mono text-slate-200">
                      {s.warningRainfallMmPerHour} / <span className="text-rose-400">{s.dangerRainfallMmPerHour} mm/h</span>
                    </td>
                    <td className="py-2 text-right">
                      <button
                        disabled={!canOperate}
                        onClick={() => openEditStation(s)}
                        className="rounded bg-slate-800 px-2.5 py-1 text-[11px] text-cyan-300 hover:bg-slate-700 disabled:opacity-40"
                      >
                        Chỉnh ngưỡng
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-4">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
            <ShieldCheck className="h-4 w-4 text-emerald-400" /> Luật Cảnh báo Hệ thống (Alert Rules)
          </h3>
          <div className="space-y-2">
            {rules.map((r) => (
              <div key={r.id} className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-white">{r.name}</span>
                  <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-300">
                    {r.isEnabled ? 'Enabled' : 'Disabled'}
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-slate-400">
                  Tham số: <span className="font-mono text-cyan-400">{r.parameter}</span> • Warning: {r.warningThreshold} • Critical: {r.criticalThreshold}
                </div>
              </div>
            ))}
          </div>

          {editingStation && (
            <form onSubmit={saveThresholds} className="mt-4 space-y-3 rounded-xl border border-cyan-500/40 bg-slate-950 p-4">
              <div className="text-xs font-bold text-cyan-300">
                Cập nhật ngưỡng trạm {editingStation.stationCode} ({editingStation.name})
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-slate-400">Mực nước Cảnh báo (m)</span>
                  <input type="number" step="0.1" value={warnWater} onChange={(e) => setWarnWater(Number(e.target.value))} className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white" />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Mực nước Nguy hiểm (m)</span>
                  <input type="number" step="0.1" value={dangerWater} onChange={(e) => setDangerWater(Number(e.target.value))} className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white" />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Mưa Cảnh báo (mm/h)</span>
                  <input type="number" step="1" value={warnRain} onChange={(e) => setWarnRain(Number(e.target.value))} className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white" />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Mưa Nguy hiểm (mm/h)</span>
                  <input type="number" step="1" value={dangerRain} onChange={(e) => setDangerRain(Number(e.target.value))} className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-white" />
                </label>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setEditingStation(null)} className="rounded bg-slate-800 px-3 py-1 text-xs text-slate-300">
                  Hủy
                </button>
                <button type="submit" className="rounded bg-cyan-600 px-3 py-1 text-xs font-semibold text-white hover:bg-cyan-500">
                  Lưu thay đổi
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
