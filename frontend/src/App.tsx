import { useCallback, useEffect, useMemo, useState } from 'react';
import * as signalR from '@microsoft/signalr';
import {
  Activity,
  AlertOctagon,
  CheckCircle2,
  Database,
  Droplets,
  Radio,
  ShieldAlert,
  X,
} from 'lucide-react';
import { api, getStoredAuth, setStoredAuth } from './api/client';
import { AlertsView } from './components/alerts/AlertsView';
import { CvErrorAnalysisView } from './components/cv/CvErrorAnalysisView';
import { HeaderNav, type ActiveTab } from './components/layout/HeaderNav';
import { DisasterMap } from './components/map/DisasterMap';
import { MlEarlyWarningView } from './components/ml/MlEarlyWarningView';
import { StationTelemetryCharts } from './components/telemetry/StationTelemetryCharts';
import { SimulationPanel } from './components/worker/SimulationPanel';
import type {
  AlertDto,
  AuthSession,
  DashboardOverviewDto,
  SensorReadingDto,
  SimulationConfigDto,
  SimulationScenario,
  StationDto,
} from './types';

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [session, setSession] = useState<AuthSession | null>(() => getStoredAuth());
  const [loginOpen, setLoginOpen] = useState(false);
  const [loginUsername, setLoginUsername] = useState('operator');
  const [loginPassword, setLoginPassword] = useState('Operator@123');
  const [loginError, setLoginError] = useState<string | null>(null);

  const [overview, setOverview] = useState<DashboardOverviewDto | null>(null);
  const [stations, setStations] = useState<StationDto[]>([]);
  const [selectedStationId, setSelectedStationId] = useState<string | null>(null);
  const [stationReadings, setStationReadings] = useState<SensorReadingDto[]>([]);
  const [alerts, setAlerts] = useState<AlertDto[]>([]);
  const [simConfig, setSimConfig] = useState<SimulationConfigDto | null>(null);
  const [isLiveConnected, setIsLiveConnected] = useState(false);
  const [toastAlert, setToastAlert] = useState<AlertDto | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [ov, stList, alList, sim] = await Promise.all([
        api.getDashboardOverview(),
        api.getStations(),
        api.getAlerts(),
        api.getSimulation(),
      ]);
      setOverview(ov);
      setStations(stList);
      setAlerts(alList);
      setSimConfig(sim);
      setSelectedStationId((prev) => prev ?? (stList[0]?.id ?? null));
    } catch {
      // Backend still starting
    }
  }, []);

  const loadStationTelemetry = useCallback(async (stationId: string) => {
    try {
      const data = await api.getStationTelemetry(stationId, 6, 45);
      setStationReadings(data);
    } catch {
      // Ignore transient
    }
  }, []);

  useEffect(() => {
    loadAll();
    const timer = setInterval(loadAll, 4000);
    return () => clearInterval(timer);
  }, [loadAll]);

  useEffect(() => {
    if (!selectedStationId) return;
    loadStationTelemetry(selectedStationId);
  }, [selectedStationId, loadStationTelemetry]);

  // SignalR live stream
  useEffect(() => {
    const conn = new signalR.HubConnectionBuilder()
      .withUrl('/hubs/telemetry')
      .withAutomaticReconnect()
      .configureLogging(signalR.LogLevel.Warning)
      .build();

    conn.on(
      'TelemetryReceived',
      (payload: { station: StationDto; reading: SensorReadingDto; newAlert?: AlertDto | null }) => {
        setStations((prev) =>
          prev.map((s) => (s.id === payload.station.id ? payload.station : s))
        );

        setSelectedStationId((currentSelected) => {
          if (currentSelected === payload.station.id) {
            setStationReadings((prev) => [...prev.slice(-44), payload.reading]);
          }
          return currentSelected;
        });

        if (payload.newAlert) {
          setAlerts((prev) => [payload.newAlert!, ...prev.slice(0, 49)]);
          setToastAlert(payload.newAlert);
        }
      }
    );

    conn
      .start()
      .then(() => setIsLiveConnected(true))
      .catch(() => setIsLiveConnected(false));

    conn.onreconnected(() => setIsLiveConnected(true));
    conn.onclose(() => setIsLiveConnected(false));

    return () => {
      conn.stop().catch(() => {});
    };
  }, []);

  const selectedStation = useMemo(
    () => stations.find((s) => s.id === selectedStationId) ?? stations[0] ?? null,
    [stations, selectedStationId]
  );

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    try {
      const res = await api.login(loginUsername, loginPassword);
      setStoredAuth(res);
      setSession(res);
      setLoginOpen(false);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Đăng nhập thất bại');
    }
  };

  const quickLoginOperator = async () => {
    const res = await api.login('operator', 'Operator@123');
    setStoredAuth(res);
    setSession(res);
  };

  const handleLogout = () => {
    setStoredAuth(null);
    setSession(null);
  };

  const handleUpdateScenario = async (scenario: SimulationScenario, targetStationCode?: string | null) => {
    const updated = await api.updateSimulation(scenario, targetStationCode);
    setSimConfig(updated);
    await loadAll();
  };

  const handleInjectBurst = async (station: StationDto) => {
    await api.injectTestReading({
      stationCode: station.stationCode,
      temperatureCelsius: 23.8,
      humidityPercent: 98.0,
      rainfallMmPerHour: station.dangerRainfallMmPerHour + 22,
      waterLevelMeters: station.dangerWaterLevelMeters + 0.65,
      windSpeedKmh: 68.0,
      pressureHpa: 988.0,
      soilMoisturePercent: 94.0,
    });
    await loadAll();
    await loadStationTelemetry(station.id);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <HeaderNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        activeAlertsCount={overview?.activeAlertsCount ?? 0}
        session={session}
        onOpenLogin={() => setLoginOpen(true)}
        onLogout={handleLogout}
        isLiveConnected={isLiveConnected}
      />

      {/* Live Toast Alert Banner */}
      {toastAlert && (
        <div className="mx-auto mt-3 max-w-7xl px-4">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/60 bg-rose-950/70 px-4 py-2.5 text-xs text-rose-100 shadow-lg">
            <div className="flex items-center gap-2">
              <AlertOctagon className="h-4 w-4 shrink-0 text-rose-400 animate-pulse" />
              <span>
                <b>{toastAlert.title}:</b> {toastAlert.message}
              </span>
            </div>
            <button onClick={() => setToastAlert(null)} className="text-rose-300 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-5">
        {/* Top KPI Bar */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Tổng trạm đo</span>
              <Radio className="h-3.5 w-3.5 text-cyan-400" />
            </div>
            <div className="mt-1 text-2xl font-bold text-white">{overview?.totalStations ?? stations.length}</div>
            <div className="text-[11px] text-emerald-400">
              {overview?.safeStations ?? 0} An toàn • {overview?.warningStations ?? 0} Cảnh báo
            </div>
          </div>

          <div className="rounded-xl border border-rose-500/30 bg-slate-900/70 p-3.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Trạm Vượt ngưỡng</span>
              <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
            </div>
            <div className="mt-1 text-2xl font-bold text-rose-400">{overview?.criticalStations ?? 0}</div>
            <div className="text-[11px] text-slate-400">Mức độ Đỏ (Critical)</div>
          </div>

          <div className="rounded-xl border border-amber-500/30 bg-slate-900/70 p-3.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Cảnh báo Active</span>
              <AlertOctagon className="h-3.5 w-3.5 text-amber-400" />
            </div>
            <div className="mt-1 text-2xl font-bold text-amber-300">{overview?.activeAlertsCount ?? 0}</div>
            <div className="text-[11px] text-slate-400">Chờ xác nhận xử lý</div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Bản ghi Telemetry (24h)</span>
              <Database className="h-3.5 w-3.5 text-blue-400" />
            </div>
            <div className="mt-1 text-2xl font-bold text-white">{overview?.totalReadings24h ?? 0}</div>
            <div className="text-[11px] text-slate-400">Ghi qua Dapper tốc độ cao</div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Đỉnh Mưa 24h</span>
              <Droplets className="h-3.5 w-3.5 text-cyan-400" />
            </div>
            <div className="mt-1 text-2xl font-bold text-cyan-300">
              {(overview?.peakRainfallMmPerHour ?? 0).toFixed(1)}
              <span className="ml-1 text-xs font-normal text-slate-400">mm/h</span>
            </div>
            <div className="text-[11px] text-slate-400">Đỉnh nước: {(overview?.peakWaterLevelMeters ?? 0).toFixed(2)}m</div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Kịch bản Worker</span>
              <Activity className="h-3.5 w-3.5 text-emerald-400" />
            </div>
            <div className="mt-1 truncate text-lg font-bold text-white">
              {simConfig?.scenario ?? overview?.currentSimulationScenario ?? 'Normal'}
            </div>
            <div className="text-[11px] text-slate-400">
              ML Max Risk: {((overview?.highestFloodRiskProbability ?? 0) * 100).toFixed(1)}%
            </div>
          </div>
        </div>

        {/* Tab Views */}
        {activeTab === 'overview' && (
          <div className="space-y-5">
            <SimulationPanel
              config={simConfig}
              stations={stations}
              selectedStation={selectedStation}
              session={session}
              onUpdateScenario={handleUpdateScenario}
              onInjectBurst={handleInjectBurst}
              onQuickLoginOperator={quickLoginOperator}
            />

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <DisasterMap
                  stations={stations}
                  selectedStationId={selectedStation?.id ?? null}
                  onSelectStation={setSelectedStationId}
                />
              </div>

              {/* Station Live Status Sidebar */}
              <div className="flex h-[520px] flex-col rounded-xl border border-slate-800 bg-slate-900/75 p-4">
                <h3 className="mb-3 text-sm font-bold text-white">Trạng thái Mạng lưới Trạm đo</h3>
                <div className="flex-1 space-y-2 overflow-y-auto pr-1">
                  {stations.map((st) => {
                    const selected = st.id === selectedStation?.id;
                    const badgeClass =
                      st.status === 'Critical'
                        ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                        : st.status === 'Warning'
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                        : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
                    const tempVal = st.lastTemperatureCelsius ?? 0;
                    const windVal = st.lastWindSpeedKmh ?? 0;
                    return (
                      <button
                        key={st.id}
                        onClick={() => setSelectedStationId(st.id)}
                        className={`w-full rounded-lg border p-3 text-left transition ${
                          selected
                            ? 'border-cyan-500/60 bg-cyan-950/30'
                            : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white">{st.name}</span>
                          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${badgeClass}`}>
                            {st.status}
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
                          <span>
                            Nước: <b className="text-slate-200">{(st.lastWaterLevelMeters ?? 0).toFixed(2)}m</b>
                          </span>
                          <span>
                            Mưa: <b className="text-slate-200">{(st.lastRainfallMmPerHour ?? 0).toFixed(1)}mm/h</b>
                          </span>
                          <span>
                            ML:{' '}
                            <b className="text-cyan-300">
                              {((st.lastMlFloodProbability ?? 0) * 100).toFixed(0)}%
                            </b>
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between border-t border-slate-800/80 pt-1 text-[11px] text-slate-400">
                          <span>
                            Nhiệt: <b className="text-amber-300">{tempVal.toFixed(1)}°C</b>
                          </span>
                          <span>
                            Gió: <b className="text-sky-300">{windVal.toFixed(1)} km/h</b>
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <StationTelemetryCharts station={selectedStation} readings={stationReadings} />
          </div>
        )}

        {activeTab === 'alerts' && (
          <AlertsView
            alerts={alerts}
            stations={stations}
            session={session}
            onRefresh={loadAll}
            onQuickLoginOperator={quickLoginOperator}
          />
        )}

        {activeTab === 'ml' && <MlEarlyWarningView />}

        {activeTab === 'cv' && (
          <CvErrorAnalysisView session={session} onQuickLoginOperator={quickLoginOperator} />
        )}
      </main>

      {/* Login Modal */}
      {loginOpen && (
        <div className="fixed inset-0 z-[1100] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Đăng nhập Hệ thống (JWT RBAC)</h3>
              <button onClick={() => setLoginOpen(false)} className="text-slate-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-4 space-y-1.5 rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs">
              <div className="font-semibold text-cyan-300">Tài khoản Demo (Click để điền nhanh):</div>
              <div className="flex flex-wrap gap-2 pt-1">
                {[
                  { u: 'admin', p: 'Admin@123', label: 'Admin' },
                  { u: 'operator', p: 'Operator@123', label: 'Operator' },
                  { u: 'viewer', p: 'Viewer@123', label: 'Viewer' },
                ].map((acc) => (
                  <button
                    key={acc.u}
                    type="button"
                    onClick={() => {
                      setLoginUsername(acc.u);
                      setLoginPassword(acc.p);
                    }}
                    className="rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-200 hover:border-cyan-500"
                  >
                    {acc.label} ({acc.u})
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleLogin} className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="text-slate-400">Tên đăng nhập</span>
                <input
                  value={loginUsername}
                  onChange={(e) => setLoginUsername(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-slate-400">Mật khẩu</span>
                <input
                  type="password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                />
              </label>
              {loginError && <div className="text-rose-400">{loginError}</div>}
              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-cyan-600 py-2.5 text-xs font-bold text-white hover:bg-cyan-500"
              >
                <CheckCircle2 className="h-4 w-4" /> Đăng nhập
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
