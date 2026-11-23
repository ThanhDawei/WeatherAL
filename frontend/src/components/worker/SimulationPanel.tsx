import { useState } from 'react';
import { CloudLightning, CloudRain, Database, Flame, Play, RefreshCw, ShieldAlert, Sun } from 'lucide-react';
import type { AuthSession, SimulationConfigDto, SimulationScenario, StationDto } from '../../types';

interface SimulationPanelProps {
  config: SimulationConfigDto | null;
  stations: StationDto[];
  selectedStation: StationDto | null;
  session: AuthSession | null;
  onUpdateScenario: (scenario: SimulationScenario, targetStationCode?: string | null) => Promise<void>;
  onInjectBurst: (station: StationDto) => Promise<void>;
  onQuickLoginOperator: () => Promise<void>;
}

const SCENARIOS: {
  id: SimulationScenario;
  label: string;
  desc: string;
  icon: React.ReactNode;
  activeClass: string;
}[] = [
  {
    id: 'Normal',
    label: 'Bình thường',
    desc: 'Thời tiết ổn định, hồi phục mực nước an toàn',
    icon: <Sun className="h-4 w-4" />,
    activeClass: 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300',
  },
  {
    id: 'HeavyRain',
    label: 'Mưa lớn kéo dài',
    desc: 'Mưa 30–48 mm/h, chạm ngưỡng cảnh báo Vàng',
    icon: <CloudRain className="h-4 w-4" />,
    activeClass: 'border-amber-500/60 bg-amber-500/15 text-amber-300',
  },
  {
    id: 'FlashFlood',
    label: 'Lũ quét / Bão lớn',
    desc: 'Mưa >70 mm/h, vượt ngưỡng Đỏ, kích hoạt cảnh báo khẩn',
    icon: <CloudLightning className="h-4 w-4" />,
    activeClass: 'border-rose-500/60 bg-rose-500/15 text-rose-300',
  },
  {
    id: 'Heatwave',
    label: 'Nắng nóng / Hạn hán',
    desc: 'Nhiệt độ 39–42°C, độ ẩm giảm thấp',
    icon: <Flame className="h-4 w-4" />,
    activeClass: 'border-orange-500/60 bg-orange-500/15 text-orange-300',
  },
  {
    id: 'CsvReplay',
    label: 'Phát lại NOAA CSV',
    desc: 'Stream dữ liệu lịch sử NOAA CDO / Meteostat',
    icon: <Database className="h-4 w-4" />,
    activeClass: 'border-cyan-500/60 bg-cyan-500/15 text-cyan-300',
  },
];

export function SimulationPanel({
  config,
  stations,
  selectedStation,
  session,
  onUpdateScenario,
  onInjectBurst,
  onQuickLoginOperator,
}: SimulationPanelProps) {
  const [targetCode, setTargetCode] = useState<string>('');
  const [busy, setBusy] = useState(false);

  const canControl = session && (session.role === 'Admin' || session.role === 'Operator');

  const handleSelectScenario = async (scenario: SimulationScenario) => {
    setBusy(true);
    try {
      await onUpdateScenario(scenario, targetCode || null);
    } finally {
      setBusy(false);
    }
  };

  const handleSpike = async () => {
    const st = selectedStation ?? stations[0];
    if (!st) return;
    setBusy(true);
    try {
      await onInjectBurst(st);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-white">
            <Play className="h-4 w-4 text-cyan-400" />
            Điều khiển Kịch bản Worker Service (IoT Simulator)
          </h3>
          <p className="text-xs text-slate-400">
            Chuyển đổi kịch bản thời tiết trực tiếp để kiểm thử cảnh báo & luồng dữ liệu Dapper/MediatR.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={targetCode}
            onChange={(e) => setTargetCode(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="">Cụm trạm Miền Trung (Mặc định)</option>
            {stations.map((s) => (
              <option key={s.id} value={s.stationCode}>
                {s.stationCode} — {s.name}
              </option>
            ))}
          </select>

          <button
            onClick={handleSpike}
            disabled={busy || stations.length === 0}
            className="flex items-center gap-1.5 rounded-lg bg-rose-600/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            Bơm xung Lũ test ({selectedStation?.stationCode ?? stations[0]?.stationCode ?? 'N/A'})
          </button>
        </div>
      </div>

      {!canControl && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          <span>Thao tác chuyển kịch bản Worker yêu cầu quyền Operator hoặc Admin (JWT RBAC).</span>
          <button
            onClick={onQuickLoginOperator}
            className="rounded-md bg-amber-500 px-2.5 py-1 font-semibold text-slate-950 hover:bg-amber-400"
          >
            Đăng nhập nhanh Operator
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {SCENARIOS.map((sc) => {
          const isCurrent = config?.scenario === sc.id;
          return (
            <button
              key={sc.id}
              disabled={busy || !canControl}
              onClick={() => handleSelectScenario(sc.id)}
              className={`flex flex-col items-start rounded-lg border p-3 text-left transition ${
                isCurrent
                  ? sc.activeClass
                  : 'border-slate-800 bg-slate-950/70 text-slate-300 hover:border-slate-700 hover:bg-slate-900'
              } disabled:cursor-not-allowed disabled:opacity-60`}
            >
              <div className="mb-1 flex w-full items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-bold">{sc.icon} {sc.label}</span>
                {isCurrent && <RefreshCw className="h-3 w-3 animate-spin" />}
              </div>
              <span className="text-[11px] leading-snug opacity-80">{sc.desc}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
