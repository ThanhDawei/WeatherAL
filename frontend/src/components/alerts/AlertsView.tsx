import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Eye, Sliders } from 'lucide-react';
import { api } from '../../api/client';
import type { AlertDto, AuthSession, StationDto } from '../../types';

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
  const [editingStation, setEditingStation] = useState<StationDto | null>(null);
  const [warnWater, setWarnWater] = useState(3.0);
  const [dangerWater, setDangerWater] = useState(4.5);
  const [warnRain, setWarnRain] = useState(30);
  const [dangerRain, setDangerRain] = useState(55);
  const [feedback, setFeedback] = useState<string | null>(null);

  const canOperate = session && (session.role === 'Admin' || session.role === 'Operator');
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
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="mb-1.5 text-xs text-[#657771]">Vòng đời cảnh báo &amp; hiệu chỉnh ngưỡng</p>
          <h1 className="text-3xl font-medium tracking-[-.04em] text-[#142622]">Cảnh báo thiên tai</h1>
        </div>

        {!canOperate && (
          <button
            type="button"
            onClick={onQuickLoginOperator}
            className="h-10 rounded-xl bg-[#173e36] px-4 text-xs font-medium text-white shadow-sm hover:bg-[#214b42]"
          >
            Đăng nhập nhanh Operator để xử lý
          </button>
        )}
      </div>

      {feedback && (
        <div className="rounded-xl border border-[#bce0ce] bg-[#edf8f2] px-4 py-2.5 text-xs font-medium text-[#1c5e42]">
          {feedback}
        </div>
      )}

      {/* Alerts List Card */}
      <section className="rounded-[20px] border border-[#dfe5e2] bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-medium tracking-[-.02em] text-[#142622]">
            <AlertTriangle className="h-4 w-4 text-[#f4573f]" />
            Danh sách cảnh báo ({filtered.length})
          </h2>

          <div className="flex gap-1.5">
            {[
              { id: 'ALL', label: 'Tất cả' },
              { id: 'Active', label: 'Đang mở' },
              { id: 'Acknowledged', label: 'Đã tiếp nhận' },
              { id: 'Resolved', label: 'Đã xử lý' },
            ].map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setStatusFilter(st.id)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors ${
                  statusFilter === st.id
                    ? 'border-[#173e36] bg-[#173e36] text-white'
                    : 'border-[#e2e7e5] bg-[#f4f6f5] text-[#52645e] hover:border-[#aebbb6]'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2.5">
          {filtered.length === 0 ? (
            <div className="rounded-xl border border-[#e7ebe9] bg-[#f4f7f5] p-6 text-center text-sm text-[#72817c]">
              Không có cảnh báo nào ở trạng thái đã chọn.
            </div>
          ) : (
            filtered.map((a) => {
              const isCrit = a.severity === 'Emergency' || a.severity === 'Critical';
              const accent = isCrit ? '#f4573f' : '#f59e42';
              return (
                <div
                  key={a.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-[#e7ebe9] bg-[#fafcfb] p-4 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase text-white"
                        style={{ background: accent }}
                      >
                        {a.severity}
                      </span>
                      <span className="text-sm font-medium text-[#142622]">{a.title}</span>
                      <span className="rounded-full border border-[#dce2df] bg-white px-2.5 py-0.5 text-[10px] font-medium text-[#52645e]">
                        {a.status}
                      </span>
                    </div>
                    <p className="text-xs text-[#52645e]">{a.message}</p>
                    <div className="flex flex-wrap gap-3 text-[11px] text-[#72817c]">
                      <span>Trạm: {a.stationCode}</span>
                      <span>
                        Đo: <b className="text-[#142622]">{a.triggeredValue}</b> (Ngưỡng: {a.thresholdValue})
                      </span>
                      <span>
                        ML Risk: <b className="text-[#f4573f]">{(a.mlFloodProbability * 100).toFixed(1)}%</b>
                      </span>
                      <span>{new Date(a.createdAt).toLocaleString('vi-VN')}</span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {a.status === 'Active' && (
                      <button
                        type="button"
                        disabled={!canOperate}
                        onClick={() => handleAck(a.id)}
                        className="flex items-center gap-1 rounded-xl border border-[#f59e42]/40 bg-[#fff3eb] px-3 py-1.5 text-xs font-medium text-[#b75c2a] hover:bg-[#ffe7d6] disabled:opacity-40"
                      >
                        <Eye className="h-3.5 w-3.5" /> Tiếp nhận
                      </button>
                    )}
                    {a.status !== 'Resolved' && (
                      <button
                        type="button"
                        disabled={!canOperate}
                        onClick={() => handleResolve(a.id)}
                        className="flex items-center gap-1 rounded-xl bg-[#173e36] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#214b42] disabled:opacity-40"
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
      </section>

      {/* Station Thresholds */}
      <section className="rounded-[20px] border border-[#dfe5e2] bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-base font-medium tracking-[-.02em] text-[#142622]">
            <Sliders className="h-4 w-4 text-[#173e36]" /> Ngưỡng cảnh báo theo trạm
          </h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#e7ebe9] text-[#72817c]">
              <tr>
                <th className="py-2.5 font-medium">Trạm</th>
                <th className="py-2.5 font-medium">Mực nước (Vàng / Đỏ)</th>
                <th className="py-2.5 font-medium">Lượng mưa (Vàng / Đỏ)</th>
                <th className="py-2.5 text-right font-medium">Hiệu chỉnh</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1f0]">
              {stations.map((s) => (
                <tr key={s.id} className="hover:bg-[#f4f7f5]">
                  <td className="py-2.5">
                    <div className="font-medium text-[#142622]">{s.name}</div>
                    <div className="text-[11px] text-[#72817c]">{s.stationCode}</div>
                  </td>
                  <td className="py-2.5 font-mono text-[#142622]">
                    {s.warningWaterLevelMeters}m / <span className="text-[#f4573f]">{s.dangerWaterLevelMeters}m</span>
                  </td>
                  <td className="py-2.5 font-mono text-[#142622]">
                    {s.warningRainfallMmPerHour} /{' '}
                    <span className="text-[#f4573f]">{s.dangerRainfallMmPerHour} mm/h</span>
                  </td>
                  <td className="py-2.5 text-right">
                    <button
                      type="button"
                      disabled={!canOperate}
                      onClick={() => openEditStation(s)}
                      className="rounded-lg border border-[#dce2df] bg-white px-3 py-1 text-[11px] font-medium text-[#173e36] hover:border-[#173e36] disabled:opacity-40"
                    >
                      Chỉnh ngưỡng
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {editingStation && (
          <form
            onSubmit={saveThresholds}
            className="mt-4 space-y-3 rounded-2xl border border-[#9fb5ae] bg-[#f4f7f5] p-4"
          >
            <div className="text-xs font-semibold text-[#173e36]">
              Cập nhật ngưỡng: {editingStation.name} ({editingStation.stationCode})
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
              <label className="space-y-1">
                <span className="text-[#52645e]">Nước Cảnh báo (m)</span>
                <input
                  type="number"
                  step="0.1"
                  value={warnWater}
                  onChange={(e) => setWarnWater(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#dce2df] bg-white px-3 py-1.5 text-[#142622]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#52645e]">Nước Nguy hiểm (m)</span>
                <input
                  type="number"
                  step="0.1"
                  value={dangerWater}
                  onChange={(e) => setDangerWater(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#dce2df] bg-white px-3 py-1.5 text-[#142622]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#52645e]">Mưa Cảnh báo (mm/h)</span>
                <input
                  type="number"
                  step="1"
                  value={warnRain}
                  onChange={(e) => setWarnRain(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#dce2df] bg-white px-3 py-1.5 text-[#142622]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[#52645e]">Mưa Nguy hiểm (mm/h)</span>
                <input
                  type="number"
                  step="1"
                  value={dangerRain}
                  onChange={(e) => setDangerRain(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#dce2df] bg-white px-3 py-1.5 text-[#142622]"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingStation(null)}
                className="rounded-xl border border-[#dce2df] bg-white px-3.5 py-1.5 text-xs font-medium text-[#52645e]"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#173e36] px-4 py-1.5 text-xs font-medium text-white hover:bg-[#214b42]"
              >
                Lưu thay đổi
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
