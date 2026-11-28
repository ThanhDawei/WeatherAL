import { useState } from 'react';
import { CloudLightning, CloudRain, Database, Flame, ShieldAlert, Sun } from 'lucide-react';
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
  icon: React.ReactNode;
}[] = [
  { id: 'Normal', label: 'Bình thường', icon: <Sun className="h-3.5 w-3.5" /> },
  { id: 'HeavyRain', label: 'Mưa lớn', icon: <CloudRain className="h-3.5 w-3.5" /> },
  { id: 'FlashFlood', label: 'Lũ quét / Bão', icon: <CloudLightning className="h-3.5 w-3.5" /> },
  { id: 'Heatwave', label: 'Nắng nóng', icon: <Flame className="h-3.5 w-3.5" /> },
  { id: 'CsvReplay', label: 'NOAA CSV', icon: <Database className="h-3.5 w-3.5" /> },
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
    <div className="mb-4 rounded-2xl border border-[#dfe5e2] bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {SCENARIOS.map((sc) => {
            const active = config?.scenario === sc.id;
            return (
              <button
                key={sc.id}
                type="button"
                disabled={!canControl || busy}
                onClick={() => handleSelectScenario(sc.id)}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  active
                    ? 'border-[#173e36] bg-[#173e36] text-white'
                    : 'border-[#dfe5e2] bg-[#f4f7f5] text-[#455a54] hover:border-[#9fb5ae] hover:text-[#142622]'
                }`}
              >
                {sc.icon}
                <span>{sc.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!canControl ? (
            <button
              type="button"
              onClick={onQuickLoginOperator}
              className="rounded-xl bg-[#d5f36b] px-3.5 py-2 text-xs font-semibold text-[#173e36] hover:bg-[#c8e957]"
            >
              Đăng nhập nhanh Operator để điều khiển
            </button>
          ) : (
            <>
              <select
                value={targetCode}
                onChange={(e) => setTargetCode(e.target.value)}
                className="h-9 rounded-xl border border-[#dce2df] bg-[#f4f7f5] px-3 text-xs text-[#142622] outline-none"
              >
                <option value="">Tâm bão mặc định (4 trạm)</option>
                {stations.map((s) => (
                  <option key={s.id} value={s.stationCode}>
                    {s.stationCode} — {s.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={busy || stations.length === 0}
                onClick={handleSpike}
                className="flex h-9 items-center gap-1.5 rounded-xl bg-[#f4573f] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#dc452f] disabled:opacity-50"
              >
                <ShieldAlert className="h-3.5 w-3.5" /> Bơm xung lũ test
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
